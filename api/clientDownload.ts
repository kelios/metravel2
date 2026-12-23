import { devError } from '@/utils/logger';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getApiRequestCredentials, usesWebCookieAuth } from '@/utils/authPlatform';
import { authTransitionAbort, captureOrdinaryAuthTransport, getAuthPublicationRevision, getAuthTransitionRevision, isAuthTransitionBlocked } from '@/utils/authTransition';
import { ApiError, SessionSupersededError, isOfflineLikeError, isSessionSupersededError } from '@/api/clientErrors';
import { parseDownloadResponse } from '@/api/clientResponse';
import { isE2E } from '@/api/apiConfig';
import type { DownloadResponse } from '@/api/clientTypes';
import type { RateLimitSlot } from '@/utils/rateLimiter';
import { translate as i18nT } from '@/i18n';

type DownloadDependencies = {
    baseURL: string;
    checkRateLimit: (endpoint: string) => RateLimitSlot | null;
    releaseRateLimitSlot: (slot: RateLimitSlot) => void;
    checkNetworkStatus: () => Promise<boolean>;
    getAccessToken: () => Promise<string | null>;
    authHeaders: (token: string | null, options?: { includeDefaults?: boolean; extra?: HeadersInit }) => HeadersInit;
    isSessionRejectedByServer: (token: string | null) => Promise<boolean>;
    clearTokens: (current: () => boolean) => Promise<void>;
    refreshAccessToken: (publication?: number) => Promise<string>;
    backendHasRefreshEndpoint: () => boolean;
    isUnsafeHttpMethod: (method: RequestInit['method']) => boolean;
};

/** The client retains its own rate slots, token rotation and auth state. This
 * leaf owns only the complete download transport and response lifecycle. */
export async function downloadWithClient(dependencies: DownloadDependencies, endpoint: string,
    options: RequestInit, timeout: number): Promise<DownloadResponse> {
    const ordinaryGuard = captureOrdinaryAuthTransport(); ordinaryGuard();
    const publicationRevision = getAuthPublicationRevision();
    const transitionRevision = getAuthTransitionRevision();
    const canAlterSession = () => !isAuthTransitionBlocked() && transitionRevision === getAuthTransitionRevision();
    const rateLimitSlot = dependencies.checkRateLimit(endpoint);
    if (!rateLimitSlot) {
        throw new ApiError(
            429,
            i18nT('errorsStatic:api.client.tooManyRequests'),
            { rateLimited: true }
        );
    }

    const isOnline = await dependencies.checkNetworkStatus();
    if (!isOnline) {
        throw new ApiError(
            0,
            i18nT('errorsStatic:api.client.offline'),
            { offline: true }
        );
    }

    const token = await dependencies.getAccessToken();
    ordinaryGuard();
    const headers = dependencies.authHeaders(token, { extra: options.headers });

    try {
        const resp = await fetchWithTimeout(
            `${dependencies.baseURL}${endpoint}`,
            {
                ...options,
                ...getApiRequestCredentials(),
                method: options.method || 'GET',
                headers,
            },
            timeout
        );

        ordinaryGuard();
        if (resp.status === 401 && !canAlterSession()) return await parseDownloadResponse(resp);
        if (resp.status === 401 && !token) {
            if (usesWebCookieAuth()) {
                // См. request(): единичный 401 download-эндпоинта не доказывает,
                // что HttpOnly-cookie сессия целиком умерла.
                if (await dependencies.isSessionRejectedByServer(null)) {
                    await dependencies.clearTokens(canAlterSession);
                }
            } else {
                // См. request(): чистим только если secure-store реально пуст (#810).
                const storedToken = await dependencies.getAccessToken();
                if (!storedToken) {
                    await dependencies.clearTokens(canAlterSession);
                }
            }
            throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
        }

        if (resp.status === 401 && token) {
            if (isE2E) {
                throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
            }
            let rotationSuperseded = false;
            if (dependencies.backendHasRefreshEndpoint() && canAlterSession()) {
                try {
                    const newToken = await dependencies.refreshAccessToken(publicationRevision);
                    if (publicationRevision !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw new SessionSupersededError(i18nT('errorsStatic:api.client.refreshFailed'));
                    const retryHeaders: HeadersInit = {
                        Authorization: `Token ${newToken}`,
                        ...options.headers,
                    };
                    const retryGuard = captureOrdinaryAuthTransport();
                    const retryResp = await fetchWithTimeout(
                        `${dependencies.baseURL}${endpoint}`,
                        {
                            ...options,
                            ...getApiRequestCredentials(),
                            method: options.method || 'GET',
                            headers: retryHeaders,
                        },
                        timeout
                    );
                    const result = await parseDownloadResponse(retryResp);
                    retryGuard();
                    return result;
                } catch (error) {
                    if (error instanceof Error && error.name === 'AbortError') throw error;
                    // Refresh не сработал — падаем в путь пробы+fallback ниже.
                    rotationSuperseded = isSessionSupersededError(error);
                }
            }

            // См. request(): токены стираем только по подтверждённому 401 пробы (#810).
            //
            // Ротация проиграла гонку другой сессии: на диске уже ЕЁ пара, а наш
            // `token` принадлежит прошлой. Проба пойдёт со старым токеном и по
            // подтверждённому 401 сотрёт креды победившей сессии — пользователь
            // станет гостем из-за чужой неудачной ротации. Ни пробы, ни очистки (#1551).
            if (!rotationSuperseded && (await dependencies.isSessionRejectedByServer(token))) {
                await dependencies.clearTokens(canAlterSession);
            }
            // API-2: см. request() — небезопасный метод анонимно не повторяем.
            if (dependencies.isUnsafeHttpMethod(options.method)) {
                return await parseDownloadResponse(resp);
            }
            if (publicationRevision !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw authTransitionAbort();
            const fallbackHeaders = dependencies.authHeaders(null, { extra: options.headers });
            const fallbackResp = await fetchWithTimeout(
                `${dependencies.baseURL}${endpoint}`,
                {
                    ...options,
                    ...getApiRequestCredentials(true),
                    method: options.method || 'GET',
                    headers: fallbackHeaders,
                },
                timeout
            );
            const fallbackResult = await parseDownloadResponse(fallbackResp);
            if (publicationRevision !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw authTransitionAbort();
            return fallbackResult;
        }

        const result = await parseDownloadResponse(resp);
        ordinaryGuard();
        return result;
    } catch (error) {
        const errorName = error instanceof Error ? error.name : '';
        const errorMessage = error instanceof Error ? error.message : String(error);
        const isAbortError =
            errorName === 'AbortError' ||
            (typeof options.signal !== 'undefined' && options.signal?.aborted === true) ||
            // Отменённый/прерванный fetch (в т.ч. expo "Fetch request has been
            // canceled") — это не ошибка, не логируем и не маппим в offline.
            /\b(aborted|cancell?ed)\b/i.test(errorMessage);
        if (isAbortError) {
            // Отменённая загрузка не должна тратить лимит эндпоинта — возвращаем слот (как в request()).
            dependencies.releaseRateLimitSlot(rateLimitSlot);
            throw error;
        }

        if (error instanceof ApiError) throw error;
        devError('API download error:', error);

        if (isOfflineLikeError(error)) {
            throw new ApiError(
                0,
                i18nT('errorsStatic:api.client.offline'),
                { offline: true }
            );
        }

        throw error;
    }
}
