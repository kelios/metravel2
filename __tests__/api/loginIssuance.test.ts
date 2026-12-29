import { Platform } from 'react-native';
import {
    confirmAccount, confirmFacebookEmailCompletionApi, facebookAuthApi, googleAuthApi, loginApi,
} from '@/api/auth';
import { appleAuthApi } from '@/api/appleAuth';
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition';
import { retireLogin } from '@/stores/authLogout';
import { captureLogoutTarget, readBinding, recoveryGeneration, takeIssuance, writeBinding, writeInstallation } from '@/utils/loginBinding';
import { setSecureItem } from '@/utils/secureStorage';
import * as vault from '../helpers/loginVault';

jest.mock('@/utils/logger', () => ({ devError: jest.fn(), devWarn: jest.fn() }));
jest.mock('@/utils/storageBatch', () => ({ setStorageBatch: jest.fn(), removeStorageBatch: jest.fn() }));
jest.mock('@/utils/secureStorage', () => ({ setSecureItem: jest.fn(), removeSecureItems: jest.fn() }));
jest.mock('expo-secure-store', () => require('../helpers/loginVault'));

const originalOS = Platform.OS;
const originalFetch = global.fetch;
const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
const transport = jest.fn();
const loginId = 'c198ada3-e8ac-44c9-b039-ee3219dbe45b';
const issued = { login_id: loginId, login_proof: 'fixture-proof', token: 'fixture-access', id: 8 };
const web = { login_id: loginId, id: 8 };
const installation = 'fixture-installation';
const challenge = 'fixture-challenge';
const setup = { challenge, installation };
const binding = { loginId, owner: '8' };
const setOS = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
const respond = (value: unknown, status = 200) => transport.mockResolvedValueOnce({
    ok: status >= 200 && status < 300, status,
    json: async () => value, text: async () => JSON.stringify(value),
});
let lease: NonNullable<ReturnType<typeof beginAuthPublication>>;
beforeEach(() => {
    jest.clearAllMocks();
    setOS('ios');
    resetAuthTransitionForTests();
    lease = beginAuthPublication()!;
    vault.clearVault();
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {
        request: (_name: string, callback: () => Promise<unknown>) => callback(),
    } });
    transport.mockReset();
    global.fetch = transport;
});
afterEach(() => {
    lease.finish(false);
    global.fetch = originalFetch;
    setOS(originalOS);
    window.localStorage.clear();
    if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks);
    else Reflect.deleteProperty(navigator, 'locks');
});

const login = () => loginApi('fixture@example.test', 'fixture');
const providers = [
    ['login', login],
    ['google-login', () => googleAuthApi('fixture')],
    ['apple-login', () => appleAuthApi({ identityToken: 'fixture' })],
    ['facebook-login', () => facebookAuthApi({ kind: 'access_token', accessToken: 'fixture' })],
    ['facebook-login/complete/confirm', () => confirmFacebookEmailCompletionApi('fixture', '123456')],
] as const;

it.each(providers)('binds %s to the exact native session object without exposing its proof', async (path, submit) => {
    respond(setup);
    respond(issued);
    const result = await submit();
    if (!('user' in result)) throw new Error('Expected authenticated session');
    expect(result.user).toMatchObject({ token: 'fixture-access', id: 8 });
    expect(JSON.stringify(result)).not.toContain('fixture-proof');
    expect(takeIssuance({ ...result.user })).toBeUndefined();
    expect(takeIssuance(result.user)).toEqual({ ...binding, proof: 'fixture-proof' });
    expect(takeIssuance(result.user)).toBeUndefined();
    expect(transport).toHaveBeenCalledTimes(2);
    expect(transport).toHaveBeenNthCalledWith(1, expect.stringMatching(/\/user\/login-installation\/$/),
        expect.objectContaining({ body: '{}', credentials: 'omit', method: 'POST' }));
    expect(transport).toHaveBeenNthCalledWith(2, expect.stringContaining('/user/' + path + '/'), expect.objectContaining({
        credentials: 'omit', method: 'POST', headers: expect.objectContaining({
            'X-MeTravel-Login-Protocol': 'header-v1', 'X-MeTravel-Login-Challenge': challenge,
            'X-MeTravel-Installation': installation,
        }),
    }));
});

it.each(providers)('publishes the tokenless web binding for %s', async (_path, submit) => {
    setOS('web');
    respond({ challenge });
    respond(web);
    const result = await submit();
    if (!('user' in result)) throw new Error('Expected authenticated session');
    expect(result.user.token).toBeUndefined();
    expect(await readBinding()).toEqual(binding);
    expect(transport.mock.calls[1][1]).toMatchObject({
        credentials: 'include', headers: { 'X-MeTravel-Login-Protocol': 'cookie-v1' },
    });
    expect(transport.mock.calls[1][1].headers).not.toHaveProperty('X-MeTravel-Installation');
    expect(vault.getItemAsync).not.toHaveBeenCalled();
});

it('persists the activation proof with the native credential pair', async () => {
    setOS('android');
    await writeInstallation(installation);
    respond(setup);
    respond({ login_id: loginId, login_proof: 'fixture-proof', userId: 8, userToken: 'access' });
    const result = await confirmAccount('fixture', lease.isCurrent);
    expect(transport.mock.calls[0][1].headers).toHaveProperty('X-MeTravel-Installation', installation);
    expect(setSecureItem).toHaveBeenCalledWith('userToken', 'access');
    expect(await readBinding()).toEqual({ ...binding, proof: 'fixture-proof' });
    expect(result).not.toHaveProperty('login_proof');
});

it('confirms web activation without creating a fake token', async () => {
    setOS('web');
    respond({ challenge });
    respond({ userId: 8, login_id: loginId });
    respond({ id: 8 });
    await expect(confirmAccount('fixture', lease.isCurrent)).resolves.toEqual({ userId: 8, cookieSession: true });
    expect(transport.mock.calls[2][0]).toMatch(/\/user\/me\/$/);
    expect(await readBinding()).toEqual(binding);
});

it.each([202, 401, 409, 503])('HTTP %s leaves the existing binding alone and never repeats issuance', async status => {
    setOS('web');
    await writeBinding({ ...binding, owner: '1' });
    respond({ challenge });
    respond(web, status);
    await expect(login()).resolves.toMatchObject({ ok: false });
    expect(await readBinding()).toEqual({ ...binding, owner: '1' });
    expect(transport).toHaveBeenCalledTimes(2);
});

it('does not trust an unnegotiated activation marker or a malformed login ID', async () => {
    setOS('web');
    respond({ challenge });
    respond({ cookieSession: true, userId: 8, login_id: 'invalid' });
    await expect(confirmAccount('fixture', lease.isCurrent)).rejects.toThrow();
    expect(await readBinding()).toBeNull();
});

it('falls back before sending credentials if installation cannot be persisted', async () => {
    vault.setItemAsync.mockRejectedValueOnce(new Error('offline'));
    respond(setup);
    respond({ id: 8, token: 'legacy' });
    const result = await login();
    if (!result.ok) throw new Error('Legacy login failed');
    expect(takeIssuance(result.user)).toBeUndefined();
    expect(transport.mock.calls[1][1].headers).not.toHaveProperty('X-MeTravel-Login-Protocol');
});

it('does not reissue credentials after losing the negotiated response', async () => {
    setOS('web');
    respond({ challenge });
    transport.mockRejectedValueOnce(new Error('Network request failed'));
    await expect(login()).resolves.toMatchObject({ ok: false });
    expect(transport).toHaveBeenCalledTimes(2);
});

it('never sends credentials after a publication ended while waiting for setup', async () => {
    transport.mockResolvedValueOnce({ status: 200, json: async () => { lease.finish(false); return setup; } });
    await expect(login()).resolves.toMatchObject({ ok: false });
    expect(transport).toHaveBeenCalledTimes(1);
});


it('does not pass unexpected credential fields to the cookie caller', async () => {
    setOS('web');
    respond({ challenge });
    respond({ ...issued, refresh: 'fixture-refresh' });
    const result = await login();
    if (!result.ok) throw new Error('Expected authenticated session');
    expect(JSON.stringify(result)).not.toContain('fixture-');
    expect(transport.mock.calls[1][1]).toMatchObject({ redirect: 'error', cache: 'no-store' });
});

it.each([[202, 8], [200, -2], [200, 1.5], [200, '8']])(
    'does not publish a malformed negotiated native session (HTTP %s, id %s)', async (status, id) => {
        respond(setup);
        respond({ ...issued, id }, Number(status));
        await expect(login()).resolves.toMatchObject({ ok: false });
    },
);

it('does not accept an unrelated installation from setup', async () => {
    await writeInstallation('existing');
    respond(setup);
    respond({ id: 8, token: 'legacy' });
    const result = await login();
    if (!result.ok) throw new Error('Legacy login failed');
    expect(takeIssuance(result.user)).toBeUndefined();
    expect(transport.mock.calls[1][1].headers).not.toHaveProperty('X-MeTravel-Login-Protocol');
    expect(transport.mock.calls[1][1].headers).toHaveProperty('X-MeTravel-Installation', 'existing');
});

it('leaves the prior session untouched when activation requires password setup', async () => {
    setOS('web');
    await writeBinding(binding);
    respond({ challenge });
    respond({ code: 'password_setup_required', password_reset_token: 'fixture', userId: 99, login_id: loginId }, 202);
    await expect(confirmAccount('fixture', lease.isCurrent)).resolves.toMatchObject({ code: 'password_setup_required' });
    expect(await readBinding()).toEqual(binding);
    expect(transport).toHaveBeenCalledTimes(2);
});

it('closes local recovery after legacy issuance without mutating cross-tab storage when locks are absent', async () => {
    setOS('web');
    await writeBinding(binding);
    Reflect.deleteProperty(navigator, 'locks');
    respond({ id: 8, token: 'legacy' });
    await expect(login()).resolves.toMatchObject({ ok: true });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(recoveryGeneration()).toBeNull();
    expect(await readBinding()).toEqual(binding);
});

it('logs out after a legacy web issuance even if the unavailable lock left an old mirror', async () => {
    setOS('web');
    await writeBinding(binding);
    Reflect.deleteProperty(navigator, 'locks');
    respond({ id: 8, token: 'legacy' });
    await expect(login()).resolves.toMatchObject({ ok: true });
    const legacy = jest.fn(async () => undefined);
    respond({ id: 8, login_id: null });
    respond({ cleared_legacy_cookie: true });
    expect(await retireLogin('8', false, captureLogoutTarget(), legacy)).toBe(true);
    expect(transport.mock.calls[1][1].method).toBe('GET');
    expect(legacy).not.toHaveBeenCalled();
    expect(transport.mock.calls[2][1].headers['X-MeTravel-Expected-Login']).toBe('legacy-cookie');
});

it('does not trust an unmirrored legacy hint after a new tab writes a different login', async () => {
    setOS('web');
    await writeBinding(binding);
    const key = Object.keys(window.localStorage).find(name => window.localStorage.getItem(name)?.includes(loginId))!;
    Reflect.deleteProperty(navigator, 'locks');
    respond({ id: 8, token: 'legacy' });
    await expect(login()).resolves.toMatchObject({ ok: true });
    window.localStorage.setItem(key, JSON.stringify({ ...binding, loginId: 'ea5053f7-ee54-4561-a175-b7a5cfa7dc92' }));
    const legacy = jest.fn(async () => undefined);
    expect(await retireLogin('8', false, captureLogoutTarget(), legacy)).toBe(false);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(legacy).not.toHaveBeenCalled();
});

it.each([200, 503])('honors activation Retry-After before reading the body after setup HTTP %i', async status => {
    setOS('web');
    await writeBinding(binding);
    respond({ challenge }, status);
    const json = jest.fn(async () => { throw new TypeError('stream closed'); });
    transport.mockResolvedValueOnce({ status: 429, ok: false, headers: new Headers({ 'Retry-After': '30' }), json, text: json });
    await expect(confirmAccount('fixture', lease.isCurrent)).rejects.toMatchObject({ status: 429, retryAfterSec: 30 });
    expect(json).not.toHaveBeenCalled();
    expect(transport).toHaveBeenCalledTimes(2);
    expect(setSecureItem).not.toHaveBeenCalled();
    expect(await readBinding()).toEqual(binding);
});

it.each([200, 503])('invalidates the old mirror before a stalled body and releases the lock after setup HTTP %i', async status => {
    setOS('web');
    await writeBinding(binding);
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'BroadcastChannel');
    const changed = jest.fn();
    class Channel { postMessage = changed; close() {} }
    Object.defineProperty(globalThis, 'BroadcastChannel', { configurable: true, value: Channel });
    jest.useFakeTimers();
    try {
        let released = false;
        Object.defineProperty(navigator, 'locks', { configurable: true, value: {
            request: async (_name: string, execute: () => Promise<unknown>) => {
                try { return await execute(); } finally { released = true; }
            },
        } });
        respond({ challenge }, status);
        const stalled = jest.fn(() => new Promise<never>(() => {}));
        transport.mockResolvedValueOnce({ status: 200, ok: true, text: stalled, json: stalled });
        const attempt = login();
        await jest.advanceTimersByTimeAsync(1);
        expect(stalled).toHaveBeenCalledTimes(1);
        expect(released).toBe(false);
        expect(changed).toHaveBeenCalledWith('changed');
        expect(recoveryGeneration()).toBeNull();
        await jest.advanceTimersByTimeAsync(10_000);
        expect(released).toBe(true);
        await expect(attempt).resolves.toMatchObject({ ok: false });
        expect(transport).toHaveBeenCalledTimes(2);
        expect(await readBinding()).toEqual(binding);
        expect(recoveryGeneration()).toBeNull();
    } finally {
        if (descriptor) Object.defineProperty(globalThis, 'BroadcastChannel', descriptor);
        else Reflect.deleteProperty(globalThis, 'BroadcastChannel');
        jest.useRealTimers();
    }
});
