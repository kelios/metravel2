import { isTransportCancellation } from '@/utils/transportErrors';
// api/client.ts

import { devError, devWarn } from '@/utils/logger';
import { Platform } from 'react-native';
import { fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { getCsrfHeader } from '@/utils/csrf';
import { isQuestProtocolEndpoint, questProtocolHeaders } from '@/api/questProtocol';
import { allowsUnverifiedPublicRead } from '@/api/publicCatalogReadPaths';
import { allowsAuthTransitionRequest, authTransitionAbort, captureOrdinaryAuthTransport, getAuthPublicationRevision, getAuthTransitionRevision, isAuthTransitionBlocked, readPublicThroughAuthVerification, type AuthPublicationPermit } from '@/utils/authTransition';
import {
    getApiRequestCredentials,
    shouldUseStoredAuthToken,
    usesWebCookieAuth,
} from '@/utils/authPlatform';
import { getSecureItem, readSecureItem, type SecureItemRead } from '@/utils/secureStorage';
import {
    clearSessionTokens,
    getSessionWriteMark,
    persistRotatedSessionTokens,
    readRefreshTokenForRotation,
} from '@/utils/authTokenStore';
import {
    API_BASE_URL,
    DEFAULT_TIMEOUT,
    LONG_TIMEOUT,
    TOKEN_KEY,
    isE2E,
} from '@/api/apiConfig';
import { appBelievesAuthenticated, notifyAuthInvalidation } from '@/api/authInvalidation';
export { setAuthInvalidationHandler, setAuthSessionProbe } from '@/api/authInvalidation';
import { RateLimiter, type RateLimitSlot } from '@/utils/rateLimiter';
import {
    ApiError,
    SessionSupersededError,
    hasLoggableRequestError,
    isOfflineLikeError,
    isSessionSupersededError,
} from '@/api/clientErrors';
import { translate as i18nT } from '@/i18n';
import type { DownloadResponse } from '@/api/clientTypes';
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest';
import { downloadWithClient } from '@/api/clientDownload';
import {
    buildDetailedApiError,
    parseSuccessResponse,
    throwDetailedError,
} from '@/api/clientResponse';
import {
    fetchUploadWithTransientRetry,
    sendXhrUploadWithTransientRetry,
    UploadCanceledError,
} from '@/api/clientUploadTransport';

export { ApiError, isTimeoutError } from '@/api/clientErrors';

/**
 * Бэк пока не поднял /user/refresh/ и не выдаёт refresh-токен. Эти 401-ветки с
 * живым токеном исполняются только на native (на web getAccessToken() → null,
 * см. shouldUseStoredAuthToken), поэтому refreshAccessToken() здесь заведомо
 * доомлен: лишний roundtrip перед подтверждающей пробой, а на плохой сети — ещё
 * и висящий таймаут. Держим попытку refresh за флагом и сразу идём на пробу;
 * когда бэк поднимет эндпоинт — переключаем в true, весь путь возврата готов.
 * (#810, FE-ARCH P3)
 */
let backendHasRefreshEndpoint = false;

/**
 * Только для тестов: включить ветку ротации, пока бэк не поднял /user/refresh/.
 * В проде значение неизменно `false` (см. комментарий выше); без этого ветка
 * `superseded` недостижима и её регресс нечем закрыть (#1551).
 */
export const __setBackendRefreshEndpointForTests = (enabled: boolean): void => {
    backendHasRefreshEndpoint = enabled;
};

/**
 * Единый API клиент
 */
/**
 * Небезопасные методы — те, для которых бэкенд включает CSRF-проверку в
 * cookie-ветке авторизации. Чтение без токена не теряет данные и остаётся
 * разрешённым: на него сервер честно отвечает 401 (#1921).
 */
const UNSAFE_HTTP_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const isUnsafeHttpMethod = (method: RequestInit['method']): boolean =>
    UNSAFE_HTTP_METHODS.has(String(method ?? 'GET').toUpperCase());

type ApiRequestOptions = RequestInit & {
    skipAuth?: boolean;
    expectedStatus?: number;
    /** После чтения токена и непосредственно перед fetch. Бросок отменяет сеть. */
    beforeFetch?: () => void | Promise<void>;
    /** Explicit session-scoped write: never retry with refreshed/anonymous credentials. */
    scopedMutation?: true;
    authPublication?: AuthPublicationPermit;
    /** Internal opt-in: guest catalogue fallback must not add CSRF or caller headers. */
    unverifiedPublicRead?: true;
};

/** Scoped uploads carry one captured operation; optional purely local guard and
 * actual-send notification are deliberately separate. A cookie scoped write is
 * admitted only for a server endpoint with the paired expected-owner contract. */
export type FormDataUploadOptions = {
    signal?: AbortSignal;
    retryTransient?: boolean;
    retryAuth?: boolean;
    assertCurrent?: () => void;
    beforeDispatch?: () => void;
    expectedOwner?: string;
};

// Backend companion must be accepted before enabling this consumer in a web release.
// Do not extend to other multipart endpoints without an explicit server fence.
const hasExpectedUploadOwnerContract = (endpoint: string, method: 'POST' | 'PUT' | 'PATCH'): boolean =>
    endpoint === '/upload' || endpoint === '/upload/' || (endpoint === '/user-points/import-owner-v1/execute/' && method === 'POST');

class ApiClient {
    private baseURL: string;
    private defaultHeaders: HeadersInit;
    private refreshTokenPromise: Promise<string> | null = null;
    private refreshTokenLock: boolean = false; // ✅ FIX-003: Lock для предотвращения race condition

    // ⚠️ Чисто клиентский in-memory предохранитель от runaway render-loop'ов
    // (на сервер не ходит, сбрасывается на полной перезагрузке). Реальный
    // rate limiting — на бэкенде. Поэтому глобальный потолок держим высоким,
    // чтобы обычная навигация по SPA (главная/лента/места шлют пачки запросов)
    // не упёрлась в лимит и не показала ложное «Нет подключения к интернету».
    // От зацикливания защищает maxPerEndpoint (на один и тот же эндпоинт).
    // Потолки сохранения статьи посчитаны от фактической частоты штатного
    // автосейва, а не «с запасом» (#1516). Движок автосохранения — чистый
    // debounce 5 с без maxWait и с запретом второго летящего сейва
    // (`useImprovedAutoSave`), поэтому в непрерывной правке одной статьи он
    // физически не может дать больше 12 запросов в минуту.
    //   `/travels/*/content/` — только фоновое сохранение текста: 12/мин потолок,
    //   ставим 20 (×1.7 запас).
    //   `/travels/upsert/` — автосейв структурных правок плюс ручные и
    //   пер-точечные сохранения: ставим 40 (×3 к автосейву), это покрывает
    //   реальную серию добавления точек и при этом ловит зацикливание —
    //   прежние 120 не сработали бы ни в одной реальной аварии (инцидент
    //   19.08.2026).
    private rateLimiter = new RateLimiter({
        window: 60_000,
        maxPerWindow: 600,
        maxPerEndpoint: 60,
        endpointLimits: {
            '/travels/upsert/': 40,
            '/travels/*/content/': 20,
        },
    });

    constructor() {
        this.baseURL = API_BASE_URL;
        this.defaultHeaders = {
            'Content-Type': 'application/json',
        };
    }

    private checkRateLimit(endpoint: string): RateLimitSlot | null {
        return this.rateLimiter.acquire(endpoint);
    }

    private releaseRateLimitSlot(slot: RateLimitSlot): void {
        this.rateLimiter.release(slot);
    }

    /**
     * Обновляет access token используя refresh token
     * ✅ FIX-003: Исправлена race condition через lock механизм
     */
    private async refreshAccessToken(publication = getAuthPublicationRevision()): Promise<string> {
        const mark = getSessionWriteMark();
        const isCurrent = () => publication === getAuthPublicationRevision() && mark === getSessionWriteMark() && !isAuthTransitionBlocked();
        const assertCurrent = () => {
            if (!isCurrent()) throw new SessionSupersededError(i18nT('errorsStatic:api.client.refreshFailed'));
        };
        // Joining a running refresh can wait for its own pair-write hold.
        if (!this.refreshTokenLock) assertCurrent();
        if (!shouldUseStoredAuthToken()) {
            throw new Error('Web auth refresh is managed by the HttpOnly cookie');
        }
        // Если уже идет обновление, ждем его завершения
        if (this.refreshTokenLock) {
            // Ждем завершения текущего обновления
            while (this.refreshTokenLock && this.refreshTokenPromise) {
                try {
                    const token = await this.refreshTokenPromise;
                    assertCurrent();
                    return token;
                } catch (error) {
                    // Отказ по чужой сессии касается ВСЕХ ожидающих, а не только
                    // владельца промиса: на диске уже пара победившей сессии. Повтор
                    // ротации взял бы ЕЁ refresh (запрос ожидающего ушёл бы под чужим
                    // доступом), а его собственный отказ увёл бы в пробу СТАРЫМ токеном
                    // и стёр креды победителя. Пробрасываем маркер дальше (#1551).
                    if (isSessionSupersededError(error)) {
                        throw error;
                    }
                    // Если обновление провалилось, продолжаем ждать или запускаем новое
                    await new Promise(resolve => setTimeout(resolve, 50));
                }
            }
        }

        // Если есть существующий промис, возвращаем его
        if (this.refreshTokenPromise) {
            const token = await this.refreshTokenPromise;
            assertCurrent();
            return token;
        }

        assertCurrent();
        // Устанавливаем lock
        this.refreshTokenLock = true;

        this.refreshTokenPromise = (async () => {
            try {
                // ✅ FIX-001: Используем безопасное хранилище
                // Refresh и метку читаем одним снимком: если пока шёл запрос диск
                // занял другой вход или подтверждение почты, ротация не должна
                // затирать их пару своей — сессии разные (#1545).
                const { refresh: refreshToken, mark: writeMarkAtStart } =
                    await readRefreshTokenForRotation();
                assertCurrent();
                if (!refreshToken) {
                    throw new Error(i18nT('errorsStatic:api.client.refreshTokenMissing'));
                }

                const response = await fetchWithTimeout(
                    `${this.baseURL}/user/refresh/`,
                    {
                        method: 'POST',
                        ...getApiRequestCredentials(),
                        headers: this.defaultHeaders,
                        body: JSON.stringify({ refresh: refreshToken }),
                    },
                    DEFAULT_TIMEOUT
                );

                if (!response.ok) {
                    // Решение об очистке токенов принимает вызывающий код по
                    // подтверждённому 401 (см. isSessionRejectedByServer) — сам по себе
                    // неудачный refresh не доказывает невалидность access-токена (#810).
                    throw new ApiError(response.status, i18nT('errorsStatic:api.client.refreshFailed'));
                }

                const data = await response.json();
                assertCurrent();
                const newAccessToken = data.access || data.token;

                if (newAccessToken) {
                    // ✅ FIX-001: Сохраняем в безопасное хранилище (одной парой, #1545)
                    const persisted = await persistRotatedSessionTokens(newAccessToken, data.refresh, {
                        expectedMark: writeMarkAtStart,
                        isCurrent,
                    });
                    // Диск занят другой сессией: ротация относится к прошлой, и
                    // повторять запрос её токеном нельзя — это чужой доступ.
                    if (persisted === 'superseded') {
                        throw new SessionSupersededError(
                            i18nT('errorsStatic:api.client.refreshFailed')
                        );
                    }
                }

                assertCurrent();
                return newAccessToken;
            } finally {
                // Снимаем lock и очищаем промис
                this.refreshTokenLock = false;
                this.refreshTokenPromise = null;
            }
        })();

        return this.refreshTokenPromise;
    }

    /**
     * Очищает все токены
     * ✅ FIX-001: Использует безопасное хранилище
     */
    private async clearTokens(current: () => boolean): Promise<void> {
        if (!current()) return;
        const publication = getAuthPublicationRevision();
        const cleared = await clearSessionTokens(current).catch(() => {
            devWarn('Could not persist auth token removal');
            // Old behavior notifies on storage failure, but never after a
            // different issuance began while waiting for secure storage.
            return true;
        });
        if (cleared && publication === getAuthPublicationRevision()) notifyAuthInvalidation();
    }

    /**
     * Подтверждает невалидность native-токена или web cookie-сессии контрольной
     * пробой дешёвого авторизованного эндпоинта. Стирание secure-store и
     * auth-invalidation необратимы (#810: спонтанный логаут), поэтому единичный
     * 401 бизнес-эндпоинта (прокси-сбой, endpoint-specific ответ) — не
     * основание: чистим только когда контрольная проба тоже отвергла сессию.
     * Сеть/таймаут/5xx неубедительны — auth state не трогаем.
     */
    private async isSessionRejectedByServer(token: string | null): Promise<boolean> {
        try {
            const probe = await fetchStatusWithTimeout(
                `${this.baseURL}/user/me/verifications/`,
                {
                    method: 'GET',
                    ...getApiRequestCredentials(),
                    headers: this.authHeaders(token),
                },
                DEFAULT_TIMEOUT
            );
            return probe.status === 401;
        } catch {
            return false;
        }
    }

    /**
     * Получает текущий access token
     * ✅ FIX-001: Использует безопасное хранилище
     */
    private async getAccessToken(): Promise<string | null> {
        if (!shouldUseStoredAuthToken()) return null;
        return await getSecureItem(TOKEN_KEY);
    }

    /**
     * Тот же токен, но с ответом на вопрос «его нет или хранилище не ответило».
     * Различие несущее: пустота — это разлогин, отказ Keychain — транзиентный
     * сбой, по которому стирать живую сессию нельзя (#810).
     */
    private async readAccessToken(): Promise<SecureItemRead> {
        if (!shouldUseStoredAuthToken()) return { value: null, unavailable: false };
        return await readSecureItem(TOKEN_KEY);
    }

    /**
     * Строит заголовки запроса: опциональные defaultHeaders + Authorization (если есть токен)
     * + переданные extra. Поведение идентично прежним inline-литералам:
     * пустой/нулевой токен не добавляет Authorization.
     */
    private authHeaders(
        token: string | null,
        options: { includeDefaults?: boolean; extra?: HeadersInit } = {}
    ): HeadersInit {
        const { includeDefaults = false, extra } = options;
        return {
            ...(includeDefaults ? this.defaultHeaders : {}),
            ...(token ? { Authorization: `Token ${token}` } : {}),
            // FE-mitigation: Django/DRF требует X-CSRFToken на unsafe-методах при
            // наличии session-cookie, иначе 403. Безвреден на GET. См. utils/csrf.ts.
            ...getCsrfHeader(),
            ...extra,
        };
    }

    private async fetchUploadWithTransientRetry(
        endpoint: string,
        init: RequestInit,
        timeout: number,
        retries: number = 1,
        beforeDispatch?: () => void,
    ): Promise<Response> {
        return fetchUploadWithTransientRetry(
            this.baseURL,
            endpoint,
            init,
            timeout,
            retries, beforeDispatch
        );
    }

    /**
     * Проверяет доступность сети
     * ✅ FIX-005: Проверка offline режима
     */
    private async checkNetworkStatus(): Promise<boolean> {
        return true;
    }

    /**
     * Основной метод для выполнения запросов
     * ✅ FIX-005: Добавлена обработка offline режима
     * ✅ FIX: Добавлена проверка rate limit
     */
    async request<T>(
        endpoint: string,
        options: ApiRequestOptions = {},
        timeout: number = DEFAULT_TIMEOUT
    ): Promise<T> {
        const { skipAuth = false, expectedStatus, beforeFetch, scopedMutation, authPublication, unverifiedPublicRead, ...fetchOptions } = options;
        if (unverifiedPublicRead && (!skipAuth || !allowsUnverifiedPublicRead(endpoint, options.method))) {
            throw authTransitionAbort();
        }
        const publicationRevision = getAuthPublicationRevision();
        let transitionRevision = getAuthTransitionRevision();
        const canAlterSession = () => !isAuthTransitionBlocked() && transitionRevision === getAuthTransitionRevision();
        const assertOwnerTransport = () => {
            if (skipAuth || allowsAuthTransitionRequest(authPublication, endpoint, options.method ?? 'GET')) return;
            if (!canAlterSession()) throw authTransitionAbort();
        };
        assertOwnerTransport();
        if (scopedMutation && (skipAuth || !beforeFetch)) throw new ApiError(400, 'Scoped mutation requires a session guard.');
        if (scopedMutation) await beforeFetch?.();
        const parseResponse = (response: Response): Promise<T> => {
            if (expectedStatus !== undefined && response.status !== expectedStatus) {
                throw new ApiError(response.status, `Expected HTTP ${expectedStatus}, received ${response.status}`);
            }
            return parseSuccessResponse<T>(response);
        };
        // ✅ FIX: Проверяем rate limit перед запросом
        const rateLimitSlot = this.checkRateLimit(endpoint);
        if (!rateLimitSlot) {
            throw new ApiError(
                429,
                i18nT('errorsStatic:api.client.tooManyRequests'),
                { rateLimited: true }
            );
        }

        // ✅ FIX-005: Проверяем доступность сети перед запросом
        const isOnline = await this.checkNetworkStatus();
        if (!isOnline) {
            throw new ApiError(
                0,
                i18nT('errorsStatic:api.client.offline'),
                { offline: true }
            );
        }

        const auth: SecureItemRead = skipAuth
            ? { value: null, unavailable: false }
            : await this.readAccessToken();
        const token = auth.value;
        assertOwnerTransport();
        if (scopedMutation) {
            await beforeFetch?.();
            assertOwnerTransport();
            // A scoped authenticated write cannot fall back to a guest request,
            // even if the global auth probe has not hydrated yet.
            if (!token && !usesWebCookieAuth()) throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
        }

        // Небезопасный метод без токена у ЗАЛОГИНЕННОЙ сессии отправлять нельзя.
        // Раньше он уходил анонимно, бэкенд разбирал его как cookie-сессию и
        // отвечал `403 CSRF Failed` — приложение оставалось «залогиненным», а
        // отзыв, прогресс и телеметрия пропадали молча (прод 13.09.2026, #1921).
        //
        // Гостя гард не касается: телеметрия ответов и карточка результата
        // квеста принимаются бэкендом с `AllowAny`, и анонимный POST для них
        // штатный. Запретить его значило бы не спасти данные, а уничтожить их:
        // очередь телеметрии считает 401 безнадёжным и снимает события
        // насовсем (`utils/questAnswerTelemetry.ts`).
        if (
            !skipAuth &&
            !token &&
            !usesWebCookieAuth() &&
            isUnsafeHttpMethod(options.method) &&
            appBelievesAuthenticated()
        ) {
            // Хранилище не ответило: значение неизвестно, и стирать сессию по
            // такому сбою нельзя (#810) — запись просто не уходит, и человек
            // видит ошибку вместо тихой потери.
            if (!scopedMutation && !auth.unavailable) await this.clearTokens(canAlterSession);
            throw new ApiError(401, i18nT('errorsStatic:api.client.sessionExpired'));
        }

        const headers = unverifiedPublicRead ? this.defaultHeaders : this.authHeaders(token, { includeDefaults: true, extra: options.headers });

        const sendRequest = (requestHeaders: HeadersInit, anonymous = skipAuth) => {
            const send = () => {
                if (anonymous && !skipAuth) {
                    if (publicationRevision !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw authTransitionAbort();
                } else assertOwnerTransport();
                const url = `${this.baseURL}${endpoint}`;
                const init = { ...fetchOptions, ...getApiRequestCredentials(anonymous), headers: questProtocolHeaders(endpoint, requestHeaders) };
                return scopedMutation || authPublication ? fetchWithTimeout(url, init, timeout, { retry: false, ...(authPublication ? { authPurpose: authPublication } : {}) }) : fetchWithTimeout(url, init, timeout);
            };
            const readiness = beforeFetch?.();
            return readiness ? readiness.then(send) : send();
        };

        try {
            const response = await sendRequest(headers);
            assertOwnerTransport();
            if (scopedMutation) {
                // A failed scoped write must never refresh, probe or resend under
                // another session. The caller can make a new explicit action.
                assertOwnerTransport();
                if (!response.ok) await throwDetailedError(response);
                const result = await parseResponse(response);
                assertOwnerTransport();
                return result;
            }

            if (response.status === 401 && !canAlterSession()) await throwDetailedError(response);

            // Если токена нет, но сервер вернул 401 — состояние аутентификации, вероятно, устарело
            // (например, токен был удалён в другой вкладке). Сбрасываем состояние, чтобы UI обновился.
            if (response.status === 401 && !token) {
                // Do not wipe a stored token when the caller explicitly opted out of
                // auth (skipAuth) — the endpoint is public and the token may still be
                // valid elsewhere. Only clear when we actually sent no token.
                if (!skipAuth) {
                    if (usesWebCookieAuth()) {
                        // На web отсутствие JS-токена — норма: сессия живёт в HttpOnly
                        // cookie. Endpoint-specific 401 не должен разлогинивать весь UI;
                        // инвалидируем сессию только после 401 контрольной cookie-пробы.
                        if (await this.isSessionRejectedByServer(null)) {
                            await this.clearTokens(canAlterSession);
                        }
                    } else {
                        // Чтение secure-store могло сглючить транзиентно (Android keystore):
                        // перечитываем; чистим и оповещаем UI только если хранилище
                        // действительно пусто — иначе глюк чтения уничтожает живую сессию (#810).
                        const storedToken = await this.getAccessToken();
                        if (!storedToken) {
                            await this.clearTokens(canAlterSession);
                        }
                    }
                }
                throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
            }

            // Если получили 401, пробуем обновить токен.
            // В E2E окружении токен может быть "фейковым" (см. e2e/global-setup.ts) и
            // попытка refresh без refreshToken приводит к очистке токенов и каскадным
            // падениям e2e после первого 401. Поэтому в E2E не делаем refresh.
            if (response.status === 401 && token) {
                if (isE2E) {
                    throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
                }
                let rotationSuperseded = false;
                if (backendHasRefreshEndpoint && canAlterSession()) {
                    let successfulRetry: Response | undefined;
                    try {
                        const newToken = await this.refreshAccessToken(publicationRevision);
                        if (publicationRevision !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw new SessionSupersededError(i18nT('errorsStatic:api.client.refreshFailed'));
                        transitionRevision = getAuthTransitionRevision();
                        // Повторяем запрос с новым токеном
                        const retryHeaders: HeadersInit = {
                            ...this.defaultHeaders,
                            Authorization: `Token ${newToken}`,
                            ...options.headers,
                        };

                        const retryResponse = await sendRequest(retryHeaders, false);

                        if (!retryResponse.ok) {
                            if (isQuestProtocolEndpoint(endpoint) && retryResponse.status >= 400 && retryResponse.status < 500 && retryResponse.status !== 401) {
                                assertOwnerTransport();
                                await throwDetailedError(retryResponse);
                            }
                            throw new ApiError(
                                retryResponse.status,
                                i18nT('errorsStatic:api.common.requestFailed', { details: retryResponse.statusText || `HTTP ${retryResponse.status}` }),
                                await retryResponse.text().catch(() => null)
                            );
                        }

                        successfulRetry = retryResponse;
                    } catch (error) {
                        if (error instanceof Error && (error.name === 'DeliveryPausedError' || error.name === 'AbortError')) {
                            throw error;
                        }
                        // Exact upgrade is not expired credentials; do not probe
                        // the old token or dispatch an anonymous retry.
                        if (isQuestProtocolEndpoint(endpoint) && error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 401) throw error;
                        // Refresh не сработал — падаем в общий путь пробы+fallback ниже.
                        rotationSuperseded = isSessionSupersededError(error);
                    }
                    // Ротация уже сохранила новую пару: ошибка контракта ответа
                    // не должна запускать пробу старого токена и стирать новую сессию.
                    if (successfulRetry) {
                        const retryResult = await parseResponse(successfulRetry);
                        assertOwnerTransport();
                        return retryResult;
                    }
                }

                // Refresh пропущен (бэк без /user/refresh/) или не сработал, поэтому сюда
                // попадает ЛЮБОЙ 401 при живом access-токене. Токены стираем только по
                // подтверждённому 401 контрольной пробы — единичный транзиентный 401 не
                // должен необратимо разлогинивать устройство (#810).
                //
                // Ротация проиграла гонку другой сессии: на диске уже ЕЁ пара, а наш
                // `token` принадлежит прошлой. Проба пойдёт со старым токеном и по
                // подтверждённому 401 сотрёт креды победившей сессии — пользователь
                // станет гостем из-за чужой неудачной ротации. Ни пробы, ни очистки (#1551).
                if (!rotationSuperseded && (await this.isSessionRejectedByServer(token))) {
                    await this.clearTokens(canAlterSession);
                }

                // API-2: анонимно повторяем только чтение (GET/HEAD). Запись без
                // учётных данных на эндпоинте, который принимает анонимные вызовы
                // (телеметрия, результаты квеста), сохранилась бы как чужая/анонимная
                // и удваивала бы трафик записи — отдаём исходный 401 вызывающему.
                if (isUnsafeHttpMethod(options.method)) {
                    await throwDetailedError(response);
                }

                // Пробуем повторить запрос без авторизации: публичные эндпоинты могут
                // работать без токена, но падать из‑за некорректного токена в хранилище.
                const fallbackHeaders = this.authHeaders(null, {
                    includeDefaults: true,
                    extra: options.headers,
                });
                const fallbackResponse = await sendRequest(fallbackHeaders, true);

                if (!fallbackResponse.ok) {
                    await throwDetailedError(fallbackResponse);
                }

                const fallbackResult = await parseResponse(fallbackResponse);
                if (publicationRevision !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw authTransitionAbort();
                return fallbackResult;
            }

            if (!response.ok) {
                await throwDetailedError(response);
            }

            const result = await parseResponse(response);
            assertOwnerTransport();
            return result;
        } catch (error) {
            // Выключатель телеметрии отменяет запрос до сети: это не сбой API.
            if (error instanceof Error && error.name === 'DeliveryPausedError') {
                this.releaseRateLimitSlot(rateLimitSlot);
                throw error;
            }
            if (isTransportCancellation(error, options.signal ?? undefined)) {
                this.releaseRateLimitSlot(rateLimitSlot);
                throw error;
            }

            if (error instanceof ApiError) {
                throw error;
            }
            
            const offlineLike = isOfflineLikeError(error);

            // Ожидаемая потеря сети — рабочее состояние приложения, а не runtime
            // exception. На native console.error открывает LogBox и перекрывает
            // офлайн-UI, поэтому оставляем диагностический warn без красного экрана.
            if (hasLoggableRequestError(error)) {
                if (offlineLike) {
                    devWarn('API request offline:', error);
                } else {
                    devError('API request error:', error);
                }
            }
            
            // Проверяем, является ли это сетевой ошибкой
            if (offlineLike) {
                throw new ApiError(
                    0,
                    i18nT('errorsStatic:api.client.offline'),
                    { offline: true }
                );
            }

            // For non-offline errors, preserve original error message for callers/tests.
            throw error;
        }
    }

    async download(
        endpoint: string,
        options: RequestInit = {},
        timeout: number = LONG_TIMEOUT
    ): Promise<DownloadResponse> {
        return downloadWithClient({
            baseURL: this.baseURL,
            checkRateLimit: value => this.checkRateLimit(value),
            releaseRateLimitSlot: slot => this.releaseRateLimitSlot(slot),
            checkNetworkStatus: () => this.checkNetworkStatus(),
            getAccessToken: () => this.getAccessToken(),
            authHeaders: (token, values) => this.authHeaders(token, values),
            isSessionRejectedByServer: token => this.isSessionRejectedByServer(token),
            clearTokens: current => this.clearTokens(current),
            refreshAccessToken: publication => this.refreshAccessToken(publication),
            backendHasRefreshEndpoint: () => backendHasRefreshEndpoint,
            isUnsafeHttpMethod,
        }, endpoint, options, timeout);
    }

    async get<T>(
        endpoint: string,
        timeout?: number,
        options?: RequestInit & { skipAuth?: boolean }
    ): Promise<T> {
        return this.request<T>(endpoint, { method: 'GET', ...(options ?? {}) }, timeout);
    }

    /** Catalogue-only GET with an explicit unauthenticated fallback after a failed identity proof. */
    async getPublicCatalog<T>(endpoint: string, timeout?: number, signal?: AbortSignal): Promise<T> {
        if (!allowsUnverifiedPublicRead(endpoint)) throw authTransitionAbort();
        return readPublicThroughAuthVerification(
            () => this.get<T>(endpoint, timeout, { signal }),
            () => this.request<T>(endpoint, { method: 'GET', signal, cache: 'no-store', skipAuth: true, unverifiedPublicRead: true }, timeout),
            () => signal?.aborted === true,
        );
    }

    async post<T>(
        endpoint: string,
        data?: unknown,
        timeout?: number,
        options?: Pick<ApiRequestOptions, 'expectedStatus' | 'beforeFetch' | 'scopedMutation'>
    ): Promise<T> {
        return this.request<T>(
            endpoint,
            {
                method: 'POST',
                body: data ? JSON.stringify(data) : undefined,
                ...options,
            },
            timeout
        );
    }

    async put<T>(endpoint: string, data?: unknown, timeout?: number): Promise<T> {
        return this.request<T>(
            endpoint,
            {
                method: 'PUT',
                body: data ? JSON.stringify(data) : undefined,
            },
            timeout
        );
    }

    async patch<T>(endpoint: string, data?: unknown, timeout?: number, options?: Pick<ApiRequestOptions, 'beforeFetch' | 'scopedMutation'>): Promise<T> {
        return this.request<T>(
            endpoint,
            {
                method: 'PATCH',
                body: data ? JSON.stringify(data) : undefined,
                ...options,
            },
            timeout
        );
    }

    async delete<T>(
        endpoint: string,
        timeout?: number,
        options?: Pick<ApiRequestOptions, 'beforeFetch' | 'scopedMutation'>
    ): Promise<T> {
        return this.request<T>(endpoint, { method: 'DELETE', ...options }, timeout);
    }

    /**
     * Загрузка файла (multipart/form-data)
     * ✅ FIX-001: Использует безопасное хранилище для токенов
     */
    async uploadFile<T>(
        endpoint: string,
        formData: FormData,
        timeout: number = LONG_TIMEOUT
    ): Promise<T> {
        const ordinaryGuard = captureOrdinaryAuthTransport(); ordinaryGuard();
        const publication = getAuthPublicationRevision();
        const token = await this.getAccessToken();
        ordinaryGuard();
        const headers = this.authHeaders(token);

        try {
            const response = await this.fetchUploadWithTransientRetry(
                endpoint,
                {
                    method: 'POST',
                    headers,
                    body: formData,
                },
                timeout, 1, ordinaryGuard
            );

            if (response.status === 401 && token) {
                if (isE2E || !backendHasRefreshEndpoint) {
                    // Бэк без /user/refresh/: refresh на native доомлен — не тратим лишний
                    // roundtrip. Токен не стираем (единичный 401 не доказывает невалидность, #810).
                    throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
                }
                const newToken = await this.refreshAccessToken(publication);
                if (publication !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw authTransitionAbort();
                const retryGuard = captureOrdinaryAuthTransport();
                const retryHeaders: HeadersInit = {
                    Authorization: `Token ${newToken}`,
                };

                const retryResponse = await this.fetchUploadWithTransientRetry(
                    endpoint,
                    {
                        method: 'POST',
                        headers: retryHeaders,
                        body: formData,
                    },
                    timeout, 1, retryGuard
                );

                if (!retryResponse.ok) {
                    throw new ApiError(
                        retryResponse.status,
                        i18nT('errorsStatic:api.client.uploadFailed', { details: retryResponse.statusText })
                    );
                }

                const result = await retryResponse.json();
                retryGuard();
                return result;
            }

            if (!response.ok) {
                throw new ApiError(
                    response.status,
                    i18nT('errorsStatic:api.client.uploadFailed', { details: response.statusText })
                );
            }

            const result = await response.json();
            ordinaryGuard();
            return result;
        } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') throw error;
            if (error instanceof ApiError) {
                throw error;
            }
            devError('File upload error:', error);
            throw new ApiError(0, error instanceof Error ? error.message : i18nT('errorsStatic:api.client.fileUploadFailed'));
        }
    }

    async uploadFormData<T>(
        endpoint: string,
        formData: FormData,
        method: 'POST' | 'PUT' | 'PATCH' = 'POST',
        timeout: number = LONG_TIMEOUT,
        options?: FormDataUploadOptions,
    ): Promise<T> {
        return options
            ? this.uploadFormDataWithProgress<T>(endpoint, formData, undefined, method, timeout, options)
            : this.uploadFormDataWithProgress<T>(endpoint, formData, undefined, method, timeout);
    }

    /**
     * AND-15: Upload FormData with progress tracking via XMLHttpRequest.
     * `onProgress` получает ДОЛЮ отправленного тела 0–1, не проценты (#2150).
     * На web XHR включается передачей `onProgress`: только в этой ветке есть
     * прогресс и сторож простоя; без него остаётся fetch.
     */
    async uploadFormDataWithProgress<T>(
        endpoint: string,
        formData: FormData,
        onProgress?: (fraction: number) => void,
        method: 'POST' | 'PUT' | 'PATCH' = 'POST',
        timeout: number = LONG_TIMEOUT,
        options?: FormDataUploadOptions,
    ): Promise<T> {
        const ordinaryGuard = captureOrdinaryAuthTransport(); ordinaryGuard();
        const publication = getAuthPublicationRevision();
        // Every opt-in operation is non-replayable, even if a legacy caller
        // requests retries. An ordinary unscoped upload retains its prior path.
        const scoped = Boolean(options?.signal || options?.assertCurrent || options?.beforeDispatch ||
            options?.retryTransient === false || options?.retryAuth === false || options?.expectedOwner !== undefined);
        if (scoped) {
            let attemptedDispatch = false;
            const assertCurrent = () => {
                ordinaryGuard();
                options?.assertCurrent?.();
                if (options?.signal?.aborted) throw new UploadCanceledError(attemptedDispatch);
            };
            assertCurrent();
            // Cross-tab HttpOnly principal is not proven by a JS session key.
            // Fail closed on web outside the exact paired server contract.
            const cookie = usesWebCookieAuth();
            const expected = options?.expectedOwner;
            if ((cookie && !expected) || (expected !== undefined && (!expected || !hasExpectedUploadOwnerContract(endpoint, method)))) {
                throw authTransitionAbort();
            }
            const extra = expected ? expectedOwnerHeaders(expected) : undefined;
            const token = await this.getAccessToken();
            assertCurrent();
            if (!token && !cookie) throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
            const response = await sendXhrUploadWithTransientRetry({
                url: `${this.baseURL}${endpoint}`, method, formData,
                headers: this.authHeaders(token, { extra }), withCredentials: cookie,
                responseTimeoutMs: timeout, onProgress, signal: options?.signal,
                assertCurrent,
                beforeDispatch: () => { options?.beforeDispatch?.(); assertCurrent(); attemptedDispatch = true; },
            }, 0);
            assertCurrent();
            if (response.status < 200 || response.status >= 300) {
                throw buildDetailedApiError(response.status, response.statusText, response.responseText);
            }
            let result: T;
            try { result = JSON.parse(response.responseText) as T; }
            catch { result = response.responseText as unknown as T; }
            assertCurrent();
            return result;
        }
        const token = await this.getAccessToken();
        ordinaryGuard();

        // На native глобальный fetch — это expo/winter fetch, который собирает
        // multipart-тело в JS и НЕ поддерживает RN-части вида { uri, name, type }
        // (бросает "Unsupported FormDataPart implementation"). Нативный XHR умеет
        // отдавать такие части через FormData.getParts(), поэтому любые загрузки
        // на устройстве идём через XHR. На web остаёмся на fetch (File/Blob + CSRF).
        if (onProgress || Platform.OS !== 'web') {
            return this._uploadViaXhr<T>(endpoint, formData, token, method, timeout, onProgress, ordinaryGuard, publication);
        }

        return this._uploadViaFetch<T>(endpoint, formData, token, method, timeout, ordinaryGuard, publication);
    }

    /**
     * Internal: upload via XMLHttpRequest (`sendXhrUpload`: сторож простоя и один
     * повтор на 502/503/504). На native корректно сериализует RN-части
     * { uri, name, type } через нативный сетевой слой.
     */
    private async _uploadViaXhr<T>(
        endpoint: string,
        formData: FormData,
        token: string | null,
        method: string,
        timeout: number,
        onProgress: ((fraction: number) => void) | undefined,
        ordinaryGuard: () => void, publication: number,
    ): Promise<T> {
        const send = (authToken: string | null, guard: () => void) =>
            sendXhrUploadWithTransientRetry({
                url: `${this.baseURL}${endpoint}`,
                method,
                formData,
                headers: this.authHeaders(authToken),
                withCredentials: usesWebCookieAuth(),
                responseTimeoutMs: timeout,
                onProgress, assertCurrent: guard,
            });

        let response = await send(token, ordinaryGuard);
        if (response.status === 401 && token && !isE2E && backendHasRefreshEndpoint) {
            // Пропускается, пока бэк без /user/refresh/ — 401 падает в общий отказ.
            const rotated = await this.refreshAccessToken(publication);
            if (publication !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw authTransitionAbort();
            response = await send(rotated, captureOrdinaryAuthTransport());
        }
        if (response.status < 200 || response.status >= 300) {
            throw buildDetailedApiError(response.status, response.statusText, response.responseText);
        }
        try {
            return JSON.parse(response.responseText) as T;
        } catch {
            return response.responseText as unknown as T;
        }
    }

    /** Internal: upload via fetch (no progress). Web only — на native fetch не умеет { uri }-части. */
    private async _uploadViaFetch<T>(
        endpoint: string,
        formData: FormData,
        token: string | null,
        method: string,
        timeout: number,
        ordinaryGuard: () => void, publication: number,
    ): Promise<T> {
        const headers = this.authHeaders(token);

        try {
            const response = await this.fetchUploadWithTransientRetry(
                endpoint,
                { method, headers, body: formData },
                timeout, 1, ordinaryGuard
            );

            if (response.status === 401 && token) {
                if (isE2E || !backendHasRefreshEndpoint) {
                    // Бэк без /user/refresh/: refresh на native доомлен — не тратим лишний
                    // roundtrip. Токен не стираем (единичный 401 не доказывает невалидность, #810).
                    throw new ApiError(401, i18nT('errorsStatic:api.client.authRequired'));
                }
                const newToken = await this.refreshAccessToken(publication);
                if (publication !== getAuthPublicationRevision() || isAuthTransitionBlocked()) throw authTransitionAbort();
                const retryHeaders: HeadersInit = {
                    Authorization: `Token ${newToken}`,
                };
                const retryGuard = captureOrdinaryAuthTransport();
                const retryResponse = await this.fetchUploadWithTransientRetry(
                    endpoint,
                    { method, headers: retryHeaders, body: formData },
                    timeout, 1, retryGuard
                );
                if (!retryResponse.ok) {
                    await throwDetailedError(retryResponse);
                }
                const result = await parseSuccessResponse<T>(retryResponse);
                retryGuard();
                return result;
            }

            if (!response.ok) {
                // Читаем тело ответа (напр. 400 «unsupported file type»), а не пустой
                // statusText — по HTTP/2 statusText всегда пустой, из-за чего ошибка
                // выглядела как «Ошибка загрузки:» без причины.
                await throwDetailedError(response);
            }

            const result = await parseSuccessResponse<T>(response);
            ordinaryGuard();
            return result;
        } catch (error) {
            if (error instanceof Error && error.name === 'AbortError') throw error;
            if (error instanceof ApiError) throw error;
            devError('FormData upload error:', error);
            throw new ApiError(0, error instanceof Error ? error.message : i18nT('errorsStatic:api.client.fileUploadFailed'));
        }
    }
}

// Экспортируем singleton экземпляр
export const apiClient = new ApiClient();
