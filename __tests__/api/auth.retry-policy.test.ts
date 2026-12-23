import { loginApi, logoutApi } from '@/api/auth';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';

jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: jest.fn() }));
const transport = jest.mocked(fetchWithTimeout);
const response = (status: number, body: unknown): Response => ({
  status, ok: status >= 200 && status < 300,
  text: async () => JSON.stringify(body), json: async () => body,
} as Response);
const session = { id: 7, name: 'Fixture', token: 'fake-access', refresh: 'fake-refresh' };

beforeEach(() => { jest.useFakeTimers(); transport.mockReset(); });
afterEach(() => { jest.useRealTimers(); });

it.each([502, 503])('login HTTP %i retains exactly one retry, then returns its session', async (status) => {
  transport.mockResolvedValueOnce(response(status, { detail: 'Przekroczono limit czasu' }))
    .mockResolvedValueOnce(response(200, session));
  const attempt = loginApi(' fixture@example.test ', 'password');
  await jest.advanceTimersByTimeAsync(499);
  expect(transport).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(1);
  await expect(attempt).resolves.toMatchObject({ ok: true, user: { id: 7 } });
  expect(transport).toHaveBeenCalledTimes(2);
  expect(transport).toHaveBeenLastCalledWith(expect.stringContaining('/user/login/'), expect.objectContaining({
    method: 'POST', body: JSON.stringify({ email: 'fixture@example.test', password: 'password' }),
  }), expect.any(Number), { retry: false, authPurpose: 'issuance' });
});

it.each([400, 401, 403, 408, 429, 500, 504])('login HTTP %i settles after one call despite misleading body text', async (status) => {
  transport.mockResolvedValue(response(status, { detail: 'Network request failed; retry503' }));
  const attempt = loginApi('fixture@example.test', 'password');
  await jest.runAllTimersAsync();
  await expect(attempt).resolves.toMatchObject({ ok: false });
  expect(transport).toHaveBeenCalledTimes(1);
});

it('an unstructured status-bearing Error cannot cause a retry', async () => {
  transport.mockRejectedValue(new Error('Login failed: 503'));
  const attempt = loginApi('fixture@example.test', 'password');
  await jest.runAllTimersAsync();
  await expect(attempt).resolves.toMatchObject({ ok: false });
  expect(transport).toHaveBeenCalledTimes(1);
});

it('reports a rejected logout request to the session store', async () => {
  transport.mockResolvedValue(response(503, {}));

  await expect(logoutApi()).rejects.toThrow('HTTP 503');
  expect(transport).toHaveBeenCalledWith(
    expect.stringContaining('/user/logout/'),
    expect.objectContaining({ method: 'POST' }),
    expect.any(Number),
    { retry: false, authPurpose: 'logout-cleanup' },
  );
});

// #4237: бэкенд #4232 теперь завершает и Django-сессию (SessionAuthentication
// с CSRF-проверкой). Web-выход обязан идти с cookie и `X-CSRFToken`, без
// заголовка `Authorization`, — иначе сессия на сервере не закрывается (403).
describe('web logout under the server session contract', () => {
  const { Platform } = jest.requireActual('react-native') as typeof import('react-native');
  const originalOS = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    document.cookie = 'csrftoken=web-csrf-4237; path=/';
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
    document.cookie = 'csrftoken=; Max-Age=0; path=/';
  });

  it('posts with the cookie session and the CSRF header, without a bearer token', async () => {
    transport.mockResolvedValue(response(200, {}));

    await expect(logoutApi()).resolves.toBeUndefined();

    expect(transport).toHaveBeenCalledTimes(1);
    const [url, init] = transport.mock.calls[0];
    expect(url).toEqual(expect.stringContaining('/user/logout/'));
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(init?.headers).toMatchObject({ 'X-CSRFToken': 'web-csrf-4237' });
    expect(init?.headers).not.toHaveProperty('Authorization');
  });

  it('a CSRF rejection is reported, not swallowed as a successful sign-out', async () => {
    transport.mockResolvedValue(response(403, { detail: 'CSRF Failed: CSRF token missing.' }));

    await expect(logoutApi()).rejects.toThrow('HTTP 403');
  });
});
