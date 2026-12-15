// api/authShared.ts
// Лист-модуль слоя auth: общая форма ответа login-эндпоинтов и её разбор.
// Живёт отдельно от тяжёлого `api/auth.ts` (Alert, AsyncStorage, валидация,
// весь набор эндпоинтов), чтобы модуль отдельного провайдера — `api/appleAuth.ts` —
// не тянул за собой весь auth-файл ради одного парсера. Base URL и таймаут сюда
// НЕ дублируются: их канонический источник — `api/apiConfig.ts`.

import { formatRelativeTime } from '@/i18n/format';
import { translate as i18nT } from '@/i18n';

/** Общая форма ответа login-эндпоинтов: сессия либо описание ошибки. */
export type SocialAuthResponse = {
    token?: string;
    refresh?: string;
    name?: string;
    email?: string;
    id?: string | number;
    is_superuser?: boolean;
    detail?: string;
    error?: string;
    message?: string;
    non_field_errors?: string[];
    id_token?: string[];
};

/** Сессия, которую сервер возвращает для любого провайдера. */
export type SocialSessionPayload = {
    token: string;
    refresh?: string;
    name: string;
    email: string;
    id: string | number;
    is_superuser: boolean;
};

/** Без токена и id ответ сессией не считается — это защищает от «полувхода». */
export const parseSocialSession = (payload: SocialAuthResponse): SocialSessionPayload | null => {
    if (!payload.token || payload.id === undefined || payload.id === null) return null;
    return {
        token: payload.token,
        refresh: payload.refresh,
        name: String(payload.name || ''),
        email: String(payload.email || ''),
        id: payload.id,
        is_superuser: Boolean(payload.is_superuser),
    };
};

/**
 * #2132: тело запроса создания или входа аккаунта с версией условий, которую
 * человек отметил на форме. Без версии тело не меняется: клиент не придумывает
 * согласие за пользователя, а сервер (#2128) без поля сохраняет прежнее поведение.
 */
export const withTermsVersion = <T extends object>(
    body: T,
    termsVersion?: string,
): T & { terms_version?: string } => (termsVersion ? { ...body, terms_version: termsVersion } : body);

// #4237: отказ auth-эндпоинта по лимиту запросов (429). Бэкенд (#4232)
// ограничивает подтверждение кода из письма, вход и регистрацию. DRF отвечает
// `429` с заголовком `Retry-After` (секунды) и телом `{"detail": "Request was
// throttled. Expected available in N seconds."}` — тело по-английски, поэтому
// показывать его нельзя (#1946). Здесь время повтора достаётся из заголовка или
// тела и превращается в локализованный текст «повторите через …». Запрос сам не
// повторяется: время только сообщается (и экрану, который сам снимает блокировку).
//
// Разбор живёт в слое auth, а не отдельным общим модулем: показывают его только
// вход и подтверждение почты. Новый модуль сдвинул бы номера модулей сборки,
// а модуль, общий у разных страниц, сборщик вынес бы в новый общий чанк; оба
// эффекта меняют стартовые чанки страниц, ограниченные бюджетом (#4237).

const RETRY_AFTER_HEADER = 'retry-after';

/**
 * Верхняя граница ожидания. Лимиты бэкенда — не длиннее часа; сутки оставляют
 * запас и не дают ошибочному заголовку заблокировать действие на годы, а
 * таймеру повтора — переполниться (setTimeout > 2^31−1 мс срабатывает сразу).
 */
export const MAX_RETRY_AFTER_SEC = 24 * 60 * 60;

// Все три формы HTTP-date (IMF-fixdate, RFC 850, asctime) содержат время
// `чч:мм:сс`. Без него `Date.parse` нестандартно читает мусор вроде «soon 2030».
const HTTP_DATE_TIME = /\b\d{1,2}:\d{2}:\d{2}\b/;

// DRF ScopedRateThrottle: "Request was throttled. Expected available in 42 seconds."
const DRF_THROTTLE_WAIT = /expected available in\s+(\d+(?:\.\d+)?)\s+second/i;

const toPositiveSeconds = (value: number): number | null =>
    Number.isFinite(value) && value > 0 ? Math.min(Math.ceil(value), MAX_RETRY_AFTER_SEC) : null;

/**
 * `Retry-After` — либо число секунд, либо HTTP-дата (RFC 9110 §10.2.3).
 * Пустое, нулевое, прошедшее или нечитаемое значение — `null`; больше суток —
 * сутки.
 */
export const parseRetryAfterSeconds = (
    value: string | null | undefined,
    now: number = Date.now(),
): number | null => {
    const raw = String(value ?? '').trim();
    if (!raw) return null;
    if (/^\d+(?:\.\d+)?$/.test(raw)) return toPositiveSeconds(Number(raw));
    if (!HTTP_DATE_TIME.test(raw)) return null;
    const at = Date.parse(raw);
    return Number.isNaN(at) ? null : toPositiveSeconds((at - now) / 1000);
};

type HeaderSource = { headers?: { get?: (name: string) => string | null } | null } | null | undefined;

/** `Retry-After` ответа fetch/XHR-обёртки; заголовков нет — `null`. */
export const readRetryAfterSeconds = (response: HeaderSource): number | null => {
    try {
        return parseRetryAfterSeconds(response?.headers?.get?.(RETRY_AFTER_HEADER) ?? null);
    } catch {
        return null;
    }
};

export const isRateLimitedError = (error: unknown): boolean =>
    (error as { status?: unknown } | null)?.status === 429;

/** Секунды из тела DRF, когда заголовка не было (прокси его срезал). */
const retryAfterFromBody = (data: unknown): number | null => {
    if (!data || typeof data !== 'object') return null;
    const record = data as Record<string, unknown>;
    const explicit = toPositiveSeconds(Number(record.retry_after ?? record.retry_after_seconds));
    if (explicit !== null) return explicit;
    const detail = record.detail;
    if (typeof detail !== 'string') return null;
    const match = DRF_THROTTLE_WAIT.exec(detail);
    return match ? toPositiveSeconds(Number(match[1])) : null;
};

/**
 * Время повтора из отказа 429: готовые секунды (`retryAfterSec`, их уже
 * прочитала из заголовка ошибка подтверждения в `api/auth.ts`), иначе тело
 * DRF. Не 429 — `null`.
 */
export const getRetryAfterSeconds = (error: unknown): number | null => {
    if (!isRateLimitedError(error)) return null;
    const { retryAfterSec, data } = error as { retryAfterSec?: unknown; data?: unknown };
    return (typeof retryAfterSec === 'number' ? toPositiveSeconds(retryAfterSec) : null)
        ?? retryAfterFromBody(data);
};

const MINUTE = 60;
const HOUR = 60 * MINUTE;

/** «через 40 секунд» / «через 12 минут» / «через 1 час» в локали интерфейса. */
const formatWait = (seconds: number): string => {
    if (seconds < MINUTE) return formatRelativeTime(seconds, 'second', { numeric: 'always' });
    if (seconds < HOUR) return formatRelativeTime(Math.ceil(seconds / MINUTE), 'minute', { numeric: 'always' });
    return formatRelativeTime(Math.ceil(seconds / HOUR), 'hour', { numeric: 'always' });
};

/** Текст отказа по лимиту: со временем повтора, если сервер его сообщил. */
export const describeRateLimit = (retryAfterSec: number | null | undefined): string => {
    const seconds = typeof retryAfterSec === 'number' ? toPositiveSeconds(retryAfterSec) : null;
    return seconds !== null
        ? i18nT('errorsStatic:api.rateLimit.retryIn', { value1: formatWait(seconds) })
        : i18nT('errorsStatic:api.client.tooManyRequests');
};
