import { apiClient, ApiError, setAuthSessionProbe, __setBackendRefreshEndpointForTests } from '@/api/client';
import {
  persistSessionTokens,
  __resetSessionTokenWritesForTests,
} from '@/utils/authTokenStore';
import { fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getSecureItem, readSecureItem, setSecureItem, removeSecureItems } from '@/utils/secureStorage';
import { devError, devWarn } from '@/utils/logger';
import { Platform } from 'react-native';
import { beginAuthPublication, isAuthTransitionBlocked } from '@/utils/authTransition';

jest.mock('expo-secure-store', () => require('../helpers/loginVault'));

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

// эмулируем navigator для web-веток
Object.defineProperty(global, 'navigator', {
  value: { onLine: true },
  writable: true,
});

describe('src/api/client.ts apiClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Reset queued one-shot results as well as call history. Web cookie-auth
    // deliberately skips secureStorage reads, so an unused queue entry must
    // not leak into the following native test.
    mockedFetchWithTimeout.mockReset();
    mockedFetchStatusWithTimeout.mockReset();
    // Preserve historical request queues/order; status-only probe contract is explicit.
    // Real body/deadline consumption is covered by actual helper tests and integration below.
    mockedFetchStatusWithTimeout.mockImplementation(async (...args) => {
      const response = await mockedFetchWithTimeout(...args);
      return { status: response.status, ok: response.ok };
    });
    mockedGetSecureItem.mockReset();
    mockedReadSecureItem.mockReset();
    // Клиент читает токен через `readSecureItem` (#1921: ему нужно отличать
    // «токена нет» от «Keychain не ответил»). Очередь значений в тестах
    // по-прежнему живёт на `getSecureItem` — делегируем, чтобы кейсы читались
    // как раньше, а отказ хранилища задавался явно.
    mockedReadSecureItem.mockImplementation(async (key: string) => ({
      value: await mockedGetSecureItem(key),
      unavailable: false,
    }));
    mockedRemoveSecureItems.mockReset();
    Platform.OS = 'ios' as typeof Platform.OS;
    (navigator as any).onLine = true;
    mockedRemoveSecureItems.mockResolvedValue(undefined);
  });

  afterEach(() => {
    // Ветка ротации включается только внутри своих кейсов, а очередь записи в
    // authTokenStore — общий модульный синглтон (#1551).
    __setBackendRefreshEndpointForTests(false);
    __resetSessionTokenWritesForTests();
  });

  afterAll(() => {
    Platform.OS = originalPlatformOS;
  });

  it('на native делает GET запрос c токеном', async () => {
    mockedGetSecureItem.mockResolvedValueOnce('token');
    mockedFetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as any);

    const result = await apiClient.get('/test');

    expect(result).toEqual({ ok: true });
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
    const [url, options] = mockedFetchWithTimeout.mock.calls[0];
    expect(String(url)).toContain('/test');
    expect((options as any).headers.Authorization).toBe('Token token');
  });

  it('sends quest capability for guest check-answer and authenticated addressed bundle only', async () => {
    mockedGetSecureItem.mockResolvedValue('token')
    mockedFetchWithTimeout.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) } as any)
    await apiClient.get('/quests/by-quest-id/dragon/?lang=pl')
    await apiClient.request('/quest-steps/42/check-answer/', { method: 'POST', skipAuth: true })
    await apiClient.get('/quests/')
    expect((mockedFetchWithTimeout.mock.calls[0][1] as any).headers['X-MeTravel-Quest-Protocol']).toBe('2')
    expect((mockedFetchWithTimeout.mock.calls[1][1] as any).headers['X-MeTravel-Quest-Protocol']).toBe('2')
    expect((mockedFetchWithTimeout.mock.calls[1][1] as any).headers.Authorization).toBeUndefined()
    expect((mockedFetchWithTimeout.mock.calls[2][1] as any).headers['X-MeTravel-Quest-Protocol']).toBeUndefined()
  })

  it('на web не блокирует запрос заранее, если navigator.onLine=false', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    (navigator as any).onLine = false;
    mockedGetSecureItem.mockResolvedValueOnce(null);
    mockedFetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as any);

    await expect(apiClient.get('/offline')).resolves.toEqual({ ok: true });
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
  });

  it('переводит сетевую ошибку в ApiError с offline=true без error-level LogBox', async () => {
    mockedGetSecureItem.mockResolvedValueOnce('token');
    mockedFetchWithTimeout.mockRejectedValueOnce(new Error('network failed'));

    await expect(apiClient.get('/network'))
      .rejects.toBeInstanceOf(ApiError);

    expect(devWarn).toHaveBeenCalledWith('API request offline:', expect.any(Error));
    expect(devError).not.toHaveBeenCalled();
  });

  it('показывает HTTP-код, когда сервер не прислал текст статуса и тело ошибки', async () => {
    mockedGetSecureItem.mockResolvedValueOnce(null);
    mockedFetchWithTimeout.mockResolvedValueOnce({
      ok: false,
      status: 502,
      statusText: '',
      text: async () => '',
    } as any);

    await expect(apiClient.get('/empty-status-text')).rejects.toEqual(
      expect.objectContaining({
        status: 502,
        message: 'Ошибка запроса: HTTP 502',
      }),
    );
  });

  it('пробрасывает AbortError без devError логирования', async () => {
    mockedGetSecureItem.mockResolvedValueOnce('token');
    const abortError = new DOMException('signal is aborted without reason', 'AbortError');
    mockedFetchWithTimeout.mockRejectedValueOnce(abortError);

    await expect(apiClient.get('/aborted')).rejects.toBe(abortError);

    expect(devError).not.toHaveBeenCalled();
  });

  it('пробрасывает отменённый fetch ("canceled") без devError и без offline-маппинга', async () => {
    mockedGetSecureItem.mockResolvedValueOnce('token');
    const canceledError = new Error('fetch failed: Fetch request has been canceled');
    mockedFetchWithTimeout.mockRejectedValueOnce(canceledError);

    // Отменённый запрос пробрасывается как есть — НЕ превращается в ApiError offline.
    await expect(apiClient.get('/canceled')).rejects.toBe(canceledError);

    expect(devError).not.toHaveBeenCalled();
  });

  it('не логирует пустой reject value', async () => {
    mockedGetSecureItem.mockResolvedValueOnce('token');
    mockedFetchWithTimeout.mockRejectedValueOnce(undefined);

    await expect(apiClient.get('/empty-error')).rejects.toBeUndefined();

    expect(devError).not.toHaveBeenCalled();
  });

  it('на native 401 НЕ дёргает /user/refresh/ (refresh за флагом) — сразу проба + fallback', async () => {
    // Бэк не поднял /user/refresh/, поэтому refresh на native пропускается
    // (BACKEND_HAS_REFRESH_ENDPOINT=false). Один 401 → проба + unauth-fallback,
    // без заведомо лишнего roundtrip на refresh-эндпоинт. (#810, FE-ARCH P3)
    mockedGetSecureItem
      .mockResolvedValueOnce('oldToken') // чтение access-токена в request()
      .mockResolvedValueOnce('oldToken'); // повторное чтение в isTokenRejectedByServer

    mockedFetchWithTimeout
      .mockResolvedValueOnce({ // основной запрос → 401
        ok: false,
        status: 401,
        text: async () => 'unauthorized',
      } as any)
      .mockResolvedValueOnce({ // контрольная проба /user/me/verifications/ → токен жив
        ok: true,
        status: 200,
      } as any)
      .mockResolvedValueOnce({ // fallback без авторизации
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      } as any);

    const result = await apiClient.get('/needs-refresh');

    expect(result).toEqual({ ok: true });
    // refresh пропущен: /user/refresh/ не запрашивался, новый токен не сохранялся
    const fetchedUrls = mockedFetchWithTimeout.mock.calls.map((call) => String(call[0]));
    expect(fetchedUrls.some((url) => url.includes('/user/refresh/'))).toBe(false);
    expect(setSecureItem).not.toHaveBeenCalledWith('userToken', 'newToken');
    expect(fetchedUrls[1]).toContain('/user/me/verifications/');
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(3);
  });

  it('keeps the protocol on anonymous fallback and does not send it to the session probe', async () => {
    mockedGetSecureItem.mockResolvedValue('token')
    mockedFetchWithTimeout
      .mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'unauthorized' } as any)
      .mockResolvedValueOnce({ ok: true, status: 200 } as any)
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) } as any)
    await apiClient.get('/quests/42/')
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(3)
    expect((mockedFetchWithTimeout.mock.calls[0][1] as any).headers['X-MeTravel-Quest-Protocol']).toBe('2')
    expect((mockedFetchWithTimeout.mock.calls[1][1] as any).headers['X-MeTravel-Quest-Protocol']).toBeUndefined()
    expect((mockedFetchWithTimeout.mock.calls[2][1] as any).headers['X-MeTravel-Quest-Protocol']).toBe('2')
  })

  it('uploadFile повторяет запрос при 401 и кидает ApiError при неуспехе', async () => {
    mockedGetSecureItem.mockResolvedValueOnce('token');

    mockedFetchWithTimeout
      .mockResolvedValueOnce({ // первый upload → 401
        ok: false,
        status: 401,
      } as any)
      .mockResolvedValueOnce({ // повторный upload после refresh
        ok: false,
        status: 500,
        statusText: 'Server error',
      } as any);

    const fd = new FormData();

    await expect(apiClient.uploadFile('/upload', fd))
      .rejects.toBeInstanceOf(ApiError);
  });

  it('scoped multipart refuses before credential I/O, and stale native token completion cannot dispatch', async () => {
    const retired = () => { throw Object.assign(new Error('retired'), { name: 'AbortError' }) }
    await expect(apiClient.uploadFormDataWithProgress('/upload', new FormData(), undefined, 'POST', 1000, {
      retryTransient: false, assertCurrent: retired,
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(mockedGetSecureItem).not.toHaveBeenCalled()
    let resolve!: (value: string) => void
    mockedGetSecureItem.mockImplementationOnce(() => new Promise(r => { resolve = r }))
    const onDispatch = jest.fn()
    const pending = apiClient.uploadFormDataWithProgress('/upload', new FormData(), undefined, 'POST', 1000, {
      retryAuth: false, retryTransient: false, beforeDispatch: onDispatch,
    })
    const publication = beginAuthPublication()!
    try {
      resolve('old-token')
      await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
      expect(onDispatch).not.toHaveBeenCalled()
      expect(mockedFetchWithTimeout).not.toHaveBeenCalled()
    } finally { publication.finish(true) }
  })

  it('scoped cookie multipart refuses an unpaired endpoint or missing expectation before any network', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    await expect(apiClient.uploadFormData('/upload', new FormData(), 'POST', 1000, { retryAuth: false }))
      .rejects.toMatchObject({ name: 'AbortError' })
    await expect(apiClient.uploadFormData('/user-points/import-owner-v1/execute', new FormData(), 'POST', 1000, {
      retryAuth: false, expectedOwner: '7',
    })).rejects.toMatchObject({ name: 'AbortError' })
    await expect(apiClient.uploadFormData('/user-points/import-owner-v1/execute/?dry_run=true', new FormData(), 'POST', 1000, {
      retryAuth: false, expectedOwner: '7',
    })).rejects.toMatchObject({ name: 'AbortError' })
    await expect(apiClient.uploadFormData('/user-points/import-owner-v1/execute/', new FormData(), 'POST', 1000, {
      retryAuth: false,
    })).rejects.toMatchObject({ name: 'AbortError' })
    await expect(apiClient.uploadFormData('/user-points/import-owner-v1/execute/', new FormData(), 'PUT', 1000, {
      retryAuth: false, expectedOwner: '7',
    })).rejects.toMatchObject({ name: 'AbortError' })
    // Legacy optional-owner URL remains unpaired: a new preview must never
    // authorize a later legacy write on a mixed-version/rolled-back server.
    await expect(apiClient.uploadFormData('/user-points/import/', new FormData(), 'POST', 1000, {
      retryAuth: false, expectedOwner: '7',
    })).rejects.toMatchObject({ name: 'AbortError' })
    await expect(apiClient.uploadFormData('/user-points/import-owner-v1/', new FormData(), 'POST', 1000, {
      retryAuth: false, expectedOwner: '7',
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(mockedFetchWithTimeout).not.toHaveBeenCalled()
    expect(mockedGetSecureItem).not.toHaveBeenCalled()
  })

  it.each([
    ['/upload', 401], ['/upload', 503],
    ['/user-points/import-owner-v1/execute/', 401], ['/user-points/import-owner-v1/execute/', 409], ['/user-points/import-owner-v1/execute/', 503],
  ] as const)('scoped expected-owner cookie upload %s sends once and never refreshes/replays HTTP %i', async (endpoint, status) => {
    Platform.OS = 'web' as typeof Platform.OS;
    const Original = global.XMLHttpRequest;
    const sent: { headers: Record<string, string>; withCredentials: boolean }[] = [];
    const onDispatch = jest.fn();
    class ScopedXhr {
      headers: Record<string, string> = {}; withCredentials = false; upload: { onprogress?: () => void; onload?: () => void } = {};
      status = status; statusText = 'synthetic'; responseText = '{}'; onload?: () => void; onabort?: () => void;
      open() {} setRequestHeader(k: string, v: string) { this.headers[k] = v }
      send() { sent.push({ headers: this.headers, withCredentials: this.withCredentials }); this.onload?.() }
      abort() { this.onabort?.() }
    }
    (global as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = ScopedXhr;
    try {
      __setBackendRefreshEndpointForTests(true);
      await expect(apiClient.uploadFormData(endpoint, new FormData(), 'POST', 1000, {
        retryAuth: true, retryTransient: true, expectedOwner: '7', beforeDispatch: onDispatch,
      })).rejects.toMatchObject({ status });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ headers: { 'X-MeTravel-Expected-Owner': '7' }, withCredentials: true });
      expect(onDispatch).toHaveBeenCalledTimes(1);
      expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    } finally { global.XMLHttpRequest = Original; }
  })

  it('paired native import sends the captured owner and token once without cookies', async () => {
    Platform.OS = 'ios' as typeof Platform.OS;
    mockedGetSecureItem.mockResolvedValueOnce('token');
    const Original = global.XMLHttpRequest;
    const sent: { headers: Record<string, string>; withCredentials: boolean }[] = [];
    class NativeImportXhr {
      headers: Record<string, string> = {}; withCredentials = true; upload: { onprogress?: () => void; onload?: () => void } = {};
      status = 503; statusText = 'synthetic'; responseText = '{}'; onload?: () => void; onabort?: () => void;
      open() {} setRequestHeader(k: string, v: string) { this.headers[k] = v }
      send() { sent.push({ headers: this.headers, withCredentials: this.withCredentials }); this.onload?.() }
      abort() { this.onabort?.() }
    }
    (global as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = NativeImportXhr;
    try {
      await expect(apiClient.uploadFormData('/user-points/import-owner-v1/execute/', new FormData(), 'POST', 1000, {
        expectedOwner: '7', assertCurrent: () => undefined, retryTransient: false, retryAuth: false,
      })).rejects.toMatchObject({ status: 503 });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ headers: { Authorization: 'Token token', 'X-MeTravel-Expected-Owner': '7' }, withCredentials: false });
      expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
    } finally { global.XMLHttpRequest = Original; }
  })

  it('uploadFormData повторяет transient 502 и завершает upload после второго ответа', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    mockedGetSecureItem.mockResolvedValueOnce('token');

    mockedFetchWithTimeout
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ url: '/media/retried.jpg' }),
      } as any);

    const fd = new FormData();
    const result = await apiClient.uploadFormData<{ url: string }>('/upload', fd);

    expect(result).toEqual({ url: '/media/retried.jpg' });
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  it('uploadFile повторяет transient 502 и выбрасывает ApiError, если retry тоже падает', async () => {
    mockedGetSecureItem.mockResolvedValueOnce('token');

    mockedFetchWithTimeout
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
      } as any)
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
      } as any);

    const fd = new FormData();

    await expect(apiClient.uploadFile('/upload', fd)).rejects.toEqual(
      expect.objectContaining({
        status: 502,
      }),
    );
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
  });

  // #1921: на iPhone запись без токена уходила анонимно, бэкенд разбирал её как
  // cookie-сессию и отвечал `403 CSRF Failed: Referer checking failed`.
  // Приложение считало себя залогиненным, а отзыв и телеметрия пропадали молча.
  describe('native: запись без токена (#1921)', () => {
    afterEach(() => {
      setAuthSessionProbe(null);
    });

    it('не отправляет POST анонимно, стирает сессию и сообщает, что нужно войти', async () => {
      setAuthSessionProbe(() => true);
      mockedGetSecureItem.mockResolvedValue(null);

      await expect(apiClient.post('/quest-reviews/', { rating: 5 })).rejects.toMatchObject({
        status: 401,
      });

      expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
      expect(mockedRemoveSecureItems).toHaveBeenCalled();
    });

    it('сбой хранилища не стирает сессию, но и не превращает запись в анонимную', async () => {
      setAuthSessionProbe(() => true);
      mockedReadSecureItem.mockResolvedValue({ value: null, unavailable: true });

      await expect(apiClient.post('/quest-reviews/', { rating: 5 })).rejects.toMatchObject({
        status: 401,
      });

      expect(mockedFetchWithTimeout).not.toHaveBeenCalled();
      // Keychain мог сглючить транзиентно — живую сессию по такому сбою не трут (#810).
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
    });

    it('чтение без токена по-прежнему уходит на сервер', async () => {
      mockedGetSecureItem.mockResolvedValue(null);
      mockedFetchWithTimeout.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      } as any);

      await expect(apiClient.get('/quests/')).resolves.toEqual({ ok: true });
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
    });

    // Гостя гард не касается: телеметрия ответов и карточка результата квеста
    // принимаются с `AllowAny`, а очередь телеметрии считает 401 безнадёжным и
    // удалила бы события насовсем.
    it('гостевая запись по-прежнему уходит анонимно', async () => {
      setAuthSessionProbe(() => false);
      mockedGetSecureItem.mockResolvedValue(null);
      mockedFetchWithTimeout.mockResolvedValueOnce({
        ok: true,
        status: 202,
        json: async () => ({ accepted: 1 }),
      } as any);

      await expect(apiClient.post('/quest-answer-attempts/bulk/', { attempts: [] })).resolves.toEqual({
        accepted: 1,
      });

      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(1);
      const [, options] = mockedFetchWithTimeout.mock.calls[0];
      expect((options as any).headers.Authorization).toBeUndefined();
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
    });

    it('не прикладывает cookie: единственная авторизация native — заголовок', async () => {
      mockedGetSecureItem.mockResolvedValue('token');
      mockedFetchWithTimeout.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      } as any);

      await apiClient.post('/quest-reviews/', { rating: 5 });

      const [, options] = mockedFetchWithTimeout.mock.calls[0];
      expect((options as any).credentials).toBe('omit');
      expect((options as any).headers.Authorization).toBe('Token token');
    });
  });

  it('skipAuth: не читает и не отправляет токен', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    mockedFetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as any);

    const result = await apiClient.get('/public', undefined, { skipAuth: true });

    expect(result).toEqual({ ok: true });
    expect(mockedGetSecureItem).not.toHaveBeenCalled();
    const [, options] = mockedFetchWithTimeout.mock.calls[0];
    expect((options as any).headers.Authorization).toBeUndefined();
    expect((options as any).credentials).toBe('omit');
  });

  it('web использует HttpOnly-cookie credentials без чтения JS-токена', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    mockedFetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true }),
    } as any);

    await expect(apiClient.get('/cookie-auth')).resolves.toEqual({ ok: true });

    expect(mockedGetSecureItem).not.toHaveBeenCalled();
    const [, options] = mockedFetchWithTimeout.mock.calls[0];
    expect((options as any).credentials).toBe('include');
    expect((options as any).headers.Authorization).toBeUndefined();
  });

  it('web: endpoint-specific 401 не инвалидирует живую cookie-сессию', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    mockedFetchWithTimeout
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'endpoint-specific unauthorized',
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as any);

    await expect(apiClient.get('/endpoint-specific-401')).rejects.toEqual(
      expect.objectContaining({ status: 401 }),
    );

    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
    const [probeUrl, probeOptions] = mockedFetchWithTimeout.mock.calls[1];
    expect(String(probeUrl)).toContain('/user/me/verifications/');
    expect(mockedFetchStatusWithTimeout).toHaveBeenCalledWith(probeUrl, probeOptions, expect.any(Number));
    expect((probeOptions as any).credentials).toBe('include');
    expect((probeOptions as any).headers.Authorization).toBeUndefined();
  });

  it.each([503, 'body-timeout'])('web: inconclusive status/body probe%s never clears cookie-session tokens', async mode => {
    Platform.OS = 'web' as typeof Platform.OS;
    mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'fixture endpoint rejection' } as Response);
    if (mode === 503) mockedFetchStatusWithTimeout.mockResolvedValueOnce({ status: 503, ok: false });
    else { const timeout = new Error('fixture body timeout'); timeout.name = 'TimeoutError'; mockedFetchStatusWithTimeout.mockRejectedValueOnce(timeout); }
    await expect(apiClient.get('/fixture-rejected')).rejects.toEqual(expect.objectContaining({ status: 401 }));
    expect(mockedFetchStatusWithTimeout).toHaveBeenCalledTimes(1);
    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
  });

  it('actual status helper waits for deferred verification body before returning endpoint-specific401', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    const realFetch = global.fetch;
    let releaseBody: () => void;
    let bodyStarted: () => void;
    const started = new Promise<void>(resolve => { bodyStarted = resolve; });
    global.fetch = jest.fn(async () => ({ status: 200, ok: true, arrayBuffer: () => new Promise<ArrayBuffer>(resolve => {
      releaseBody = () => resolve(new ArrayBuffer(0)); bodyStarted();
    }) } as Response)) as typeof fetch;
    mockedFetchStatusWithTimeout.mockImplementation(jest.requireActual('@/utils/fetchWithTimeout').fetchStatusWithTimeout);
    mockedFetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'fixture endpoint rejection' } as Response);
    let completed = false;
    const result = apiClient.get('/fixture-rejected').catch(error => { completed = true; return error; });
    try {
      await started; expect(completed).toBe(false); expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
      releaseBody!(); await expect(result).resolves.toEqual(expect.objectContaining({ status: 401 }));
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
      expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/user/me/verifications/'), expect.objectContaining({ method: 'GET', credentials: 'include' }));
    } finally { releaseBody!(); await result; global.fetch = realFetch; }
  });

  it('web: инвалидирует cookie-сессию только когда контрольная проба тоже вернула 401', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    mockedFetchWithTimeout
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'unauthorized',
      } as any)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
      } as any);

    await expect(apiClient.get('/expired-cookie-session')).rejects.toEqual(
      expect.objectContaining({ status: 401 }),
    );

    expect(mockedRemoveSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
  });

  it('web download: единичный 401 не инвалидирует живую cookie-сессию', async () => {
    Platform.OS = 'web' as typeof Platform.OS;
    mockedFetchWithTimeout
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'download unauthorized',
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
      } as any);

    await expect(apiClient.download('/protected-export')).rejects.toEqual(
      expect.objectContaining({ status: 401 }),
    );

    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
    expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);
    expect(String(mockedFetchWithTimeout.mock.calls[1][0])).toContain(
      '/user/me/verifications/',
    );
  });

  // #810: спонтанный логаут — единичный 401 не должен необратимо стирать токены.
  it('401 с токеном: при живом токене (проба 200) токены НЕ стираются, ответ берётся из fallback', async () => {
    mockedGetSecureItem
      .mockResolvedValueOnce('token') // чтение access-токена в request()
      .mockResolvedValueOnce(null); // refresh-токена нет (бэк его не выдаёт)

    mockedFetchWithTimeout
      .mockResolvedValueOnce({ // основной запрос → транзиентный 401
        ok: false,
        status: 401,
        text: async () => 'unauthorized',
      } as any)
      .mockResolvedValueOnce({ // контрольная проба /user/me/verifications/ → токен жив
        ok: true,
        status: 200,
      } as any)
      .mockResolvedValueOnce({ // fallback без авторизации
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      } as any);

    const result = await apiClient.get('/flaky-401');

    expect(result).toEqual({ ok: true });
    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
    const probeUrl = String(mockedFetchWithTimeout.mock.calls[1][0]);
    expect(probeUrl).toContain('/user/me/verifications/');
  });

  it('401 с токеном: токены стираются только когда проба подтвердила 401', async () => {
    mockedGetSecureItem
      .mockResolvedValueOnce('deadToken')
      .mockResolvedValueOnce(null);

    mockedFetchWithTimeout
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => 'unauthorized',
      } as any)
      .mockResolvedValueOnce({ // проба тоже 401 → токен реально отвергнут сервером
        ok: false,
        status: 401,
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      } as any);

    await apiClient.get('/dead-token');

    expect(mockedRemoveSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
  });

  it('401 без токена: если повторное чтение secure-store вернуло токен (глюк чтения), токены НЕ стираются', async () => {
    mockedGetSecureItem
      .mockResolvedValueOnce(null) // транзиентный сбой чтения перед запросом
      .mockResolvedValueOnce('aliveToken'); // перечитка в 401-ветке — токен на месте

    mockedFetchWithTimeout.mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => 'unauthorized',
    } as any);

    await expect(apiClient.get('/read-glitch')).rejects.toEqual(
      expect.objectContaining({ status: 401 }),
    );
    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
  });

  it('skipAuth: при 401 не очищает сохранённый токен', async () => {
    mockedFetchWithTimeout.mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => 'Unauthorized',
    } as any);

    await expect(apiClient.get('/public', undefined, { skipAuth: true })).rejects.toEqual(
      expect.objectContaining({ status: 401 }),
    );
    expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
  });
  describe('ротация, проигравшая гонку новой сессии (#1551)', () => {
    /** Фейковый secure-store: ключ → значение, чтобы видеть, чья пара осталась на диске. */
    const installDisk = (initial: Record<string, string>) => {
      const disk = new Map<string, string>(Object.entries(initial));
      mockedGetSecureItem.mockImplementation(async (key: string) => disk.get(key) ?? null);
      (setSecureItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
        disk.set(key, value);
      });
      mockedRemoveSecureItems.mockImplementation(async (keys: string[]) => {
        keys.forEach((key) => disk.delete(key));
      });
      return disk;
    };

    afterEach(() => {
      // beforeEach сбрасывает только get/remove; без этого дисковая реализация
      // setSecureItem утекла бы в кейсы, добавленные после этих.
      (setSecureItem as jest.Mock).mockReset();
    });

    it('preserves the quest upgrade response after token rotation instead of falling back', async () => {
      __setBackendRefreshEndpointForTests(true)
      const disk = installDisk({ userToken: 'oldToken', refreshToken: 'old-refresh' })
      mockedFetchWithTimeout
        .mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'unauthorized' } as any)
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ access: 'rotated-access', refresh: 'rotated-refresh' }) } as any)
        .mockResolvedValueOnce({ ok: false, status: 426, text: async () => JSON.stringify({ code: 'quest_client_upgrade_required', minimum_protocol: 2 }) } as any)
      await expect(apiClient.get('/quests/42/')).rejects.toMatchObject({ status: 426, data: { code: 'quest_client_upgrade_required' } })
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(3)
      expect((mockedFetchWithTimeout.mock.calls[2][1] as any).headers['X-MeTravel-Quest-Protocol']).toBe('2')
      expect(disk.get('userToken')).toBe('rotated-access')
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled()
    })

    it.each([403, 404, 410, 426, 429])('keeps post-rotation authoritative quest %s without old-token probe or anonymous retry', async status => {
      __setBackendRefreshEndpointForTests(true)
      const disk = installDisk({ userToken: 'oldToken', refreshToken: 'old-refresh' })
      mockedFetchWithTimeout
        .mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'unauthorized' } as any)
        .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ access: 'rotated-access', refresh: 'rotated-refresh' }) } as any)
        .mockResolvedValueOnce({ ok: false, status, text: async () => JSON.stringify({ code: 'ordinary_denial' }) } as any)
      await expect(apiClient.get('/quests/42/')).rejects.toMatchObject({ status, data: { code: 'ordinary_denial' } })
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(3)
      expect(mockedFetchStatusWithTimeout).not.toHaveBeenCalled()
      expect(disk.get('userToken')).toBe('rotated-access')
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled()
    })

    it('не стирает креды победившей сессии и не идёт пробой со старым токеном', async () => {
      __setBackendRefreshEndpointForTests(true);
      const disk = installDisk({ userToken: 'oldToken', refreshToken: 'old-refresh' });

      mockedFetchWithTimeout
        .mockResolvedValueOnce({ // основной запрос → 401
          ok: false,
          status: 401,
          text: async () => 'unauthorized',
        } as any)
        .mockResolvedValueOnce({ // /user/refresh/ ответил, но пока он шёл — диск занял другой вход
          ok: true,
          status: 200,
          json: async () => {
            // Out-of-band pair without a published owner remains fail-closed.
            await expect(persistSessionTokens('winner-access', 'winner-refresh')).resolves.toBe('written');
            return { access: 'rotated-access', refresh: 'rotated-refresh' };
          },
        } as any);

      await expect(apiClient.get('/superseded-rotation')).rejects.toMatchObject({ name: 'AbortError', authTransitionCanceled: true });
      expect(isAuthTransitionBlocked()).toBe(true);
      // Even a new request is not admitted while the out-of-band pair has no verified owner.
      await expect(apiClient.get('/unproven-winner')).rejects.toMatchObject({ name: 'AbortError', authTransitionCanceled: true });
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(2);

      const fetchedUrls = mockedFetchWithTimeout.mock.calls.map((call) => String(call[0]));
      expect(fetchedUrls[0]).toContain('/superseded-rotation');
      expect(fetchedUrls[1]).toContain('/user/refresh/');
      expect(mockedFetchWithTimeout.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Token oldToken' });
      expect(JSON.parse(String(mockedFetchWithTimeout.mock.calls[1][1]?.body))).toEqual({ refresh: 'old-refresh' });
      // Ни контрольной пробы старым токеном, ни очистки: пара на диске — чужой,
      // победившей сессии, и к отказу нашей ротации отношения не имеет.
      expect(fetchedUrls.some((url) => url.includes('/user/me/verifications/'))).toBe(false);
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
      expect(disk.get('userToken')).toBe('winner-access');
      expect(disk.get('refreshToken')).toBe('winner-refresh');
      // Ротация проигравшей сессии на диск не легла.
      expect(disk.get('userToken')).not.toBe('rotated-access');
    });

    it('параллельный 401 ждёт чужую ротацию и тоже не трогает пару победителя', async () => {
      // Второй запрос не запускает ротацию сам: он ждёт общий refreshTokenPromise
      // и получает ЧУЖОЙ reject. Без маркера этот reject глотался, ожидающий
      // ротировал бы уже refresh ПОБЕДИТЕЛЯ, а по отказу той ротации уходил в
      // пробу старым токеном и стирал креды победившей сессии (#1551).
      __setBackendRefreshEndpointForTests(true);
      const disk = installDisk({ userToken: 'oldToken', refreshToken: 'old-refresh' });

      let refreshCalls = 0;
      let probeCalls = 0;
      let initialCalls = 0;
      let releaseInitial!: () => void;
      const bothOldRequestsDispatched = new Promise<void>(resolve => { releaseInitial = resolve; });
      mockedFetchWithTimeout.mockImplementation((async (url: unknown, init: any) => {
        const target = String(url);
        if (target.includes('/user/refresh/')) {
          refreshCalls += 1;
          // Повторная ротация пошла бы уже refresh-токеном победителя; сервер её
          // не принял — именно этот отказ раньше приводил к очистке.
          if (refreshCalls > 1) return { ok: false, status: 500 };
          return {
            ok: true,
            status: 200,
            json: async () => {
              await bothOldRequestsDispatched;
              // Model a completed, independently verified winning issuance while
              // both old requests are alive, not just an uncertain raw pair.
              const winner = beginAuthPublication();
              if (!winner) throw new Error('fixture winning publication unavailable');
              await expect(persistSessionTokens('winner-access', 'winner-refresh', { isCurrent: winner.isCurrent })).resolves.toBe('written');
              winner.finish(true);
              expect(isAuthTransitionBlocked()).toBe(false);
              return { access: 'rotated-access', refresh: 'rotated-refresh' };
            },
          };
        }
        if (target.includes('/user/me/verifications/')) {
          probeCalls += 1;
          return { ok: false, status: 401 };
        }
        if (target.includes('/superseded-a') || target.includes('/superseded-b')) {
          initialCalls += 1;
          if (initialCalls === 2) releaseInitial();
        }
        if (target.includes('/new-verified-winner')) {
          expect(init?.headers?.Authorization).toBe('Token winner-access');
          return { ok: true, status: 200, json: async () => ({ ok: true }) };
        }
        return init?.headers?.Authorization
          ? { ok: false, status: 401, text: async () => 'unauthorized' }
          : { ok: true, status: 200, json: async () => ({ ok: true }) };
      }) as any);

      const results = await Promise.allSettled([apiClient.get('/superseded-a'), apiClient.get('/superseded-b')]);
      expect(results).toEqual([
        { status: 'rejected', reason: expect.objectContaining({ name: 'AbortError', authTransitionCanceled: true }) },
        { status: 'rejected', reason: expect.objectContaining({ name: 'AbortError', authTransitionCanceled: true }) },
      ]);
      expect(initialCalls).toBe(2);
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(3);
      const oldRequests = mockedFetchWithTimeout.mock.calls.filter(([url]) => /\/superseded-[ab]$/.test(String(url)));
      expect(oldRequests.map(([url]) => String(url).split('/').at(-1)).sort()).toEqual(['superseded-a', 'superseded-b']);
      expect(oldRequests.map(([, init]) => init?.headers)).toEqual([
        expect.objectContaining({ Authorization: 'Token oldToken' }),
        expect.objectContaining({ Authorization: 'Token oldToken' }),
      ]);
      const refreshRequest = mockedFetchWithTimeout.mock.calls.find(([url]) => String(url).includes('/user/refresh/'));
      expect(JSON.parse(String(refreshRequest?.[1]?.body))).toEqual({ refresh: 'old-refresh' });

      expect(refreshCalls).toBe(1);
      expect(probeCalls).toBe(0);
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
      expect(disk.get('userToken')).toBe('winner-access');
      expect(disk.get('refreshToken')).toBe('winner-refresh');
      await expect(apiClient.get('/new-verified-winner')).resolves.toEqual({ ok: true });
      expect(mockedFetchWithTimeout).toHaveBeenCalledTimes(4);
      expect(mockedRemoveSecureItems).not.toHaveBeenCalled();
    });

    it('обычный отказ refresh по-прежнему ведёт к пробе и очистке по подтверждённому 401', async () => {
      // Контроль узости фикса: пропускается ТОЛЬКО отказ по чужой сессии,
      // механизм подтверждённого 401 из #810 остаётся в силе.
      __setBackendRefreshEndpointForTests(true);
      const disk = installDisk({ userToken: 'oldToken', refreshToken: 'old-refresh' });

      mockedFetchWithTimeout
        .mockResolvedValueOnce({ // основной запрос → 401
          ok: false,
          status: 401,
          text: async () => 'unauthorized',
        } as any)
        .mockResolvedValueOnce({ // /user/refresh/ упал
          ok: false,
          status: 500,
        } as any)
        .mockResolvedValueOnce({ // контрольная проба тоже отвергла сессию
          ok: false,
          status: 401,
        } as any)
        .mockResolvedValueOnce({ // fallback без авторизации
          ok: true,
          status: 200,
          json: async () => ({ ok: true }),
        } as any);

      await expect(apiClient.get('/dead-session')).resolves.toEqual({ ok: true });

      const fetchedUrls = mockedFetchWithTimeout.mock.calls.map((call) => String(call[0]));
      expect(fetchedUrls[2]).toContain('/user/me/verifications/');
      expect(mockedRemoveSecureItems).toHaveBeenCalledWith(['userToken', 'refreshToken']);
      expect(disk.has('userToken')).toBe(false);
    });
  });
});
