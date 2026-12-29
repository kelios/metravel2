import { Platform } from 'react-native';
import { captureLogoutTarget, readBinding, readInstallation, recoveryGeneration,
    rememberIssuance, writeBinding, writeInstallation } from '@/utils/loginBinding';
import { retireLogin } from '@/stores/authLogout';
import { __resetSessionTokenWritesForTests, getSessionWriteMark, persistRotatedSessionTokens, persistSessionTokens } from '@/utils/authTokenStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { setSecureItem } from '@/utils/secureStorage';
import * as vault from '../helpers/loginVault';

jest.mock('expo-secure-store', () => require('../helpers/loginVault'));
jest.mock('@/utils/secureStorage', () => ({
    readSecureItem: async () => ({ unavailable: false, value: 'active' }),
    setSecureItem: jest.fn(), removeSecureItems: jest.fn(),
}));

const first = 'ea5053f7-ee54-4561-a175-b7a5cfa7dc92';
const second = 'c198ada3-e8ac-44c9-b039-ee3219dbe45b';
const web = { owner: '7', loginId: first };
const native = { ...web, proof: 'fixture' };
const originalOS = Platform.OS;
const originalFetch = global.fetch;
const platform = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
const transport = jest.fn();
const legacy = jest.fn(async () => undefined);
const response = (loginId: string, status = 200) => ({ status, json: async () => ({ revoked_login_id: loginId }) });
const retire = (deleted = false) => retireLogin('7', deleted, captureLogoutTarget(), legacy);
let publication: NonNullable<ReturnType<typeof beginAuthPublication>>;
beforeEach(async () => {
    jest.clearAllMocks();
    __resetSessionTokenWritesForTests();
    publication = beginAuthPublication()!;
    platform('ios');
    global.fetch = transport;
    transport.mockReset().mockResolvedValue(response(first));
    vault.clearVault();
    await writeInstallation('installed');
    await writeBinding(native);
});
afterEach(() => {
    publication.finish(true);
    platform(originalOS);
    window.localStorage.clear();
    global.fetch = originalFetch;
    jest.restoreAllMocks();
});

it('keeps the active login across rotation, including its installation', async () => {
    expect(await persistRotatedSessionTokens('rotated')).toBe('written');
    expect(await readBinding()).toEqual(native);
    expect(await readInstallation()).toBe('installed');
});

it('retains the proof on stale issuance and retires it before replacing credentials', async () => {
    const source = {};
    rememberIssuance(source, { ...native, loginId: second });
    expect(await persistSessionTokens('same', undefined, { source, expectedMark: getSessionWriteMark() + 1 })).toBe('superseded');
    expect(await readBinding()).toEqual(native);
    jest.mocked(setSecureItem).mockImplementationOnce(async () => { expect(await readBinding()).toBeNull(); });
    expect(await persistSessionTokens('same', undefined, { source })).toBe('written');
    expect((await readBinding())?.loginId).toBe(second);
    expect(await persistSessionTokens('legacy')).toBe('written');
    expect(await readBinding()).toBeNull();
});

it('does not publish a new login over failed retirement', async () => {
    vault.deleteItemAsync.mockResolvedValueOnce(undefined);
    await expect(persistSessionTokens('same')).rejects.toThrow();
    expect(setSecureItem).not.toHaveBeenCalled();
    expect(recoveryGeneration()).toBeNull();
});

it('does not publish the new proof after a partial write', async () => {
    const source = {};
    rememberIssuance(source, { ...native, loginId: second });
    jest.mocked(setSecureItem).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('storage'));
    await expect(persistSessionTokens('access', 'refresh', { source })).rejects.toThrow();
    expect(await readBinding()).toBeNull();
    expect(recoveryGeneration()).toBeNull();
});

it('retires locally while offline and keeps the installation', async () => {
    transport.mockRejectedValueOnce(new Error('offline'));
    expect(await retire()).toBe(true);
    expect(await readBinding()).toBeNull();
    expect(await readInstallation()).toBe('installed');
    expect(legacy).not.toHaveBeenCalled();
});

it('requires the exact receipt when deletion fails and allows retry', async () => {
    transport.mockResolvedValueOnce(response(second));
    vault.deleteItemAsync.mockRejectedValueOnce(new Error('locked')).mockRejectedValueOnce(new Error('locked'));
    expect(await retire()).toBe(false);
    expect(recoveryGeneration()).toBeNull();
    expect(await retire()).toBe(true);
    expect(transport).toHaveBeenCalledTimes(2);
    expect(transport).toHaveBeenCalledWith(expect.stringMatching(/\/logout\/session\/$/),
        expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ 'X-MeTravel-Expected-Login': first }) }));
    expect(legacy).not.toHaveBeenCalled();
});

it('accepts account deletion without another logout', async () => {
    vault.deleteItemAsync.mockRejectedValueOnce(new Error('locked'));
    expect(await retire(true)).toBe(true);
    expect(transport).not.toHaveBeenCalled();
    expect(legacy).not.toHaveBeenCalled();
});

it('never logs out a newer tab or falls back to unscoped logout on mismatch', async () => {
    platform('web');
    await writeBinding(web);
    const target = captureLogoutTarget();
    await writeBinding({ ...web, loginId: second });
    expect(await retireLogin('7', false, target, legacy)).toBe(false);
    expect(transport).not.toHaveBeenCalled();
    transport.mockResolvedValueOnce(response(second, 409));
    expect(await retire()).toBe(false);
    expect(legacy).not.toHaveBeenCalled();
    expect((await readBinding())?.loginId).toBe(second);
});

it('uses a fresh logout-only receipt when storage is denied, without enabling recovery', async () => {
    platform('web');
    await writeBinding(web);
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    transport.mockResolvedValueOnce({ status: 200, json: async () => ({ id: 7, login_id: first }) });
    expect(await retire()).toBe(true);
    expect(transport.mock.calls.map(call => call[1].method)).toEqual(['GET', 'POST']);
    expect(transport.mock.calls[1][1].headers['X-MeTravel-Expected-Login']).toBe(first);
    expect(legacy).not.toHaveBeenCalled();
    expect(recoveryGeneration()).toBeNull();
});

it.each([null, 'broken'])('looks up the exact cookie login after loss of the mirror (%s)', async value => {
    platform('web');
    await writeBinding(web);
    const key = Object.keys(window.localStorage).find(name => window.localStorage.getItem(name)?.includes(first))!;
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
    transport.mockResolvedValueOnce({ status: 200, json: async () => ({ id: 7, login_id: first }) });
    expect(await retire()).toBe(true);
    expect(transport.mock.calls.map(call => call[1].method)).toEqual(['GET', 'POST']);
    expect(legacy).not.toHaveBeenCalled();
});

it('does not downgrade an ambiguous cookie to legacy logout', async () => {
    platform('web');
    await writeBinding(null);
    transport.mockResolvedValueOnce(response(first, 409));
    expect(await retire()).toBe(false);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(legacy).not.toHaveBeenCalled();
});

it.each([
    [200, { cleared_legacy_cookie: true }, true],
    [409, { cleared_legacy_cookie: true }, false],
    [200, { cleared_legacy_cookie: 1 }, false],
    [200, { revoked_login_id: first }, false],
    [200, { cleared_legacy_cookie: true, login_id: first }, false],
] as const)('requires a scoped legacy cookie receipt (%i, %j)', async (status, data, success) => {
    platform('web');
    await writeBinding(null);
    transport.mockResolvedValueOnce({ status: 200, json: async () => ({ id: 7, login_id: null }) })
        .mockResolvedValueOnce({ status, json: async () => data });
    expect(await retire()).toBe(success);
    expect(transport).toHaveBeenCalledTimes(2);
    expect(transport).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/logout\/session\/$/),
        expect.objectContaining({ method: 'POST', credentials: 'include', body: '{}', headers: expect.objectContaining({
            'X-MeTravel-Expected-Login': 'legacy-cookie', 'X-MeTravel-Expected-Owner': '7',
            'X-MeTravel-Login-Protocol': 'cookie-v1',
        }) }));
    expect(legacy).not.toHaveBeenCalled();
    expect(recoveryGeneration()).toBeNull();
});

it('resolves a stale mirror after reload only once and keeps the selected login on retry', async () => {
    platform('web');
    await writeBinding(null);
    window.localStorage.setItem('metravel.login.v1', JSON.stringify(web));
    const target = captureLogoutTarget();
    transport.mockResolvedValueOnce({ status: 200, json: async () => ({ id: 7, login_id: second }) })
        .mockResolvedValueOnce(response(second, 409)).mockResolvedValueOnce(response(second));
    expect(await retireLogin('7', false, target, legacy)).toBe(false);
    expect(await readBinding()).toEqual(web);
    expect(await retireLogin('7', false, target, legacy)).toBe(true);
    expect(transport.mock.calls.map(call => call[1].method)).toEqual(['GET', 'POST', 'POST']);
    expect(transport.mock.calls.slice(1).map(call => call[1].headers['X-MeTravel-Expected-Login'])).toEqual([second, second]);
    expect(legacy).not.toHaveBeenCalled();
    expect(await readBinding()).toBeNull();
});
