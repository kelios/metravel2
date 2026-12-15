// utils/rateLimit.ts
// #4237: единый разбор ответа «429 Too Many Requests» и его `Retry-After`.
//
// Бэкенд (#4232) ограничивает задания экспорта книги, анонимную маршрутизацию и
// подтверждение кода из письма. DRF отвечает `429` с заголовком `Retry-After`
// (секунды) и телом `{"detail": "Request was throttled. Expected available in N
// seconds."}` — тело по-английски, поэтому показывать его нельзя (#1946). Здесь
// одна точка, которая достаёт время повтора из заголовка, ошибки `ApiError` или
// тела и превращает его в локализованный текст «повторите через …».
//
// Модуль не повторяет запросы сам: время повтора только сообщается пользователю
// (и тем, кто сам решает, когда снова идти в сеть).

import { formatRelativeTime } from '@/i18n/format'
import { translate as i18nT } from '@/i18n'
import { toPositiveSeconds } from '@/utils/retryAfter'

export { parseRetryAfterSeconds, readRetryAfterSeconds } from '@/utils/retryAfter'

// DRF ScopedRateThrottle: "Request was throttled. Expected available in 42 seconds."
const DRF_THROTTLE_WAIT = /expected available in\s+(\d+(?:\.\d+)?)\s+second/i

const readStatus = (error: unknown): number | null => {
  const status = (error as { status?: unknown } | null)?.status
  return typeof status === 'number' ? status : null
}

export const isRateLimitedError = (error: unknown): boolean => readStatus(error) === 429

/** Секунды из тела DRF, когда заголовка не было (прокси его срезал). */
const retryAfterFromBody = (data: unknown): number | null => {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const explicit = toPositiveSeconds(Number(record.retry_after ?? record.retry_after_seconds))
  if (explicit !== null) return explicit
  const detail = record.detail
  if (typeof detail !== 'string') return null
  const match = DRF_THROTTLE_WAIT.exec(detail)
  return match ? toPositiveSeconds(Number(match[1])) : null
}

/** Время повтора из `ApiError` (заголовок, затем тело). Не 429 — `null`. */
export const getRetryAfterSeconds = (error: unknown): number | null => {
  if (!isRateLimitedError(error)) return null
  const fromHeader = (error as { retryAfterSec?: unknown }).retryAfterSec
  const headerSec = typeof fromHeader === 'number' ? toPositiveSeconds(fromHeader) : null
  return headerSec ?? retryAfterFromBody((error as { data?: unknown }).data)
}

const MINUTE = 60
const HOUR = 60 * MINUTE

/** «через 40 секунд» / «через 12 минут» / «через 1 час» в локали интерфейса. */
const formatWait = (seconds: number): string => {
  if (seconds < MINUTE) return formatRelativeTime(seconds, 'second', { numeric: 'always' })
  if (seconds < HOUR) return formatRelativeTime(Math.ceil(seconds / MINUTE), 'minute', { numeric: 'always' })
  return formatRelativeTime(Math.ceil(seconds / HOUR), 'hour', { numeric: 'always' })
}

/** Текст отказа по лимиту: со временем повтора, если сервер его сообщил. */
export const describeRateLimit = (retryAfterSec: number | null | undefined): string => {
  const seconds = typeof retryAfterSec === 'number' ? toPositiveSeconds(retryAfterSec) : null
  return seconds !== null
    ? i18nT('errorsStatic:api.rateLimit.retryIn', { value1: formatWait(seconds) })
    : i18nT('errorsStatic:api.client.tooManyRequests')
}

/**
 * Текст для пользователя: отказ по лимиту — со временем повтора, остальное —
 * переданный текст вызывающего экрана (свой у каждого действия).
 */
export const describeRequestFailure = (error: unknown, fallback: string): string =>
  isRateLimitedError(error) ? describeRateLimit(getRetryAfterSeconds(error)) : fallback
