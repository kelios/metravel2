// #4237: анонимная маршрутизация на сервере ограничена (429 + Retry-After).
// Отказ запоминается в единственной точке входа: до конца окна запрос не уходит
// в сеть, а вызывающий сразу переходит к запасному провайдеру (Valhalla).

import {
  isServerRouteRateLimitedError,
  resetServerRouteCooldownForTests,
  serverRoute,
  serverRouteCooldownRemainingSec,
} from '@/api/external/serverRouting'
import { valhallaRoute } from '@/api/external/valhalla'
import { buildQuestRouteGeometry } from '@/components/quests/questRouteGeometry'
import { i18n } from '@/i18n'

jest.mock('@/api/external/valhalla', () => ({ valhallaRoute: jest.fn() }))

const mockedValhallaRoute = jest.mocked(valhallaRoute)
const fetchMock = jest.fn()
const originalFetch = global.fetch

const response = (status: number, body: unknown = {}, headers: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  json: jest.fn().mockResolvedValue(body),
  text: jest.fn().mockResolvedValue(''),
}) as unknown as Response

const points = [
  { lat: 53.9006, lng: 27.559 },
  { lat: 53.9045, lng: 27.5615 },
]

describe('server routing rate limit', () => {
  beforeEach(async () => {
    jest.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') })
    resetServerRouteCooldownForTests()
    fetchMock.mockReset()
    mockedValhallaRoute.mockReset()
    global.fetch = fetchMock
    await i18n.changeLanguage('ru')
  })

  afterEach(() => {
    global.fetch = originalFetch
    jest.useRealTimers()
  })

  it('после 429 не ходит на сервер до конца Retry-After и сообщает время повтора', async () => {
    fetchMock.mockResolvedValueOnce(response(429, {}, { 'retry-after': '40' }))

    await expect(serverRoute(points, 'foot')).resolves.toMatchObject({ status: 429 })
    expect(serverRouteCooldownRemainingSec()).toBe(40)

    jest.setSystemTime(new Date('2026-12-15T10:00:10Z'))
    const blocked = serverRoute(points, 'foot')
    await expect(blocked).rejects.toMatchObject({
      status: 429,
      retryAfterSec: 30,
      message: 'Слишком много запросов. Повторите через 30 секунд.',
    })
    await blocked.catch((error) => expect(isServerRouteRateLimitedError(error)).toBe(true))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    jest.setSystemTime(new Date('2026-12-15T10:00:41Z'))
    fetchMock.mockResolvedValueOnce(response(200, { geometry: [] }))
    await expect(serverRoute(points, 'foot')).resolves.toMatchObject({ status: 200 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('429 без Retry-After — окно по умолчанию, а не бесконечные повторы', async () => {
    fetchMock.mockResolvedValueOnce(response(429))

    await serverRoute(points, 'car')

    expect(serverRouteCooldownRemainingSec()).toBe(60)
  })

  it('квест: 429 сервера и окно лимита передают построение Valhalla', async () => {
    fetchMock.mockResolvedValueOnce(response(429, {}, { 'retry-after': '20' }))
    mockedValhallaRoute.mockResolvedValue(response(503))

    const first = await buildQuestRouteGeometry(points)
    const second = await buildQuestRouteGeometry(points)

    expect(mockedValhallaRoute).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(first.source).toBe('direct')
    expect(second.source).toBe('direct')
  })
})
