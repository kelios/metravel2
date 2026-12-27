// API-2: после 401 клиент повторяет запрос анонимно только для чтения
// (GET/HEAD). Запись (POST/PUT/PATCH/DELETE) без учётных данных на эндпоинте,
// принимающем анонимные вызовы, сохранилась бы как анонимная и удваивала бы
// трафик — вместо этого вызывающий получает исходный 401. GET-путь с
// fallback по-прежнему покрыт `__tests__/api/client.test.ts`.

import { apiClient, ApiError, setAuthInvalidationHandler } from '@/api/client';
import { fetchMyTelegramLink, updateTelegramLink } from '@/api/telegramLink';
import { fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getSecureItem, readSecureItem, removeSecureItems } from '@/utils/secureStorage';
import { Platform } from 'react-native';
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition';

jest.mock('@/utils/fetchWithTimeout', () => ({
  fetchWithTimeout: jest.fn(),
  fetchStatusWithTimeout: jest.fn(),
}));

jest.mock('@/utils/secureStorage', () => ({
  getSecureItem: jest.fn(),
  readSecureItem: jest.fn(),
  setSecureItem: jest.fn(),
  removeSecureItems: jest.fn(),
}));

jest.mock('@/utils/logger', () => ({
  devError: jest.fn(),
  devWarn: jest.fn(),
}));

const mockedFetchStatusWithTimeout = fetchStatusWithTimeout as jest.MockedFunction<typeof fetchStatusWithTimeout>;
const mockedFetchWithTimeout = fetchWithTimeout as jest.MockedFunction<typeof fetchWithTimeout>;
const mockedGetSecureItem = getSecureItem as jest.MockedFunction<typeof getSecureItem>;
const mockedReadSecureItem = readSecureItem as jest.MockedFunction<typeof readSecureItem>;
const mockedRemoveSecureItems = removeSecureItems as jest.MockedFunction<typeof removeSecureItems>;
const originalPlatformOS = Platform.OS;

Object.defineProperty(global, 'navigator', {
  value: { onLine: true },
  writable: true,
});

const unauthorized = () => ({
  ok: false,
  status: 401,
  text: async () => JSON.stringify({ detail: 'Invalid token.' }),
  headers: { get: () => null },
}) as any;

const probeAlive = () => ({ ok: true, status: 200 }) as any;

describe('api/client: anonymous 401 retry is limited to safe methods (API-2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetAuthTransitionForTests();
    mockedFetchWithTimeout.mockReset();
    mockedFetchStatusWithTimeout.mockReset();
    mockedFetchStatusWithTimeout.mockImplementation(async (...args) => {
      const response = await mockedFetchWithTimeout(...args);
      return { status: response.status, ok: response.ok };
    });
    mockedGetSecureItem.mockReset();
    mockedReadSecureItem.mockReset();
    mockedReadSecureItem.mockImplementation(async (key) => ({
      value: await mockedGetSecureItem(key),
      unavailable: false,
    }));
    Platform.OS = 'android';
  });

  afterEach(() => {
    setAuthInvalidationHandler(null);
    Platform.OS = originalPlatformOS;
  });

  it.each([502, 503])('does not replay a multipart point import on HTTP %i', async status => {
    Platform.OS = 'web';
    mockedFetchWithTimeout.mockResolvedValue({
      ...unauthorized(), status, text: async () => '',
    });
    await expect(apiClient.uploadFormData('/user-points/import/', new FormData())).rejects.toMatchObject({ status });
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(mockedFetchWithTimeout.mock.calls[0][3]).toMatchObject({ retry: false });
  });

  it.each([
    ['post', () => apiClient.post('/quests/42/result', { answer: 'x' })],
    ['put', () => apiClient.put('/user/me', { name: 'x' })],
    ['delete', () => apiClient.delete('/points/1')],
  ] as const)('%s with a live token: probe runs, no anonymous re-send, original 401 is thrown', async (_name, call) => {
    mockedGetSecureItem
      .mockResolvedValueOnce('token') // access token в request()
      .mockResolvedValueOnce('token'); // повторное чтение в пробе

    mockedFetchWithTimeout
      .mockResolvedValueOnce(unauthorized()) // основной запрос → 401
      .mockResolvedValueOnce(probeAlive()); // контрольная проба → токен жив

    await expect(call()).rejects.toMatchObject({ status: 401 });

    // Ровно два вызова: запрос + проба. Анонимного повтора записи нет.
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
    const probeUrl = String(mockedFetchWithTimeout.mock.calls[1][0]);
    expect(probeUrl).toContain('/user/me/verifications/');
    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
  });

  it('post with a dead token: tokens are still cleared, write is not re-sent anonymously', async () => {
    mockedGetSecureItem
      .mockResolvedValueOnce('deadToken')
      .mockResolvedValueOnce('deadToken');

    mockedFetchWithTimeout
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce({ ok: false, status: 401 } as any); // проба подтвердила 401

    await expect(apiClient.post('/quests/42/result', { answer: 'x' })).rejects.toBeInstanceOf(ApiError);

    expect(mockedRemoveSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  it('preserves confirmed session invalidation and the 401 when native token removal fails', async () => {
    const invalidate = jest.fn();
    setAuthInvalidationHandler(invalidate);
    mockedGetSecureItem.mockResolvedValueOnce('deadToken').mockResolvedValueOnce('deadToken');
    mockedFetchWithTimeout.mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(unauthorized());
    mockedRemoveSecureItems.mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(apiClient.post('/quests/42/result', { answer: 'x' })).rejects.toMatchObject({ status: 401 });

    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  it('download with POST: original 401 is thrown without an anonymous retry', async () => {
    mockedGetSecureItem
      .mockResolvedValueOnce('token')
      .mockResolvedValueOnce('token');

    mockedFetchWithTimeout
      .mockResolvedValueOnce(unauthorized())
      .mockResolvedValueOnce(probeAlive());

    await expect(
      apiClient.download('/travels/7/export', { method: 'POST', body: JSON.stringify({ format: 'pdf' }) }),
    ).rejects.toMatchObject({ status: 401 });

    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
  });
});


describe('#5357 scoped transport dispatch and stale 401', () => {
  beforeEach(() => {
    resetAuthTransitionForTests();
    jest.clearAllMocks();
    mockedFetchWithTimeout.mockReset();
    mockedFetchStatusWithTimeout.mockReset();
    Platform.OS = 'android';
    mockedReadSecureItem.mockReset().mockResolvedValue({ value: 'fixture-A', unavailable: false });
  });
  afterEach(() => { resetAuthTransitionForTests(); setAuthInvalidationHandler(null); Platform.OS = originalPlatformOS; });

  it.each([['GET', 'android'], ['PATCH', 'android'], ['GET', 'web'], ['PATCH', 'web']] as const)(
    'scoped Telegram %s on %s does not probe/refresh/retry or clear credentials after 401', async (method, platform) => {
      Platform.OS = platform;
      mockedGetSecureItem.mockResolvedValueOnce(platform === 'web' ? null : 'synthetic-token');
      mockedFetchWithTimeout.mockResolvedValueOnce(unauthorized());
      const beforeFetch = jest.fn();
      const scope = { owner: '42', beforeFetch };
      const run = method === 'GET' ? fetchMyTelegramLink(scope) : updateTelegramLink({ telegramUsername: 'synthetic' }, scope);
      await expect(run).rejects.toMatchObject({ status: 401 });
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
      const [url, init, , policy] = mockedFetchWithTimeout.mock.calls[0];
      expect(String(url)).toContain('/user/me/telegram/');
      expect(init?.method).toBe(method);
      expect(new Headers(init?.headers).get('X-MeTravel-Expected-Owner')).toBe('42');
      expect(policy).toEqual({ retry: false });
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
      expect(beforeFetch).toHaveBeenCalled();
    },
  );

  it('rejects scoped dispatch before fetch when credentials resolve across a publication', async () => {
    let release!: (value: { value: string; unavailable: boolean }) => void;
    mockedReadSecureItem.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    const request = apiClient.request('/synthetic/scoped-credential-race', { method: 'DELETE', scopedMutation: true, beforeFetch: () => undefined });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(mockedReadSecureItem).toHaveBeenCalled();
    const publication = beginAuthPublication();
    expect(publication).not.toBeNull();
    release({ value: 'fixture-B', unavailable: false });
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    await expect(apiClient.request('/synthetic/scoped-during-publication', { method: 'POST', scopedMutation: true, beforeFetch: () => undefined })).rejects.toMatchObject({ name: 'AbortError' });
    publication!.finish(true);
    expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
  });

  it('ordinary old 401 during a later publication cannot probe or clear that session', async () => {
    let finish!: (response: Response) => void;
    mockedFetchWithTimeout.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const invalidated = jest.fn(); setAuthInvalidationHandler(invalidated);
    const request = apiClient.delete('/synthetic/old-ordinary-401');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
    const publication = beginAuthPublication();
    publication!.finish(true);
    finish(unauthorized());
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(mockedFetchStatusWithTimeout).not.toHaveBeenCalled();
    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
    expect(invalidated).not.toHaveBeenCalled();
  });
  it.each(['download', 'upload-json', 'multipart-json'] as const)('rejects stale %s body after headers, preserving AbortError', async mode => {
    Platform.OS = 'web';
    mockedGetSecureItem.mockResolvedValue('fixture-A');
    let bodyStarted!: () => void;
    const started = new Promise<void>(resolve => { bodyStarted = resolve; });
    let finish!: () => void;
    const bodyGate = new Promise<void>(resolve => { finish = resolve; });
    const body = async <T>(value: T): Promise<T> => { bodyStarted(); await bodyGate; return value; };
    // Minimal structural Response fixture: each exercised reader retains its
    // exact result type; unused Response members are intentionally absent.
    const response = {
      ok: true, status: 200, headers: { get: () => null } satisfies Pick<Headers, 'get'>,
      json: () => body({ owner: 'A' }),
      text: () => body('{"owner":"A"}'),
      blob: () => body(new Blob(['fixture-A'])),
      arrayBuffer: () => body(new Uint8Array([65]).buffer),
    } satisfies Pick<Response, 'ok' | 'status' | 'json' | 'text' | 'blob' | 'arrayBuffer'> & { headers: Pick<Headers, 'get'> };
    mockedFetchWithTimeout.mockResolvedValueOnce(response as Response);
    const pending = mode === 'download' ? apiClient.download('/fixture-export/')
      : mode === 'upload-json' ? apiClient.uploadFile('/fixture-upload/', new FormData())
      : apiClient.uploadFormData('/fixture-multipart/', new FormData());
    await started;
    const lease = beginAuthPublication()!;
    try {
      finish();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
    } finally { lease.finish(true); }
  });
});


test('5357 ordinary privacy, saved point, planned trip GETs and mutations never dispatch during owner publication', async () => {
  resetAuthTransitionForTests(); jest.clearAllMocks();
  const publication=beginAuthPublication()!;
  try {
    for (const [endpoint,method] of [['/user/privacy-settings/','GET'],['/user-points/pins/','GET'],['/trips/planned/mine/','GET'],['/user-points/','POST']]) {
      await expect(apiClient.request(endpoint,{method})).rejects.toMatchObject({name:'AbortError'});
    }
    expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    expect(mockedReadSecureItem).not.toHaveBeenCalled();
    expect(mockedFetchStatusWithTimeout).not.toHaveBeenCalled();
  } finally { publication.finish(false); resetAuthTransitionForTests(); }


});
