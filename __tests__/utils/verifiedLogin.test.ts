import { AppState, Platform } from 'react-native';
import { verifyLogin } from '@/api/loginProof';
import { DEFAULT_TIMEOUT } from '@/api/apiConfig';
import { acquireVerifiedLogin } from '@/utils/verifiedOwnerSession';
import { browserBindingSnapshot, writeBinding, writeInstallation } from '@/utils/loginBinding';
import { readSecureItem } from '@/utils/secureStorage';
import * as vault from '../helpers/loginVault';

jest.mock('expo-secure-store', () => require('../helpers/loginVault'));
jest.mock('@/utils/secureStorage', () => ({ readSecureItem: jest.fn() }));
jest.mock('@/stores/authStore', () => ({
    getAuthSessionGeneration: () => Number(mockSession?.split('/')[1]),
    useAuthStore: {
        getState: () => ({ authReady: true, isAuthenticated: !!mockSession, userId: mockSession?.split('/')[0] }),
        subscribe: (callback: () => void) => {
            mockListeners.add(callback);
            return () => mockListeners.delete(callback);
        },
    },
}));

const mockListeners = new Set<() => void>();
let mockSession: string | null;
const owner = '7';
const loginId = 'c198ada3-e8ac-44c9-b039-ee3219dbe45b';
const nextLogin = 'ea5053f7-ee54-4561-a175-b7a5cfa7dc92';
const binding = { owner, loginId };
const proof = { id: 7, login_id: loginId };
const transport = jest.fn();
const onClose = jest.fn();
const acquire = () => acquireVerifiedLogin(onClose, verifyLogin);
const originalFetch = global.fetch;
const originalOS = Platform.OS;
const originalState = AppState.currentState;
const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
const setOS = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
const respond = (data: unknown, status = 200) => ({ status, json: async () => data });
const lock = jest.fn((_key: string, work: () => Promise<unknown>) => work());

beforeEach(async () => {
    jest.clearAllMocks();
    mockSession = '7/1';
    setOS('ios');
    AppState.currentState = 'active';
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: lock } });
    global.fetch = transport;
    transport.mockReset().mockResolvedValue(respond(proof));
    jest.mocked(readSecureItem).mockResolvedValue({ value: 'fixture-access', unavailable: false });
    vault.clearVault();
    await writeInstallation('fixture-installation');
    await writeBinding({ ...binding, proof: 'fixture-proof' });
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    global.fetch = originalFetch;
    setOS(originalOS);
    AppState.currentState = originalState;
    window.localStorage.clear();
    if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks);
    else Reflect.deleteProperty(navigator, 'locks');
    expect(mockListeners.size).toBe(0);
});

async function setupWeb() {
    setOS('web');
    await writeBinding(binding);
    const key = Object.keys(window.localStorage).find(name => window.localStorage.getItem(name) === browserBindingSnapshot());
    if (!key) throw new Error('Missing fixture binding');
    return key;
}

it.each(['android', 'ios'])('verifies a persisted login on %s and expires on background', async os => {
    setOS(os);
    const subscription = jest.spyOn(AppState, 'addEventListener');
    const lease = await acquire();
    expect(lease?.current()).toBe(true);
    expect(lease).toMatchObject(binding);
    expect(JSON.stringify(lease)).not.toContain('fixture');
    expect(transport).toHaveBeenCalledWith(expect.stringMatching(/\/user\/login-proof\/$/), expect.objectContaining({
        credentials: 'omit', method: 'GET', headers: expect.objectContaining({
            Authorization: 'Token fixture-access', 'X-MeTravel-Expected-Login': loginId, 'X-MeTravel-Expected-Owner': owner,
            'X-MeTravel-Login-Protocol': 'header-v1', 'X-MeTravel-Installation': 'fixture-installation',
            'X-MeTravel-Login-Proof': 'fixture-proof',
        }),
    }));
    AppState.currentState = 'background';
    expect(lease?.current()).toBe(false);
    subscription.mock.calls[0][1]('background');
    AppState.currentState = 'active';
    expect(lease?.current()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    const resumed = await acquire();
    expect(resumed?.current()).toBe(true);
    expect(transport).toHaveBeenCalledTimes(2);
    resumed?.dispose();
    expect(resumed?.current()).toBe(false);
});

it.each([{ id: 8, login_id: loginId }, { id: '7', login_id: loginId }, { id: 7 }, { id: 7, login_id: nextLogin }, null])(
    'rejects stale or incomplete proof %j', async value => {
        transport.mockResolvedValueOnce(respond(value));
        expect(await acquire()).toBeNull();
        expect(transport).toHaveBeenCalledTimes(1);
    });

it.each([null, '8/2', '7/3'])('ignores a delayed response after the session changes to %s', async session => {
    transport.mockResolvedValueOnce({ status: 200, json: async () => {
        mockSession = session;
        return proof;
    } });
    expect(await acquire()).toBeNull();
    expect(transport).toHaveBeenCalledTimes(1);
});

it('closes the visible record as soon as the owner leaves', async () => {
    const lease = await acquire();
    mockSession = null;
    mockListeners.forEach(listener => listener());
    expect(lease?.current()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(await acquire()).toBeNull();
    expect(transport).toHaveBeenCalledTimes(1);
});

it('requires a verified owner, locally readable proof, credential and installation', async () => {
    mockSession = '8/1';
    expect(await acquire()).toBeNull();
    mockSession = '7/1';
    vault.getItemAsync.mockRejectedValueOnce(new Error('unavailable'));
    expect(await acquire()).toBeNull();
    jest.mocked(readSecureItem).mockResolvedValueOnce({ value: null, unavailable: false });
    expect(await acquire()).toBeNull();
    vault.getItemAsync.mockResolvedValueOnce(JSON.stringify({ ...binding, proof: 'fixture' })).mockResolvedValueOnce(null);
    expect(await acquire()).toBeNull();
    vault.clearVault();
    expect(await acquire()).toBeNull();
    expect(transport).not.toHaveBeenCalled();
});

it('checks the web mirror even before the other tab storage event arrives', async () => {
    const key = await setupWeb();
    const lease = await acquire();
    expect(lease?.current()).toBe(true);
    const request = transport.mock.calls[0][1];
    expect(request).toMatchObject({ credentials: 'include', cache: 'no-store', headers: {
        'X-MeTravel-Login-Protocol': 'cookie-v1', 'X-MeTravel-Expected-Login': loginId, 'X-MeTravel-Expected-Owner': owner,
    } });
    expect(JSON.stringify(request)).not.toContain('fixture');
    expect(request.headers).not.toHaveProperty('Authorization');
    window.localStorage.setItem(key, JSON.stringify({ owner, loginId: nextLogin }));
    expect(lease?.current()).toBe(false);
    window.dispatchEvent(new StorageEvent('storage', { key }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(await acquire()).toBeNull();
});

it('drops an in-flight browser proof after storage invalidation even if the value is restored', async () => {
    const key = await setupWeb();
    transport.mockImplementationOnce(async () => {
        window.dispatchEvent(new StorageEvent('storage', { key }));
        return respond(proof);
    });
    expect(await acquire()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
});

it('does not open web recovery without the login lock or after pagehide', async () => {
    await setupWeb();
    lock.mockRejectedValueOnce(new Error('denied'));
    expect(await acquire()).toBeNull();
    expect(transport).not.toHaveBeenCalled();
    const lease = await acquire();
    expect(lease?.current()).toBe(true);
    window.dispatchEvent(new Event('pagehide'));
    expect(lease?.current()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
});

it.each([401, 409, 502])('never retries or accepts an HTTP %i with matching JSON', async status => {
    transport.mockResolvedValueOnce(respond(proof, status));
    expect(await acquire()).toBeNull();
    expect(transport).toHaveBeenCalledTimes(1);
});

it('expires during body consumption without retrying or using a cached identity', async () => {
    jest.useFakeTimers();
    transport.mockResolvedValueOnce({ status: 200, json: () => new Promise(() => undefined) });
    const pending = acquire();
    await jest.advanceTimersByTimeAsync(DEFAULT_TIMEOUT);
    expect(await pending).toBeNull();
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0][1].signal.aborted).toBe(true);
});

it('expires on a second-tab cookie change even if localStorage could not be updated', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'BroadcastChannel');
    let notify!: () => void;
    class Channel {
        set onmessage(handler: () => void) { notify = handler; }
        postMessage() {}
        close() {}
    }
    Object.defineProperty(globalThis, 'BroadcastChannel', { configurable: true, value: Channel });
    try {
        await setupWeb();
        const lease = await acquire();
        expect(lease?.current()).toBe(true);
        notify();
        expect(lease?.current()).toBe(false);
        expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
        if (descriptor) Object.defineProperty(globalThis, 'BroadcastChannel', descriptor);
        else Reflect.deleteProperty(globalThis, 'BroadcastChannel');
    }
});
