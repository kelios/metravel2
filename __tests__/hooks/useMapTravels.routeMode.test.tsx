/**
 * Регрессия: в режиме маршрута с карты пропадали ВСЕ маркеры мест и счётчик
 * «Показать список рядом» — добавлять в маршрут было визуально нечего.
 *
 * Корень: запрос активировался только при `mode === 'route' && fullRouteCoords >= 2`,
 * то есть пока маршрут собирается (0–1 точки) датасет был пуст. Пока маршрут не
 * построен, источник данных = радиус-запрос вокруг якоря; как только точек >= 2 —
 * корридорный запрос вдоль маршрута.
 */
import React from 'react'
import { Platform } from 'react-native'
import { act, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { useMapTravels } from '@/hooks/map/useMapTravels'
import { useRouteStore } from '@/stores/routeStore'

const mockFetchTravelsForMap = jest.fn()
const mockFetchTravelsNearRoute = jest.fn()

jest.mock('@/api/map', () => ({
  __esModule: true,
  fetchTravelsForMap: (...args: any[]) => mockFetchTravelsForMap(...args),
  fetchTravelsNearRoute: (...args: any[]) => mockFetchTravelsNearRoute(...args),
}))

const COORDINATES = { latitude: 53.9, longitude: 27.56 }
const FILTERS = { categories: [], categoryTravelAddress: [], radius: [], address: '' } as any
const FILTER_VALUES = {
  categories: [],
  categoryTravelAddress: [],
  radius: '50',
  address: '',
  searchQuery: '',
} as any

const RADIUS_POINTS = [
  { id: 1, coord: '53.9,27.5', address: 'Radius point', categoryName: 'Замки' },
]
const ROUTE_POINTS = [
  { id: 2, coord: '53.5,27.1', address: 'Corridor point', categoryName: 'Замки' },
]

const makeWrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

const renderTravels = async (
  mode: 'radius' | 'route',
  fullRouteCoords: [number, number][],
  radius = '50',
) =>
  await renderHook(
    () =>
      useMapTravels({
        coordinates: COORDINATES,
        filterValues: { ...FILTER_VALUES, radius },
        filters: FILTERS,
        mode,
        fullRouteCoords,
        isFocused: true,
      }),
    { wrapper: makeWrapper() },
  )

describe('useMapTravels — data source while a route is being built', () => {
  beforeEach(() => {
    useRouteStore.getState().setRouteCorridorMeters(3000)
    mockFetchTravelsForMap.mockReset()
    mockFetchTravelsNearRoute.mockReset()
    mockFetchTravelsForMap.mockResolvedValue(RADIUS_POINTS)
    mockFetchTravelsNearRoute.mockResolvedValue(ROUTE_POINTS)
  })

  it.each([true, false])('distinguishes rejection from successful empty web radius data (%s)', async (failed) => {
    const platform = jest.replaceProperty(Platform, 'OS', 'web')
    try {
      const networkError = new Error('test network refusal')
      mockFetchTravelsForMap.mockImplementation((_page, _pageSize, _filter, options) => (
        failed && options?.throwOnError ? Promise.reject(networkError) : Promise.resolve([])
      ))
      const { result, unmount } = await renderTravels('radius', [])
      try {
        await waitFor(() => {
          expect(mockFetchTravelsForMap).toHaveBeenCalledWith(
            0, expect.any(Number), expect.any(Object), expect.objectContaining({ throwOnError: true }),
          )
          expect(result.current.isLoading).toBe(false)
          expect(result.current.isError).toBe(failed)
        })
        expect(result.current.total).toBe(0)
        expect(result.current.error).toBe(failed ? networkError : null)
      } finally {
        unmount()
      }
    } finally {
      platform.restore()
    }
  })

  it('radius query identity ignores route geometry edits and retains its dataset', async () => {
    const wrapper = makeWrapper()
    const { result, rerender } = await renderHook(({ coords }) => useMapTravels({
      coordinates: COORDINATES, filterValues: FILTER_VALUES, filters: FILTERS,
      mode: 'radius', fullRouteCoords: coords, isFocused: true,
    }), { wrapper, initialProps: { coords: [[27.56, 53.9], [27.1, 53.5]] as [number, number][] } })
    await waitFor(() => expect(result.current.total).toBe(1))
    const before = mockFetchTravelsForMap.mock.calls.length
    await rerender({ coords: [[27.56, 53.9], [28.4, 54.3]] })
    await waitFor(() => expect(result.current.total).toBe(1))
    expect(mockFetchTravelsForMap).toHaveBeenCalledTimes(before)
    expect(mockFetchTravelsNearRoute).not.toHaveBeenCalled()
  })

  it('keeps places visible in route mode with no route points yet', async () => {
    const { result } = await renderTravels('route', [])

    await waitFor(() => expect(result.current.allTravelsData).toHaveLength(1))
    expect(result.current.total).toBe(1)
    expect(mockFetchTravelsForMap).toHaveBeenCalled()
    expect(mockFetchTravelsNearRoute).not.toHaveBeenCalled()
  })

  it('keeps places visible in route mode with a single start point', async () => {
    const { result } = await renderTravels('route', [[27.56, 53.9]])

    await waitFor(() => expect(result.current.allTravelsData).toHaveLength(1))
    expect(result.current.total).toBe(1)
    expect(mockFetchTravelsNearRoute).not.toHaveBeenCalled()
  })

  it('switches to the route corridor query once the route is built', async () => {
    const { result } = await renderTravels('route', [
      [27.56, 53.9],
      [27.1, 53.5],
    ])

    await waitFor(() => expect(result.current.allTravelsData).toHaveLength(1))
    expect(result.current.allTravelsData[0]).toMatchObject({ address: 'Corridor point' })
    expect(mockFetchTravelsNearRoute).toHaveBeenCalled()
  })

  // Регрессия: коридор считался из фильтра «радиус мест рядом» (здесь 50 км) с
  // clamp 5..20 — вокруг короткого маршрута приходили точки в полосе 20 км, и
  // выдача выглядела как обычный радиус, а не как «места по маршруту».
  it('uses a narrow fixed corridor that does not scale with the nearby radius', async () => {
    const { result } = await renderTravels('route', [
      [27.56, 53.9],
      [27.1, 53.5],
    ])

    await waitFor(() => expect(result.current.allTravelsData).toHaveLength(1))
    const [, corridorKm] = mockFetchTravelsNearRoute.mock.calls[0]
    expect(corridorKm).toBe(3)
  })

  it('switches corridor cache and exact markers/count without changing nearby radius', async () => {
    const coords: [number, number][] = [[19.947, 50.067], [19.936, 50.054]]
    const { result } = await renderTravels('route', coords)
    await waitFor(() => expect(result.current.total).toBe(1))
    expect(mockFetchTravelsNearRoute).toHaveBeenLastCalledWith(expect.any(Array), 3, expect.any(Object))
    let release!: (points: unknown) => void
    mockFetchTravelsNearRoute.mockReturnValueOnce(new Promise(resolve => { release = resolve }))
    await act(() => useRouteStore.getState().setRouteCorridorMeters(500))
    await waitFor(() => expect(mockFetchTravelsNearRoute).toHaveBeenLastCalledWith(expect.any(Array), 0.5, expect.any(Object)))
    expect(result.current.routeResultsConfirmed).toBe(false)
    expect(result.current.allTravelsData).toEqual([])
    await act(() => release([{ id: 3, address: '500m only', coord: '50.06,19.94' }]))
    await waitFor(() => expect(result.current.allTravelsData[0]?.address).toBe('500m only'))
    expect(result.current.total).toBe(1)
    expect(mockFetchTravelsForMap).not.toHaveBeenCalled()
  })

  it('corridor changes leave radius queries and selected geometry untouched', async () => {
    const { result } = await renderTravels('radius', [])
    await waitFor(() => expect(result.current.total).toBe(1))
    const count = mockFetchTravelsForMap.mock.calls.length
    const route = useRouteStore.getState().route
    await act(() => useRouteStore.getState().setRouteCorridorMeters(5000))
    expect(mockFetchTravelsForMap).toHaveBeenCalledTimes(count)
    expect(mockFetchTravelsNearRoute).not.toHaveBeenCalled()
    expect(useRouteStore.getState().route).toBe(route)
    useRouteStore.getState().setRouteCorridorMeters(6000 as never)
    expect(useRouteStore.getState().routeCorridorMeters).toBe(5000)
  })

  it.each([
    ['60.9', '60'],
    ['0.5', '0'],
    ['invalid', '50'],
  ])('uses the effective integer radius for URL radius %s', async (radius, effectiveRadius) => {
    await renderTravels('radius', [], radius)

    await waitFor(() => expect(mockFetchTravelsForMap).toHaveBeenCalledWith(
      0,
      expect.any(Number),
      expect.objectContaining({ radius: effectiveRadius }),
      expect.any(Object),
    ))
  })

  // Регрессия: ошибка `travels/near-route` превращалась в пустой массив — построенный
  // маршрут показывал пустую карту без сообщения, как будто по пути ничего нет.
  it('reports a failed corridor search instead of an empty route and clears it after a retry', async () => {
    mockFetchTravelsNearRoute.mockRejectedValueOnce(new Error('HTTP 502: Bad Gateway'))
    const { result } = await renderTravels('route', [
      [27.56, 53.9],
      [27.1, 53.5],
    ])

    await waitFor(() => expect(result.current.routeSearchFailed).toBe(true))
    expect(result.current.allTravelsData).toEqual([])
    expect(result.current.routeResultsConfirmed).toBe(false)
    expect(result.current.isError).toBe(false)
    expect(mockFetchTravelsNearRoute.mock.calls[0][2]).toMatchObject({ throwOnError: true })

    await result.current.refetch()
    await waitFor(() => expect(result.current.routeSearchFailed).toBe(false))
    expect(result.current.allTravelsData[0]).toMatchObject({ address: 'Corridor point' })
    expect(result.current.routeResultsConfirmed).toBe(true)
  })

  it('confirms an actual successful empty corridor response', async () => {
    mockFetchTravelsNearRoute.mockResolvedValue([])
    const { result } = await renderTravels('route', [[19.94, 50.07], [19.93, 50.05]])
    await waitFor(() => expect(result.current.routeResultsConfirmed).toBe(true))
    expect(result.current.allTravelsData).toEqual([])
  })

  it('still uses the radius query in plain radius mode', async () => {
    const { result } = await renderTravels('radius', [])

    await waitFor(() => expect(result.current.allTravelsData).toHaveLength(1))
    expect(result.current.allTravelsData[0]).toMatchObject({ address: 'Radius point' })
    expect(mockFetchTravelsNearRoute).not.toHaveBeenCalled()
  })
})
