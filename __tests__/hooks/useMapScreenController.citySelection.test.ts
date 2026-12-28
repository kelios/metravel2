/**
 * #3567: «Откуда» и «Что ищем» — два разных условия карты. Владелец на проде:
 * ввёл «Kraków», выбрал город в подсказке — центр уехал в Краков, а текст
 * «Kraków» остался фильтром мест (3 точки вместо 331 в том же радиусе).
 *
 * Контракт: выбор города снимает текст «Что ищем», делает город точкой
 * отсчёта (общий с каталогом стор) и центром радиус-запроса.
 */
import { renderHook, act, waitFor } from '@testing-library/react-native'
import { Platform } from 'react-native'

const mockFilterChange = jest.fn()
const mockFilterValues = { categories: [], categoryTravelAddress: [], radius: '60', address: '', searchQuery: 'Kraków' }
const mockAnchors: unknown[] = []
const mockRetryPlaceSearch = jest.fn()
const mockRetryCategoryDictionary = jest.fn()
let mockCurrentLocation: { latitude: number; longitude: number } | null = null
let mockIsLocationLoading = false
const mockRefreshLocation = jest.fn(() => { mockIsLocationLoading = true })
let mockSearchParams: Record<string, string> = {}

jest.mock('expo-router', () => ({
  usePathname: () => '/map',
  useLocalSearchParams: () => mockSearchParams,
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))

jest.mock('@/hooks/map/useMapCoordinates', () => ({
  useMapCoordinates: () => ({
    coordinates: mockCurrentLocation ?? { latitude: 53.9, longitude: 27.5667 },
    coordinatesSource: mockCurrentLocation ? 'geolocation' : 'default',
    coordinatesAreFallback: mockCurrentLocation === null,
    currentLocation: mockCurrentLocation,
    isLoading: mockIsLocationLoading,
    refreshLocation: mockRefreshLocation,
    updateCoordinates: jest.fn(),
    error: null,
  }),
}))

jest.mock('@/hooks/map/useMapFilters', () => ({
  useMapFilters: () => ({
    filters: { categories: [], categoryTravelAddress: [], radius: [], address: [], retryCategoryDictionary: mockRetryCategoryDictionary },
    filterValues: mockFilterValues,
    handleFilterChangeForPanel: mockFilterChange,
    resetFilters: jest.fn(),
  }),
}))

jest.mock('@/hooks/map/useMapPanelState', () => ({
  useMapResponsive: () => ({ isMobile: false, width: 1280 }),
  useMapPanelState: () => ({
    isFocused: true,
    mapReady: true,
    rightPanelTab: 'list',
    isDesktopCollapsed: false,
    desktopPanelWidth: 384,
    selectFiltersTab: jest.fn(),
    selectTravelsTab: jest.fn(),
    openRightPanel: jest.fn(),
    closeRightPanel: jest.fn(),
    toggleDesktopCollapse: jest.fn(),
    onResizePanelWidth: jest.fn(),
    panelStyle: {},
    filtersTabRef: { current: null },
    panelRef: { current: null },
  }),
}))

jest.mock('@/hooks/useSafeAreaInsetsSafe', () => ({
  useSafeAreaInsetsSafe: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}))

jest.mock('@/utils/seo', () => ({
  buildCanonicalUrl: () => 'http://localhost/map',
}))

jest.mock('@/hooks/map/useMapDataController', () => ({
  useMapDataController: (options: { anchor: unknown }) => {
    mockAnchors.push(options.anchor)
    return {
      allTravelsData: [],
      travelsData: [],
      loading: false,
      isFetching: false,
      isPlaceholderData: false,
      mapError: null,
      mapErrorDetails: null,
      refetchMapData: jest.fn(),
      invalidateTravelsQuery: jest.fn(),
      placeSearchStatus: 'empty',
      retryPlaceSearch: mockRetryPlaceSearch,
      radiusQuery: { radius: '60', source: 'default' },
    }
  },
}))

jest.mock('@/hooks/map/useRouteController', () => ({
  useRouteController: () => ({
    mode: 'radius',
    setMode: jest.fn(),
    transportMode: 'car',
    setTransportMode: jest.fn(),
    routeStorePoints: [],
    startAddress: null,
    endAddress: null,
    routeDistance: null,
    fullRouteCoords: [],
    routingLoading: false,
    routingError: null,
    handleMapClick: jest.fn(),
    buildRouteTo: jest.fn(),
    handleClearRoute: jest.fn(),
    handleAddressSelect: jest.fn(),
    handleAddressClear: jest.fn(),
    onRemoveRoutePoint: jest.fn(),
    swapStartEnd: jest.fn(),
  }),
}))

jest.mock('@/hooks/useRouteStoreAdapter', () => ({
  useRouteStoreAdapter: () => ({
    mode: 'radius',
    setMode: jest.fn(),
    transportMode: 'car',
    setTransportMode: jest.fn(),
    routePoints: [],
    startAddress: null,
    endAddress: null,
    routeDistance: null,
    fullRouteCoords: [],
    setRoutePoints: jest.fn(),
    setRouteDistance: jest.fn(),
    setFullRouteCoords: jest.fn(),
    handleClearRoute: jest.fn(),
    handleAddressSelect: jest.fn(),
    points: [],
    isBuilding: false,
    error: null,
    clearRoute: jest.fn(),
    removePoint: jest.fn(),
    swapStartEnd: jest.fn(),
  }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    primary: '#000',
    text: '#000',
    textMuted: '#666',
    surface: '#fff',
    surfaceMuted: 'rgba(255,255,255,0.75)',
    border: '#ddd',
    borderLight: '#eee',
  }),
}))

jest.mock('@/screens/tabs/map.styles', () => ({
  getStyles: () => ({}),
}))

jest.mock('@/utils/logger', () => ({
  logMessage: jest.fn(),
}))

jest.mock('@/utils/mapFiltersStorage', () => ({
  loadMapFilterValues: () => ({
    lastMode: 'radius',
    transportMode: 'car',
  }),
  saveMapFilterValues: jest.fn(),
}))

jest.mock('@/hooks/map/mapFiltersPanelLoader', () => ({
  FiltersPanelComponent: null,
  FiltersProviderComponent: null,
}))

jest.mock('@/stores/routeStore', () => ({
  useRouteStore: Object.assign(jest.fn(() => ({})), {
    getState: () => ({
      clearRouteAndSetMode: jest.fn(),
      forceRebuild: jest.fn(),
    }),
  }),
}))


// ─── подключаем хук после всех моков ─────────────────────────────────────────
import { useMapScreenController } from '@/hooks/useMapScreenController'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'

const KRAKOW = { lat: 50.0614300, lng: 19.9365800, label: 'Kraków, województwo małopolskie, Polska' }

describe('useMapScreenController — выбор города на карте', () => {
  const originalOS = Platform.OS
  beforeEach(() => {
    mockFilterChange.mockClear()
    mockRefreshLocation.mockClear()
    mockCurrentLocation = null
    mockIsLocationLoading = false
    mockAnchors.length = 0
    mockSearchParams = {}
    useDepartureOriginStore.getState().setOrigin(null)
    // Поиск места и подсказка города — web-поверхность панели радиуса.
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
    window.history.replaceState(null, '', '/map')
  })
  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
    useDepartureOriginStore.getState().setOrigin(null)
    window.history.replaceState(null, '', '/')
  })

  it('не оставляет текстовый фильтр и делает город точкой отсчёта', async () => {
    const { result } = await renderHook(() => useMapScreenController())
    const placeSearch = (result.current.filtersPanelProps.contextValue as { placeSearch?: { scope: string; selectCity?: (city: typeof KRAKOW) => void } }).placeSearch
    expect(placeSearch?.scope).toBe('60 км · окрестности Минска')
    expect(placeSearch?.selectCity).toEqual(expect.any(Function))

    await act(() => {
      placeSearch?.selectCity?.(KRAKOW)
    })

    // «Что ищем» очищен — имя города не фильтрует места.
    expect(mockFilterChange).toHaveBeenCalledWith('searchQuery', '')
    expect(mockFilterChange).not.toHaveBeenCalledWith('searchQuery', expect.stringMatching(/\S/))
    // «Откуда» — короткое имя из подписи геокодера, общий стор каталога и карты.
    expect(useDepartureOriginStore.getState().origin).toEqual({ name: 'Kraków', lat: 50.06143, lng: 19.93658 })
    // Центр радиус-запроса — город, а не ручная точка области.
    await waitFor(() => expect(mockAnchors[mockAnchors.length - 1]).toEqual({
      coordinates: { latitude: 50.06143, longitude: 19.93658 },
      source: 'origin',
      originName: 'Kraków',
    }))
  })

  it('повтор поиска заново загружает и места, и справочник категорий (#4820)', async () => {
    const { result } = await renderHook(() => useMapScreenController())
    const placeSearch = (result.current.filtersPanelProps.contextValue as { placeSearch?: { retry: () => void } }).placeSearch
    await act(() => { placeSearch?.retry() })
    expect(mockRetryPlaceSearch).toHaveBeenCalledTimes(1)
    expect(mockRetryCategoryDictionary).toHaveBeenCalledTimes(1)
  })

  it('выбор города снимает якорь текущей ссылки, но не следующего перехода «На карте»', async () => {
    mockSearchParams = { lat: '52.2297', lng: '21.0122' }
    window.history.replaceState(null, '', '/map?lat=52.2297&lng=21.0122&placeId=42&focusPlace=1&radius=60')
    const { result, rerender } = await renderHook(() => useMapScreenController())
    await waitFor(() => expect(mockAnchors[mockAnchors.length - 1]).toEqual({
      coordinates: { latitude: 52.2297, longitude: 21.0122 },
      source: 'manual',
    }))

    const placeSearch = (result.current.filtersPanelProps.contextValue as { placeSearch?: { selectCity?: (city: typeof KRAKOW) => void } }).placeSearch
    await act(() => {
      placeSearch?.selectCity?.(KRAKOW)
    })
    await waitFor(() => expect(mockAnchors[mockAnchors.length - 1]).toMatchObject({ source: 'origin', originName: 'Kraków' }))
    const sharedParams = new URLSearchParams(window.location.search)
    expect(sharedParams.get('from')).toBe('Kraków')
    expect(sharedParams.get('radius')).toBe('60')
    expect(['lat', 'lng', 'placeId', 'focusPlace'].filter((key) => sharedParams.has(key))).toEqual([])

    // Таб карты жив: новый переход с /places приносит свои координаты — они центр.
    mockSearchParams = { lat: '54.6872', lng: '25.2797' }
    await rerender({})
    await waitFor(() => expect(mockAnchors[mockAnchors.length - 1]).toEqual({
      coordinates: { latitude: 54.6872, longitude: 25.2797 },
      source: 'manual',
    }))
  })
  it('на native «Откуда едем» тоже идёт через экран: текст снят, центр — город', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
    const { result } = await renderHook(() => useMapScreenController())
    const ctx = result.current.filtersPanelProps.contextValue as {
      placeSearch?: unknown
      selectDepartureCity?: (city: typeof KRAKOW) => void
    }
    // Подсказки поиска места на native нет, а выбор города отправления есть.
    expect(ctx.placeSearch).toBeUndefined()
    expect(ctx.selectDepartureCity).toEqual(expect.any(Function))

    await act(() => {
      ctx.selectDepartureCity?.(KRAKOW)
    })

    expect(mockFilterChange).toHaveBeenCalledWith('searchQuery', '')
    expect(useDepartureOriginStore.getState().origin).toEqual({ name: 'Kraków', lat: 50.06143, lng: 19.93658 })
    await waitFor(() => expect(mockAnchors[mockAnchors.length - 1]).toMatchObject({ source: 'origin', originName: 'Kraków' }))
  })
  it('«Моё местоположение» сохраняет выбранный город до успешного определения позиции', async () => {
    const origin = { name: 'Kraków', lat: 50.06143, lng: 19.93658 }
    useDepartureOriginStore.getState().setOrigin(origin)
    const { result, rerender } = await renderHook(() => useMapScreenController())
    await waitFor(() => expect(mockAnchors.at(-1)).toMatchObject({ source: 'origin', originName: 'Kraków' }))

    await act(() => {
      result.current.centerOnUser()
    })
    await rerender({})
    expect(mockRefreshLocation).toHaveBeenCalledTimes(1)
    expect(useDepartureOriginStore.getState().origin).toEqual(origin)
    expect(mockAnchors.at(-1)).toMatchObject({ source: 'origin', originName: 'Kraków' })

    mockIsLocationLoading = false
    await rerender({})
    expect(useDepartureOriginStore.getState().origin).toEqual(origin)
    expect(mockAnchors.at(-1)).toMatchObject({ source: 'origin', originName: 'Kraków' })

    await act(() => { result.current.centerOnUser() })
    await rerender({})
    expect(mockRefreshLocation).toHaveBeenCalledTimes(2)
    mockCurrentLocation = { latitude: 53.9, longitude: 27.5667 }
    mockIsLocationLoading = false
    await rerender({})
    expect(useDepartureOriginStore.getState().origin).toBeNull()
    await waitFor(() => expect(mockAnchors.at(-1)).toEqual({
      coordinates: mockCurrentLocation,
      source: 'geolocation',
    }))
  })
})
