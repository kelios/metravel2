import { Travel } from '@/types/types';
import { apiClient } from '@/api/client';
import { fetchPublicWithSession } from '@/api/publicFetchWithSession';
import { useAuthStore } from '@/stores/authStore';
import type { NearLocationParams } from '@/api/quests';
import { devError, devWarn } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { retry, isRetryableError } from '@/utils/retry';
import { getSecureItem } from '@/utils/secureStorage';
import {
    getApiRequestCredentials,
    hasUsableAuthCredential,
    shouldUseStoredAuthToken,
} from '@/utils/authPlatform';
import {
    isRecoverablePublicStaleError,
    readPublicStalePayload,
    savePublicStalePayload,
} from '@/utils/publicStaleCache';
import { normalizeTravelItem } from './travelsNormalize';
import { expandCatalogSearchQuery } from '@/utils/catalogSearchAliases';
import { takeTravelListPreload } from '@/utils/travelListPreload';
import { translate as i18nT } from '@/i18n';
import {
    LONG_TIMEOUT,
    formatHttpStatus,
    TOKEN_KEY,
    GET_TRAVELS,
    GET_RANDOM_TRAVELS,
    GET_TRAVEL_FACETS,
    filterPublished,
    coerceTotal,
    normalizeNumericFilterArray,
    extractSortQueryParams,
    buildWhereQueryParams,
    TRAVEL_SORT_QUERY_KEYS,
    unwrapTravelsList,
    isInvalidPagePayload,
    hasKnownListArrays,
    isAbortError,
    applyPublishModeration,
    isPendingReviewQuery,
    isUnpublishedQuery,
} from './travelQueryShared';

export type TravelFacetItem = {
    id: string | number;
    name: string;
    count: number;
};

export type TravelFacetsResponse = {
    total: number;
    facets: Record<string, TravelFacetItem[]>;
};

const createTravelQueryError = (message: string, status?: number) => {
    const error = new Error(message) as Error & { status?: number };
    if (typeof status === 'number') {
        error.status = status;
    }
    return error;
};

export const fetchTravelFacets = async (
    search: string,
    urlParams: Record<string, unknown>,
    options?: { signal?: AbortSignal; suppressErrors?: boolean }
): Promise<TravelFacetsResponse> => {
    try {
        const whereObject: Record<string, unknown> = {};
        const isPendingReview = isPendingReviewQuery(urlParams);
        const needsAuth = isPendingReview || isUnpublishedQuery(urlParams);

        const isUserScoped = urlParams?.user_id !== undefined && urlParams?.user_id !== null;
        if (isUserScoped) {
            if (urlParams?.moderation !== undefined) {
                whereObject.moderation = urlParams.moderation;
            }
            if (urlParams?.publish !== undefined) {
                whereObject.publish = urlParams.publish;
            }
        } else {
            applyPublishModeration(whereObject, urlParams, { publish: 1, moderation: 1 });
        }

        const arrayFields = ['countries', 'categories', 'transports', 'companions', 'complexity', 'month', 'over_nights_stay', 'categoryTravelAddress'];
        arrayFields.forEach((field) => {
            if (urlParams[field]) {
                const normalized = normalizeNumericFilterArray(urlParams[field]);
                if (normalized.length > 0) {
                    whereObject[field] = normalized;
                }
            }
        });

        if (urlParams?.year !== undefined && urlParams?.year !== null) {
            const yearStr = String(urlParams.year).trim();
            if (yearStr !== '') {
                whereObject.year = yearStr;
            }
        }

        const handledKeys = new Set<string>([
            ...arrayFields, 'year', 'moderation', 'publish', 'publication_status', 'includeDrafts', ...TRAVEL_SORT_QUERY_KEYS,
        ]);
        Object.entries(urlParams || {}).forEach(([key, value]) => {
            if (handledKeys.has(key)) return;
            if (value === undefined || value === null || value === '') return;
            if (Array.isArray(value) && value.length === 0) return;
            whereObject[key] = value;
        });

        const searchParams: Record<string, string> = {
            where: JSON.stringify(whereObject),
        };
        if (search !== undefined) {
            searchParams.query = expandCatalogSearchQuery(search) || '';
        }

        const url = `${GET_TRAVEL_FACETS}?${new URLSearchParams(searchParams).toString()}`;
        const authToken = needsAuth && shouldUseStoredAuthToken()
            ? await getSecureItem(TOKEN_KEY)
            : null;
        const init: RequestInit = {
            ...getApiRequestCredentials(!needsAuth),
            ...(authToken ? { headers: { Authorization: `Token ${authToken}` } } : {}),
            ...(options?.signal ? { signal: options.signal } : {}),
        };
        const requestFacets = () => !needsAuth && useAuthStore.getState().isAuthenticated
            ? fetchPublicWithSession(url, { signal: options?.signal }, LONG_TIMEOUT)
            : fetchWithTimeout(url, init, LONG_TIMEOUT);

        const res = options?.signal
            ? await requestFacets()
            : await retry(
                requestFacets,
                { maxAttempts: 2, delay: 1000, shouldRetry: (error) => isRetryableError(error) }
            );

        if (!res.ok) {
            throw createTravelQueryError(`Travel facets request failed (HTTP ${res.status})`, res.status);
        }

        const payload = await safeJsonParse<Record<string, unknown>>(res, {});
        const rawTotal = payload?.total;
        const total = coerceTotal(rawTotal, NaN);
        const rawFacets = payload?.facets;
        if (
            (typeof rawTotal !== 'number' && typeof rawTotal !== 'string') ||
            (typeof rawTotal === 'string' && rawTotal.trim() === '') ||
            !Number.isInteger(total) || total < 0 ||
            !rawFacets || typeof rawFacets !== 'object' || Array.isArray(rawFacets) ||
            Object.values(rawFacets).some((value) => !Array.isArray(value))
        ) {
            throw createTravelQueryError('Travel facets response has an invalid format');
        }

        const facets = Object.entries(rawFacets as Record<string, unknown>).reduce<Record<string, TravelFacetItem[]>>(
            (acc, [facetKey, facetValue]) => {
                if (!Array.isArray(facetValue)) return acc;

                acc[facetKey] = facetValue
                    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object' && !Array.isArray(item))
                    .map((item) => ({
                        id: typeof item.id === 'number' || typeof item.id === 'string' ? item.id : String(item.id ?? ''),
                        name: typeof item.name === 'string' ? item.name : String(item.name ?? ''),
                        count: coerceTotal(item.count, 0),
                    }))
                    // Имя в справочнике. Строка только с id и count (в том числе 0)
                    // всё равно несёт счётчик: без неё пустая категория снова
                    // считается неизвестной и показывается.
                    .filter((item) => String(item.id ?? '').trim().length > 0);

                return acc;
            },
            {}
        );

        return { total, facets };
    } catch (e) {
        if (isAbortError(e)) throw e;
        if (!options?.suppressErrors) {
            devError('Error fetching travel facets:', e);
        }
        throw e;
    }
};

const CATALOG_STAGES = ['strict', 'light', 'medium', 'broad', 'none'] as const;
type CatalogStage = typeof CATALOG_STAGES[number];
export type CatalogPageStage = Exclude<CatalogStage, 'none'>;

type CatalogRelaxation = {
    stage: CatalogStage;
    strictCount: number;
    removedFilterKeys: string[];
};

type TravelListPage = {
    data: Travel[];
    total: number;
    relaxation?: CatalogRelaxation;
};

function readCatalogRelaxation(payload: {
    stage?: unknown;
    strict_count?: unknown;
    removed_filter_keys?: unknown;
}): CatalogRelaxation | undefined {
    const stage = CATALOG_STAGES.find((value) => value === payload.stage);
    const { strict_count: strictCount, removed_filter_keys: removedFilterKeys } = payload;
    if (!stage || typeof strictCount !== 'number' || !Number.isInteger(strictCount) || strictCount < 0 ||
        !Array.isArray(removedFilterKeys) || !removedFilterKeys.every((key) => typeof key === 'string')) {
        return undefined;
    }
    return { stage, strictCount, removedFilterKeys };
}

export const fetchTravels = async (
    page: number,
    itemsPerPage: number,
    search: string,
    urlParams: Record<string, unknown>,
    options?: { signal?: AbortSignal; relaxCatalog?: boolean; catalogStage?: CatalogPageStage }
): Promise<TravelListPage> => {
    let publicStaleEndpoint = '';
    try {
        const whereObject: Record<string, unknown> = {};
        const sortQuery = extractSortQueryParams(urlParams || {});

        const isUserScoped = urlParams?.user_id !== undefined && urlParams?.user_id !== null;
        const isPendingReview = isPendingReviewQuery(urlParams);
        const isUnpublished = isUnpublishedQuery(urlParams);
        const includeDraftsRequested = urlParams?.includeDrafts === true || urlParams?.includeDrafts === 'true';
        const allowDrafts =
            (isUserScoped || isUnpublished) &&
            (
                includeDraftsRequested ||
                (
                    urlParams?.publish === undefined &&
                    urlParams?.moderation === undefined
                )
            );

        if (isUserScoped) {
            if (urlParams?.moderation !== undefined) whereObject.moderation = urlParams.moderation;
            if (urlParams?.publish !== undefined) whereObject.publish = urlParams.publish;
        } else {
            applyPublishModeration(whereObject, urlParams, { publish: 1, moderation: 1 });
        }

        const arrayFields = ['countries', 'categories', 'transports', 'companions', 'complexity', 'month', 'over_nights_stay', 'categoryTravelAddress'];
        arrayFields.forEach((field) => {
            if (urlParams[field]) {
                const normalized = normalizeNumericFilterArray(urlParams[field]);
                if (normalized.length > 0) whereObject[field] = normalized;
            }
        });

        if (urlParams?.year !== undefined && urlParams?.year !== null) {
            const yearStr = String(urlParams.year).trim();
            if (yearStr !== '') whereObject.year = yearStr;
        }

        const handledKeys = new Set<string>([
            ...arrayFields, 'year', 'moderation', 'publish', 'publication_status', 'includeDrafts', ...TRAVEL_SORT_QUERY_KEYS,
        ]);
        Object.entries(urlParams || {}).forEach(([key, value]) => {
            if (handledKeys.has(key)) return;
            if (value === undefined || value === null || value === '') return;
            if (Array.isArray(value) && value.length === 0) return;
            whereObject[key] = value;
        });

        const params = buildWhereQueryParams({ page, perPage: itemsPerPage, query: search, where: whereObject, sortQuery });
        const relaxCatalog = options?.relaxCatalog && !isUserScoped && !isPendingReview && !isUnpublished &&
            !includeDraftsRequested &&
            (urlParams.publication_status == null || urlParams.publication_status === 'published') &&
            (whereObject.moderation === 1 || whereObject.moderation === true || whereObject.moderation === '1');
        const pinnedStage = options?.catalogStage;
        const relaxationParams = relaxCatalog
            ? `&relaxation=auto${pinnedStage ? `&relaxation_stage=${pinnedStage}` : ''}`
            : '';
        const urlTravel = `${GET_TRAVELS}?${params}${relaxationParams}`;
        publicStaleEndpoint = !isUserScoped && !isPendingReview && !isUnpublished ? urlTravel : '';

        const needsAuth = allowDrafts || isPendingReview || isUnpublished;
        const usePublicSession = !needsAuth && useAuthStore.getState().isAuthenticated;
        const authToken = needsAuth && shouldUseStoredAuthToken()
            ? await getSecureItem(TOKEN_KEY)
            : null;
        const canUseAuth = hasUsableAuthCredential(authToken);
        const canIncludeDrafts = allowDrafts && canUseAuth;
        const canIncludePendingReview = isPendingReview && canUseAuth;
        const baseInit: RequestInit = {
            ...getApiRequestCredentials(!needsAuth),
            ...(authToken ? { headers: { Authorization: `Token ${authToken}` } } : {}),
            ...(options?.signal ? { signal: options.signal } : {}),
        };

        const readTravels = () => usePublicSession
            ? fetchPublicWithSession(urlTravel, { signal: options?.signal }, LONG_TIMEOUT)
            : fetchWithTimeout(urlTravel, baseInit, LONG_TIMEOUT);
        const requestTravels = () => options?.signal
            ? readTravels()
            : retry(
                readTravels,
                { maxAttempts: 2, delay: 1000, shouldRetry: (error) => isRetryableError(error) }
            );

        // #1372: тот же самый запрос мог уйти из статического HTML ещё до
        // гидратации. Забираем его сырой Response, чтобы вся постобработка ниже
        // осталась общей. Сам прогрев отменить нельзя — он уже в полёте, — но
        // отмену потребителя после его завершения уважаем, иначе отменённый
        // запрос молча дописал бы public-stale кэш.
        const preloadedResponse = needsAuth || usePublicSession ? null : takeTravelListPreload(urlTravel);
        const res = preloadedResponse
            ? await preloadedResponse.catch((error) => {
                if (__DEV__) devWarn('Travel list preload failed, falling back to a fresh request:', error);
                return requestTravels();
            })
            : await requestTravels();
        if (preloadedResponse && options?.signal?.aborted) {
            const abortError = new Error('Aborted');
            abortError.name = 'AbortError';
            throw abortError;
        }

        const parseFallback: Travel[] = [];
        const result = await safeJsonParse<{
            data?: Travel[];
            total?: unknown;
            results?: Travel[];
            count?: unknown;
            detail?: string;
            stage?: unknown;
            strict_count?: unknown;
            removed_filter_keys?: unknown;
        } | Travel[]>(res, parseFallback as Travel[]);

        if (!res.ok) {
            if (isInvalidPagePayload(result)) {
                devError('Invalid page requested:', page + 1);
                return { data: [], total: 0 };
            }
            throw createTravelQueryError(
                i18nT('errorsStatic:api.travelList.loadFailed', { details: formatHttpStatus(res.status, res.statusText) }),
                res.status
            );
        }

        if (result === parseFallback) {
            throw createTravelQueryError(i18nT('errorsStatic:api.travelList.invalidJson'));
        }

        const { items, total } = unwrapTravelsList(result);

        if (isInvalidPagePayload(result)) {
            devError('Invalid page in response:', page + 1);
            return { data: [], total: coerceTotal(result.total, total) };
        }

        if (!Array.isArray(result) && !hasKnownListArrays(result)) {
            if (__DEV__) {
                devWarn('API returned unexpected structure:', result);
            }
            throw createTravelQueryError(i18nT('errorsStatic:api.travelList.invalidShape'));
        }

        const hasRelaxationMetadata = !Array.isArray(result) &&
            ('stage' in result || 'strict_count' in result || 'removed_filter_keys' in result);
        const relaxation = relaxCatalog && hasRelaxationMetadata ? readCatalogRelaxation(result) : undefined;
        // A legacy response may omit all metadata. An incomplete decision or a
        // different pinned stage would mislabel the results or mix result sets.
        if (relaxCatalog && ((hasRelaxationMetadata && !relaxation) ||
            (pinnedStage && pinnedStage !== relaxation?.stage))) {
            throw createTravelQueryError(i18nT('errorsStatic:api.travelList.invalidShape'));
        }

        const normalized = items.map(normalizeTravelItem);
        const freshPayload = {
            data: canIncludeDrafts || canIncludePendingReview ? normalized : filterPublished(normalized),
            total: coerceTotal(total, 0),
            ...(relaxation ? { relaxation } : {}),
        };

        if (publicStaleEndpoint && !needsAuth && !usePublicSession) {
            await savePublicStalePayload(publicStaleEndpoint, freshPayload, baseInit);
        }

        return freshPayload;
    } catch (e) {
        if (isAbortError(e)) throw e;
        if (publicStaleEndpoint && isRecoverablePublicStaleError(e)) {
            const stalePayload = await readPublicStalePayload<TravelListPage>(publicStaleEndpoint);
            if (stalePayload) return stalePayload;
        }
        devError('Error fetching Travels:', e);
        throw e;
    }
};

export const fetchRandomTravels = async (
    page: number,
    itemsPerPage: number,
    search: string,
    urlParams: Record<string, unknown>,
    options?: { signal?: AbortSignal }
) => {
    try {
        const whereObject: Record<string, unknown> = {};
        const sortQuery = extractSortQueryParams(urlParams || {});

        applyPublishModeration(whereObject, urlParams, { publish: 1, moderation: 1 });

        const arrayFields = ['countries', 'categories', 'transports', 'companions', 'complexity', 'month', 'over_nights_stay', 'categoryTravelAddress'];
        arrayFields.forEach((field) => {
            if (urlParams[field] && Array.isArray(urlParams[field])) {
                const normalized = normalizeNumericFilterArray(urlParams[field]);
                if (normalized.length > 0) whereObject[field] = normalized;
            }
        });

        if (urlParams?.year !== undefined && urlParams?.year !== null) {
            const yearStr = String(urlParams.year).trim();
            if (yearStr !== '') whereObject.year = yearStr;
        }

        whereObject.moderation = 1;
        whereObject.publish = 1;

        const params = buildWhereQueryParams({ page, perPage: itemsPerPage, where: whereObject, query: search, sortQuery });
        const urlTravel = `${GET_RANDOM_TRAVELS}?${params}`;
        const requestRandomTravels = () => useAuthStore.getState().isAuthenticated
            ? fetchPublicWithSession(urlTravel, { signal: options?.signal }, LONG_TIMEOUT)
            : fetchWithTimeout(urlTravel, { ...getApiRequestCredentials(true), signal: options?.signal }, LONG_TIMEOUT);

        const res = options?.signal
            ? await requestRandomTravels()
            : await retry(
                requestRandomTravels,
                { maxAttempts: 2, delay: 1000, shouldRetry: (error) => isRetryableError(error) }
            );

        const parseFallback: Travel[] = [];
        const result = await safeJsonParse<{
            data?: Travel[];
            total?: unknown;
            results?: Travel[];
            count?: unknown;
            detail?: string;
        } | Travel[]>(res, parseFallback as Travel[]);

        if (!res.ok) {
            if (isInvalidPagePayload(result)) {
                devError('Invalid random page requested:', page + 1);
                return { data: [], total: 0 };
            }
            throw createTravelQueryError(
                i18nT('errorsStatic:api.travelList.randomLoadFailed', { details: formatHttpStatus(res.status, res.statusText) }),
                res.status
            );
        }

        if (result === parseFallback) {
            throw createTravelQueryError(i18nT('errorsStatic:api.travelList.randomInvalidJson'));
        }

        if (Array.isArray(result)) {
            const data = filterPublished(result.map(normalizeTravelItem));
            return { data, total: data.length };
        }

        const { items, total } = unwrapTravelsList(result);

        if (isInvalidPagePayload(result)) {
            devError('Invalid random page in response:', page + 1);
            return { data: [], total: coerceTotal(result.total, 0) };
        }

        if (!Array.isArray(result) && !hasKnownListArrays(result)) {
            if (__DEV__) {
                devWarn('API returned unexpected random structure:', result);
            }
            throw createTravelQueryError(i18nT('errorsStatic:api.travelList.randomInvalidShape'));
        }

        return {
            data: filterPublished(items.map(normalizeTravelItem)),
            total: coerceTotal(total, 0),
        };
    } catch (e) {
        if (isAbortError(e)) throw e;
        devError('Error fetching Random Travels:', e);
        throw e;
    }
};

/** Элемент ответа /travels/near-location/ (score/distance считает бэкенд). */
export type TravelNearLocation = {
    travel: Travel;
    score: number;
    distanceKm: number | null;
};

type ApiTravelNearLocation = {
    travel: unknown;
    score: number;
    distance_km: number | null;
};

type NearLocationEnvelope = {
    results: ApiTravelNearLocation[];
    count: number;
};

function buildTravelNearLocationQuery(params: NearLocationParams): string {
    const search = new URLSearchParams();
    const city = params.city?.trim();
    const country = params.country?.trim();
    if (city) search.set('city', city);
    if (country) search.set('country', country);
    if (typeof params.lat === 'number' && Number.isFinite(params.lat)) search.set('lat', String(params.lat));
    if (typeof params.lng === 'number' && Number.isFinite(params.lng)) search.set('lng', String(params.lng));
    if (typeof params.limit === 'number' && Number.isFinite(params.limit)) search.set('limit', String(params.limit));
    return search.toString();
}

/**
 * Гео-рекомендации travel-статей рядом с локацией квеста (score/distance
 * считает бэкенд). Кидает {@link ApiError} со status 404 на старом деплое без
 * эндпоинта — потребитель делает graceful fallback на клиентский расчёт.
 */
export async function fetchTravelsNearLocation(
    params: NearLocationParams,
    options?: { signal?: AbortSignal },
): Promise<TravelNearLocation[]> {
    const query = buildTravelNearLocationQuery(params);
    const res = await apiClient.get<NearLocationEnvelope>(
        `/travels/near-location/${query ? `?${query}` : ''}`,
        undefined,
        options,
    );
    return (res?.results ?? []).map((item) => ({
        travel: normalizeTravelItem(item.travel),
        score: item.score,
        distanceKm: item.distance_km,
    }));
}
