// utils/retryAfter.ts
// #4237: чистый разбор `Retry-After` без зависимостей. Ядро API-клиента
// (`api/clientResponse.ts`) берёт отсюда только число секунд, а текст для
// пользователя строит `utils/rateLimit.ts` — форматирование времени не попадает
// в общий чанк клиента.

const RETRY_AFTER_HEADER = 'retry-after'

/**
 * Верхняя граница ожидания. Лимиты бэкенда — не длиннее часа; сутки оставляют
 * запас и не дают ошибочному заголовку заблокировать действие на годы, а
 * таймеру повтора — переполниться (setTimeout > 2^31−1 мс срабатывает сразу).
 */
export const MAX_RETRY_AFTER_SEC = 24 * 60 * 60

// Все три формы HTTP-date (IMF-fixdate, RFC 850, asctime) содержат время
// `чч:мм:сс`. Без него `Date.parse` нестандартно читает мусор вроде «soon 2030».
const HTTP_DATE_TIME = /\b\d{1,2}:\d{2}:\d{2}\b/

export const toPositiveSeconds = (value: number): number | null =>
  Number.isFinite(value) && value > 0 ? Math.min(Math.ceil(value), MAX_RETRY_AFTER_SEC) : null

/**
 * `Retry-After` — либо число секунд, либо HTTP-дата (RFC 9110 §10.2.3).
 * Пустое, нулевое, прошедшее или нечитаемое значение — `null`; больше суток —
 * сутки.
 */
export const parseRetryAfterSeconds = (
  value: string | null | undefined,
  now: number = Date.now(),
): number | null => {
  const raw = String(value ?? '').trim()
  if (!raw) return null
  if (/^\d+(?:\.\d+)?$/.test(raw)) return toPositiveSeconds(Number(raw))
  if (!HTTP_DATE_TIME.test(raw)) return null
  const at = Date.parse(raw)
  return Number.isNaN(at) ? null : toPositiveSeconds((at - now) / 1000)
}

type HeaderSource = { headers?: { get?: (name: string) => string | null } | null } | null | undefined

/** `Retry-After` ответа fetch/XHR-обёртки; заголовков нет — `null`. */
export const readRetryAfterSeconds = (response: HeaderSource): number | null => {
  try {
    return parseRetryAfterSeconds(response?.headers?.get?.(RETRY_AFTER_HEADER) ?? null)
  } catch {
    return null
  }
}
