/**
 * #991 — smoke-набор platform-agnostic поведенческого ядра карты.
 * Контрактные инварианты, которые обязаны пережить любой рефактор:
 *  - mapPanelProps несёт единый набор ключей для обоих рендер-адаптеров;
 *  - #207-гейты (onMarkerSelect/suppressLeafletPopupOnSelect) зависят от isMobile;
 *  - precedence координат запроса: searchArea → URL → stable viewport (F-49);
 *  - маркер-тап кормит маршрут ТОЛЬКО пока в нём <2 точек (#FIX-2);
 *  - resetCoreForFilters сбрасывает search-area якорь и маршрут атомарно.
 */
import { renderHook, act } from '@testing-library/react-native'
import { Platform } from 'react-native'

const mockSetSearchAreaCenter = jest.fn()
const mockClearRouteAndSetMode = jest.fn()
const mockAddRoutePointFromTravel = jest.fn()
const mockMapCoordinatesResult: Record<string, any> = {
  coordinates: { latitude: 53.9, longitude: 27.5667 },
  coordinatesSource: 'default',
  coordinatesAreFallback: true,
  locationState: { status: 'unavailable' },
  currentLocation: null,
  error: null,
  refreshLocation: jest.fn(),
  openLocationSettings: jest.fn(),
}

let mockRouteStoreState = { mode: 'radius', points: [] as unknown[] }
let mockMapLoading = false
let mockMapFetching = false
let mockMapPlaceholder = false
let mockMapDebouncing = false
let mockSearchAreaCenter: { latitude: number; longitude: number } | null = null

jest.mock('@/stores/routeStore', () => ({
  useRouteStore: {
    getState: () => ({
      ...mockRouteStoreState,
      clearRouteAndSetMode: mockClearRouteAndSetMode,
    }),
  },
}))

jest.mock('@/hooks/map/useMapCoordinates', () => ({
  useMapCoordinates: () => mockMapCoordinatesResult,
}))

jest.mock('@/hooks/map/useRouteController', () => ({
  useRouteController: () => ({
    mode: 'radius',
    setMode: jest.fn(),
    transportMode: 'car',
    setTransportMode: jest.fn(),
    routePoints: [],
    routeStorePoints: [],
    startAddress: null,
    endAddress: null,
    routeDistance: null,
    routeDuration: null,
    routeElevationGain: null,
    routeElevationLoss: null,
    fullRouteCoords: [],
    setRoutePoints: jest.fn(),
    setRouteDistance: jest.fn(),
    setRouteDuration: jest.fn(),
    setFullRouteCoords: jest.fn(),
    setRouteElevationStats: jest.fn(),
    handleClearRoute: jest.fn(),
    handleAddressSelect: jest.fn(),
    handleAddressClear: jest.fn(),
    onRemoveRoutePoint: jest.fn(),
    swapStartEnd: jest.fn(),
    routingLoading: false,
    routingError: null,
    setRoutingLoading: jest.fn(),
    setRoutingError: jest.fn(),
    handleMapClick: jest.fn(),
    buildRouteTo: jest.fn(),
    addRoutePointFromTravel: mockAddRoutePointFromTravel,
    focusPlace: jest.fn(),
  }),
}))

jest.mock('@/hooks/map/useSearchThisArea', () => ({
  useSearchThisArea: () => ({
    searchAreaCenter: mockSearchAreaCenter,
    setSearchAreaCenter: mockSetSearchAreaCenter,
    canSearchThisArea: false,
    handleMapMove: jest.fn(),
    handleSearchThisArea: jest.fn(),
  }),
}))

jest.mock('@/hooks/map/useMapDataController', () => ({
  useMapDataController: (opts: { anchor: { source: string }; filterValues: { radius: string } }) => ({
    radiusQuery: { radius: opts.filterValues.radius, source: opts.anchor.source },
    allTravelsData: [],
    travelsData: [],
    total: 0,
    loading: mockMapLoading,
    isFetching: mockMapFetching,
    isPlaceholderData: mockMapPlaceholder,
    mapError: null,
    mapErrorDetails: null,
    refetchMapData: jest.fn(),
    invalidateTravelsQuery: jest.fn(),
    hasMore: false,
    onLoadMore: jest.fn(),
    isFetchingNextPage: false,
    isDebouncingFilters: mockMapDebouncing,
  }),
}))

import { useMapController, type UseMapControllerParams } from '@/components/map-core/useMapController'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'

const baseParams = {
  isMobile: false,
  isFocused: true,
  filters: { categories: [], categoryTravelAddress: [], radius: [], address: [] } as any,
  filterValues: {
    categories: [],
    categoryTravelAddress: [],
    radius: '60',
    address: '',
    searchQuery: '',
  } as any,
  urlCoordinates: null,
  urlSelectedPlace: null,
  onReleaseUrlPlaceAnchor: jest.fn(),
}

describe('useMapController (#991 smoke)', () => {
  beforeEach(() => {
    mockSetSearchAreaCenter.mockClear()
    mockClearRouteAndSetMode.mockClear()
    mockAddRoutePointFromTravel.mockClear()
    mockMapLoading = false
    mockMapFetching = false
    mockMapPlaceholder = false
    mockMapDebouncing = false
    mockRouteStoreState = { mode: 'radius', points: [] }
    Object.assign(mockMapCoordinatesResult, {
      coordinates: { latitude: 53.9, longitude: 27.5667 },
      coordinatesSource: 'default',
      coordinatesAreFallback: true,
      locationState: { status: 'unavailable' },
      currentLocation: null,
      isLoading: false,
    })
  })

  it('mapPanelProps несёт единый контракт рендер-адаптеров', async () => {
    const { result } = await renderHook(() => useMapController(baseParams))
    const props = result.current.mapPanelProps
    for (const key of [
      'travelsData', 'coordinates', 'coordinatesAreFallback', 'userLocation',
      'initialResultsSettled',
      'routePoints', 'fullRouteCoords', 'mode', 'transportMode', 'radius',
      'mapClusterFilters', 'categoryFilterUnresolved', 'setRoutePoints',
      'onMapClick', 'onMapUiApiReady', 'onRequestUserLocation', 'onMapMove',
      'suppressLeafletPopupOnSelect',
    ]) {
      expect(props).toHaveProperty(key)
    }
    // #207 — desktop: без mobile-гейтов
    expect(props.onMarkerSelect).toBeUndefined()
    expect(props.onMapBackgroundTap).toBeUndefined()
    expect(props.suppressLeafletPopupOnSelect).toBe(false)
    expect(props.initialResultsSettled).toBe(true)
    expect(result.current.radiusQuery.source).toBe('default')
  })

  it('holds a regular point during an invitation and treats the invitation center as viewport-only', async () => {
    const regularPlace = { id: 356, address: 'Туристическая Поляна', coord: '53.97937,26.976397' }
    const invitation = { coordinates: { latitude: 52.5592, longitude: 31.1782 }, name: 'Ветковский музей' }
    const gps = { latitude: 52.10, longitude: 23.69 }
    Object.assign(mockMapCoordinatesResult, {
      coordinates: gps,
      coordinatesSource: 'geolocation',
      coordinatesAreFallback: false,
    })
    const initialProps: UseMapControllerParams = { ...baseParams, isMobile: true, urlSelectedPlace: regularPlace }
    const { result, rerender } = await renderHook(useMapController, { initialProps })
    const focusOnCoord = jest.fn()
    await act(() => result.current.mapPanelProps.onMapUiApiReady({ focusOnCoord } as never))
    expect(result.current.selectedPlace).toBe(regularPlace)
    expect(result.current.mapPanelProps.coordinatesAreFallback).toBe(false)

    await rerender({ ...initialProps, invitation })
    expect(result.current.mapPanelProps.coordinates).toEqual(invitation.coordinates)
    expect(result.current.mapPanelProps.coordinatesAreFallback).toBe(true)
    expect(result.current.mapPanelProps.urlSelectedPlace).toBeNull()
    expect(result.current.selectedPlace).toBeNull()

    await rerender(initialProps)
    expect(result.current.mapPanelProps.coordinates).toEqual(gps)
    expect(result.current.mapPanelProps.urlSelectedPlace).toBe(regularPlace)
    expect(result.current.selectedPlace).toBe(regularPlace)
    expect(focusOnCoord).toHaveBeenCalledWith('52.1,23.69', { zoom: 12 })
  })

  it('#1291 — opens the web startup gate only for the active settled result set', async () => {
    mockMapLoading = true
    const { result, rerender } = await renderHook(() => useMapController(baseParams))

    expect(result.current.mapPanelProps.initialResultsSettled).toBe(false)

    mockMapLoading = false
    mockMapFetching = true
    mockMapPlaceholder = true
    await rerender()

    expect(result.current.mapPanelProps.initialResultsSettled).toBe(false)

    mockMapFetching = false
    mockMapPlaceholder = false
    mockMapDebouncing = true
    await rerender()

    expect(result.current.mapPanelProps.initialResultsSettled).toBe(false)

    mockMapDebouncing = false
    await rerender()

    expect(result.current.mapPanelProps.initialResultsSettled).toBe(true)
  })

  it('#2450 — keeps the startup latch open but withholds the stale total during a refetch', async () => {
    const { result, rerender } = await renderHook(() => useMapController(baseParams))
    expect(result.current.mapPanelProps.initialResultsSettled).toBe(true)
    expect(result.current.mapPanelProps.travelsTotal).toBe(0)

    // Radius/anchor change: placeholder points of the previous query.
    mockMapFetching = true
    mockMapPlaceholder = true
    await rerender()
    expect(result.current.mapPanelProps.initialResultsSettled).toBe(true)
    expect(result.current.mapPanelProps.travelsTotal).toBeNull()

    mockMapFetching = false
    mockMapPlaceholder = false
    await rerender()
    expect(result.current.mapPanelProps.travelsTotal).toBe(0)
  })

  it.each(['default', 'url', 'cache'])('opens on settled %s radius data without live geolocation', async (source) => {
    if (source === 'cache') mockMapCoordinatesResult.coordinatesSource = 'cache'
    const urlCoordinates = source === 'url' ? { latitude: 53.6833, longitude: 23.8333 } : null
    const { result } = await renderHook(() => useMapController({ ...baseParams, urlCoordinates }))
    expect(result.current.mapPanelProps.initialResultsSettled).toBe(true)
    expect(result.current.mapPanelProps.coordinatesAreFallback).toBe(true)
  })

  it('#2450 — a background refetch of the same key (next page) keeps the total for the auto-fit', async () => {
    const { result, rerender } = await renderHook(() => useMapController(baseParams))
    expect(result.current.mapPanelProps.travelsTotal).toBe(0)

    // Same query key, real data already on screen: isFetching without placeholder.
    mockMapFetching = true
    mockMapPlaceholder = false
    await rerender()
    expect(result.current.mapPanelProps.travelsTotal).toBe(0)
    expect(result.current.mapPanelProps.travelsTotal).not.toBeNull()

    // Debounced input of a NEW anchor/radius → not this query's set.
    mockMapFetching = false
    mockMapDebouncing = true
    await rerender()
    expect(result.current.mapPanelProps.travelsTotal).toBeNull()
    mockMapDebouncing = false
  })

  it('#1291 — stays closed while the map screen query is unfocused and disabled', async () => {
    const { result } = await renderHook(() =>
      useMapController({ ...baseParams, isFocused: false }),
    )

    expect(result.current.mapPanelProps.initialResultsSettled).toBe(false)
  })

  it('#207 — isMobile включает marker-select/background-tap гейты', async () => {
    const { result } = await renderHook(() => useMapController({ ...baseParams, isMobile: true }))
    const props = result.current.mapPanelProps
    expect(typeof props.onMarkerSelect).toBe('function')
    expect(typeof props.onMapBackgroundTap).toBe('function')
    expect(props.suppressLeafletPopupOnSelect).toBe(true)
  })

  it('F-49 precedence: URL-якорь побеждает resolved-координаты и помечается fallback', async () => {
    const url = { latitude: 50.06, longitude: 19.94 }
    const { result } = await renderHook(() =>
      useMapController({ ...baseParams, urlCoordinates: url }),
    )
    expect(result.current.mapPanelProps.coordinates).toEqual(url)
    expect(result.current.radiusQuery.source).toBe('manual')
    // URL-якорь — viewport-позиция, не доверенный fix пользователя
    expect(result.current.mapPanelProps.coordinatesAreFallback).toBe(true)
  })

  it('uses the explicit search area as the manual radius anchor even with a GPS fix and URL anchor', async () => {
    const area = { latitude: 52.1, longitude: 23.7 }
    mockSearchAreaCenter = area
    mockMapCoordinatesResult.coordinatesSource = 'geolocation'

    try {
      const { result } = await renderHook(() =>
        useMapController({ ...baseParams, urlCoordinates: { latitude: 50.06, longitude: 19.94 } }),
      )
      expect(result.current.mapPanelProps.coordinates).toEqual(area)
      expect(result.current.radiusQuery.source).toBe('manual')
    } finally {
      mockSearchAreaCenter = null
    }
  })

  it('selecting a city moves the camera and radius anchor without changing filters or GPS origin', async () => {
    const gps = { latitude: 53.9, longitude: 27.5667 }
    mockMapCoordinatesResult.currentLocation = gps
    const filterValues = { ...baseParams.filterValues, radius: '50', searchQuery: 'Несвиж', categoryTravelAddress: ['Замок'] }
    const { result, rerender } = await renderHook(() => useMapController({ ...baseParams, filterValues }))
    const focusOnCoord = jest.fn()
    await act(() => {
      result.current.mapPanelProps.onMapUiApiReady({ focusOnCoord } as any)
      result.current.searchAtCity({ lat: 53.218, lng: 26.677 })
    })
    expect(mockSetSearchAreaCenter).toHaveBeenCalledWith({ latitude: 53.218, longitude: 26.677 })
    expect(focusOnCoord).toHaveBeenCalledWith('53.218,26.677', { zoom: 12 })
    mockSearchAreaCenter = mockSetSearchAreaCenter.mock.calls.at(-1)?.[0]
    try {
      await rerender()
      expect(result.current.mapPanelProps.coordinates).toEqual({ latitude: 53.218, longitude: 26.677 })
      expect(result.current.radiusQuery.source).toBe('manual')
      expect(result.current.mapPanelProps.userLocation).toEqual(gps)
      expect(result.current.mapPanelProps.radius).toBe('50')
      expect(result.current.mapPanelProps.mapClusterFilters.query).toBe('Несвиж')
      expect(filterValues.categoryTravelAddress).toEqual(['Замок'])
    } finally {
      mockSearchAreaCenter = null
    }
  })

  it.each([{ lat: 91, lng: 26 }, { lat: 53, lng: Infinity }])('does not apply an invalid city coordinate %o', async city => {
    const { result } = await renderHook(() => useMapController(baseParams))
    const focusOnCoord = jest.fn()
    await act(() => result.current.mapPanelProps.onMapUiApiReady({ focusOnCoord } as any))
    await act(() => result.current.searchAtCity(city))
    expect(mockSetSearchAreaCenter).not.toHaveBeenCalled()
    expect(focusOnCoord).not.toHaveBeenCalled()
  })

  it('hands a selected city to the initial renderer while its map API is still unavailable', async () => {
    const { result, rerender } = await renderHook(() => useMapController(baseParams))
    expect(result.current.mapUiApi).toBeNull()
    await act(() => result.current.searchAtCity({ lat: 53.218, lng: 26.677 }))
    mockSearchAreaCenter = mockSetSearchAreaCenter.mock.calls.at(-1)?.[0]
    try {
      await rerender()
      expect(result.current.mapPanelProps.coordinates).toEqual({ latitude: 53.218, longitude: 26.677 })
      expect(result.current.radiusQuery.source).toBe('manual')
      await act(() => result.current.mapPanelProps.onMapUiApiReady({ focusOnCoord: jest.fn() } as any))
      expect(result.current.mapPanelProps.coordinates).toEqual({ latitude: 53.218, longitude: 26.677 })
    } finally {
      mockSearchAreaCenter = null
    }
  })

  it('a city selection cancels pending GPS centering and clears the previous point card', async () => {
    const { result, rerender } = await renderHook(() => useMapController({ ...baseParams, isMobile: true }))
    const centerOnUser = jest.fn()
    await act(() => result.current.mapPanelProps.onMapUiApiReady({ centerOnUser, focusOnCoord: jest.fn() } as any))
    await act(() => {
      result.current.centerOnUser()
      result.current.mapPanelProps.onMarkerSelect?.({ coord: '53.9,27.5', address: 'Old point' } as any)
    })
    expect(result.current.selectedPlace).not.toBeNull()
    await act(() => result.current.searchAtCity({ lat: 53.218, lng: 26.677 }))
    expect(result.current.selectedPlace).toBeNull()
    mockMapCoordinatesResult.currentLocation = { latitude: 54, longitude: 28 }
    await rerender()
    expect(centerOnUser).not.toHaveBeenCalled()
  })

  it.each([false, true])('keeps the explicit URL point separate from fetched results (mobile=%s)', async isMobile => {
    const urlSelectedPlace = { id: 'url-49.261877,19.930121', coord: '49.261877,19.930121', address: 'Тропа над Реглями, Закопане' }
    const { result } = await renderHook(() => useMapController({ ...baseParams, isMobile,
      urlCoordinates: { latitude: 49.261877, longitude: 19.930121 }, urlSelectedPlace }))

    expect(result.current.mapPanelProps.urlSelectedPlace).toBe(urlSelectedPlace)
    expect(result.current.mapPanelProps.travelsData).toEqual([])
    expect(result.current.mapPanelProps.travelsTotal).toBe(0)
    expect(result.current.selectedPlace).toBe(urlSelectedPlace)
  })

  it('без якорей запрос идёт от resolved-координат', async () => {
    const { result } = await renderHook(() => useMapController(baseParams))
    expect(result.current.mapPanelProps.coordinates).toEqual({
      latitude: 53.9,
      longitude: 27.5667,
    })
  })

  it('не подменяет stable viewport anchor движущимся live GPS marker', async () => {
    Object.assign(mockMapCoordinatesResult, {
      coordinates: { latitude: 52.2, longitude: 20.98 },
      coordinatesSource: 'geolocation',
      coordinatesAreFallback: false,
      currentLocation: { latitude: 52.205, longitude: 20.985 },
      locationState: {
        status: 'current',
        coordinates: { latitude: 52.205, longitude: 20.985 },
        accuracy: 7,
        timestamp: 2000,
        canAskAgain: true,
      },
    })

    const { result } = await renderHook(() => useMapController(baseParams))

    expect(result.current.mapPanelProps.coordinates).toEqual({
      latitude: 52.2,
      longitude: 20.98,
    })
    expect(result.current.mapPanelProps.userLocation).toEqual({
      latitude: 52.205,
      longitude: 20.985,
    })
  })

  it('#FIX-2 — тап маркера кормит маршрут только пока в нём <2 точек', async () => {
    mockRouteStoreState = { mode: 'route', points: [{}] }
    const { result } = await renderHook(() => useMapController({ ...baseParams, isMobile: true }))
    const point = { id: '7', coord: '53.9,27.5', address: 'X' } as any

    await act(() => { result.current.mapPanelProps.onMarkerSelect?.(point) })
    expect(mockAddRoutePointFromTravel).toHaveBeenCalledWith(point)
    expect(result.current.selectedPlace).toBeNull()

    // Достроенный 2-точечный маршрут отпускает тап → открывается карточка места
    mockAddRoutePointFromTravel.mockClear()
    mockRouteStoreState = { mode: 'route', points: [{}, {}] }
    await act(() => { result.current.mapPanelProps.onMarkerSelect?.(point) })
    expect(mockAddRoutePointFromTravel).not.toHaveBeenCalled()
    expect(result.current.selectedPlace).toEqual(point)
  })

  it('«моё местоположение» — один запрос и одно центрирование, без follow на каждый GPS-тик', async () => {
    const mapCenterOnUser = jest.fn()
    ;(mockMapCoordinatesResult.refreshLocation as jest.Mock).mockClear()

    const { result, rerender } = await renderHook(() => useMapController(baseParams))
    await act(() => {
      result.current.mapPanelProps.onMapUiApiReady({ centerOnUser: mapCenterOnUser } as any)
    })

    await act(() => { result.current.centerOnUser() })
    expect(mockMapCoordinatesResult.refreshLocation).toHaveBeenCalledTimes(1)
    expect(mapCenterOnUser).not.toHaveBeenCalled()

    // Ответ на этот запрос центрирует карту ровно один раз.
    await act(async () => {
      Object.assign(mockMapCoordinatesResult, {
        coordinatesSource: 'geolocation',
        coordinatesAreFallback: false,
        currentLocation: { latitude: 52.2, longitude: 20.98 },
      })
      await rerender()
    })
    expect(mapCenterOnUser).toHaveBeenCalledTimes(1)

    // Дальнейшие тики live-watch двигают только маркер: повторный setView пере-
    // запрашивал кластеры/тайлы и карта перерисовывалась всю дорогу.
    await act(async () => {
      Object.assign(mockMapCoordinatesResult, {
        currentLocation: { latitude: 52.2015, longitude: 20.9815 },
      })
      await rerender()
    })
    expect(mapCenterOnUser).toHaveBeenCalledTimes(1)
    expect(mockMapCoordinatesResult.refreshLocation).toHaveBeenCalledTimes(1)
  })

  it.each(['denied', 'current'] as const)('keeps the web departure city until an explicit fix succeeds (%s)', async (status) => {
    const platform = Platform.OS
    const store = useDepartureOriginStore.getState()
    const departureOrigin = { name: 'Kraków', lat: 50.06, lng: 19.94 }
    Platform.OS = 'web'
    store.setOrigin(departureOrigin)

    try {
      const { result, rerender } = await renderHook(() => useMapController(baseParams))
      const centerOnUser = jest.fn()
      await act(() => result.current.mapPanelProps.onMapUiApiReady({ centerOnUser } as any))
      await act(async () => {
        mockMapCoordinatesResult.isLoading = true
        result.current.centerOnUser()
        await rerender()
      })
      expect(result.current.radiusQuery.source).toBe('origin')
      expect(useDepartureOriginStore.getState().origin).toEqual(departureOrigin)
      expect(centerOnUser).not.toHaveBeenCalled()

      const fixed = status === 'current'
      await act(async () => {
        Object.assign(mockMapCoordinatesResult, {
          isLoading: false,
          locationState: { status },
          currentLocation: fixed ? { latitude: 52.2, longitude: 20.98 } : null,
        })
        await rerender()
      })
      expect(useDepartureOriginStore.getState().origin).toEqual(fixed ? null : departureOrigin)
      expect(centerOnUser).toHaveBeenCalledTimes(fixed ? 1 : 0)
    } finally {
      Platform.OS = platform
      await act(() => store.setOrigin(store.origin))
    }
  })

  it('resetCoreForFilters сбрасывает search-area якорь и маршрут атомарно', async () => {
    const { result } = await renderHook(() => useMapController(baseParams))
    await act(() => { result.current.resetCoreForFilters() })
    expect(mockSetSearchAreaCenter).toHaveBeenCalledWith(null)
    expect(mockClearRouteAndSetMode).toHaveBeenCalledWith('radius')
  })
  it('uses registered numeric URL categories for server clusters', async () => {
    const { result } = await renderHook(() => useMapController({
      ...baseParams,
      filters: { ...baseParams.filters, categoryTravelAddress: [{ id: '43', name: 'Замок' }], categoryDictionaryState: 'ready' },
      filterValues: { ...baseParams.filterValues, categoryTravelAddress: ['43'] },
    }))
    expect(result.current.mapPanelProps.mapClusterFilters.category).toEqual([43])
    expect(result.current.mapPanelProps.categoryFilterUnresolved).toBe(false)
  })

  it.each(['loading', 'error', 'ready'])('keeps mixed OR markers local when dictionary state is %s', async (state) => {
    const { result } = await renderHook(() => useMapController({
      ...baseParams,
      filters: { ...baseParams.filters, categoryTravelAddress: [{ id: '43', name: 'Замок' }], categoryDictionaryState: state as any },
      filterValues: { ...baseParams.filterValues, categoryTravelAddress: ['43', 'Unknown'] },
    }))
    expect(result.current.mapPanelProps.mapClusterFilters.category).toBeUndefined()
    expect(result.current.mapPanelProps.categoryFilterUnresolved).toBe(true)
  })

  it('keeps all marker categories local when the resolved OR cannot fit the server category limit', async () => {
    const dictionary = Array.from({ length: 51 }, (_, index) => ({ id: String(index + 1), name: `Category ${index + 1}` }))
    const { result } = await renderHook(() => useMapController({
      ...baseParams,
      filters: { ...baseParams.filters, categoryTravelAddress: dictionary, categoryDictionaryState: 'ready' },
      filterValues: { ...baseParams.filterValues, categoryTravelAddress: dictionary.map(({ id }) => id) },
    }))
    expect(result.current.mapPanelProps.mapClusterFilters.category).toBeUndefined()
    expect(result.current.mapPanelProps.categoryFilterUnresolved).toBe(true)
  })

})
