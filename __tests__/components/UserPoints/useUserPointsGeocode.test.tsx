import { act, renderHook } from '@testing-library/react-native'

// #4449: место на карте «Моих точек» ищется только по явному действию и через
// явный поиск своего шлюза (`mode: "search"`), а не в публичном Nominatim и не
// на каждый ввод.
jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn() } }))

const { apiClient } = require('@/api/client')
const mockRequest = apiClient.request as jest.Mock

import { resetAddressSearchCooldownsForTests } from '@/api/addressSearch'
import { useUserPointsGeocode } from '@/components/UserPoints/useUserPointsGeocode'

const NO_POINTS: unknown[] = []
const ONE_POINT: unknown[] = [{ id: 1 }]
const WARSAW = {
  label: 'Warszawa, Polska', name: 'Warszawa', street: null, locality: null, country_code: 'PL',
  layer: 'city', category: 'place=city', lat: 52.1, lng: 21,
}
const httpError = (status: number, retryAfterHeader?: string) =>
  Object.assign(new Error(`HTTP ${status}`), { status, retryAfterHeader })

const flush = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms)
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

type Params = Parameters<typeof useUserPointsGeocode>[0]
const params = (overrides: Partial<Params> = {}): Params => ({
  appliedSearchQuery: 'варшава',
  filteredPoints: NO_POINTS,
  isSearching: false,
  mapUiApi: { focusOnCoord: jest.fn() } as any,
  fallbackCenter: { lat: 53.9, lng: 27.5 },
  ...overrides,
})

describe('useUserPointsGeocode (#3135, #4449)', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockRequest.mockReset()
    resetAddressSearchCooldownsForTests()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('по вводу не ищет: пустая коллекция только предлагает «Найти на карте»', async () => {
    const { result } = await renderHook(() => useUserPointsGeocode(params()))
    await flush(5000)
    expect(mockRequest).not.toHaveBeenCalled()
    expect(result.current.status).toBe('idle')
    expect(result.current.canLookup).toBe(true)
    expect(result.current.query).toBe('варшава')
  })

  it('по действию — один явный поиск с центром коллекции, маркер «найдено»; повтор того же — без запроса', async () => {
    mockRequest.mockResolvedValue({ results: [WARSAW] })
    const focusOnCoord = jest.fn()
    const { result } = await renderHook(() => useUserPointsGeocode(params({ mapUiApi: { focusOnCoord } as any })))

    await act(async () => result.current.request())
    await flush(0)

    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(mockRequest).toHaveBeenCalledWith('/routing/address-search/', expect.objectContaining({ method: 'POST', skipAuth: true }))
    expect(JSON.parse(mockRequest.mock.calls[0][1].body)).toEqual({
      text: 'варшава', lang: 'ru', mode: 'search', focus: { lat: 53.9, lng: 27.5 },
    })
    expect(result.current.status).toBe('found')
    expect(result.current.marker).toEqual({ lat: 52.1, lng: 21, label: 'Warszawa, Polska' })
    expect(focusOnCoord).toHaveBeenCalledWith('52.1,21', { zoom: 13 })

    await act(async () => result.current.request())
    await flush(0)
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it('не нашли → «не нашли», карта к фоллбэку без маркера; без фоллбэка — карта стоит', async () => {
    mockRequest.mockResolvedValue({ results: [] })
    const focusOnCoord = jest.fn()
    const withFallback = await renderHook(() =>
      useUserPointsGeocode(params({ appliedSearchQuery: 'абракадабра', mapUiApi: { focusOnCoord } as any })),
    )
    await act(async () => withFallback.result.current.request())
    await flush(0)
    expect(focusOnCoord).toHaveBeenCalledWith('53.9,27.5', { zoom: 10 })
    expect(withFallback.result.current.status).toBe('empty')
    expect(withFallback.result.current.marker).toBeNull()
    expect(withFallback.result.current.failure).toBeNull()

    focusOnCoord.mockClear()
    const noFallback = await renderHook(() =>
      useUserPointsGeocode(params({ appliedSearchQuery: 'абракадабра2', mapUiApi: { focusOnCoord } as any, fallbackCenter: null })),
    )
    await act(async () => noFallback.result.current.request())
    await flush(0)
    expect(JSON.parse(mockRequest.mock.calls[1][1].body)).toEqual({ text: 'абракадабра2', lang: 'ru', mode: 'search' })
    expect(focusOnCoord).not.toHaveBeenCalled()
    expect(noFallback.result.current.marker).toBeNull()
  })

  it.each([[429, 'limited'], [503, 'limited'], [502, 'unavailable']] as const)(
    'отказ шлюза %s → ошибка «%s» с повтором, а не «ничего не найдено»', async (status, failure) => {
      mockRequest.mockRejectedValueOnce(httpError(status)).mockResolvedValueOnce({ results: [WARSAW] })
      const focusOnCoord = jest.fn()
      const { result } = await renderHook(() => useUserPointsGeocode(params({ mapUiApi: { focusOnCoord } as any })))
      await act(async () => result.current.request())
      await flush(0)
      expect(result.current.status).toBe('error')
      expect(result.current.failure).toBe(failure)
      expect(result.current.marker).toBeNull()
      // Отказ карту не двигает и сам не повторяется.
      expect(focusOnCoord).not.toHaveBeenCalled()
      await flush(5000)
      expect(mockRequest).toHaveBeenCalledTimes(1)

      await act(async () => result.current.retry())
      await flush(0)
      expect(mockRequest).toHaveBeenCalledTimes(2)
      expect(result.current.failure).toBeNull()
      expect(result.current.marker).toEqual({ lat: 52.1, lng: 21, label: 'Warszawa, Polska' })
      expect(focusOnCoord).toHaveBeenCalledWith('52.1,21', { zoom: 13 })
    },
  )

  it('отказ с Retry-After держит «Повторить», пока пауза не истекла', async () => {
    mockRequest.mockRejectedValueOnce(httpError(429, '30')).mockResolvedValueOnce({ results: [WARSAW] })
    const { result } = await renderHook(() => useUserPointsGeocode(params()))
    await act(async () => result.current.request())
    await flush(0)
    expect(result.current.coolingDown).toBe(true)

    await act(async () => result.current.retry())
    await flush(0)
    expect(mockRequest).toHaveBeenCalledTimes(1)

    await flush(31_000)
    expect(result.current.coolingDown).toBe(false)
    await act(async () => result.current.retry())
    await flush(0)
    expect(mockRequest).toHaveBeenCalledTimes(2)
  })

  it('смена запроса сбрасывает найденное место', async () => {
    mockRequest.mockResolvedValue({ results: [WARSAW] })
    const { result, rerender } = await renderHook((props: Params) => useUserPointsGeocode(props), {
      initialProps: params(),
    })
    await act(async () => result.current.request())
    await flush(0)
    expect(result.current.marker).not.toBeNull()

    await rerender(params({ appliedSearchQuery: 'краков' }))
    expect(result.current.marker).toBeNull()
    expect(result.current.status).toBe('idle')
  })

  it('Enter до применения ввода не ищет на карте прежний запрос', async () => {
    mockRequest.mockResolvedValue({ results: [WARSAW] })
    const { result, rerender } = await renderHook((props: Params) => useUserPointsGeocode(props), {
      initialProps: params({ appliedSearchQuery: 'варша', searchQuery: 'варшава' }),
    })
    expect(result.current.canLookup).toBe(false)
    await act(async () => result.current.request())
    await flush(0)
    expect(mockRequest).not.toHaveBeenCalled()

    await rerender(params({ appliedSearchQuery: 'варшава', searchQuery: 'варшава' }))
    await act(async () => result.current.request())
    await flush(0)
    expect(mockRequest).toHaveBeenCalledTimes(1)
    expect(JSON.parse(mockRequest.mock.calls[0][1].body)).toMatchObject({ text: 'варшава', mode: 'search' })
  })

  it('пауза лимита от другого поля: действие честно отказывает без сети, а не молчит', async () => {
    mockRequest.mockRejectedValueOnce(httpError(429, '30'))
    const first = await renderHook(() => useUserPointsGeocode(params({ appliedSearchQuery: 'краков', searchQuery: 'краков' })))
    await act(async () => first.result.current.request())
    await flush(0)
    expect(first.result.current.status).toBe('error')

    const { result } = await renderHook(() => useUserPointsGeocode(params()))
    await act(async () => result.current.request())
    await flush(0)
    expect(result.current.status).toBe('error')
    expect(result.current.failure).toBe('limited')
    expect(result.current.coolingDown).toBe(true)
    expect(mockRequest).toHaveBeenCalledTimes(1)
  })

  it('запрос короче минимума шлюза не предлагается и не ищется', async () => {
    const { result } = await renderHook(() => useUserPointsGeocode(params({ appliedSearchQuery: ' a ' })))
    expect(result.current.canLookup).toBe(false)
    await act(async () => result.current.request())
    await flush(0)
    expect(mockRequest).not.toHaveBeenCalled()
  })

  it('пока сервер ищет или точки нашлись — поиск на карте не предлагается', async () => {
    const searching = await renderHook(() => useUserPointsGeocode(params({ appliedSearchQuery: 'озеро', isSearching: true })))
    const found = await renderHook(() => useUserPointsGeocode(params({ appliedSearchQuery: 'озеро', filteredPoints: ONE_POINT })))
    expect(searching.result.current.canLookup).toBe(false)
    expect(found.result.current.canLookup).toBe(false)
    await act(async () => {
      searching.result.current.request()
      found.result.current.request()
    })
    await flush(0)
    expect(mockRequest).not.toHaveBeenCalled()
  })
})
