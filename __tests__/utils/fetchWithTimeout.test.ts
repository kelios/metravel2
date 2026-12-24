// Регрессия: таймаут fetchWithTimeout должен помечаться name='TimeoutError' и
// распознаваться isTimeoutError, чтобы retry-предикаты (achievements, профиль
// автора, главный travel) НЕ ретраили зависший бэк и не утраивали ожидание под
// спиннером (~10с вместо ~33с). См. правку «no-retry-on-timeout».

import { fetchJsonWithTimeout, fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { isTimeoutError } from '@/api/clientErrors';

describe('caller-selected retry policy', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; });

  it('does not replay a local proxy 502 when the caller disables retries', async () => {
    const rejected = { status: 502 } as Response;
    const fetchMock = jest.fn().mockResolvedValue(rejected);
    global.fetch = fetchMock;

    await expect(fetchWithTimeout(`${window.location.origin}/api/travels/17/view/`, { method: 'POST' }, 1000, { retry: false })).resolves.toBe(rejected);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retains the existing one local proxy retry by default', async () => {
    const accepted = { status: 200 } as Response;
    const fetchMock = jest.fn().mockResolvedValueOnce({ status: 502 }).mockResolvedValueOnce(accepted);
    global.fetch = fetchMock;

    await expect(fetchWithTimeout(`${window.location.origin}/api/travels/`, { method: 'GET' }, 1000)).resolves.toBe(accepted);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('fetchWithTimeout timeout error', () => {
  const realFetch = global.fetch;

  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it('rejects with a TimeoutError (name) when the request hangs past the timeout', async () => {
    // fetch, который никогда не резолвится сам, но уважает AbortSignal.
    global.fetch = jest.fn((_url, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal) {
          signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }
      }),
    ) as unknown as typeof fetch;

    await expect(fetchWithTimeout('https://example.test/api/slow', {}, 20)).rejects.toMatchObject({
      name: 'TimeoutError',
    });
  });

  it('isTimeoutError recognises the timeout error and ignores external aborts', () => {
    const timeout = new Error('Превышено время ожидания (10000ms). Попробуйте позже.');
    timeout.name = 'TimeoutError';
    expect(isTimeoutError(timeout)).toBe(true);

    const externalAbort = new Error('Aborted');
    externalAbort.name = 'AbortError';
    expect(isTimeoutError(externalAbort)).toBe(false);

    expect(isTimeoutError(new Error('Failed to fetch'))).toBe(false);
  });
});


describe('status-only fetch body lifecycle', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; jest.restoreAllMocks(); jest.useRealTimers(); });

  function deferredResponse(status = 200) {
    let signal: AbortSignal;
    let releaseBody: () => void;
    let rejectBody: (error: Error) => void;
    let bodyStarted: () => void;
    const started = new Promise<void>(resolve => { bodyStarted = resolve; });
    const arrayBuffer = jest.fn(() => new Promise<ArrayBuffer>((resolve, reject) => {
      releaseBody = () => resolve(new ArrayBuffer(0)); rejectBody = reject;
      signal.addEventListener('abort', () => {
        const error = new Error('Aborted'); error.name = 'AbortError'; reject(error);
      }, { once: true });
      bodyStarted();
    }));
    const response = { status, ok: status >= 200 && status < 300, arrayBuffer } as unknown as Response;
    global.fetch = jest.fn(async (_url, init?: RequestInit) => {
      signal = init!.signal!;
      return response;
    }) as typeof fetch;
    return { response, arrayBuffer, started, finish: () => releaseBody(), reject: (error: Error) => rejectBody(error), signal: () => signal };
  }

  it('default Response is unread/reusable for existing JSON consumers and its deadline ends at headers', async () => {
    const clear = jest.spyOn(global, 'clearTimeout');
    const { Response: FixtureResponse } = jest.requireActual('whatwg-fetch');
    const response: Response = new FixtureResponse('{"fixture":true}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    global.fetch = jest.fn(async () => response) as typeof fetch;
    const result = await fetchWithTimeout('https://example.test/api/json', {}, 20);
    expect(result).toBe(response); expect(result.bodyUsed).toBe(false);
    expect(clear).toHaveBeenCalled();
    await expect(result.json()).resolves.toEqual({ fixture: true });
    expect(result.bodyUsed).toBe(true);
  });

  it.each([200, 401, 403, 503])('returns only HTTP%s status after the actual deferred body completes', async status => {
    jest.useFakeTimers();
    const fixture = deferredResponse(status);
    let settled = false;
    const pending = fetchStatusWithTimeout('https://example.test/api/status', {}, 20).then(value => { settled = true; return value; });
    await fixture.started;
    expect(settled).toBe(false); expect(fixture.arrayBuffer).toHaveBeenCalledTimes(1);
    expect(fixture.signal().aborted).toBe(false); expect(jest.getTimerCount()).toBe(1);
    fixture.finish();
    await expect(pending).resolves.toEqual({ status, ok: status >= 200 && status < 300 });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('one deadline starts before headers and remains active while body is unfinished', async () => {
    jest.useFakeTimers();
    const fixture = deferredResponse();
    const pending = fetchStatusWithTimeout('https://example.test/api/status', {}, 20);
    const rejection = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
    await fixture.started;
    jest.advanceTimersByTime(19); expect(fixture.signal().aborted).toBe(false);
    jest.advanceTimersByTime(1);
    await rejection; expect(fixture.signal().aborted).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not reset the deadline after slow headers arrive', async () => {
    jest.useFakeTimers();
    let headerReady: (response: Response) => void;
    let bodyStarted: () => void;
    const started = new Promise<void>(resolve => { bodyStarted = resolve; });
    global.fetch = jest.fn((_url, init?: RequestInit) => new Promise<Response>(resolve => {
      headerReady = resolve;
      const response = { status: 200, ok: true, arrayBuffer: () => new Promise<ArrayBuffer>((_resolve, reject) => {
        init!.signal!.addEventListener('abort', () => { const error = new Error('Aborted'); error.name = 'AbortError'; reject(error); }, { once: true });
        bodyStarted();
      }) } as unknown as Response;
      setTimeout(() => headerReady(response), 15);
    })) as typeof fetch;
    const pending = fetchStatusWithTimeout('https://example.test/api/status', {}, 20);
    const rejection = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
    jest.advanceTimersByTime(15); await started;
    jest.advanceTimersByTime(5); await rejection;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('external abort during body read remains AbortError and listener/timer are cleaned', async () => {
    jest.useFakeTimers();
    const fixture = deferredResponse(); const external = new AbortController();
    const remove = jest.spyOn(external.signal, 'removeEventListener');
    const pending = fetchStatusWithTimeout('https://example.test/api/status', { signal: external.signal }, 20);
    const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await fixture.started; external.abort(); await rejection;
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(jest.getTimerCount()).toBe(0);
  });

  it('already-aborted status call never fetches; body failure never reports a successful status', async () => {
    const external = new AbortController(); external.abort(); global.fetch = jest.fn();
    await expect(fetchStatusWithTimeout('https://example.test/api/status', { signal: external.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(global.fetch).not.toHaveBeenCalled();
    const fixture = deferredResponse(401);
    const pending = fetchStatusWithTimeout('https://example.test/api/status');
    const rejection = expect(pending).rejects.toThrow('fixture body failure');
    await fixture.started; fixture.reject(new Error('fixture body failure')); await rejection;
  });
});

describe('#5357 credential-bearing direct transport publication barrier', () => {
  const { beginAuthPublication, resetAuthTransitionForTests } = require('@/utils/authTransition') as typeof import('@/utils/authTransition');
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; resetAuthTransitionForTests(); });

  it('rejects ordinary cookie/private and mutation dispatch but permits explicit anonymous and identity proof', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ status: 200 });
    global.fetch = fetchMock;
    const lease = beginAuthPublication()!;
    for (const [url, method] of [['/api/user/privacy/', 'GET'], ['/api/user-points/', 'POST'], ['/api/trip-plans/', 'GET']]) {
      await expect(fetchWithTimeout(url, { method, credentials: 'include' }, 1000)).rejects.toMatchObject({ name: 'AbortError' });
    }
    await expect(fetchWithTimeout('/api/user-points/', { method: 'POST', credentials: 'omit', headers: { Authorization: 'Token fixture' } }, 1000)).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(fetchWithTimeout('/api/articles/', { credentials: 'omit' }, 1000)).resolves.toMatchObject({ status: 200 });
    await expect(fetchWithTimeout('/api/user/me/', { credentials: 'include' }, 1000, { retry: false, authPurpose: 'identity-proof' })).resolves.toMatchObject({ status: 200 });
    await expect(fetchWithTimeout('/api/user/privacy/', { credentials: 'include' }, 1000, { retry: false, authPurpose: 'identity-proof' })).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    lease.finish(true);
  });

  it('rejects an already-dispatched old owner response after publication changes', async () => {
    let finish!: (value: Response) => void;
    global.fetch = jest.fn(() => new Promise<Response>(resolve => { finish = resolve; })) as typeof fetch;
    const old = fetchWithTimeout('/api/user/privacy/', { credentials: 'include' }, 1000);
    const lease = beginAuthPublication()!;
    finish({ status: 200 } as Response);
    await expect(old).rejects.toMatchObject({ name: 'AbortError' });
    lease.finish(false);
  });
});


describe('live JSON proof body deadline', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; jest.useRealTimers(); });
  it('uses the original deadline, not a second timeout after delayed headers', async () => {
    jest.useFakeTimers();
    let requestSignal!: AbortSignal;
    let startBody!: () => void;
    const bodyStarted = new Promise<void>(resolve => { startBody = resolve; });
    const json = jest.fn(() => new Promise(() => { startBody(); }));
    global.fetch = jest.fn((_url, init) => new Promise<Response>(resolve => {
      requestSignal = init?.signal as AbortSignal;
      setTimeout(() => resolve({ ok: true, json } as unknown as Response), 15);
    })) as typeof fetch;
    const pending = fetchJsonWithTimeout('https://example.test/api/proof', { credentials: 'omit' }, 20,
      { retry: false }, () => {});
    const rejected = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
    jest.advanceTimersByTime(15);
    await bodyStarted;
    jest.advanceTimersByTime(4);
    expect(requestSignal.aborted).toBe(false);
    jest.advanceTimersByTime(1);
    await rejected;
    expect(requestSignal.aborted).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });
  it('checks headers before reading JSON; rejected proof never starts a body decode or retries', async () => {
    const json = jest.fn();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json });
    await expect(fetchJsonWithTimeout('https://example.test/api/proof', { credentials: 'omit' }, 20,
      { retry: false }, () => { throw new Error('proof header absent'); })).rejects.toThrow('proof header absent');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(json).not.toHaveBeenCalled();
  });
});
