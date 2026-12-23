// #4237: анонимная маршрутизация на сервере ограничена (429 + Retry-After).
// Отказ запоминается в единственной точке входа: до конца окна запрос не уходит
// в сеть: вызывающий сразу получает тот же 429 и идёт к запасному провайдеру.

import { resetServerRouteCooldownForTests, serverRoute } from '@/api/external/serverRouting'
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

  it('passes exact backend bicycle types only for explicit bike routing, preserving unrelated request bodies', async () => {
    fetchMock.mockResolvedValue(response(200, { geometry: [], provider: 'ors' }))
    for (const bikeType of ['regular', 'road', 'mountain', 'electric'] as const) {
      await serverRoute(points, 'bike', { bikeType })
      expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({ points, transport_mode:'bike', bike_type:bikeType, provider_preference:'ors' })
    }
    await serverRoute(points, 'car', { bikeType:'mountain' })
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({ points, transport_mode:'car' })
    await serverRoute(points, 'foot')
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({ points, transport_mode:'foot' })
    await expect(serverRoute(points, 'bike', { bikeType: 'gravel' as never })).rejects.toThrow('Unsupported bicycle')
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('после 429 не ходит на сервер до конца Retry-After и отвечает тем же 429', async () => {
    fetchMock.mockResolvedValueOnce(response(429, {}, { 'retry-after': '40' }))

    await expect(serverRoute(points, 'foot')).resolves.toMatchObject({ status: 429 })

    jest.setSystemTime(new Date('2026-12-15T10:00:39Z'))
    const blocked = await serverRoute(points, 'foot')
    expect(blocked).toMatchObject({ ok: false, status: 429 })
    await expect(blocked.text()).resolves.toBe('')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    jest.setSystemTime(new Date('2026-12-15T10:00:41Z'))
    fetchMock.mockResolvedValueOnce(response(200, { geometry: [] }))
    await expect(serverRoute(points, 'foot')).resolves.toMatchObject({ status: 200 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['без Retry-After', {}],
    ['с HTTP-датой в Retry-After', { 'retry-after': 'Wed, 16 Dec 2026 10:00:00 GMT' }],
  ])('429 %s — окно по умолчанию (60 с), а не бесконечные повторы', async (_label, headers) => {
    fetchMock.mockResolvedValueOnce(response(429, {}, headers))
    await serverRoute(points, 'car')

    jest.setSystemTime(new Date('2026-12-15T10:00:59Z'))
    await expect(serverRoute(points, 'car')).resolves.toMatchObject({ status: 429 })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    jest.setSystemTime(new Date('2026-12-15T10:01:01Z'))
    fetchMock.mockResolvedValueOnce(response(200, { geometry: [] }))
    await expect(serverRoute(points, 'car')).resolves.toMatchObject({ status: 200 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('слишком длинный Retry-After ограничен часом', async () => {
    fetchMock.mockResolvedValueOnce(response(429, {}, { 'retry-after': '86400' }))
    await serverRoute(points, 'bike')

    jest.setSystemTime(new Date('2026-12-15T11:00:01Z'))
    fetchMock.mockResolvedValueOnce(response(200, { geometry: [] }))
    await expect(serverRoute(points, 'bike')).resolves.toMatchObject({ status: 200 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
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
