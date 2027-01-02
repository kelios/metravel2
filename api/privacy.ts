import { apiClient, ApiError } from '@/api/client';
import { LONG_TIMEOUT } from '@/api/apiConfig';
import type { DownloadResponse } from '@/api/clientTypes';
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';

/**
 * Privacy & Security API (Sprint 18 — Security & Privacy).
 *
 * ⚠️ FE-forward: на момент написания бэкенд (BE-privacy-settings / BE-data-ownership /
 * BE-security-journal / BE-contact-protection) ещё не реализован. Контракт ниже —
 * предложение фронта, продублированное в соответствующие BE-тикеты на борде.
 * Все read-вызовы делают graceful degradation: если эндпоинт ещё не существует
 * (404/501) — возвращаем безопасные дефолты, чтобы UI рендерился без падения.
 * Когда BE появится — поведение станет «живым» без изменений UI.
 *
 * NOTE: apiClient.baseURL уже содержит `/api`, поэтому пути здесь без `/api`.
 */

// ---- Privacy visibility settings (BE-privacy-settings) ----

/** Аудитории видимости — от самой открытой к самой закрытой. */
export type PrivacyAudience = 'all' | 'registered' | 'followers' | 'only_me';

/** Типы пользовательского контента, для которых настраивается видимость. */
export type PrivacyContentType =
    | 'trips'
    | 'routes'
    | 'social'
    | 'achievements'
    | 'visited_places';

export type PrivacySettingsDto = Record<PrivacyContentType, PrivacyAudience>;

export const PRIVACY_CONTENT_TYPES: PrivacyContentType[] = [
    'trips',
    'routes',
    'social',
    'achievements',
    'visited_places',
];

export const PRIVACY_AUDIENCES: PrivacyAudience[] = ['all', 'registered', 'followers', 'only_me'];

/** Дефолт: всё публично, контакты (social) — только зарегистрированным. */
export const PRIVACY_SETTINGS_DEFAULTS: PrivacySettingsDto = {
    trips: 'all',
    routes: 'all',
    social: 'registered',
    achievements: 'all',
    visited_places: 'all',
};

const isMissingEndpoint = (error: unknown): boolean =>
    error instanceof ApiError && (error.status === 404 || error.status === 501);

const normalizePrivacySettings = (raw: Partial<PrivacySettingsDto> | null | undefined): PrivacySettingsDto => {
    const result = { ...PRIVACY_SETTINGS_DEFAULTS };
    if (raw && typeof raw === 'object') {
        for (const key of PRIVACY_CONTENT_TYPES) {
            const value = raw[key];
            if (value && PRIVACY_AUDIENCES.includes(value)) {
                result[key] = value;
            }
        }
    }
    return result;
};

export const fetchPrivacySettings = async (): Promise<PrivacySettingsDto> => {
    try {
        const res = await apiClient.get<Partial<PrivacySettingsDto>>('/user/privacy-settings/', LONG_TIMEOUT);
        return normalizePrivacySettings(res);
    } catch (error) {
        if (isMissingEndpoint(error)) return { ...PRIVACY_SETTINGS_DEFAULTS };
        throw error;
    }
};

export const updatePrivacySettings = async (
    payload: Partial<PrivacySettingsDto>,
    beforeFetch?: () => void,
): Promise<PrivacySettingsDto> => {
    beforeFetch?.();
    const res = beforeFetch
        ? await apiClient.request<Partial<PrivacySettingsDto>>('/user/privacy-settings/', { method: 'PUT', body: JSON.stringify(payload), beforeFetch })
        : await apiClient.put<Partial<PrivacySettingsDto>>('/user/privacy-settings/', payload);
    return normalizePrivacySettings(res);
};

// ---- Data ownership / export & deletion (BE-data-ownership) ----

/**
 * Последний запрос архива данных. Срок и факт истечения считает только сервер
 * (`expires_at`, `status: 'expired'`): клиент их показывает, но не вычисляет.
 * Вместо `download_url` хранится id — хост из ответа не используется.
 */
export type DataExportArchive =
    | { status: 'queued' | 'processing'; requestedAt: string }
    | { status: 'ready'; requestedAt: string; expiresAt: string; exportId: string }
    | { status: 'expired'; requestedAt: string };

const DATA_EXPORT_DOWNLOAD_URL = /^(?:https?:\/\/[^/?#]+)?\/api\/user\/data-export\/([1-9][0-9]{0,18})\/download\/$/;

const isTimestamp = (value: unknown): value is string =>
    typeof value === 'string' && !Number.isNaN(Date.parse(value));

const parseDataExport = (raw: unknown): DataExportArchive | null => {
    const invalid = () => new Error('Invalid data export response');
    if (!raw || typeof raw !== 'object') throw invalid();
    const { status, requested_at: requestedAt, expires_at: expiresAt, download_url: url } = raw as Record<string, unknown>;
    if (status === null) return null;
    if (!isTimestamp(requestedAt)) throw invalid();
    if (status === 'queued' || status === 'processing' || status === 'expired') return { status, requestedAt };
    const exportId = typeof url === 'string' ? DATA_EXPORT_DOWNLOAD_URL.exec(url)?.[1] : undefined;
    if (status !== 'ready' || !exportId || !isTimestamp(expiresAt)) throw invalid();
    return { status, requestedAt, expiresAt, exportId };
};

/** Операция привязана к сессии, которая её начала: смена владельца её отменяет. */
const dataExportGuard = (scope: SettingsOwnerScope, signal: AbortSignal) => () => {
    scope.beforeFetch();
    if (signal.aborted) throw Object.assign(new Error('Data export retired'), { name: 'AbortError' });
};

const readDataExport = async (method: 'GET' | 'POST', scope: SettingsOwnerScope, signal: AbortSignal) => {
    const beforeFetch = dataExportGuard(scope, signal);
    beforeFetch();
    const result = await apiClient.request<unknown>(
        method === 'POST' ? '/user/data-export/' : '/user/data-export/latest/',
        { method, headers: expectedOwnerHeaders(scope.owner), beforeFetch, scopedMutation: true, signal },
        LONG_TIMEOUT,
    );
    beforeFetch();
    return parseDataExport(result);
};

/** Только чтение: новый архив не создаётся. `null` — запросов ещё не было. */
export const fetchLatestDataExport = (scope: SettingsOwnerScope, signal: AbortSignal): Promise<DataExportArchive | null> =>
    readDataExport('GET', scope, signal);

/** Каждый вызов создаёт НОВЫЙ архив — только по явному действию, без повторов. */
export const requestDataExport = async (scope: SettingsOwnerScope, signal: AbortSignal): Promise<DataExportArchive> => {
    const archive = await readDataExport('POST', scope, signal);
    if (!archive) throw new Error('Invalid data export response');
    return archive;
};

export const downloadDataExport = async (
    scope: SettingsOwnerScope, signal: AbortSignal, exportId: string,
): Promise<DownloadResponse> => {
    const assertCurrent = dataExportGuard(scope, signal);
    assertCurrent();
    const response = await apiClient.download(`/user/data-export/${exportId}/download/`, {
        method: 'GET', headers: expectedOwnerHeaders(scope.owner), signal,
    });
    // Тело дочитывается уже без таймера и отмены (`fetchWithTimeout`).
    assertCurrent();
    return response;
};

export const deleteUserMessages = async (): Promise<null> => {
    return apiClient.delete<null>('/user/data/messages/');
};

/**
 * Что именно снесёт удаление авторского контента. Читается перед подтверждением:
 * `travels_to_delete` — путешествия, где пользователь единственный автор (сервер
 * стирает их вместе с фотографиями и файлами треков), `co_authored_to_detach` —
 * совместные, где снимется только авторство, а само путешествие останется.
 */
export type AuthoredContentSummaryDto = {
    travels_to_delete: number;
    co_authored_to_detach: number;
};

export const fetchAuthoredContentSummary = async (): Promise<AuthoredContentSummaryDto> => {
    return apiClient.get<AuthoredContentSummaryDto>('/user/data/authored-content/');
};

/**
 * Удаляет авторский контент текущего пользователя: путешествия, где он
 * единственный автор, и его авторство на совместных. Сохранённые маршруты это
 * НЕ трогает — их чистит `DELETE /user/<id>/clear-favorite/` на экране «Хочу
 * поехать». Legacy-алиас `DELETE /user/data/routes/` (#1830) с фронта не зовётся.
 */
export const deleteAuthoredContent = async (): Promise<null> => {
    return apiClient.delete<null>('/user/data/authored-content/');
};

export const revokeUserConsents = async (): Promise<null> => {
    return apiClient.post<null>('/user/consents/revoke/');
};

// ---- Contact protection (BE-contact-protection) ----

/**
 * Уровень доступа текущего пользователя к контактам просматриваемого профиля.
 * - granted — контакты раскрыты (заявка одобрена / взаимное согласие);
 * - pending — заявка на раскрытие отправлена, ждёт одобрения;
 * - none    — контакты скрыты, заявка не отправлялась.
 */
export type ContactAccessStatus = 'granted' | 'pending' | 'none';

export const requestContactAccess = async (
    targetUserId: string | number
): Promise<{ status: ContactAccessStatus }> => {
    return apiClient.post<{ status: ContactAccessStatus }>(`/user/${targetUserId}/contact-request/`);
};

// ---- Security journal (BE-security-journal) ----

export type SecurityJournalEventType =
    | 'login'
    | 'logout'
    | 'password_change'
    | 'social_link'
    | 'badge_grant'
    | 'contact_reveal'
    | 'moderator_action'
    | 'other';

export type SecurityJournalEntryDto = {
    id: number | string;
    event_type: SecurityJournalEventType;
    created_at: string;
    ip_address?: string | null;
    user_agent?: string | null;
    device?: string | null;
    meta?: Record<string, unknown> | null;
};

export type SecurityJournalPage = {
    results: SecurityJournalEntryDto[];
    count: number;
    /** Номер следующей страницы (1-based) или null, если страниц больше нет. */
    nextPage: number | null;
};

const VALID_EVENT_TYPES: SecurityJournalEventType[] = [
    'login',
    'logout',
    'password_change',
    'social_link',
    'badge_grant',
    'contact_reveal',
    'moderator_action',
    'other',
];

type RawJournalResponse = {
    results?: SecurityJournalEntryDto[];
    count?: number;
    next?: string | null;
};

const normalizeJournalPage = (raw: RawJournalResponse | null | undefined, page: number): SecurityJournalPage => {
    const results = Array.isArray(raw?.results) ? raw!.results : [];
    return {
        results: results.map((entry) => ({
            ...entry,
            event_type: VALID_EVENT_TYPES.includes(entry.event_type) ? entry.event_type : 'other',
        })),
        count: typeof raw?.count === 'number' ? raw!.count : results.length,
        nextPage: raw?.next ? page + 1 : null,
    };
};

export const SECURITY_JOURNAL_PAGE_SIZE = 20;

export const fetchSecurityJournal = async (page = 1): Promise<SecurityJournalPage> => {
    try {
        const res = await apiClient.get<RawJournalResponse>(
            `/user/security-journal/?page=${page}&page_size=${SECURITY_JOURNAL_PAGE_SIZE}`,
            LONG_TIMEOUT
        );
        return normalizeJournalPage(res, page);
    } catch (error) {
        if (isMissingEndpoint(error)) return { results: [], count: 0, nextPage: null };
        throw error;
    }
};
