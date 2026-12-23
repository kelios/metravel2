import { API_BASE_URL as URLAPI, DEFAULT_TIMEOUT } from '@/api/apiConfig';
import { fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { getCsrfHeader } from '@/utils/csrf';
import { readSecureItem } from '@/utils/secureStorage';
import { ACCESS_TOKEN_STORAGE_KEY, getApiRequestCredentials, shouldUseStoredAuthToken } from '@/utils/authPlatform';

const WEB_SESSION_PROBE = `${URLAPI}/user/me/verifications/`;

/**
 * Validate the ambient HttpOnly-cookie session through a private endpoint.
 * Public profile endpoints cannot prove that the browser still owns a session.
 */
export const validateWebCookieSessionApi = async (): Promise<boolean> => {
    if (shouldUseStoredAuthToken()) return false;

    const response = await fetchStatusWithTimeout(WEB_SESSION_PROBE, {
        method: 'GET',
        ...getApiRequestCredentials(),
        headers: { 'Content-Type': 'application/json', ...getCsrfHeader() },
    }, DEFAULT_TIMEOUT);

    if (response.status === 401 || response.status === 403) return false;
    if (!response.ok) {
        throw new Error(`Web session probe failed: ${response.status}`);
    }
    return true;
};

/** Verify the actual authenticated principal without refresh/retry, public-profile
 * fallback, or a stale response invalidating another session. Never expose token. */
export const fetchAuthSessionIdentityApi = async (): Promise<string | null> => {
    const credential = shouldUseStoredAuthToken() ? await readSecureItem(ACCESS_TOKEN_STORAGE_KEY) : { value: null, unavailable: false };
    if (credential.unavailable) throw new Error('Session identity verification unavailable');
    const token = credential.value;
    if (shouldUseStoredAuthToken() && !token) return null;
    const response = await fetchWithTimeout(`${URLAPI}/user/me/`, {
        method: 'GET',
        ...getApiRequestCredentials(),
        ...(!shouldUseStoredAuthToken() ? { cache: 'no-store' as const } : {}),
        headers: { 'Content-Type': 'application/json', ...getCsrfHeader(), ...(token ? { Authorization: `Token ${token}` } : {}) },
    }, DEFAULT_TIMEOUT, { retry: false, authPurpose: 'identity-proof' });
    if (response.status === 401 || response.status === 403) return null;
    if (!response.ok) throw new Error('Session identity verification failed');
    const data = await safeJsonParse<{ id?: unknown }>(response, {});
    const id = typeof data.id === 'number' && Number.isSafeInteger(data.id) ? String(data.id) : data.id;
    if (typeof id !== 'string' || !/^[1-9][0-9]{0,18}$/.test(id)) throw new Error('Session identity verification failed');
    return id;
};
