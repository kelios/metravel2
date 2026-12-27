import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { translate as i18nT } from '@/i18n';
import { devError } from '@/utils/logger';
import { safeJsonParse } from '@/utils/safeJsonParse';
import { getSecureItem } from '@/utils/secureStorage';
import { getApiRequestCredentials, shouldUseStoredAuthToken } from '@/utils/authPlatform';
import {
    extractTravelEngagementStats,
    type TravelEngagementStats,
} from '@/utils/travelEngagementStats'
import type { MyTravelsPayload } from './travelsNormalize';
import {
    LONG_TIMEOUT,
    formatHttpStatus,
    TOKEN_KEY,
    GET_TRAVELS,
    coerceTotal,
} from './travelQueryShared';

// Тело ответа кладём в отдельное поле, а не в message: nginx на 5xx отдаёт
// HTML-страницу целиком, и раньше она становилась текстом ошибки — статус
// терялся, а в DEV в тост уезжала многокилобайтная простыня «Error: <html>…».
const ERROR_BODY_LIMIT = 300;

const createMyTravelsError = (status: number, statusText: string, body: string) => {
    const details = formatHttpStatus(status, statusText);
    const error = new Error(
        i18nT('errorsStatic:api.myTravels.loadFailed', { details })
    ) as Error & { status?: number; responseBody?: string };
    error.status = status;
    const trimmedBody = body.trim();
    if (trimmedBody) error.responseBody = trimmedBody.slice(0, ERROR_BODY_LIMIT);
    return error;
};

export const unwrapMyTravelsPayload = (
    payload: MyTravelsPayload | null | undefined
): { items: Record<string, unknown>[]; total: number; engagementSummary: TravelEngagementStats | null } => {
    if (!payload) return { items: [], total: 0, engagementSummary: null };
    if (Array.isArray(payload)) return { items: payload, total: payload.length, engagementSummary: null };

    const engagementSummary = extractTravelEngagementStats(payload)

    if (Array.isArray(payload.data)) {
        return {
            items: payload.data,
            total: coerceTotal(payload.total, coerceTotal(payload.count, payload.data.length)),
            engagementSummary,
        };
    }
    if (Array.isArray(payload.results)) {
        return {
            items: payload.results,
            total: coerceTotal(payload.count, coerceTotal(payload.total, payload.results.length)),
            engagementSummary,
        };
    }
    if (Array.isArray(payload.items)) {
        return {
            items: payload.items,
            total: coerceTotal(payload.total, coerceTotal(payload.count, payload.items.length)),
            engagementSummary,
        };
    }

    return {
        items: [],
        total: coerceTotal(payload.total, coerceTotal(payload.count, 0)),
        engagementSummary,
    };
};

export const fetchMyTravels = async (params: {
    user_id: string | number;
    yearFrom?: string;
    yearTo?: string;
    country?: string;
    onlyWithGallery?: boolean;
    includeDrafts?: boolean;
    publish?: number;
    moderation?: number;
    publicationStatus?: readonly string[];
    query?: string;
    sort?: 'updated_desc';
    page?: number;
    perPage?: number;
    throwOnError?: boolean;
    signal?: AbortSignal;
    beforeFetch?: () => void;
}): Promise<MyTravelsPayload> => {
    type MyTravelsYearRange = {
        gte?: string;
        lte?: string;
    };

    type MyTravelsWhere = {
        user_id: string | number;
        publish?: number;
        moderation?: number;
        publication_status?: string[];
        countries?: string[];
        year?: MyTravelsYearRange;
        hasGallery?: true;
    };

    const normalizePositiveInt = (value: unknown, fallback: number): number => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) return fallback;
        const normalized = Math.trunc(parsed);
        return normalized > 0 ? normalized : fallback;
    };

    try {
        const whereObject: MyTravelsWhere = {
            user_id: params.user_id,
        };

        const publicationStatus = params.publicationStatus?.length
            ? [...params.publicationStatus]
            : null;
        const hasExplicitStatus =
            typeof params.publish !== 'undefined'
            || typeof params.moderation !== 'undefined'
            || publicationStatus !== null;

        if (typeof params.publish !== 'undefined') whereObject.publish = params.publish;
        if (typeof params.moderation !== 'undefined') whereObject.moderation = params.moderation;
        if (publicationStatus) whereObject.publication_status = publicationStatus;

        if (!params.includeDrafts && !hasExplicitStatus) {
            whereObject.publish = 1;
            whereObject.moderation = 1;
        }

        if (params.country) whereObject.countries = [params.country];
        if (params.yearFrom || params.yearTo) {
            whereObject.year = {
                ...(params.yearFrom ? { gte: params.yearFrom } : {}),
                ...(params.yearTo ? { lte: params.yearTo } : {}),
            };
        }
        if (params.onlyWithGallery) whereObject.hasGallery = true;

        const page = normalizePositiveInt(params.page, 1);
        const perPage = normalizePositiveInt(params.perPage, 9999);

        const query = new URLSearchParams({
            page: String(page),
            perPage: String(perPage),
            where: JSON.stringify(whereObject),
            ...(params.query?.trim() ? { query: params.query.trim() } : {}),
            ...(params.sort ? { sort: params.sort } : {}),
        }).toString();

        const url = `${GET_TRAVELS}?${query}`;
        params.beforeFetch?.();
        const token = params.includeDrafts && shouldUseStoredAuthToken()
            ? await getSecureItem(TOKEN_KEY)
            : null;
        params.beforeFetch?.();
        if (params.beforeFetch && params.includeDrafts && shouldUseStoredAuthToken() && !token) {
            throw Object.assign(new Error('Author credentials unavailable'), { name: 'AbortError' });
        }
        const init: RequestInit = {
            signal: params.signal,
            ...getApiRequestCredentials(!params.includeDrafts),
            ...(token ? { headers: { Authorization: `Token ${token}` } } : {}),
        };
        const res = await (params.beforeFetch ? fetchWithTimeout(url, init, LONG_TIMEOUT, { retry: false }) : fetchWithTimeout(url, init, LONG_TIMEOUT));
        params.beforeFetch?.();
        if (!res.ok) {
            const errorText = await res.text().catch(() => '');
            throw createMyTravelsError(res.status, res.statusText, errorText);
        }
        const payload = await safeJsonParse<MyTravelsPayload>(res, {});
        params.beforeFetch?.();
        return payload;
    } catch (e) {
        if (__DEV__ && !(e instanceof Error && e.name === 'AbortError')) {
            const responseBody = (e as { responseBody?: string } | null)?.responseBody;
            devError('Error fetching MyTravels:', e, ...(responseBody ? [responseBody] : []));
        }
        if (params.throwOnError) throw e;
        return [];
    }
};
