const storage = new Map<string, string>();
const mockGetItem = jest.fn(async (key: string) => storage.get(key) ?? null);
const mockSetItem = jest.fn(async (key: string, value: string) => {
  storage.set(key, value);
});
const mockRemoveItem = jest.fn(async (key: string) => {
  storage.delete(key);
});
const mockNetInfoFetch = jest.fn();
const mockRegisterPushTokenApi = jest.fn();
const mockDeletePushTokenApi = jest.fn();
const mockInspectPermission = jest.fn();
const mockRequestPermission = jest.fn();
const mockGetPushToken = jest.fn();
let mockRotationHandler: ((token: string) => void | Promise<void>) | null = null;

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: Parameters<typeof mockGetItem>) => mockGetItem(...args),
    setItem: (...args: Parameters<typeof mockSetItem>) => mockSetItem(...args),
    removeItem: (...args: Parameters<typeof mockRemoveItem>) => mockRemoveItem(...args),
  },
}));

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: (...args: unknown[]) => mockNetInfoFetch(...args),
  },
}));

jest.mock('@/api/auth', () => ({
  deletePushTokenApi: (...args: unknown[]) => mockDeletePushTokenApi(...args),
}));

let mockSession: string | null = 'session-A';
const mockOwners = new Set<() => void>();
const changeSession = (key: string | null) => {
  mockSession = key;
  mockOwners.forEach(listener => listener());
};
jest.mock('@/utils/verifiedOwnerSession', () => ({
  getVerifiedOwnerSession: () => mockSession,
  subscribeVerifiedOwnerSession: (callback: () => void) => {
    mockOwners.add(callback);
    return () => mockOwners.delete(callback);
  },
}));
jest.mock('@/api/pushTokenRegistration', () => ({
  createPushTokenRegistration: () => async (token: string) => {
    const result = await mockRegisterPushTokenApi(token);
    return result === true ? 'registered' : result === false ? 'stopped' : result;
  },
}));

jest.mock('@/services/notifications', () => ({
  __esModule: true,
  addPushTokenRotationListener: jest.fn((handler) => {
    mockRotationHandler = handler;
    return jest.fn();
  }),
  getPushNotificationToken: (...args: unknown[]) => mockGetPushToken(...args),
  inspectNotificationPermission: (...args: unknown[]) => mockInspectPermission(...args),
  isNotificationPermissionAllowed: (state: string) =>
    state === 'enabled' || state === 'provisional',
  requestNotificationPermission: (...args: unknown[]) => mockRequestPermission(...args),
}));

import {
  __resetPushRegistrationForTests,
  activatePushRegistrationSession,
  getPushRegistrationResult,
  requestAndRegisterPushNotifications,
  retryPendingPushRegistration,
  startPushTokenRotationSync,
  syncPushRegistration,
  unregisterPushBeforeLogout,
} from '@/services/pushRegistration.native';

describe('native push registration lifecycle', () => {
  beforeEach(() => {
    storage.clear();
    mockSession = 'session-A';
    jest.clearAllMocks();
    mockRotationHandler = null;
    mockNetInfoFetch.mockReset().mockResolvedValue({ isConnected: true, isInternetReachable: true });
    mockInspectPermission.mockResolvedValue('enabled');
    mockRequestPermission.mockResolvedValue('enabled');
    mockGetPushToken.mockResolvedValue('ExponentPushToken[current]');
    mockRegisterPushTokenApi.mockResolvedValue(true);
    mockDeletePushTokenApi.mockResolvedValue(true);
    __resetPushRegistrationForTests();
    activatePushRegistrationSession();
  });

  it('registers after passive permission inspection without opening the prompt', async () => {
    await expect(syncPushRegistration()).resolves.toEqual({
      status: 'enabled',
      permission: 'enabled',
      token: 'ExponentPushToken[current]',
      backendSynced: true,
    });

    expect(mockInspectPermission).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).not.toHaveBeenCalled();
    expect(mockRegisterPushTokenApi).toHaveBeenCalledWith('ExponentPushToken[current]');
    expect(storage.get('pushRegistration.registeredToken')).toBe('ExponentPushToken[current]');
  });

  it('requests permission only through the explicit user-action entry point', async () => {
    mockRequestPermission.mockResolvedValue('provisional');

    await expect(requestAndRegisterPushNotifications()).resolves.toMatchObject({
      status: 'provisional',
      backendSynced: true,
    });

    expect(mockRequestPermission).toHaveBeenCalledTimes(1);
    expect(mockInspectPermission).not.toHaveBeenCalled();
  });

  it('persists an offline token and retries it after connectivity returns', async () => {
    mockNetInfoFetch
      .mockResolvedValueOnce({ isConnected: false, isInternetReachable: false })
      .mockResolvedValue({ isConnected: true, isInternetReachable: true });

    await expect(syncPushRegistration()).resolves.toMatchObject({
      status: 'offline',
      token: 'ExponentPushToken[current]',
      backendSynced: false,
    });
    expect(mockRegisterPushTokenApi).not.toHaveBeenCalled();
    expect(storage.get('pushRegistration.pendingToken')).toBe('ExponentPushToken[current]');

    await expect(retryPendingPushRegistration()).resolves.toMatchObject({
      status: 'enabled',
      backendSynced: true,
    });
    expect(mockGetPushToken).toHaveBeenCalledTimes(1);
    expect(mockRegisterPushTokenApi).toHaveBeenCalledWith('ExponentPushToken[current]');
    expect(storage.has('pushRegistration.pendingToken')).toBe(false);
  });

  it.each(['passive', 'request'])('fetches a fresh token on reconnect after an offline %s lookup', async cause => {
    storage.set('pushRegistration.pendingToken', 'previous-session');
    mockGetPushToken.mockResolvedValueOnce(null);
    mockNetInfoFetch.mockResolvedValueOnce({ isConnected: true, isInternetReachable: false });

    const initial = cause === 'request' ? requestAndRegisterPushNotifications() : syncPushRegistration();
    await expect(initial).resolves.toEqual({
      status: 'offline', permission: 'enabled', token: null, backendSynced: false,
    });
    expect(mockRegisterPushTokenApi).not.toHaveBeenCalled();

    await expect(syncPushRegistration()).resolves.toMatchObject({ status: 'enabled', backendSynced: true });
    expect(mockGetPushToken).toHaveBeenCalledTimes(2);
    expect(mockRequestPermission).toHaveBeenCalledTimes(cause === 'request' ? 1 : 0);
    expect(mockRegisterPushTokenApi.mock.calls).toEqual([['ExponentPushToken[current]']]);
    expect(storage.has('pushRegistration.pendingToken')).toBe(false);
  });

  it('keeps passive sync stopped when no device token is available online', async () => {
    mockGetPushToken.mockResolvedValueOnce(null);
    await expect(syncPushRegistration()).resolves.toMatchObject({ status: 'unavailable', token: null });
    await syncPushRegistration();
    expect(mockGetPushToken).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).not.toHaveBeenCalled();
    expect(mockRegisterPushTokenApi).not.toHaveBeenCalled();
  });

  it('discards an offline lookup if the owner changed during the network check', async () => {
    mockGetPushToken.mockResolvedValueOnce(null);
    mockNetInfoFetch.mockImplementationOnce(async () => {
      changeSession('session-B');
      return { isConnected: false };
    });
    await syncPushRegistration();
    expect(getPushRegistrationResult()).toMatchObject({ status: 'notDetermined', token: null });
    expect(mockRegisterPushTokenApi).not.toHaveBeenCalled();
  });

  it('reports an online backend failure as unavailable without fake success', async () => {
    mockRegisterPushTokenApi.mockResolvedValue(false);

    await expect(syncPushRegistration()).resolves.toEqual({
      status: 'unavailable',
      permission: 'enabled',
      token: 'ExponentPushToken[current]',
      backendSynced: false,
    });
    expect(storage.get('pushRegistration.pendingToken')).toBe('ExponentPushToken[current]');
  });

  it('does not lose a rotated token while an earlier registration is in flight', async () => {
    let resolveFirstRegistration!: (value: boolean) => void;
    const firstRegistration = new Promise<boolean>((resolve) => {
      resolveFirstRegistration = resolve;
    });
    mockRegisterPushTokenApi
      .mockReturnValueOnce(firstRegistration)
      .mockResolvedValueOnce(true);

    const initialSync = syncPushRegistration();
    const stopRotationSync = startPushTokenRotationSync(() => true);
    const rotationHandler = mockRotationHandler;
    if (!rotationHandler) throw new Error('rotation listener was not registered');
    const rotatedSync = rotationHandler('ExponentPushToken[rotated]');

    resolveFirstRegistration(true);
    await initialSync;
    await rotatedSync;
    stopRotationSync();

    expect(mockRegisterPushTokenApi.mock.calls).toEqual([
      ['ExponentPushToken[current]'],
      ['ExponentPushToken[rotated]'],
    ]);
    expect(getPushRegistrationResult()).toMatchObject({
      token: 'ExponentPushToken[rotated]',
      backendSynced: true,
    });
  });

  it('serializes consecutive rotations and keeps the newest token', async () => {
    let resolveFirstRegistration!: (value: boolean) => void;
    const firstRegistration = new Promise<boolean>((resolve) => {
      resolveFirstRegistration = resolve;
    });
    mockRegisterPushTokenApi
      .mockReturnValueOnce(firstRegistration)
      .mockResolvedValue(true);

    const initialSync = syncPushRegistration();
    const stopRotationSync = startPushTokenRotationSync(() => true);
    const rotationHandler = mockRotationHandler;
    if (!rotationHandler) throw new Error('rotation listener was not registered');
    const firstRotation = rotationHandler('ExponentPushToken[rotated-1]');
    const latestRotation = rotationHandler('ExponentPushToken[rotated-2]');

    resolveFirstRegistration(true);
    await Promise.all([initialSync, firstRotation, latestRotation]);
    stopRotationSync();

    expect(mockRegisterPushTokenApi.mock.calls).toEqual([
      ['ExponentPushToken[current]'],
      ['ExponentPushToken[rotated-1]'],
      ['ExponentPushToken[rotated-2]'],
    ]);
    expect(getPushRegistrationResult()).toMatchObject({
      token: 'ExponentPushToken[rotated-2]',
      backendSynced: true,
    });
  });

  it('ignores token rotation outside an authenticated session', async () => {
    const stopRotationSync = startPushTokenRotationSync(() => false);
    const rotationHandler = mockRotationHandler;
    if (!rotationHandler) throw new Error('rotation listener was not registered');
    await rotationHandler('ExponentPushToken[rotated]');
    stopRotationSync();
    expect(mockRegisterPushTokenApi).not.toHaveBeenCalled();
  });

  it('removes every locally owned token before clearing registration state', async () => {
    storage.set('pushRegistration.registeredToken', 'ExponentPushToken[registered]');
    storage.set('pushRegistration.pendingToken', 'ExponentPushToken[pending]');

    await expect(unregisterPushBeforeLogout()).resolves.toBe(true);

    expect(mockDeletePushTokenApi.mock.calls).toEqual([
      ['ExponentPushToken[registered]'],
      ['ExponentPushToken[pending]'],
    ]);
    expect(storage.size).toBe(0);
    expect(getPushRegistrationResult()).toEqual({
      status: 'notDetermined',
      permission: 'notDetermined',
      token: null,
      backendSynced: false,
    });
  });

  it('waits for an in-flight registration before deleting its token on logout', async () => {
    let resolveRegistration!: (value: boolean) => void;
    const inFlightRegistration = new Promise<boolean>((resolve) => {
      resolveRegistration = resolve;
    });
    let dispatch!: () => void;
    const posted = new Promise<void>(resolve => { dispatch = resolve; });
    mockRegisterPushTokenApi.mockImplementationOnce(() => { dispatch(); return inFlightRegistration; });

    const registration = syncPushRegistration();
    await posted;
    await Promise.resolve();
    const unregister = unregisterPushBeforeLogout();

    expect(mockDeletePushTokenApi).not.toHaveBeenCalled();
    resolveRegistration(true);

    await registration;
    await expect(unregister).resolves.toBe(true);
    expect(mockDeletePushTokenApi).toHaveBeenCalledWith('ExponentPushToken[current]');
    expect(storage.size).toBe(0);
  });

  it('cancels a queued rotation on logout and stays suspended until the next auth session', async () => {
    let resolveRegistration!: (value: boolean) => void;
    const inFlightRegistration = new Promise<boolean>((resolve) => {
      resolveRegistration = resolve;
    });
    let dispatch!: () => void;
    const posted = new Promise<void>(resolve => { dispatch = resolve; });
    mockRegisterPushTokenApi.mockImplementationOnce(() => { dispatch(); return inFlightRegistration; });

    const registration = syncPushRegistration();
    await posted;
    const stopRotationSync = startPushTokenRotationSync(() => true);
    const rotationHandler = mockRotationHandler;
    if (!rotationHandler) throw new Error('rotation listener was not registered');
    const rotatedSync = rotationHandler('ExponentPushToken[late-rotation]');
    const unregister = unregisterPushBeforeLogout();

    resolveRegistration(true);
    await Promise.all([registration, rotatedSync]);
    await expect(unregister).resolves.toBe(true);
    stopRotationSync();

    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);
    expect(mockDeletePushTokenApi).toHaveBeenCalledWith('ExponentPushToken[current]');

    await expect(syncPushRegistration()).resolves.toEqual({
      status: 'notDetermined',
      permission: 'notDetermined',
      token: null,
      backendSynced: false,
    });
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);

    activatePushRegistrationSession();
    await syncPushRegistration();
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(2);
  });

  it('never reports a failed backend removal as successful', async () => {
    storage.set('pushRegistration.registeredToken', 'ExponentPushToken[registered]');
    mockDeletePushTokenApi.mockResolvedValue(false);

    await expect(unregisterPushBeforeLogout()).resolves.toBe(false);
    expect(storage.size).toBe(0);
  });

  afterEach(() => {
    __resetPushRegistrationForTests();
    jest.useRealTimers();
  });

  it('retries one transient failure with the same current token and no extra foreground POST', async () => {
    jest.useFakeTimers();
    storage.set('pushRegistration.pendingToken', 'old-owner');
    mockRegisterPushTokenApi.mockResolvedValueOnce({ retryAfterMs: 0 });
    await syncPushRegistration();
    await syncPushRegistration();
    await jest.advanceTimersByTimeAsync(4999);
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(mockRegisterPushTokenApi.mock.calls).toEqual([['ExponentPushToken[current]'], ['ExponentPushToken[current]']]);
    expect(mockRequestPermission).not.toHaveBeenCalled();
    expect(mockGetPushToken).toHaveBeenCalledTimes(1);
    expect(getPushRegistrationResult().backendSynced).toBe(true);
    expect(storage.has('pushRegistration.pendingToken')).toBe(false);
  });

  it('caps the retry budget, respects Retry-After, and only restarts on a manual action', async () => {
    jest.useFakeTimers();
    mockRegisterPushTokenApi.mockResolvedValueOnce({ retryAfterMs: 75000 }).mockResolvedValue({ retryAfterMs: 0 });
    await syncPushRegistration();
    for (const [index, delay] of [75000, 15000, 60000].entries()) {
      await jest.advanceTimersByTimeAsync(delay - 1);
      await syncPushRegistration();
      expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(index + 1);
      await jest.advanceTimersByTimeAsync(1);
    }
    await jest.advanceTimersByTimeAsync(120000);
    await syncPushRegistration();
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(4);
    mockRegisterPushTokenApi.mockResolvedValue(true);
    await retryPendingPushRegistration();
    expect(getPushRegistrationResult().backendSynced).toBe(true);
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(5);
  });

  it.each(['waiting', 'stopped'])('keeps the newest rotation without restarting a %s registration', async state => {
    jest.useFakeTimers();
    mockRegisterPushTokenApi.mockResolvedValueOnce(state === 'waiting' ? { retryAfterMs: 75000 } : false);
    await syncPushRegistration();
    const stop = startPushTokenRotationSync(() => true);
    if (!mockRotationHandler) throw new Error('rotation listener was not registered');
    await mockRotationHandler('intermediate');
    await mockRotationHandler('latest');
    await jest.advanceTimersByTimeAsync(74999);
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);
    if (state === 'waiting') await jest.advanceTimersByTimeAsync(1);
    else await retryPendingPushRegistration();
    stop();
    expect(mockRegisterPushTokenApi.mock.calls).toEqual([['ExponentPushToken[current]'], ['latest']]);
  });

  it('stops automatic registration on a permanent response', async () => {
    jest.useFakeTimers();
    mockRegisterPushTokenApi.mockResolvedValue(false);
    await syncPushRegistration();
    await syncPushRegistration();
    await jest.advanceTimersByTimeAsync(120000);
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);
  });

  it.each(['denied', 'unavailable'])('stops before retrying when permission becomes %s', async permission => {
    jest.useFakeTimers();
    mockRegisterPushTokenApi.mockResolvedValue({ retryAfterMs: 0 });
    await syncPushRegistration();
    mockInspectPermission.mockResolvedValue(permission);
    await jest.advanceTimersByTimeAsync(120000);
    expect(getPushRegistrationResult().status).toBe(permission);
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);
    expect(mockRequestPermission).not.toHaveBeenCalled();
  });

  it.each(['logout', 'switch'])('retires pending timers on %s', async cause => {
    jest.useFakeTimers();
    mockRegisterPushTokenApi.mockResolvedValue({ retryAfterMs: 0 });
    await syncPushRegistration();
    if (cause === 'logout') await unregisterPushBeforeLogout();
    else changeSession('session-B');
    await jest.advanceTimersByTimeAsync(120000);
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);
    expect(getPushRegistrationResult().token).toBeNull();
  });

  it('drops a passive inspection and waiting request if the session changed', async () => {
    const inspection = syncPushRegistration();
    const request = requestAndRegisterPushNotifications();
    changeSession('session-B');
    await Promise.all([inspection, request]);
    expect(mockRequestPermission).not.toHaveBeenCalled();
    expect(mockRegisterPushTokenApi).not.toHaveBeenCalled();
  });

  it('serializes subsequent owners behind a late POST and does not publish an obsolete result', async () => {
    let finish!: (value: boolean) => void;
    let dispatch!: () => void;
    const posted = new Promise<void>(resolve => { dispatch = resolve; });
    mockRegisterPushTokenApi.mockImplementationOnce(() => new Promise<boolean>(resolve => { finish = resolve; dispatch(); }));
    const previous = syncPushRegistration();
    await posted;
    changeSession('session-B');
    activatePushRegistrationSession();
    mockGetPushToken.mockResolvedValue('new-owner');
    const next = syncPushRegistration();
    await Promise.resolve();
    expect(mockRegisterPushTokenApi).toHaveBeenCalledTimes(1);
    finish(true);
    expect((await previous).backendSynced).toBe(false);
    expect((await next).token).toBe('new-owner');
    expect(mockRegisterPushTokenApi.mock.calls).toEqual([['ExponentPushToken[current]'], ['new-owner']]);
  });

  it('cleans up an uncertain POST even when storage failed and the auth barrier already closed', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('unavailable'));
    mockRegisterPushTokenApi.mockImplementationOnce(async () => {
      changeSession(null);
      throw new Error('auth transition');
    });
    await syncPushRegistration();
    await unregisterPushBeforeLogout();
    expect(mockDeletePushTokenApi).toHaveBeenCalledWith('ExponentPushToken[current]');
  });
});
