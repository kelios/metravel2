import { translate as i18nT } from '@/i18n'
import { allowsAuthTransitionRequest, authTransitionAbort, getAuthTransitionRevision, isAuthTransitionBlocked, type AuthRequestPurpose } from '@/utils/authTransition';
// src/utils/fetchWithTimeout.ts
// ✅ Общая утилита для fetch с таймаутом

/**
 * Выполняет fetch запрос с таймаутом
 * @param url - URL для запроса
 * @param options - Опции запроса (может включать signal для отмены)
 * @param timeout - Таймаут в миллисекундах (по умолчанию 10000)
 * @returns Promise<Response>
 */
// Ошибка нашего таймаута. Имя 'TimeoutError' позволяет retry-предикатам отличать
// её от внешней отмены ('AbortError', напр. анмаунт/cancel запроса React Query) и
// не ретраить — повтор зависшего бэка лишь утроит мёртвое ожидание под спиннером.
// Текст сохранён для обратной совместимости (глобальный retry матчит по сообщению).
function createTimeoutError(timeout: number): Error {
    const err = new Error(i18nT('shared:utils.fetchWithTimeout.prevysheno_vremya_ozhidaniya_value1_ms_popro_7f165b76', { value1: timeout }));
    err.name = 'TimeoutError';
    return err;
}

const createAbortError = (): Error => {
    if (typeof DOMException !== 'undefined') {
        return new DOMException('Aborted', 'AbortError') as unknown as Error;
    }
    const err = new Error('Aborted');
    err.name = 'AbortError';
    return err;
};

export type FetchRetryPolicy = { retry?: boolean; authPurpose?: AuthRequestPurpose };

async function fetchWithTimeoutLifecycle<Result>(
    url: string,
    options: RequestInit,
    timeout: number,
    consume: (response: Response, signal: AbortSignal) => Result | Promise<Result>,
    policy: FetchRetryPolicy = {}
): Promise<Result> {
    const transitionRevision = getAuthTransitionRevision();
    const method = options.method ?? 'GET';
    // All current first-party credential-capable API adapters either explicitly
    // include web cookies or attach a native Authorization header. Default
    // same-origin /api fetches may carry cookies too. Truly anonymous calls
    // explicitly omit credentials and must not be made private by this guard.
    const headers = options.headers;
    const hasAuthorization = typeof Headers === 'function' && headers instanceof Headers
        ? headers.has('authorization') : Array.isArray(headers)
            ? headers.some(([key]) => key.toLowerCase() === 'authorization')
            : Boolean(headers && Object.keys(headers).some(key => key.toLowerCase() === 'authorization'));
    let apiPath = false;
    try { apiPath = new URL(url, 'https://local.invalid').pathname.startsWith('/api/'); } catch { /* malformed URL falls through to fetch */ }
    const credentialBearing = options.credentials === 'include' || hasAuthorization || (apiPath && options.credentials !== 'omit');
    const assertAuthDispatch = () => {
        if (!credentialBearing || allowsAuthTransitionRequest(policy.authPurpose, url, method)) return;
        if (isAuthTransitionBlocked() || transitionRevision !== getAuthTransitionRevision()) throw authTransitionAbort();
    };
    const shouldRetryLocalApiProxy502 = (candidateUrl: string, init: RequestInit): boolean => {
        if (typeof window === 'undefined') return false;
        if (window.location?.hostname !== 'localhost' && window.location?.hostname !== '127.0.0.1') {
            return false;
        }
        try {
            const parsed = new URL(candidateUrl, window.location.origin);
            if (parsed.origin !== window.location.origin) return false;
            if (!parsed.pathname.startsWith('/api/')) return false;
            const method = String(init.method || 'GET').toUpperCase();
            return ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
        } catch {
            return false;
        }
    };
    const externalSignal = options.signal;
    if (externalSignal?.aborted) {
        throw createAbortError();
    }

    const controller = new AbortController();
    let didTimeout = false;
    const timeoutId = setTimeout(() => {
        didTimeout = true;
        controller.abort();
    }, timeout);
    let cleanupExternalAbort: (() => void) | undefined;

    // Если есть внешний signal, слушаем его для отмены
    if (externalSignal) {
        const abortHandler = () => controller.abort();
        externalSignal.addEventListener('abort', abortHandler);
        cleanupExternalAbort = () => externalSignal.removeEventListener('abort', abortHandler);
        if (externalSignal.aborted) {
            abortHandler();
        }
    }

    const runFetch = async (): Promise<Response> => {
        assertAuthDispatch();
        if (externalSignal?.aborted || controller.signal.aborted) {
            throw createAbortError();
        }
        return await fetch(url, {
            ...options,
            signal: controller.signal,
        });
    };

    try {
        let response = await runFetch();
        if (policy.retry !== false && response.status === 502 && shouldRetryLocalApiProxy502(url, options)) {
            response = await runFetch();
        }
        assertAuthDispatch();
        // Keep the same deadline and external abort listener until this consumer finishes.
        const result = await consume(response, controller.signal);
        assertAuthDispatch();
        return result;
    } catch (error: unknown) {
        const errObj = error as { code?: string; message?: string; name?: string } | null;
        const isPrematureCloseError =
            errObj?.code === 'ERR_STREAM_PREMATURE_CLOSE' ||
            errObj?.message === 'Premature close';

        // In Node (SSR/tests/scripts), abrupt socket closure can bubble up as
        // ERR_STREAM_PREMATURE_CLOSE. Treat it as a transient network failure
        // unless it was caused by our timeout abort.
        if (isPrematureCloseError) {
            if (didTimeout) {
                throw createTimeoutError(timeout);
            }
            throw new Error(
                i18nT('shared:utils.fetchWithTimeout.setevoe_soedinenie_bylo_prervano_pri_zaprose_20fc1cf2', { value1: url })
            );
        }

        // Browsers often throw `TypeError: Failed to fetch` for DNS/connection/CORS issues.
        // Provide a more actionable message while preserving the original error as a cause.
        const message = String(errObj?.message ?? '');
        if (error instanceof TypeError && /failed to fetch/i.test(message)) {
            const err = new Error(
                `Network error while fetching ${url}. ` +
                  `Is the API server running and reachable from this device/browser?`
            );
            (err as Error & { cause?: unknown }).cause = error;
            throw err;
        }
        if (errObj?.name === 'AbortError') {
            if ((error as { authTransitionCanceled?: boolean } | null)?.authTransitionCanceled) throw error;
            // Если отмена произошла из-за внешнего signal, пробрасываем оригинальную ошибку
            if (externalSignal?.aborted) {
                throw error;
            }
            throw createTimeoutError(timeout);
        }
        throw error;
    } finally {
        clearTimeout(timeoutId);
        cleanupExternalAbort?.();
    }
}

/** Default callers retain the untouched Response and may read its body themselves. */
export function fetchWithTimeout(
    url: string,
    options: RequestInit = {},
    timeout: number = 10000,
    policy: FetchRetryPolicy = {}
): Promise<Response> {
    return fetchWithTimeoutLifecycle(url, options, timeout, response => response, policy);
}

/** Status-only probes finish the actual body before releasing deadline/abort ownership. */
export function fetchStatusWithTimeout(
    url: string,
    options: RequestInit = {},
    timeout: number = 10000
): Promise<Pick<Response, 'status' | 'ok'>> {
    return fetchWithTimeoutLifecycle(url, options, timeout, async response => {
        await response.arrayBuffer();
        return { status: response.status, ok: response.ok };
    });
}

/** JSON proof readers keep the request's deadline and abort ownership through the actual body.
 * Do not change the unread-Response contract of existing fetchWithTimeout callers. */
export function fetchJsonWithTimeout(
    url: string,
    options: RequestInit,
    timeout: number,
    policy: FetchRetryPolicy,
    validateResponse: (response: Response) => void,
): Promise<unknown> {
    return fetchWithTimeoutLifecycle(url, options, timeout, async (response, signal) => {
        if (signal.aborted) throw createAbortError();
        validateResponse(response);
        // Some native fetch/body implementations don't reject json() when
        // their signal aborts after headers. Bound our consumer regardless,
        // while the same controller still cancels the real request.
        let onAbort!: () => void;
        const aborted = new Promise<never>((_resolve, reject) => {
            onAbort = () => reject(createAbortError());
            signal.addEventListener('abort', onAbort, { once: true });
            if (signal.aborted) onAbort();
        });
        try {
            return await Promise.race([aborted, Promise.resolve().then(() => {
                if (signal.aborted) throw createAbortError();
                return response.json();
            })]);
        } finally {
            signal.removeEventListener('abort', onAbort);
        }
    }, policy);
}
