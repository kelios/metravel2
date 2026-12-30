import { API_BASE_URL, DEFAULT_TIMEOUT } from '@/api/apiConfig';
import { ACCESS_TOKEN_STORAGE_KEY, getApiRequestCredentials, shouldUseStoredAuthToken } from '@/utils/authPlatform';
import { getCsrfHeader } from '@/utils/csrf';
import { fetchJsonWithTimeout } from '@/utils/fetchWithTimeout';
import { isLoginId, notifyCookieChange, readInstallation, type LoginBinding } from '@/utils/loginBinding';
import { readSecureItem } from '@/utils/secureStorage';

const unavailable = () => new Error('Current login could not be verified');

async function request(binding: LoginBinding, revoke: boolean) {
    const native = shouldUseStoredAuthToken();
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-MeTravel-Login-Protocol': native ? 'header-v1' : 'cookie-v1',
        'X-MeTravel-Expected-Login': binding.loginId,
        'X-MeTravel-Expected-Owner': binding.owner,
    };
    if (native) {
        const credentials = await readSecureItem(ACCESS_TOKEN_STORAGE_KEY);
        const installation = await readInstallation();
        if (credentials.unavailable || !credentials.value || !binding.proof || !installation) throw unavailable();
        headers.Authorization = 'Token ' + credentials.value;
        headers['X-MeTravel-Installation'] = installation;
        headers['X-MeTravel-Login-Proof'] = binding.proof;
    }
    const route = revoke ? 'logout/session' : 'login-proof';
    const result = await fetchJsonWithTimeout(API_BASE_URL + '/user/' + route + '/', {
        ...(revoke ? { method: 'POST', body: '{}' } : { method: 'GET' }),
        ...getApiRequestCredentials(),
        ...(native ? {} : { cache: 'no-store' as const, redirect: 'error' as const }),
        headers: { ...headers, ...(revoke ? getCsrfHeader() : {}) },
    }, DEFAULT_TIMEOUT, { retry: false, ...(revoke ? { authPurpose: 'logout-cleanup' as const } : {}) },
    response => {
        if (response.status !== 200 || response.redirected) throw unavailable();
        if (revoke && !native) notifyCookieChange(false);
    });
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw unavailable();
    return result as Record<string, unknown>;
}

export async function verifyLogin(binding: LoginBinding) {
    const data = await request(binding, false);
    return typeof data.id === 'number' && Number.isSafeInteger(data.id) && data.id > 0 &&
        String(data.id) === binding.owner && data.login_id === binding.loginId;
}

export async function revokeLogin(binding: LoginBinding) {
    const data = await request(binding, true);
    return data.revoked_login_id === binding.loginId;
}

// Only for explicit browser cleanup. The POST repeats the server's legacy
// check under lock. Never send the shared-token logout on this path.
async function cookieCleanup(owner: string, clear: boolean) {
    if (shouldUseStoredAuthToken() || !/^[1-9]\d*$/.test(owner)) throw unavailable();
    const data = await fetchJsonWithTimeout(API_BASE_URL + '/user/logout/session/', {
        ...(clear ? { method: 'POST', body: '{}' } : { method: 'GET' }),
        credentials: 'include', cache: 'no-store', redirect: 'error',
        headers: {
            'X-MeTravel-Expected-Owner': owner, 'X-MeTravel-Login-Protocol': 'cookie-v1',
            ...(clear ? { ...getCsrfHeader(), 'Content-Type': 'application/json', 'X-MeTravel-Expected-Login': 'legacy-cookie' } : {}),
        },
    }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'logout-cleanup' }, response => {
        if (response.status !== 200 || response.redirected) throw unavailable();
        if (clear) notifyCookieChange(false);
    });
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw unavailable();
    return data as Record<string, unknown>;
}

export async function clearLegacyCookie(owner: string) {
    const receipt = await cookieCleanup(owner, true);
    return receipt.cleared_legacy_cookie === true && Object.keys(receipt).length === 1;
}

// This lookup cannot establish continuity for recovery.
export async function lookupCookieLogout(owner: string): Promise<LoginBinding | null> {
    const data = await cookieCleanup(owner, false);
    if (typeof data?.id !== 'number' || !Number.isSafeInteger(data.id) || String(data.id) !== owner) throw unavailable();
    if (data.login_id === null) return null;
    if (!isLoginId(data.login_id)) throw unavailable();
    return { owner, loginId: data.login_id };
}
