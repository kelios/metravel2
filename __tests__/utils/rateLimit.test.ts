// #4237: единый разбор лимита запросов (429): время повтора из Retry-After,
// тела DRF или ошибки клиента и понятный текст на языке интерфейса.

import { throwDetailedError } from '@/api/clientResponse'
import { ApiError } from '@/api/clientErrors'
import { i18n } from '@/i18n'
import {
  describeRateLimit,
  describeRequestFailure,
  getRetryAfterSeconds,
  isRateLimitedError,
  parseRetryAfterSeconds,
} from '@/utils/rateLimit'
import { MAX_RETRY_AFTER_SEC } from '@/utils/retryAfter'

const response = (status: number, body: string, headers: Record<string, string> = {}) => ({
  ok: false,
  status,
  statusText: '',
  headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  text: async () => body,
}) as unknown as Response

describe('rate limit helpers', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru')
  })

  it('Retry-After: секунды и HTTP-дата; пустое, прошедшее и мусор — нет времени', () => {
    const now = Date.parse('2026-12-15T10:00:00Z')
    expect(parseRetryAfterSeconds('42', now)).toBe(42)
    expect(parseRetryAfterSeconds('Tue, 15 Dec 2026 10:02:00 GMT', now)).toBe(120)
    expect(parseRetryAfterSeconds('Tue, 15 Dec 2026 09:00:00 GMT', now)).toBeNull()
    expect(parseRetryAfterSeconds('0', now)).toBeNull()
    expect(parseRetryAfterSeconds('', now)).toBeNull()
    expect(parseRetryAfterSeconds('soon', now)).toBeNull()
  })

  it('Retry-After: отрицательное и мусор, который Date.parse читает как год, — нет времени', () => {
    const now = Date.parse('2026-12-15T10:00:00Z')
    expect(parseRetryAfterSeconds('-5', now)).toBeNull()
    expect(parseRetryAfterSeconds('soon 2030', now)).toBeNull()
    expect(parseRetryAfterSeconds('Dec 2099', now)).toBeNull()
    expect(parseRetryAfterSeconds('120, 60', now)).toBeNull()
  })

  it('Retry-After: больше суток — сутки, чтобы ошибочный заголовок не блокировал действие на годы', () => {
    const now = Date.parse('2026-12-15T10:00:00Z')
    expect(parseRetryAfterSeconds('99999999999999999999', now)).toBe(MAX_RETRY_AFTER_SEC)
    expect(parseRetryAfterSeconds('Wed, 21 Oct 2099 07:28:00 GMT', now)).toBe(MAX_RETRY_AFTER_SEC)
    expect(getRetryAfterSeconds(new ApiError(429, 'x', { retry_after: 1e12 }))).toBe(MAX_RETRY_AFTER_SEC)
    expect(describeRateLimit(1e12)).toBe('Слишком много запросов. Повторите через 24 часа.')
  })

  it('ошибка клиента на 429 несёт время повтора из заголовка', async () => {
    const error = await throwDetailedError(response(429, '{"detail":"throttled"}', { 'retry-after': '90' }))
      .catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(isRateLimitedError(error)).toBe(true)
    expect(getRetryAfterSeconds(error)).toBe(90)
  })

  it('без заголовка время берётся из тела DRF; не-429 время не читает', async () => {
    const throttled = new ApiError(429, 'x', { detail: 'Request was throttled. Expected available in 3599.4 seconds.' })
    expect(getRetryAfterSeconds(throttled)).toBe(3600)
    const other = await throwDetailedError(response(503, '', { 'retry-after': '30' })).catch((caught: unknown) => caught)
    expect((other as ApiError).retryAfterSec).toBeNull()
  })

  it('текст: секунды, минуты, часы и общий текст без времени', () => {
    expect(describeRateLimit(5)).toBe('Слишком много запросов. Повторите через 5 секунд.')
    expect(describeRateLimit(61)).toBe('Слишком много запросов. Повторите через 2 минуты.')
    expect(describeRateLimit(3600)).toBe('Слишком много запросов. Повторите через 1 час.')
    expect(describeRateLimit(null)).toBe(i18n.t('errorsStatic:api.client.tooManyRequests'))
  })

  it('текст на английской локали', async () => {
    await i18n.changeLanguage('en')
    expect(describeRateLimit(120)).toBe('Too many requests. Try again in 2 minutes.')
  })

  it('describeRequestFailure: 429 — лимит, иначе — текст экрана', () => {
    expect(describeRequestFailure(new ApiError(429, 'x', {}, 30), 'Не удалось'))
      .toBe('Слишком много запросов. Повторите через 30 секунд.')
    expect(describeRequestFailure(new ApiError(500, 'x'), 'Не удалось')).toBe('Не удалось')
  })
})
