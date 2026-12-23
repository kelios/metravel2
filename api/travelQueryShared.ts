import { CATALOG_RADIUS_KEYS } from '@/utils/catalogCityRadius';
import { Platform } from 'react-native';
import { Travel } from '@/types/types';
import { expandCatalogSearchQuery } from '@/utils/catalogSearchAliases';
import { resolveApiBaseUrl } from '@/utils/resolveApiBaseUrl';

const isLocalApi = String(process.env.EXPO_PUBLIC_IS_LOCAL_API || '').toLowerCase() === 'true';
const isE2E = String(process.env.EXPO_PUBLIC_E2E || '').toLowerCase() === 'true';
const rawApiUrl = resolveApiBaseUrl({
    platformOS: Platform.OS,
    envApiUrl: process.env.EXPO_PUBLIC_API_URL,
    prodApiUrl: process.env.PROD_API_URL,
    nodeEnv: process.env.NODE_ENV,
    isE2E,
    isLocalApi,
    windowOrigin: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.origin : null,
    windowHostname: Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.hostname : null,
});

if (!rawApiUrl) {
    throw new Error('EXPO_PUBLIC_API_URL is not defined. Please set this environment variable.');
}
const URLAPI = rawApiUrl;

export const LONG_TIMEOUT = 30000;

/** HTTP/2 can omit the reason phrase. Keep the code without inventing UI copy. */
export const formatHttpStatus = (status: number, statusText: string): string =>
    `${status} ${statusText}`.trim();
// Ре-экспорт единственного объявления ключа (#1551) — см. `@/utils/authPlatform`.
export { ACCESS_TOKEN_STORAGE_KEY as TOKEN_KEY } from '@/utils/authPlatform';
export const GET_TRAVELS = `${URLAPI}/travels/`;
export const GET_RANDOM_TRAVELS = `${URLAPI}/travels/random/`;
export const GET_TRAVEL_FACETS = `${URLAPI}/travels/facets/`;
export const PENDING_REVIEW_PUBLICATION_STATUS = 'pending_review';

const isZeroLike = (value: unknown): boolean => value === 0 || value === '0';

export const isUnpublishedQuery = (source: Record<string, unknown> | undefined | null): boolean =>
    source?.publish === false || isZeroLike(source?.publish);

export const isPendingReviewQuery = (source: Record<string, unknown> | undefined | null): boolean => {
    if (!source) return false;
    const status = typeof source.publication_status === 'string'
        ? source.publication_status.trim().toLowerCase()
        : '';
    return status === PENDING_REVIEW_PUBLICATION_STATUS || (
        isZeroLike(source.moderation) &&
        source.publish === undefined
    );
};

export const filterPublished = (items: Travel[]): Travel[] =>
    items.filter((t) => {
        const withStatus = t as Travel & { publish?: unknown; moderation?: unknown };
        const pub: unknown = withStatus.publish;
        const mod: unknown = withStatus.moderation;
        const pubOk = pub === undefined || pub === null || pub === true || pub === 1 || pub === '1';
        const modOk = mod === undefined || mod === null || mod === true || mod === 1 || mod === '1';
        return pubOk && modOk;
    });

export const coerceTotal = (value: unknown, fallback = 0): number => {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : fallback;
};

const toFiniteNumber = (value: unknown): number | null => {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
};

export const normalizeNumericFilterArray = (value: unknown): number[] => {
    if (!Array.isArray(value)) return [];
    return value
        .map((val: unknown) => toFiniteNumber(val))
        .filter((val): val is number => val !== null);
};

export type TravelSortQueryParams = {
    ordering?: string;
    sort?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    /** #2903: точка отсчёта `sort=distance` (бэкенд #2929) — query-параметры, не `where`. */
    lat?: string;
    lng?: string;
};

/** Ключи порядка выдачи: идут отдельными query-параметрами и не попадают в `where`. */
export const TRAVEL_SORT_QUERY_KEYS: readonly string[] = ['sort', 'sortBy', 'sortOrder', 'ordering', 'lat', 'lng'];

/** Параметры без ключей порядка: для запросов, которым порядок выдачи не важен (фасеты). */
export const omitTravelSortQueryParams = (params: Record<string, unknown> | null | undefined): Record<string, unknown> =>
    Object.fromEntries(Object.entries(params || {}).filter(([key]) => !TRAVEL_SORT_QUERY_KEYS.includes(key)));

const normalizeCoordParam = (value: unknown, limit: number): string | undefined => {
    const numeric = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
    if (!Number.isFinite(numeric) || Math.abs(numeric) > limit) return undefined;
    return String(numeric);
};

const normalizeStringParam = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
};

export const extractSortQueryParams = (source: Record<string, unknown>): TravelSortQueryParams => {
    const sortOrderRaw = normalizeStringParam(source.sortOrder);
    const sortOrder = sortOrderRaw === 'asc' || sortOrderRaw === 'desc' ? sortOrderRaw : undefined;
    return {
        ordering: normalizeStringParam(source.ordering),
        sort: normalizeStringParam(source.sort),
        sortBy: normalizeStringParam(source.sortBy),
        sortOrder,
        ...(normalizeStringParam(source.sort) === 'distance'
            ? { lat: normalizeCoordParam(source.lat, 90), lng: normalizeCoordParam(source.lng, 180) }
            : {}),
    };
};

export const buildWhereQueryParams = (params: {
    page?: number;
    perPage?: number;
    query?: string;
    where: Record<string, unknown>;
    sortQuery?: TravelSortQueryParams;
}): string => {
    const searchParams: Record<string, string> = {
        where: JSON.stringify(params.where),
    };
    if (typeof params.page === 'number') {
        searchParams.page = (params.page + 1).toString();
    }
    if (typeof params.perPage === 'number') {
        searchParams.perPage = params.perPage.toString();
    }
    if (params.query !== undefined) {
        searchParams.query = expandCatalogSearchQuery(params.query) || '';
    }
    if (params.sortQuery?.ordering) {
        searchParams.ordering = params.sortQuery.ordering;
    }
    if (params.sortQuery?.sort) {
        searchParams.sort = params.sortQuery.sort;
    }
    if (params.sortQuery?.sortBy) {
        searchParams.sortBy = params.sortQuery.sortBy;
    }
    if (params.sortQuery?.sortOrder) {
        searchParams.sortOrder = params.sortQuery.sortOrder;
    }
    if (params.sortQuery?.lat && params.sortQuery?.lng) {
        searchParams.lat = params.sortQuery.lat;
        searchParams.lng = params.sortQuery.lng;
    }
    return new URLSearchParams(searchParams).toString();
};

export const unwrapTravelsList = (payload: unknown): { items: unknown[]; total: number } => {
    if (!payload) return { items: [], total: 0 };

    if (Array.isArray(payload)) {
        return { items: payload, total: payload.length };
    }

    if (payload && typeof payload === 'object') {
        const source = payload as Record<string, unknown>;
        const items = source.items;
        const results = source.results;
        const data = source.data;

        if (Array.isArray(items)) {
            return {
                items,
                total: coerceTotal(source.total, coerceTotal(source.count, items.length)),
            };
        }
        if (Array.isArray(results)) {
            return {
                items: results,
                total: coerceTotal(source.count, coerceTotal(source.total, results.length)),
            };
        }
        if (Array.isArray(data)) {
            return {
                items: data,
                total: coerceTotal(source.total, coerceTotal(source.count, data.length)),
            };
        }
    }

    return { items: [], total: 0 };
};

export const isInvalidPagePayload = (payload: unknown): payload is { detail: string; total?: unknown } => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
    const detail = (payload as Record<string, unknown>).detail;
    return detail === 'Invalid page.';
};

export const hasKnownListArrays = (payload: unknown): boolean => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
    const source = payload as Record<string, unknown>;
    return Array.isArray(source.results) || Array.isArray(source.data) || Array.isArray(source.items);
};

export const isAbortError = (error: unknown): error is { name: string } => {
    if (!error || typeof error !== 'object') return false;
    const { name, message } = error as { name?: unknown; message?: unknown };
    if (name === 'AbortError') return true;
    // React Native's fetch reports a cancelled request as a generic error whose
    // message reads "Fetch request has been canceled" rather than name AbortError.
    return typeof message === 'string' && /\b(abort|cancel)(l?ed)?\b/i.test(message);
};

export const applyPublishModeration = (
    target: Record<string, unknown>,
    source: Record<string, unknown> | undefined | null,
    defaults?: { publish?: number; moderation?: number },
) => {
    if (!source) {
        if (defaults) {
            if (defaults.publish !== undefined) target.publish = defaults.publish;
            if (defaults.moderation !== undefined) target.moderation = defaults.moderation;
        }
        return;
    }
    if (source.moderation === undefined && source.publish === undefined && source.publication_status === undefined && defaults) {
        if (defaults.publish !== undefined) target.publish = defaults.publish;
        if (defaults.moderation !== undefined) target.moderation = defaults.moderation;
    }
    if (source.publish !== undefined) {
        target.publish = source.publish;
    }
    if (source.publication_status !== undefined) {
        target.publication_status = source.publication_status;
    }
    if (source.moderation !== undefined) {
        target.moderation = source.moderation;
    }

    if (source.moderation !== undefined && source.publish === undefined) {
        if (isZeroLike(source.moderation)) {
            delete target.moderation;
            target.publication_status = PENDING_REVIEW_PUBLICATION_STATUS;
        } else if (source.moderation === 1 || source.moderation === '1') {
            target.publish = 1;
        }
    }

    if (source.publish !== undefined && source.moderation === undefined) {
        if (source.publish === 1 || source.publish === '1') {
            target.moderation = 1;
        }
    }
};

export type TravelWherePolicy = 'list' | 'facets' | 'random';
const TRAVEL_WHERE_ARRAY_FIELDS = [
    'countries', 'categories', 'transports', 'companions', 'complexity', 'month',
    'over_nights_stay', 'categoryTravelAddress',
] as const;
const TRAVEL_WHERE_HANDLED = new Set<string>([
    ...TRAVEL_WHERE_ARRAY_FIELDS, 'year', 'moderation', 'publish', 'publication_status',
    'includeDrafts', ...TRAVEL_SORT_QUERY_KEYS, ...CATALOG_RADIUS_KEYS, 'include_match_reason',
]);

/** Compile only the wire where object. Query auth, sort, error, pagination and
 * relaxation remain endpoint-specific. Insertion order is deliberate: the
 * serialized URL also identifies the static preload/cache entry. */
export function compileTravelWhere(
    source: Record<string, unknown> | null | undefined,
    policy: TravelWherePolicy,
): Record<string, unknown> {
    const where: Record<string, unknown> = {};
    const isUserScoped = source?.user_id !== undefined && source?.user_id !== null;
    if (policy !== 'random' && isUserScoped) {
        if (source?.moderation !== undefined) where.moderation = source.moderation;
        if (source?.publish !== undefined) where.publish = source.publish;
    } else {
        applyPublishModeration(where, source, { publish: 1, moderation: 1 });
    }
    for (const field of TRAVEL_WHERE_ARRAY_FIELDS) {
        const normalized = normalizeNumericFilterArray(source?.[field]);
        if (normalized.length > 0) where[field] = normalized;
    }
    if (source?.year !== undefined && source?.year !== null) {
        const year = String(source.year).trim();
        if (year !== '') where.year = year;
    }
    if (policy === 'random') {
        // Never carry a contradictory unpublished/pending owner filter to the
        // public random endpoint. Preserve a matching explicit published status.
        if (where.publication_status !== 'published') delete where.publication_status;
        where.moderation = 1;
        where.publish = 1;
        return where;
    }
    for (const [key, value] of Object.entries(source ?? {})) {
        if (TRAVEL_WHERE_HANDLED.has(key)) continue;
        if (value === undefined || value === null || value === '') continue;
        if (Array.isArray(value) && value.length === 0) continue;
        where[key] = value;
    }
    return where;
}
