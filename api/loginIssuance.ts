// Only explicit credential issuance may negotiate a recovery binding. A restored
// session cannot mint a replacement proof just by presenting the old token.
import { API_BASE_URL, DEFAULT_TIMEOUT } from '@/api/apiConfig';
import { getApiRequestCredentials, shouldUseStoredAuthToken } from '@/utils/authPlatform';
import { authTransitionAbort, getAuthTransitionRevision, isAuthPublicationInProgress } from '@/utils/authTransition';
import { getCsrfHeader } from '@/utils/csrf';
import { fetchJsonWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout';
import {
    closeLoginRecovery, isLoginId, noteUnmirroredLogin, notifyCookieChange, readInstallation, withLoginLock, writeBinding, writeInstallation, type LoginBinding,
} from '@/utils/loginBinding';
import { safeJsonParse } from '@/utils/safeJsonParse';

type Endpoint = '/user/login/' | '/user/google-login/' | '/user/apple-login/' | '/user/facebook-login/'
    | '/user/facebook-login/complete/confirm/' | '/user/confirm-registration/';
type Issuance<T> = { response: Response; data: T; binding?: LoginBinding };
const issuePolicy = { retry: false, authPurpose: 'issuance' } as const;
const isHeader = (value: unknown): value is string =>
    typeof value === 'string' && /^[!-~]{1,4096}$/.test(value);

const post = (body: string, extra?: Record<string, string>): RequestInit => ({
    method: 'POST',
    ...getApiRequestCredentials(),
    ...(extra && !shouldUseStoredAuthToken() ? { cache: 'no-store' as const, redirect: 'error' as const } : {}),
    headers: { 'Content-Type': 'application/json', ...getCsrfHeader(), ...extra },
    body,
});

async function negotiate(native: boolean, installed: string | null): Promise<Record<string, string> | null> {
    const protocol = { 'X-MeTravel-Login-Protocol': native ? 'header-v1' : 'cookie-v1' };
    if (installed !== null && !isHeader(installed)) return null;
    const value = await fetchJsonWithTimeout(`${API_BASE_URL}/user/login-installation/`, post('{}', {
        ...protocol, ...(installed ? { 'X-MeTravel-Installation': installed } : {}),
    }), DEFAULT_TIMEOUT, { retry: false, authPurpose: 'installation' }, response => {
        if (response.status !== 200 || response.redirected) throw new Error('Installation unavailable');
    }) as { challenge?: unknown; installation?: unknown } | null;
    if (!isHeader(value?.challenge)) return null;
    const headers: Record<string, string> = { ...protocol, 'X-MeTravel-Login-Challenge': value.challenge };
    if (native) {
        if (!isHeader(value.installation) || (installed && installed !== value.installation)) return null;
        if (!installed) await writeInstallation(value.installation);
        headers['X-MeTravel-Installation'] = value.installation;
    }
    return headers;
}

type Wire = { id?: unknown; userId?: unknown; login_id?: unknown; login_proof?: unknown; cookieSession?: unknown };

async function send<T extends object>(
    url: string, body: string, headers: Record<string, string> | null, installed: string | null, active: boolean,
): Promise<{ response: Response; payload: Wire & T }> {
    if (!active) {
        // Direct clients without a publication retain the original parser.
        const response = await fetchWithTimeout(url, post(body), DEFAULT_TIMEOUT, issuePolicy);
        // Keep the 429 activation path body-free. Its only evidence is Retry-After.
        const payload = response.status === 429 && url.endsWith('/confirm-registration/')
            ? {} : await safeJsonParse(response, {});
        return { response, payload: payload as Wire & T };
    }
    // Never log a malformed response. The generic parser includes a body excerpt
    // in development and negotiated responses can contain an installation proof.
    // Even legacy fallback holds the browser lock until the body settles.
    // Forward a known installation so legacy success can retire its old proof.
    const extra = headers ?? (isHeader(installed) ? { 'X-MeTravel-Installation': installed } : undefined);
    const rateLimited = new Error('Activation rate limited');
    let response: Response | undefined;
    let payload: unknown;
    try {
        payload = await fetchJsonWithTimeout(url, post(body, extra), DEFAULT_TIMEOUT, issuePolicy, res => {
            if (res.redirected) throw new Error('Unexpected issuance redirect');
            response = res;
            if (res.status === 200 && !shouldUseStoredAuthToken()) notifyCookieChange(true);
            if (res.status === 429 && url.endsWith('/confirm-registration/')) throw rateLimited;
        });
    } catch (error) {
        if (!response) throw error;
        if (error !== rateLimited && !(error instanceof SyntaxError)) throw error;
    }
    if (!response) throw new Error('Missing issuance response');
    return { response, payload: (payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {}) as Wire & T };
}

export async function fetchLoginWithTimeout<T extends object>(endpoint: Endpoint, body: string): Promise<Issuance<T>> {
    const url = API_BASE_URL + endpoint;
    const active = isAuthPublicationInProgress();
    const revision = getAuthTransitionRevision();
    const issue = async (locked: boolean): Promise<Issuance<T>> => {
        const native = shouldUseStoredAuthToken();
        // Fall back only BEFORE dispatch of the credential-bearing POST.
        const installed = native && locked ? await readInstallation().catch(() => undefined) : null;
        const headers = locked && installed !== undefined ? await negotiate(native, installed).catch(() => null) : null;
        if (revision !== getAuthTransitionRevision()) throw authTransitionAbort();
        const { response, payload } = await send<T>(url, body, headers, installed ?? null, active);
        const { login_id: loginId, login_proof: proof, cookieSession: _untrusted, ...fields } = payload;
        // Cookie sessions never hand credential fields to JS callers.
        const { token: _token, userToken: _userToken, refresh: _refresh, refreshToken: _refreshToken, ...identity } = fields as Record<string, unknown>;
        const data = (headers && !native ? identity : fields) as T;
        if (response.status !== 200) {
            // 202 carries password-setup instructions, never an issued session.
            if (active && response.ok && !(endpoint === '/user/confirm-registration/' && response.status === 202)) {
                return { response, data: {} as T };
            }
            return { response, data };
        }

        const id = endpoint === '/user/confirm-registration/' ? payload.userId : payload.id;
        const owner = typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? String(id) : null;
        let binding: LoginBinding | undefined;
        if (headers && owner && isLoginId(loginId)) {
            if (!native) binding = { owner, loginId };
            else if (isHeader(proof)) binding = { owner, loginId, proof };
        }
        // The cookie has already changed. Serialize its non-secret mirror in the
        // same lock, even on legacy success. A stale local ID fails server proof.
        if (active && !native) {
            if (locked) await writeBinding(binding ?? null).catch(closeLoginRecovery);
            else noteUnmirroredLogin(null);
        }
        if (revision !== getAuthTransitionRevision()) throw authTransitionAbort();
        return { response, data: headers && !owner ? {} as T : data, binding };
    };
    return active ? withLoginLock(issue) : issue(false);
}
