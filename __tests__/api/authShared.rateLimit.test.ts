// #4237: разбор отказа auth-эндпоинтов по лимиту (429): время повтора из
// Retry-After, тела DRF или ошибки подтверждения и понятный текст на языке
// интерфейса. Плюс контракт клиента: ApiError несёт сырой Retry-After только 429.

import { throwDetailedError } from '@/api/clientResponse'
import { ApiError } from '@/api/clientErrors'
import { i18n } from '@/i18n'
import {
  describeRateLimit,
  getRetryAfterSeconds,
  isRateLimitedError,
  MAX_RETRY_AFTER_SEC,
  parseRetryAfterSeconds,
  readRetryAfterSeconds,
} from '@/api/authShared'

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

  it('ответ auth-эндпоинта: секунды из Retry-After; без заголовков — нет времени', () => {
    expect(readRetryAfterSeconds(response(429, '', { 'retry-after': '90' }))).toBe(90)
    expect(readRetryAfterSeconds(response(429, ''))).toBeNull()
    expect(readRetryAfterSeconds({ headers: null })).toBeNull()
    expect(readRetryAfterSeconds(undefined)).toBeNull()
  })

  it('отказ подтверждения: готовые секунды важнее тела; без них — тело DRF; не-429 — нет времени', () => {
    const body = { detail: 'Request was throttled. Expected available in 3599.4 seconds.' }
    expect(getRetryAfterSeconds({ status: 429, retryAfterSec: 30, data: body })).toBe(30)
    expect(getRetryAfterSeconds(new ApiError(429, 'x', body))).toBe(3600)
    expect(getRetryAfterSeconds({ status: 503, retryAfterSec: 30 })).toBeNull()
    expect(isRateLimitedError({ status: 429 })).toBe(true)
    expect(isRateLimitedError(new Error('x'))).toBe(false)
  })

  it('клиент API: сырой Retry-After несёт любая ошибка, статус проверяет потребитель', async () => {
    const throttled = await throwDetailedError(response(429, '{"detail":"throttled"}', { 'retry-after': '90' }))
      .catch((caught: unknown) => caught)
    expect(throttled).toBeInstanceOf(ApiError)
    expect((throttled as ApiError).retryAfterHeader).toBe('90')
    // #4449: 503 адресного поиска (`address_search_busy`) тоже называет паузу.
    const busy = await throwDetailedError(response(503, '', { 'retry-after': '30' })).catch((caught: unknown) => caught)
    expect((busy as ApiError).retryAfterHeader).toBe('30')
    const plain = await throwDetailedError(response(502, '')).catch((caught: unknown) => caught)
    expect((plain as ApiError).retryAfterHeader ?? null).toBeNull()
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

})
