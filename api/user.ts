import { LONG_TIMEOUT } from '@/api/apiConfig';
import { apiClient } from '@/api/client';
import { unwrapList as unwrapEnvelopeList } from '@/api/clientResponse';
import { mapRank, type RankSummaryDto, type UserRank } from '@/api/achievements';
import { normalizeAvatarUrl } from '@/utils/mediaUrl';
import type { SupportedLocale } from '@/i18n/config';
import { normalizeTravelPreview, type TravelPreview } from '@/utils/subscriptionsHelpers';

export { normalizeProfileName, resolveProfileFullName } from '@/utils/profileName';

export type CardViewTravelDto = {
    id: number;
    name: string | null;
    url: string;
    slug: string;
    countryName: string;
    // Приходит вместе с countryName у favorite-travels/history/recommended, но
    // городом является не всегда: у большинства записей это подпись первой точки
    // маршрута из обратного геокодирования (адресная строка). Отсеивает такие
    // значения `resolveTravelCityName` на границе отображения — сырое значение
    // здесь не трогаем, его подстрокой матчит utils/questForLocation.
    cityName?: string | null;
    travel_image_thumb_small_url: string;
    travel_image_thumb_url: string;
    updated_at: string | null;
};

export type ProfileTabCountersDto = {
    travels: number;
    published: number;
    drafts: number;
    subscribers: number;
    subscriptions: number;
};

export type UserProfileDto = {
    id: number;
    first_name: string;
    last_name: string;
    youtube: string;
    instagram: string;
    twitter: string;
    vk: string;
    email_notify_comments: boolean;
    email_notify_messages: boolean;
    language?: SupportedLocale | null;
    avatar: string | null;
    // Фото-обложка профиля (баннер). BE-тикет: поле + загрузка ещё не реализованы —
    // пока поле не приходит, шапка показывает фолбэк-текстуру (graceful degradation).
    cover_photo?: string | null;
    user: number;
    tab_counters?: ProfileTabCountersDto | null;
    // Серверный premium-флаг для PDF-paywall: (опубликовано ≥ N путешествий) ИЛИ ручной флаг (BE #293).
    // Читаем только это поле; premium_manually_enabled бэк отдаёт публично, на него не завязываемся.
    is_premium?: boolean;
    // Sprint 18 / BE-contact-protection: бэк помечает профиль, чьи контакты скрыты до одобрения,
    // и уровень доступа текущего зрителя. Поля опциональны — пока BE не выставит contacts_hidden=true,
    // FE-гейт неактивен и контакты показываются как раньше (graceful degradation).
    contacts_hidden?: boolean;
    contact_access?: 'granted' | 'pending' | 'none';
    // Sprint 16 / Trust & Safety. Все поля опциональны и читаются graceful: пока BE не
    // выставит их в публичном профиле, соответствующий UI просто не показывается.
    // FE-432 (BE-verification #429): верифицирован ≥1 канал → бейдж «Проверенный участник».
    is_verified?: boolean;
    // Список подтверждённых каналов для иконок (напр. ['email','telegram']).
    verified_channels?: string[];
    // Статус «Организатор с опытом» (критерий считает BE) — FE рендерит метку при 'experienced'.
    organizer_status?: 'experienced' | null;
    // FE-430 (BE-report-user #426): текущий зритель уже пожаловался на этого юзера.
    reported_by_me?: boolean;
    // FE-430 (BE-block-user #427): текущий зритель заблокировал этого юзера.
    is_blocked_by_me?: boolean;
    // FE-431 (BE-post-trip-rating #428): агрегатный рейтинг как участника/организатора.
    participant_rating?: { average: number; count: number } | null;
    // Gamification rank-progress summary (#847): бэк отдаёт готовый ранг прямо в
    // публичном профиле — те же поля, что и rank в /achievements/user/{id}/.
    // Даёт шапке первый пейнт ранга без ожидания отдельного achievements-запроса.
    // Опционально: пока поле не пришло — падаем на achievements-query.
    rank_summary?: RankSummaryDto;
};

/**
 * Maps the profile-embedded rank summary (#847) into the shared UserRank domain
 * model, reusing the achievements mapper. Returns null when the backend has not
 * yet included `rank_summary` (graceful fallback to the achievements query).
 */
export const mapProfileRank = (
    profile: Pick<UserProfileDto, 'rank_summary'> | null | undefined
): UserRank | null => (profile?.rank_summary ? mapRank(profile.rank_summary) : null);

export type UpdateUserProfilePayload = Partial<
    Pick<
        UserProfileDto,
        | 'first_name'
        | 'last_name'
        | 'youtube'
        | 'instagram'
        | 'twitter'
        | 'vk'
        | 'email_notify_comments'
        | 'email_notify_messages'
        | 'language'
    >
>;

export type UserTravelStatusKind = 'visited' | 'planned' | 'wishlist';

export type UserTravelStatusPayload = {
    travel_id: number;
    status: UserTravelStatusKind;
    planned_date?: string | null;
    visited_date?: string | null;
};

export type UserTravelStatusDto = {
    travel_id: number;
    status: UserTravelStatusKind;
    planned_date: string | null;
    visited_date: string | null;
    added_at: string;
    updated_at: string | null;
    travel?: {
        id: number;
        name: string | null;
        slug: string;
        url: string;
        travel_image_thumb_url: string;
        countryName: string;
        year?: string | number | null;
        month?: string | number | Array<string | number> | null;
        monthName?: string | null;
        month_name?: string | null;
    } | null;
};

export type UserTravelStatusesQuery = {
    status?: UserTravelStatusKind;
    year?: number;
    month?: number;
    page?: number;
    perPage?: number;
};

export type UserCountryProgressRegion =
    | 'europe'
    | 'asia'
    | 'africa'
    | 'north_america'
    | 'northAmerica'
    | 'south_america'
    | 'southAmerica'
    | 'oceania'
    | 'other';

export type UserCountryProgressVisitDto = {
    travel_id: number;
    travel_title: string | null;
    travel_url: string | null;
    year: number | null;
};

export type UserCountryProgressCountryDto = {
    country_id: number;
    country_code: string | null;
    region: UserCountryProgressRegion;
    title_ru: string | null;
    title_en: string | null;
    visited: boolean;
    visited_travels_count: number;
    first_visited_date: string | null;
    visits?: UserCountryProgressVisitDto[] | null;
};

export type UserCountryProgressRegionGroupDto = {
    key: UserCountryProgressRegion;
    label: string;
    total_count: number;
    visited_count: number;
    remaining_count: number;
};

export type UserCountryProgressDto = {
    total_count: number;
    visited_count: number;
    remaining_count: number;
    countries: UserCountryProgressCountryDto[];
    region_groups?: UserCountryProgressRegionGroupDto[];
};

/**
 * Normalizes an avatar string from the API.
 * Returns `null` for empty, "null", or "undefined" values.
 */
export const normalizeAvatar = (raw: unknown): string | null => {
    const str = String(raw ?? '').trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (lower === 'null' || lower === 'undefined') return null;
    return normalizeAvatarUrl(str) || null;
};

const normalizeProfile = (profile: UserProfileDto): UserProfileDto => ({
    ...profile,
    avatar: normalizeAvatar(profile.avatar),
});

// NOTE: apiClient.baseURL already includes `/api`, so endpoints here must be without it
export const fetchUserProfile = async (userId: string | number, authPublication?: import('@/utils/authTransition').AuthPublicationPermit): Promise<UserProfileDto> => {
    const endpoint = `/user/${userId}/profile/`;
    const res = authPublication
        ? await apiClient.request<UserProfileDto>(endpoint, { method: 'GET', authPublication }, LONG_TIMEOUT)
        : await apiClient.get<UserProfileDto>(endpoint, LONG_TIMEOUT);
    return normalizeProfile(res);
};

export const fetchUserCountryProgress = async (
    userId: string | number
): Promise<UserCountryProgressDto> => {
    return apiClient.get<UserCountryProgressDto>(`/user/${userId}/country-progress/`, LONG_TIMEOUT);
};

export const updateUserProfile = async (
    userId: string | number,
    payload: UpdateUserProfilePayload,
    beforeFetch?: () => void,
): Promise<UserProfileDto> => {
    const endpoint = `/user/${userId}/profile/update/`;
    const res = beforeFetch
        ? await apiClient.request<UserProfileDto>(endpoint, { method: 'PUT', body: JSON.stringify(payload), beforeFetch })
        : await apiClient.put<UserProfileDto>(endpoint, payload);
    return normalizeProfile(res);
};

export const deleteCurrentUserAccount = async (): Promise<null> => {
    return apiClient.delete<null>('/user/delete-account/');
};

export const uploadUserProfileAvatar = async (
    userId: string | number,
    avatar: string
): Promise<UserProfileDto> => {
    const res = await apiClient.put<UserProfileDto>(`/user/${userId}/profile/avatar-upload/`, { avatar });
    return normalizeProfile(res);
};

export type UploadUserProfileAvatarFile =
    | Blob
    | {
          uri: string;
          name: string;
          type: string;
      };

export const uploadUserProfileAvatarFile = async (
    userId: string | number,
    file: UploadUserProfileAvatarFile
): Promise<UserProfileDto> => {
    const formData = new FormData();
    if (typeof Blob !== 'undefined' && file instanceof Blob) {
        const filename = file instanceof File ? file.name : 'avatar.jpg';
        formData.append('avatar', file, filename);
    } else if (file && typeof (file as { uri?: unknown }).uri === 'string') {
        const f = file as { uri: string; name: string; type: string };
        formData.append('avatar', {
            uri: f.uri,
            name: f.name,
            type: f.type,
        } as unknown as Blob);
    } else {
        throw new Error('uploadUserProfileAvatarFile: unsupported file payload');
    }

    // apiClient.baseURL уже содержит /api, поэтому здесь без /api в начале
    const res = await apiClient.uploadFormData<UserProfileDto>(
        `/user/${userId}/profile/avatar-upload/`,
        formData,
        'PUT'
    );
    return normalizeProfile(res);
};

type MaybePaginated<T> =
    | T[]
    | {
          data?: T[] | { data?: T[]; results?: T[] } | null;
          results?: T[];
      }
    | null
    | undefined;

const unwrapList = <T>(payload: MaybePaginated<T>): T[] => {
    // user-эндпоинты исторически иногда вкладывают список в {data:{results|data}};
    // разворачиваем этот вложенный случай, всё остальное (array | {items|results|data})
    // отдаём общему шеллу api/clientResponse. (FE-ARCH D2)
    const rec =
        payload && typeof payload === 'object' && !Array.isArray(payload)
            ? (payload as Record<string, unknown>)
            : null;
    const data = rec?.data;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
        const nested = unwrapEnvelopeList<T>(data);
        if (nested.length) return nested;
    }
    return unwrapEnvelopeList<T>(payload);
};

const buildQueryString = (query: Record<string, string | number | undefined>): string => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
            params.set(key, String(value));
        }
    });
    const result = params.toString();
    return result ? `?${result}` : '';
};

/** Dedicated settings metadata: never infer a complete collection from a page. */
export async function fetchUserDataSummary(
    owner: string,
    collection: 'favorite-travels' | 'history',
    beforeFetch: () => void,
    signal?: AbortSignal,
): Promise<{ count: number; complete: boolean; ids: number[] }> {
    const payload = await apiClient.request<unknown>(`/user/${owner}/${collection}/`, {
        method: 'GET', beforeFetch, signal,
    });
    const envelope = Array.isArray(payload)
        ? { count: payload.length, results: payload, next: null }
        : payload as { count?: unknown; results?: unknown; next?: unknown } | null;
    if (!envelope || !Array.isArray(envelope.results) || typeof envelope.count !== 'number'
        || !Number.isSafeInteger(envelope.count) || envelope.count < envelope.results.length
        || (envelope.next !== null && (typeof envelope.next !== 'string' || !envelope.next.trim() || envelope.count <= envelope.results.length))
        || (envelope.next === null && envelope.count !== envelope.results.length)) {
        throw new Error('Invalid collection summary');
    }
    const ids = envelope.results.map(item => item?.id);
    if (ids.some(id => !Number.isSafeInteger(id) || id <= 0) || new Set(ids).size !== ids.length) {
        throw new Error('Invalid collection identity');
    }
    return { count: envelope.count, complete: envelope.next === null, ids };
}

export const fetchUserFavoriteTravels = async (
    userId: string | number,
    beforeFetch: () => void,
    signal: AbortSignal,
): Promise<CardViewTravelDto[]> => {
    // All pages must belong to one authenticated owner/session. Never follow
    // external pagination URLs or accept a malformed page as an empty list.
    const result: CardViewTravelDto[] = [];
    const seen = new Set<number>();
    let expectedCount: number | undefined;
    const assertScope = () => {
        if (signal.aborted) throw Object.assign(new Error('Favorite collection cancelled'), { name: 'AbortError' });
        beforeFetch();
    };
    for (let page = 1; page <= 100; page += 1) {
        assertScope();
        const payload = await apiClient.request<unknown>(`/user/${userId}/favorite-travels/?perPage=100&page=${page}`, {
            method: 'GET', beforeFetch: assertScope, signal,
        });
        assertScope();
        const isLegacy = Array.isArray(payload);
        const envelope = isLegacy
            ? { count: payload.length, results: payload, next: null }
            : payload as { count?: unknown; results?: unknown; next?: unknown } | null;
        if (!envelope || !Array.isArray(envelope.results)
            || typeof envelope.count !== 'number' || !Number.isSafeInteger(envelope.count)
            || envelope.count < 0 || (envelope.next !== null && (typeof envelope.next !== 'string' || !envelope.next.trim()))
            || (page > 1 && isLegacy)) throw new Error('Invalid favorite collection page');
        if (expectedCount !== undefined && expectedCount !== envelope.count) throw new Error('Favorite collection changed during pagination');
        expectedCount = envelope.count;
        for (const row of envelope.results) {
            if (!row || !Number.isSafeInteger(row.id) || row.id <= 0 || seen.has(row.id)) throw new Error('Invalid favorite collection identity');
            seen.add(row.id);
            result.push(row);
        }
        if (envelope.next === null) {
            if (result.length !== expectedCount) throw new Error('Incomplete favorite collection');
            return result;
        }
        if (!envelope.results.length || result.length >= expectedCount) throw new Error('Invalid favorite collection pagination');
    }
    throw new Error('Favorite collection pagination exceeded its limit');
};

export const fetchUserHistory = async (userId: string | number): Promise<CardViewTravelDto[]> => {
    // apiClient.baseURL уже содержит /api
    const res = await apiClient.get<MaybePaginated<CardViewTravelDto>>(`/user/${userId}/history/`);
    return unwrapList(res);
};

export const clearUserHistory = async (userId: string | number): Promise<null> => {
    // apiClient.baseURL уже содержит /api
    return apiClient.delete<null>(`/user/${userId}/clear-history/`);
};

export const clearUserFavorites = async (userId: string | number): Promise<null> => {
    // apiClient.baseURL уже содержит /api
    return apiClient.delete<null>(`/user/${userId}/clear-favorite/`);
};

export const fetchUserRecommendedTravels = async (userId: string | number): Promise<CardViewTravelDto[]> => {
    // apiClient.baseURL уже содержит /api
    const res = await apiClient.get<MaybePaginated<CardViewTravelDto>>(`/user/${userId}/recommended-travels/`);
    return unwrapList(res);
};

// ---- Travel statuses / planning ----

export const fetchUserTravelStatuses = async (
    userId: string | number,
    query: UserTravelStatusesQuery = {}
): Promise<UserTravelStatusDto[]> => {
    const queryString = buildQueryString(query);
    const res = await apiClient.get<MaybePaginated<UserTravelStatusDto>>(
        `/user/${userId}/travel-statuses/${queryString}`
    );
    return unwrapList(res);
};

export const upsertUserTravelStatus = async (
    userId: string | number,
    payload: UserTravelStatusPayload
): Promise<UserTravelStatusDto> => {
    return apiClient.post<UserTravelStatusDto>(`/user/${userId}/travel-statuses/`, payload);
};

export const deleteUserTravelStatus = async (
    userId: string | number,
    travelId: string | number
): Promise<UserTravelStatusDto | null> => {
    return apiClient.delete<UserTravelStatusDto | null>(`/user/${userId}/travel-statuses/${travelId}/`);
};

// ---- Subscriptions ----

export const subscribeToUser = async (userId: string | number, beforeFetch?: () => void): Promise<null> => {
    const path = `/user/${userId}/subscribe/`;
    return beforeFetch ? apiClient.post<null>(path, undefined, undefined, { beforeFetch }) : apiClient.post<null>(path);
};

export const unsubscribeFromUser = async (userId: string | number, beforeFetch?: () => void): Promise<null> => {
    const path = `/user/${userId}/unsubscribe/`;
    return beforeFetch ? apiClient.delete<null>(path, undefined, { beforeFetch }) : apiClient.delete<null>(path);
};

export const fetchMySubscriptions = async (): Promise<UserProfileDto[]> => {
    const res = await apiClient.get<MaybePaginated<UserProfileDto>>('/user/subscriptions/');
    return unwrapList(res);
};

export const fetchMySubscribers = async (): Promise<UserProfileDto[]> => {
    const res = await apiClient.get<MaybePaginated<UserProfileDto>>('/user/subscribers/');
    return unwrapList(res);
};

export type SocialListKind = 'subscriptions' | 'subscribers';

export type CompactSocialProfile = {
    user: number;
    display_name: string;
    avatar_url: string | null;
};

export type AuthorWithTravels = {
    profile: CompactSocialProfile;
    travels: TravelPreview[];
    travelsTotal: number;
};

type CompactSocialRow = CompactSocialProfile & {
    travels_total?: number;
    travels_preview?: unknown[];
};

export type CompactSocialPage = {
    count: number;
    hasNext: boolean;
    results: AuthorWithTravels[];
};

export const fetchCompactSocialPage = async (
    kind: SocialListKind,
    page: number,
    signal: AbortSignal,
): Promise<CompactSocialPage> => {
    const response = await apiClient.get<{ count: number; next: string | null; results: CompactSocialRow[] }>(
        `/user/${kind}/?view=compact&page=${page}&page_size=20`,
        undefined,
        { signal },
    );
    if (!response || typeof response.count !== 'number' || !Array.isArray(response.results)) {
        throw new Error('Invalid compact social page');
    }
    return {
        count: response.count,
        hasNext: typeof response.next === 'string' && response.next.length > 0,
        results: response.results.map(({ user, display_name, avatar_url, travels_preview, travels_total }) => ({
            profile: { user, display_name, avatar_url },
            travels: travels_preview?.map(normalizeTravelPreview) ?? [],
            travelsTotal: travels_total ?? 0,
        })),
    };
};

export const fetchSubscriptionStatus = async (userId: number, signal: AbortSignal): Promise<boolean> => {
    const response = await apiClient.get<{ is_subscribed: boolean }>(
        `/user/subscriptions/status/?user_id=${userId}`,
        undefined,
        { signal },
    );
    if (typeof response?.is_subscribed !== 'boolean') throw new Error('Invalid subscription status');
    return response.is_subscribed;
};
