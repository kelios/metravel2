 const { render, act, fireEvent, waitFor } = require('@testing-library/react-native')

const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')

const { restoreWindowStubs, stubWindowProperty } = require('../../helpers/windowStubs')

 const RN = require('react-native')
 const originalPlatformOS = RN.Platform.OS
 RN.Platform.OS = 'web'

let MapPageComponent: any
let mockMapClustersResult: any = {
  data: { clusters: [], markers: [], totalCount: 0, source: '', generatedAt: '' },
  isLoading: false,
  isFetching: false,
  isError: false,
  isDebouncing: false,
}
const mockClusterLayerProps = jest.fn()
const mockMarkerClusterGroupProps = jest.fn()
const mockMapLogicProps = jest.fn()
const mockMapControlsProps = jest.fn()

// Mock leaflet modules
const mockLeaflet = {
  Icon: jest.fn().mockImplementation((options: any) => ({
    options,
    _getIconUrl: jest.fn(),
  })),
  divIcon: jest.fn().mockImplementation((options: any) => ({
    options,
  })),
  polyline: jest.fn().mockImplementation((_latlngs: any, _options: any): any => {
    const bounds: any = {}
    bounds.isValid = jest.fn(() => true)
    bounds.pad = jest.fn(() => bounds)

    return {
      addTo: jest.fn(),
      getBounds: jest.fn(() => bounds),
    }
  }),
  latLng: jest.fn((lat: number, lng: number) => ({ lat, lng })),
  latLngBounds: jest.fn((_points: any[]) => ({
    pad: jest.fn((padding: number) => ({ pad: padding })),
  })),
}

beforeAll(() => {
  stubWindowProperty('L', mockLeaflet)
})

afterAll(() => {
  restoreWindowStubs()
})

// Lightweight react-leaflet namespace used by tests
let currentZoom = 11
const mockReactLeaflet = (() => {
  const RN = require('react-native')
  const View = RN.View
  const Text = RN.Text
  const popupContent = (children: any) =>
    typeof children === 'string' || typeof children === 'number' ? <Text>{children}</Text> : children
  return {
    MapContainer: ({ children, ...props }: any) => (
      <View testID="map-container" {...props}>
        {children}
      </View>
    ),
    TileLayer: (props: any) => <View testID="tile-layer" {...props} />,
    Circle: (props: any) => {
      ;(globalThis as any).lastCircleProps = props
      return <View testID="circle" {...props} />
    },
    Marker: (props: any) => {
      if (props.eventHandlers?.click) {
        ;(globalThis as any).lastMarkerClickHandler = props.eventHandlers.click
      }
      const iconClass = props.icon?.options?.className
      return <View testID="marker" data-icon-class={iconClass} {...props} />
    },
    Tooltip: ({ children, ...props }: any) => (
      <View testID="tooltip" {...props}>
        {popupContent(children)}
      </View>
    ),
    Popup: ({ children }: any) => <View testID="popup">{popupContent(children)}</View>,
    useMap: jest.fn(() => ({
      fitBounds: jest.fn(),
      setView: jest.fn(),
      closePopup: jest.fn(),
      latLngToContainerPoint: jest.fn(() => ({ x: 0, y: 0 })),
      getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
      getZoom: jest.fn(() => currentZoom),
      on: jest.fn(),
      off: jest.fn(),
    })),
    useMapEvents: jest.fn((handlers: any) => {
      ;(globalThis as any).lastMapEvents = handlers
      return null
    }),
    __setZoomForTests: (z: number) => {
      currentZoom = z
    },
  }
})()

// Mock internal Map modules to keep the test suite lightweight (prevents OOM in jest workers)
jest.mock('@/components/MapPage/Map/ServerClusterLayer', () => {
  const RN = require('react-native')
  const View = RN.View
  return function ServerClusterLayer(props: any) {
    mockClusterLayerProps(props)
    // Simulate that clustered rendering uses Leaflet divIcon under the hood.
    try {
      ;(globalThis as any)?.window?.L?.divIcon?.({})
    } catch {
      // noop
    }
    return <View testID={props.clusters?.length ? 'cluster-layer' : 'cluster-layer-empty'} />
  }
})

jest.mock('@/components/MapPage/Map/MapMarkers', () => {
  const RN = require('react-native')
  const View = RN.View
  return function MapMarkers(props: any) {
    const point = props?.points?.[0]
    return (
      <View testID="map-markers">
        {point ? <props.PopupContent point={point} /> : null}
      </View>
    )
  }
})

jest.mock('@/components/MapPage/Map/MarkerClusterGroup', () => {
  const RN = require('react-native')
  const View = RN.View
  return function MarkerClusterGroup(props: any) {
    mockMarkerClusterGroupProps(props)
    const point = props?.points?.[0]
    return (
      <View testID="marker-cluster-group">
        {point && props.PopupContent ? <props.PopupContent point={point} /> : null}
      </View>
    )
  }
})

jest.mock('@/components/MapPage/Map/MapControls', () => {
  const RN = require('react-native')
  const Pressable = RN.Pressable
  return function MapControls(props: any) {
    mockMapControlsProps(props)
    // Provide the accessible control used by tests without pulling extra UI deps
    if (!props.userLocation) return null
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u043C\u043E\u0435\u043C\u0443 \u043C\u0435\u0441\u0442\u043E\u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u044E'}
        onPress={props.onCenterUserLocation}
      />
    )
  }
})

jest.mock('@/components/MapPage/Map/useLeafletIcons', () => {
  const api = {
    useLeafletIcons: () => ({
      meTravel: { options: { className: 'metravel-marker' } },
      userLocation: { options: { className: 'user-location-marker' } },
      start: { options: { className: 'route-start-marker' } },
      end: { options: { className: 'route-end-marker' } },
    }),
  }
  // подсказка IDE: экспорт используется через module system
  void api.useLeafletIcons
  return api
})

jest.mock('@/hooks/map/useMapClusters', () => ({
  useMapClusters: jest.fn(() => mockMapClustersResult),
}))

jest.mock('@/components/MapPage/Map/useMapCleanup', () => {
  const api = {
    useMapCleanup: () => ({
      mapInstanceKeyRef: { current: 'test-map-key' },
      mapContainerIdRef: { current: 'test-map-container' },
    }),
  }
  void api.useMapCleanup
  return api
})

jest.mock('@/components/MapPage/Map/useMapInstance', () => {
  const api = {
    useMapInstance: () => ({
      leafletBaseLayerRef: { current: null },
      leafletOverlayLayersRef: { current: new Map() },
      leafletControlRef: { current: null },
    }),
  }
  void api.useMapInstance
  return api
})

jest.mock('@/components/MapPage/Map/useMapApi', () => {
  const api = { useMapApi: () => undefined }
  void api.useMapApi
  return api
})

// Keep MapLogicComponent lightweight in tests and make mapRef behave consistently.
jest.mock('@/components/MapPage/Map/MapLogicComponent', () => {
  const React = require('react')
  const api = {
    MapLogicComponent: (props: any) => {
      mockMapLogicProps(props)
      const { mapRef, onMapReady, onInitialViewReady } = props
      const useMap = props.useMap ?? (() => null)
      const map = useMap()
      const didCallReadyRef = React.useRef(false)
      React.useEffect(() => {
        if (didCallReadyRef.current) return
        didCallReadyRef.current = true

        try {
          if (mapRef) mapRef.current = map
          onMapReady?.(map)
          onInitialViewReady?.()
        } catch {
          // noop
        }
      }, [map, mapRef, onMapReady, onInitialViewReady])
      return null
    },
  }
  void api.MapLogicComponent
  return api
})

// Mock expo-location
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(() =>
    Promise.resolve({
      coords: { latitude: 53.9, longitude: 27.5667 },
    })
  ),
  Accuracy: {
    BestForNavigation: 6,
  },
}))

// Mock leaflet CSS import
jest.mock('leaflet/dist/leaflet.css', () => ({}), { virtual: true })

// Mock leaflet module
jest.mock('leaflet', () => ({
  __esModule: true,
  default: mockLeaflet,
}))

// leafletVendor (#765) side-effect-imports leaflet.markercluster, which extends the
// real Leaflet global and throws against the mocked one — stub it out.
jest.mock('leaflet.markercluster', () => ({}))

// Mock react-leaflet module
jest.mock('react-leaflet', () => {
  return mockReactLeaflet
})

// Mock RoutingMachine component
jest.mock('@/components/MapPage/RoutingMachine', () => {
  const RN = require('react-native')
  const View = RN.View
  return function RoutingMachine() {
    return <View testID="routing-machine" />
  }
})

// Mock UnifiedTravelCard
jest.mock('@/components/ui/UnifiedTravelCard', () => {
  const RN = require('react-native')
  const View = RN.View
  const Pressable = RN.Pressable
  const MockComponent = (props: any) => {
    return (
      <View testID="unified-travel-card">
        <Pressable testID="unified-travel-card-media" onPress={props.onMediaPress} />
        {props.contentSlot}
      </View>
    )
  }
  return {
    __esModule: true,
    default: MockComponent,
  }
})

jest.mock('@/context/AuthContext', () => {
  return {
    __esModule: true,
    useAuth: () => ({ isAuthenticated: true, authReady: true }),
  }
})

const renderWithProviders = async (ui: any) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  const rendered = await render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
  return {
    ...rendered,
    rerender: async (nextUi: any) =>
      rendered.rerender(<QueryClientProvider client={queryClient}>{nextUi}</QueryClientProvider>),
  }
}

const mapWebModule = require('@/components/MapPage/Map.web')
MapPageComponent = mapWebModule.default
const { shouldUseDarkMapTiles } = mapWebModule

afterAll(() => {
  RN.Platform.OS = originalPlatformOS
})

describe('MapPageComponent (Map.web.tsx)', () => {
  const defaultProps = {
    coordinates: { latitude: 53.9, longitude: 27.5667 },
    routePoints: [] as [number, number][],
    setRoutePoints: jest.fn(),
    onMapClick: jest.fn(),
    mode: 'radius' as const,
    transportMode: 'car' as const,
    setRouteDistance: jest.fn(),
    setFullRouteCoords: jest.fn(),
  }

  const getUserLocationMarkers = (queryAllByTestId: any) => {
    const markers = queryAllByTestId('marker')
    return (markers || []).filter(
      (m: any) => (m as any)?.props?.['data-icon-class'] === 'user-location-marker'
    )
  }

  it('announces empty corridor only after confirmed results and updates the memoized map', async () => {
    const route = [[19.94, 50.07], [19.93, 50.05]]
    const props = { ...defaultProps, mode: 'route', routePoints: route, fullRouteCoords: route, travel: { data: [] } }
    const { queryByTestId, getByText, rerender } = await renderWithProviders(<MapPageComponent {...props} routeResultsConfirmed={false} />)
    expect(queryByTestId('no-points-message')).toBeNull()
    await rerender(<MapPageComponent {...props} routeResultsConfirmed />)
    expect(queryByTestId('no-points-message')).not.toBeNull()
    expect(getByText(/Ширина коридора в каждую сторону: 3 км/)).toBeTruthy()
    await rerender(<MapPageComponent {...props} routeResultsConfirmed={false} />)
    expect(queryByTestId('no-points-message')).toBeNull()
  })

  it('keeps the web base map on light OSM tiles for every theme', () => {
    // Базовая подложка карты больше не зависит от темы приложения: пользователь
    // хочет обычный (светлый) цвет карты даже в тёмной теме UI.
    expect(shouldUseDarkMapTiles('dark')).toBe(false)
    expect(shouldUseDarkMapTiles('auto')).toBe(false)
    expect(shouldUseDarkMapTiles('light')).toBe(false)
    expect(shouldUseDarkMapTiles(undefined)).toBe(false)
  })

  beforeEach(() => {
    jest.clearAllMocks()
    mockMapClustersResult = {
      data: { clusters: [], markers: [], totalCount: 0, source: '', generatedAt: '' },
      isLoading: false,
      isFetching: false,
      isError: false,
      isDebouncing: false,
    }
    ;(window as any).L = mockLeaflet
    ;(window as any).innerWidth = 1024
    // Reset marker click handler
    delete (window as any).lastMarkerClickHandler
    // Ensure map container DOM element exists for map initialization
    if (!document.getElementById('test-map-container')) {
      const el = document.createElement('div')
      el.id = 'test-map-container'
      document.body.appendChild(el)
    }
  })

  afterEach(() => {
    restoreWindowStubs()
    const el = document.getElementById('test-map-container')
    if (el) el.remove()
  })

  it('renders loading state initially', async () => {
    const runtime = require('@/utils/loadLeafletRuntime') as typeof import('@/utils/loadLeafletRuntime')
    const originalLoad = runtime.loadLeafletRuntime
    let release!: (value: Awaited<ReturnType<typeof originalLoad>>) => void
    const pending = new Promise<Awaited<ReturnType<typeof originalLoad>>>((resolve) => {
      release = resolve
    })
    runtime.loadLeafletRuntime = () => pending
    try {
      const { getByTestId } = await renderWithProviders(<MapPageComponent {...defaultProps} />)

      // Лоадер на старте — это overlay, не текст. RNTL 14 flush'ит эффект
      // загрузки до возврата render, поэтому движок держим незавершённым.
      expect(getByTestId('map-leaflet-wrapper')).toBeTruthy()
      expect(getByTestId('map-loading-overlay')).toBeTruthy()

      release(await originalLoad())
      await act(async () => {})
    } finally {
      runtime.loadLeafletRuntime = originalLoad
    }
  })

  it.each([
    ['/map', false, 0],
    ['/map/', false, 0],
    ['/quests/map', true, 300],
  ])('uses the Leaflet startup schedule for %s', async (pathname, useIdleCallback, fallbackDelay) => {
    const router = require('expo-router')
    const leafletLoaderModule = require('@/hooks/useLeafletLoader')
    const pathnameSpy = jest.spyOn(router, 'usePathname').mockReturnValue(pathname)
    const loaderSpy = jest.spyOn(leafletLoaderModule, 'useLeafletLoader')

    try {
      await renderWithProviders(<MapPageComponent {...defaultProps} />)
      await act(async () => {})

      const [options] = loaderSpy.mock.calls[0] ?? []
      expect(options).toEqual(expect.objectContaining({ useIdleCallback, fallbackDelay }))
    } finally {
      pathnameSpy.mockRestore()
      loaderSpy.mockRestore()
    }
  })

  // #3397 — the bottom-sheet store is /map's and global. Tab screens stay mounted,
  // so after /map the quest map inherited a reserve taller than its own pane and
  // its fit landed on maxZoom.
  it.each([
    ['/map', { paddingTopLeft: [24, 72], paddingBottomRight: [24, 631] }],
    ['/quests/map', { paddingTopLeft: [24, 80], paddingBottomRight: [24, 48] }],
  ])('reserves the bottom sheet only on its own surface: %s', async (pathname, padding) => {
    const router = require('expo-router')
    const { useBottomSheetStore } = require('@/stores/bottomSheetStore')
    const pathnameSpy = jest.spyOn(router, 'usePathname').mockReturnValue(pathname)
    const sheetBefore = useBottomSheetStore.getState()
    useBottomSheetStore.setState({ state: 'seventy', heightPx: 591 })
    ;(window as any).innerWidth = 390
    mockMapLogicProps.mockClear()

    try {
      await renderWithProviders(<MapPageComponent {...defaultProps} />)
      await waitFor(() => expect(mockMapLogicProps).toHaveBeenCalled())

      const calls = mockMapLogicProps.mock.calls
      expect(calls[calls.length - 1][0].fitBoundsPadding).toEqual(padding)
    } finally {
      useBottomSheetStore.setState({ state: sheetBefore.state, heightPx: sheetBefore.heightPx })
      pathnameSpy.mockRestore()
    }
  })

  // #3428 — same ownership for the sheet STATE: a marker tap on the quest map
  // collapsed /map's sheet behind the user's back.
  it.each([
    ['/quests/map', 0],
    ['/map', 1],
  ])('collapses the bottom sheet on a marker tap only on its own surface: %s', async (pathname, collapses) => {
    const router = require('expo-router')
    const { useBottomSheetStore } = require('@/stores/bottomSheetStore')
    const { useMapPanelStore } = require('@/stores/mapPanelStore')
    const { useMap } = require('react-leaflet')
    const pathnameSpy = jest.spyOn(router, 'usePathname').mockReturnValue(pathname)
    const sheetBefore = useBottomSheetStore.getState()
    const requestCollapseBefore = useMapPanelStore.getState().requestCollapse
    const requestCollapse = jest.fn()
    useBottomSheetStore.setState({ state: 'seventy', heightPx: 591 })
    useMapPanelStore.setState({ requestCollapse })
    useMap.mockReturnValue({
      fitBounds: jest.fn(), setView: jest.fn(), flyTo: jest.fn(), panTo: jest.fn(), stop: jest.fn(),
      closePopup: jest.fn(), getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
      getZoom: jest.fn(() => 11), getMaxZoom: jest.fn(() => 18), on: jest.fn(), off: jest.fn(),
    })
    mockMarkerClusterGroupProps.mockClear()

    try {
      await renderWithProviders(<MapPageComponent {...defaultProps} />)
      await waitFor(() => expect(mockMarkerClusterGroupProps).toHaveBeenCalled())

      const { onMarkerClick, points } = mockMarkerClusterGroupProps.mock.calls.at(-1)[0]
      await act(async () => { onMarkerClick(points[0], { lat: 53.9, lng: 27.5667 }) })

      expect(requestCollapse).toHaveBeenCalledTimes(collapses)
    } finally {
      useMapPanelStore.setState({ requestCollapse: requestCollapseBefore })
      useBottomSheetStore.setState({ state: sheetBefore.state, heightPx: sheetBefore.heightPx })
      pathnameSpy.mockRestore()
    }
  })

  it('renders map container on web and hides loading overlay', async () => {
    const { getByTestId, queryByTestId } = await renderWithProviders(
      <MapPageComponent {...defaultProps} />
    )
    await act(async () => {})

    const mapContainer = getByTestId('map-container')
    expect(mapContainer).toBeTruthy()

    await waitFor(() => {
      expect(queryByTestId('map-loading-overlay')).toBeNull()
    })
  })

  it.each([
    { id: '14117', coord: '49.2502602,19.9347267', address: 'Гевонт (крест на вершине)' },
    { id: 'url-49.261877,19.930121', coord: '49.261877,19.930121', address: 'Тропа над Реглями, Закопане' },
  ])('passes explicit URL target $address through the web canvas to the real place layer', async urlSelectedPlace => {
    await renderWithProviders(<MapPageComponent {...defaultProps}
      coordinates={{ latitude: 49.261877, longitude: 19.930121 }} urlSelectedPlace={urlSelectedPlace} />)
    await waitFor(() => {
      const calls = mockMarkerClusterGroupProps.mock.calls
      const points = calls[calls.length - 1]?.[0]?.points
      expect(points).toEqual(expect.arrayContaining([urlSelectedPlace]))
    })
  })

  it('provides explicit maxZoom to the web map container', async () => {
    const { getByTestId } = await renderWithProviders(<MapPageComponent {...defaultProps} />)
    await act(async () => {})

    const mapContainer = getByTestId('map-container')
    expect(mapContainer.props.maxZoom).toBe(19)
  })

  it('auto-requests user location on web (permission + current position)', async () => {
    const prevNodeEnv = process.env.NODE_ENV
    ;(process.env as any).NODE_ENV = 'test'

    const Location = require('expo-location')

    const { queryAllByTestId } = await renderWithProviders(<MapPageComponent {...defaultProps} />)
    await act(async () => {})

    await waitFor(() => {
      expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1)
      expect(Location.getCurrentPositionAsync).toHaveBeenCalledTimes(1)
    })

    await waitFor(() => {
      expect(getUserLocationMarkers(queryAllByTestId).length).toBe(1)
    })

    ;(process.env as any).NODE_ENV = prevNodeEnv
  })

  it('renders driving distance and duration in popup when OSRM route is available', async () => {
    const prevNodeEnv = process.env.NODE_ENV
    ;(process.env as any).NODE_ENV = 'test'

    const originalFetch = (globalThis as any).fetch
    ;(globalThis as any).fetch = jest.fn(async (_url: any) => {
      return {
        ok: true,
        json: async () => ({
          routes: [
            {
              distance: 12345,
              duration: 1800,
            },
          ],
        }),
      }
    })

    const travel = {
      data: [
        {
          id: 1,
          coord: '53.9100,27.5700',
          address: 'Test Address',
          travelImageThumbUrl: 'thumb.jpg',
          categoryName: 'Test',
          articleUrl: '',
        },
      ],
    }

    const { getByTestId } = await renderWithProviders(
      <MapPageComponent
        {...defaultProps}
        mode="radius"
        travel={travel as any}
      />
    )

    await act(async () => {})

    await waitFor(() => {
      expect(getByTestId('popup-driving-info')).toBeTruthy()
    })

    ;(globalThis as any).fetch = originalFetch
    ;(process.env as any).NODE_ENV = prevNodeEnv
  })

  it('does not request current position when geolocation permission is denied', async () => {
    const prevNodeEnv = process.env.NODE_ENV
    ;(process.env as any).NODE_ENV = 'test'

    const Location = require('expo-location')
    Location.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: 'denied' })

    const { queryAllByTestId } = await renderWithProviders(<MapPageComponent {...defaultProps} />)
    await act(async () => {})

    await waitFor(() => {
      expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1)
    })
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled()
    expect(getUserLocationMarkers(queryAllByTestId).length).toBe(0)

    ;(process.env as any).NODE_ENV = prevNodeEnv
  })

  it('does not render user location marker when location retrieval throws', async () => {
    const prevNodeEnv = process.env.NODE_ENV
    ;(process.env as any).NODE_ENV = 'test'

    const Location = require('expo-location')
    Location.getCurrentPositionAsync.mockRejectedValueOnce(new Error('boom'))

    const { queryAllByTestId } = await renderWithProviders(<MapPageComponent {...defaultProps} />)
    await act(async () => {})

    await waitFor(() => {
      expect(Location.requestForegroundPermissionsAsync).toHaveBeenCalledTimes(1)
      expect(Location.getCurrentPositionAsync).toHaveBeenCalledTimes(1)
    })
    expect(getUserLocationMarkers(queryAllByTestId).length).toBe(0)

    ;(process.env as any).NODE_ENV = prevNodeEnv
  })

  it('renders the web user location marker below clusters and non-interactive so clusters remain tappable', async () => {
    const prevNodeEnv = process.env.NODE_ENV
    ;(process.env as any).NODE_ENV = 'test'

    const { queryAllByTestId } = await renderWithProviders(<MapPageComponent {...defaultProps} />)
    await act(async () => {})

    await waitFor(() => {
      expect(getUserLocationMarkers(queryAllByTestId).length).toBe(1)
    })

    const userMarker = getUserLocationMarkers(queryAllByTestId)[0]
    expect(userMarker.props.interactive).toBe(false)
    expect(userMarker.props.pane).toBeUndefined()
    expect(userMarker.props.zIndexOffset).toBe(0)
    expect(userMarker.props.eventHandlers?.click).toBeUndefined()

    ;(process.env as any).NODE_ENV = prevNodeEnv
  })

  it('opens article when clicking popup image', async () => {
    const prevNodeEnv = process.env.NODE_ENV
    ;(process.env as any).NODE_ENV = 'test'

    const openSpy = jest.fn()
    stubWindowProperty('open', openSpy)

    const travel = {
      data: [
        {
          id: 1,
          coord: '53.9,27.5667',
          address: 'Test Address',
          travelImageThumbUrl: 'thumb.jpg',
          categoryName: 'Test',
          articleUrl: 'https://example.com/article',
        },
      ],
    }

    const { getAllByLabelText } = await renderWithProviders(
      <MapPageComponent
        {...defaultProps}
        mode="radius"
        travel={travel as any}
      />
    )

    await act(async () => {})

    await fireEvent.press(getAllByLabelText('Читать статью')[0])
    expect(openSpy).toHaveBeenCalledWith('https://example.com/article', '_blank', 'noopener')

    ;(process.env as any).NODE_ENV = prevNodeEnv
  })

  it('renders RoutingMachine when in route mode with 2 route points', async () => {
    const prevNodeEnv = process.env.NODE_ENV
    ;(process.env as any).NODE_ENV = 'test'
    const props = {
      ...defaultProps,
      mode: 'route' as const,
      routePoints: [[27.5667, 53.9], [27.5767, 53.91]] as [number, number][],
    }

    const { getByTestId } = await renderWithProviders(<MapPageComponent {...props} />)

    await act(async () => {})

    await waitFor(() => {
      expect(getByTestId('routing-machine')).toBeTruthy()
    })

    ;(process.env as any).NODE_ENV = prevNodeEnv
  })

  it('does not zoom when clicking on route start/finish markers', async () => {
    const props = {
      ...defaultProps,
      mode: 'route' as const,
      routePoints: [[27.5667, 53.9], [27.5767, 53.91]] as [number, number][],
    }
    const { useMap } = require('react-leaflet')
    const mockFitBounds = jest.fn()
    const mockSetView = jest.fn()
    useMap.mockReturnValue({
      fitBounds: mockFitBounds,
      setView: mockSetView,
      closePopup: jest.fn(),
      getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
      getZoom: jest.fn(() => 11),
      on: jest.fn(),
      off: jest.fn(),
    })
    
    await renderWithProviders(<MapPageComponent {...props} />)
    await act(async () => {})
    
    // В режиме route не должно быть автоматического зума
    // fitBounds не должен вызываться при изменении routePoints
    expect(mockFitBounds).not.toHaveBeenCalled()
    
    // setView должен вызываться только при первой инициализации, не при изменении routePoints
    // Проверяем, что setView вызывался только для начальной позиции
    const setViewCalls = mockSetView.mock.calls.filter((call: any[]) => {
      // Игнорируем вызовы для начальной позиции (координаты пользователя или дефолтные)
      const [lat, lng] = call[0] || []
      return !(lat === 53.9 && lng === 27.5667)
    })
    expect(setViewCalls.length).toBe(0)
  })

  it('does not zoom when route points are added in route mode', async () => {
    const { useMap } = require('react-leaflet')
    const mockFitBounds = jest.fn()
    useMap.mockReturnValue({
      fitBounds: mockFitBounds,
      setView: jest.fn(),
      closePopup: jest.fn(),
      getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
      getZoom: jest.fn(() => 11),
      on: jest.fn(),
      off: jest.fn(),
    })
    
    const props = {
      ...defaultProps,
      mode: 'route' as const,
      routePoints: [] as [number, number][],
    }
    
    const { rerender } = await renderWithProviders(<MapPageComponent {...props} />)
    await act(async () => {})
    
    // Добавляем старт
    await rerender(<MapPageComponent {...props} routePoints={[[27.5667, 53.9]] as [number, number][]} />)
    await act(async () => {})
    expect(mockFitBounds).not.toHaveBeenCalled()
    
    // Добавляем финиш
    await rerender(<MapPageComponent {...props} routePoints={[[27.5667, 53.9], [27.5767, 53.91]] as [number, number][]} />)
    await act(async () => {})
    expect(mockFitBounds).not.toHaveBeenCalled()
  })

  it('start and finish markers have click handlers that prevent zoom', async () => {
    const props = {
      ...defaultProps,
      mode: 'route' as const,
      routePoints: [[27.5667, 53.9], [27.5767, 53.91]] as [number, number][],
    }
    
    const { useMap } = require('react-leaflet')
    useMap.mockReturnValue({
      fitBounds: jest.fn(),
      setView: jest.fn(),
      closePopup: jest.fn(),
      getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
      getZoom: jest.fn(() => 11),
      on: jest.fn(),
      off: jest.fn(),
    })
    
    await renderWithProviders(<MapPageComponent {...props} />)
    await act(async () => {})
    
    // Проверяем, что обработчики событий установлены для маркеров
    // Они должны предотвращать зум при клике
    const clickHandler = (globalThis as any).lastMarkerClickHandler
    expect(clickHandler).toBeDefined()
    
    // Симулируем клик на маркер
    const mockEvent = {
      originalEvent: {
        stopPropagation: jest.fn(),
      },
    }
    
    if (clickHandler) {
      clickHandler(mockEvent)
      expect(mockEvent.originalEvent.stopPropagation).toHaveBeenCalled()
    }
  })

  describe('Route mode zoom prevention', () => {
    it('does not zoom when switching from radius to route mode', async () => {
      const { useMap } = require('react-leaflet')
      const mockFitBounds = jest.fn()
      const mockSetView = jest.fn()
      const layoutEffectsModule = require('@/components/MapPage/Map/useMapWebLayoutEffects')
      jest
        .spyOn(layoutEffectsModule, 'useMapWebLayoutEffects')
        .mockReturnValue({ mapPaneWidth: 390 })
      useMap.mockReturnValue({
        fitBounds: mockFitBounds,
        setView: mockSetView,
        closePopup: jest.fn(),
        getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
        getZoom: jest.fn(() => 11),
        on: jest.fn(),
        off: jest.fn(),
      })
      
      // Начинаем в режиме radius
      const props = {
        ...defaultProps,
        mode: 'radius' as const,
        routePoints: [] as [number, number][],
      }
      
      const { rerender } = await renderWithProviders(<MapPageComponent {...props} />);
      await act(async () => {})
      
      // Очищаем моки перед переключением
      mockFitBounds.mockClear()
      mockSetView.mockClear()
      
      // Переключаемся на route mode
      await rerender(<MapPageComponent {...props} mode="route" />)
      await act(async () => {})
      
      // В режиме route не должно быть автоматического зума
      expect(mockFitBounds).not.toHaveBeenCalled()
    })

    it('does not center on user location when in route mode', async () => {
      const { useMap } = require('react-leaflet')
      const mockSetView = jest.fn()
      useMap.mockReturnValue({
        fitBounds: jest.fn(),
        setView: mockSetView,
        closePopup: jest.fn(),
        getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
        getZoom: jest.fn(() => 11),
        on: jest.fn(),
        off: jest.fn(),
      })
      
      const props = {
        ...defaultProps,
        mode: 'route' as const,
        routePoints: [] as [number, number][],
      }
      
      await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})
      
      // Проверяем, что setView вызывался только для coordinates, а не для userLocation
      const setViewCalls = mockSetView.mock.calls
      // В режиме route должен быть только один вызов setView для инициализации с coordinates
      expect(setViewCalls.length).toBeLessThanOrEqual(1)
      
      if (setViewCalls.length > 0) {
        const [center, _zoom] = setViewCalls[0]
        // Должен использовать coordinates, а не userLocation
        expect(center).toEqual([53.9, 27.5667]) // coordinates из defaultProps
      }
    })

    it('preserves map position when route points are added', async () => {
      const { useMap } = require('react-leaflet')
      const mockSetView = jest.fn()
      const mockGetCenter = jest.fn(() => ({ lat: 50.5, lng: 19.0 }))
      const mockGetZoom = jest.fn(() => 12)
      
      useMap.mockReturnValue({
        fitBounds: jest.fn(),
        setView: mockSetView,
        closePopup: jest.fn(),
        getCenter: mockGetCenter,
        getZoom: mockGetZoom,
        on: jest.fn(),
        off: jest.fn(),
      })
      
      const props = {
        ...defaultProps,
        mode: 'route' as const,
        routePoints: [] as [number, number][],
      }
      
      const { rerender } = await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})
      
      mockGetZoom()
      
      // Очищаем моки
      mockSetView.mockClear()
      
      // Добавляем старт
      await rerender(<MapPageComponent {...props} routePoints={[[19.0, 50.5]] as [number, number][]} />)
      await act(async () => {})
      
      // Карта не должна менять позицию
      // setView не должен вызываться после инициализации в режиме route
      const setViewCallsAfterStart = mockSetView.mock.calls
      expect(setViewCallsAfterStart.length).toBe(0)
    })

    it('does not zoom when tab is switched (simulated by remounting)', async () => {
      const { useMap } = require('react-leaflet')
      const mockFitBounds = jest.fn()
      const mockSetView = jest.fn()
      
      useMap.mockReturnValue({
        fitBounds: mockFitBounds,
        setView: mockSetView,
        closePopup: jest.fn(),
        getCenter: jest.fn(() => ({ lat: 50.5, lng: 19.0 })),
        getZoom: jest.fn(() => 12),
        on: jest.fn(),
        off: jest.fn(),
      })
      
      const props = {
        ...defaultProps,
        mode: 'route' as const,
        routePoints: [[19.0, 50.5]] as [number, number][],
      }
      
      // Первый рендер (симуляция открытия вкладки)
      const { unmount } = await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})
      
      // Очищаем моки
      mockFitBounds.mockClear()
      mockSetView.mockClear()
      
      // Размонтируем (симуляция переключения вкладки)
      await unmount()
      
      // Снова монтируем (симуляция возврата на вкладку)
      await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})
      
      // В режиме route не должно быть автоматического зума при возврате на вкладку
      // setView может быть вызван только для инициализации, но не для центрирования на userLocation
      const setViewCalls = mockSetView.mock.calls
      expect(mockFitBounds).not.toHaveBeenCalled()
      
      // Если setView был вызван, он должен использовать coordinates, а не userLocation
      if (setViewCalls.length > 0) {
        const [center] = setViewCalls[0]
        expect(center).toEqual([53.9, 27.5667]) // coordinates, не userLocation
      }
    })
  })

  describe('Route mode initialization', () => {
    it('only initializes once in route mode and does not re-center', async () => {
      const { useMap } = require('react-leaflet')
      const mockSetView = jest.fn()

      useMap.mockReturnValue({
        fitBounds: jest.fn(),
        setView: mockSetView,
        closePopup: jest.fn(),
        getCenter: jest.fn(() => ({ lat: 50.5, lng: 19.0 })),
        getZoom: jest.fn(() => 12),
        on: jest.fn(),
        off: jest.fn(),
      })
      
      const props = {
        ...defaultProps,
        mode: 'route' as const,
        routePoints: [] as [number, number][],
      }
      
      const { rerender } = await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})
      
      // Симулируем несколько обновлений (как при переключении вкладок)
      for (let i = 0; i < 3; i++) {
        mockSetView.mockClear()
        await rerender(<MapPageComponent {...props} />)
        await act(async () => {})
        
        // После первой инициализации setView не должен вызываться
        expect(mockSetView.mock.calls.length).toBe(0)
      }
    })
  })

  it('fits a changed points-only city once, using only the latest city results (#4052)', async () => {
    const fitBounds = jest.fn()
    mockReactLeaflet.useMap.mockReturnValueOnce({
      fitBounds,
      setView: jest.fn(),
      closePopup: jest.fn(),
      latLngToContainerPoint: jest.fn(() => ({ x: 0, y: 0 })),
      getCenter: jest.fn(() => ({ lat: 47.8, lng: 13.04 })),
      getZoom: jest.fn(() => 16),
      on: jest.fn(),
      off: jest.fn(),
    })
    const city = (scope: string | null, data: { id: string; coord: string; address: string }[]) => (
      <MapPageComponent {...defaultProps} pointsOnly showRadiusCircle={false} pointSetFit={scope ? { key: scope } : null} travel={{ data }} />
    )
    const point = (id: string, coord: string) => ({ id, coord, address: id })
    const { rerender } = await renderWithProviders(city('salzburg', [point('salt', '47.8,13.04')]))
    await waitFor(() => expect(mockMapLogicProps).toHaveBeenCalled())
    expect(fitBounds).not.toHaveBeenCalled()

    await rerender(city('salzburg', [point('refresh', '47.81,13.05')]))
    expect(fitBounds).not.toHaveBeenCalled()
    await rerender(city('pending', []))
    expect(fitBounds).not.toHaveBeenCalled()
    await rerender(city('salzburg', [point('salt', '47.8,13.04')]))
    expect(mockLeaflet.latLngBounds).toHaveBeenLastCalledWith([{ lat: 47.8, lng: 13.04 }])
    expect(fitBounds).toHaveBeenCalledTimes(1)
    fitBounds.mockClear()
    await rerender(city('pending', []))
    await rerender(city('vienna', [point('imperial', '48.21,16.37'), point('eaglet', '48.18,16.31')]))
    expect(mockLeaflet.latLngBounds).toHaveBeenLastCalledWith([{ lat: 48.21, lng: 16.37 }, { lat: 48.18, lng: 16.31 }])
    expect(fitBounds).toHaveBeenCalledTimes(1)
    expect(fitBounds).toHaveBeenCalledWith({ pad: 0.2 }, { animate: false, maxZoom: 14 })

    await rerender(city('vienna', [point('refreshed', '48.22,16.38')]))
    await rerender(city(null, [point('area', '47.81,13.05')]))
    expect(fitBounds).toHaveBeenCalledTimes(1)
    await rerender(city('vienna', [point('eaglet', '48.18,16.31')]))
    expect(fitBounds).toHaveBeenCalledTimes(2)
  })

  describe('#5467 frame around the person', () => {
    const near = { id: 'near', coord: '53.95,27.6', address: 'near' }
    const far = { id: 'far', coord: '41.7,44.8', address: 'far' }
    const focus = [{ coord: '53.9,27.5' }, { coord: near.coord }]
    const focusLatLngs = [{ lat: 53.9, lng: 27.5 }, { lat: 53.95, lng: 27.6 }]
    const allLatLngs = [{ lat: 53.95, lng: 27.6 }, { lat: 41.7, lng: 44.8 }]
    const surface = (key: string | null, passive = true, points = focus) => (
      <MapPageComponent {...defaultProps} pointsOnly showRadiusCircle={false} travel={{ data: [near, far] }}
        userLocation={key ? { latitude: 53.9, longitude: 27.5 } : null}
        pointSetFit={key ? { key, points, passive } : null} />
    )
    const openWholeCatalog = async () => {
      const fitBounds = jest.fn()
      const listeners: Record<string, (() => void)[]> = {}
      mockReactLeaflet.useMap.mockReturnValueOnce({
        fitBounds, setView: jest.fn(), closePopup: jest.fn(), off: jest.fn(),
        latLngToContainerPoint: jest.fn(() => ({ x: 0, y: 0 })),
        getCenter: jest.fn(() => ({ lat: 47.8, lng: 13.04 })), getZoom: jest.fn(() => 5),
        on: jest.fn((name: string, handler: () => void) => { (listeners[name] ??= []).push(handler) }),
      })
      const view = await renderWithProviders(surface(null))
      await waitFor(() => expect(mockMapLogicProps).toHaveBeenCalled())
      expect(fitBounds).not.toHaveBeenCalled()
      return { ...view, fitBounds, drag: () => (listeners.dragstart ?? []).forEach((handler) => handler()) }
    }
    beforeEach(() => {
      mockMapLogicProps.mockClear()
      // Окно программного движения живёт в модуле и тянется из соседнего теста.
      require('@/components/MapPage/Map/programmaticMoveSignal').__resetProgrammaticMapMoveForTests()
    })

    it('moves once to the person when the position arrives, and not on later ticks', async () => {
      const { rerender, fitBounds } = await openWholeCatalog()
      await rerender(surface('me:__all__'))
      expect(fitBounds).toHaveBeenCalledTimes(1)
      expect(mockLeaflet.latLngBounds).toHaveBeenLastCalledWith(focusLatLngs)
      await rerender(surface('me:__all__', true, [{ coord: '53.91,27.51' }, { coord: near.coord }]))
      expect(fitBounds).toHaveBeenCalledTimes(1)
      // Одна и та же позиция не ставит второй кадр через стартовый автофит.
      expect(mockMapLogicProps.mock.calls.at(-1)[0].userLocation).toBeNull()
      expect(mockMapLogicProps.mock.calls.at(-1)[0].fitPoints).toEqual(focus)
    })

    it('leaves a map the person has already dragged, but follows an explicit «nearby»', async () => {
      const { rerender, fitBounds, drag } = await openWholeCatalog()
      await act(async () => { drag() })
      await rerender(surface('me:__all__'))
      expect(fitBounds).not.toHaveBeenCalled()
      await rerender(surface('me:__nearby__', false))
      expect(fitBounds).toHaveBeenCalledTimes(1)
    })

    it('keeps the view of «my location» when that same press brings the position', async () => {
      const { rerender, fitBounds } = await openWholeCatalog()
      await act(async () => { void mockMapControlsProps.mock.calls.at(-1)[0].onCenterUserLocation() })
      await rerender(surface('me:__all__'))
      expect(fitBounds).not.toHaveBeenCalled()
    })

    it('«show all» still frames every quest', async () => {
      const { rerender, fitBounds } = await openWholeCatalog()
      await rerender(surface('me:__all__'))
      await act(async () => { mockMapControlsProps.mock.calls.at(-1)[0].onShowAll() })
      expect(fitBounds).toHaveBeenCalledTimes(2)
      expect(mockLeaflet.latLngBounds).toHaveBeenLastCalledWith(allLatLngs)
    })
  })

  describe('Radius mode and markers rendering', () => {
    it('keeps the selected search area separate from the user location', async () => {
      const searchCenter = { latitude: 52.2297, longitude: 21.0122 }
      const userLocation = { latitude: 53.9, longitude: 27.5667 }
      const travel = {
        data: [
          {
            id: 1,
            coord: '52.2297,21.0122',
            address: 'Inside selected search area',
          },
          {
            id: 2,
            coord: '53.9,27.5667',
            address: 'Near user but outside selected search area',
          },
        ],
      }

      await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          coordinates={searchCenter}
          coordinatesAreFallback
          userLocation={userLocation}
          mode="radius"
          radius="10"
          travel={travel as any}
        />
      )
      await act(async () => {})

      const circleProps = (globalThis as any).lastCircleProps
      expect(circleProps.center).toEqual([searchCenter.latitude, searchCenter.longitude])

      const renderedPoints = mockMarkerClusterGroupProps.mock.calls.at(-1)?.[0]?.points ?? []
      expect(renderedPoints.map((point: any) => point.id)).toEqual([1])
    })

    it('renders search radius circle with default radius when radius prop is not provided', async () => {
      const { Platform } = require('react-native')
      ;(Platform as any).OS = 'web'

      const props = {
        ...defaultProps,
        mode: 'radius' as const,
        // radius не передаем — должен использоваться дефолт DEFAULT_RADIUS_KM (в метрах)
      }

      await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})

      // Проверяем радиус через пропсы, сохранённые в моке Circle
      const { DEFAULT_RADIUS_KM } = require('@/constants/mapConfig')
      const circleProps = (globalThis as any).lastCircleProps
      expect(circleProps).toBeDefined()
      expect(circleProps.radius).toBe(DEFAULT_RADIUS_KM * 1000)
    })

    it('uses provided radius prop (in km) and converts it to meters', async () => {
      const { Platform } = require('react-native')
      ;(Platform as any).OS = 'web'

      const props = {
        ...defaultProps,
        mode: 'radius' as const,
        radius: '10',
      }

      await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})

      const circleProps = (globalThis as any).lastCircleProps
      expect(circleProps).toBeDefined()
      expect(circleProps.radius).toBe(10000)
    })

    it('does not render local fallback markers outside the selected radius', async () => {
      const travel = {
        data: [
          {
            id: 1,
            coord: '53.9,27.5667',
            address: 'Inside radius',
            travelImageThumbUrl: 'thumb.jpg',
            categoryName: 'Test',
          },
          {
            id: 2,
            coord: '54.04,27.5667',
            address: 'Outside radius but inside old doubled guard',
            travelImageThumbUrl: 'thumb.jpg',
            categoryName: 'Test',
          },
        ],
      }

      await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          radius="10"
          travel={travel as any}
        />
      )

      await act(async () => {})

      expect(mockMarkerClusterGroupProps).toHaveBeenCalled()
      const renderedPoints = mockMarkerClusterGroupProps.mock.calls.at(-1)?.[0]?.points ?? []
      expect(renderedPoints).toHaveLength(1)
      expect(renderedPoints[0]).toEqual(expect.objectContaining({ address: 'Inside radius' }))
    })

    it('renders travel markers when travel data is provided (does not crash)', async () => {
      const travel = {
        data: [
          {
            id: 1,
            coord: '53.9,27.5667',
            address: 'Test Address',
            travelImageThumbUrl: 'thumb.jpg',
            categoryName: 'Test',
          },
        ],
      }

      const { queryAllByTestId } = await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          travel={travel as any}
        />
      )

      await act(async () => {})

      // В тестовой среде достаточно убедиться, что запрос не приводит к ошибке
      const markers = queryAllByTestId('marker')
      expect(Array.isArray(markers)).toBe(true)
    })

    it('renders MarkerClusterGroup with many points', async () => {
      const { Platform } = require('react-native')
      ;(Platform as any).OS = 'web'

      const rl = require('react-leaflet')
      rl.__setZoomForTests(11)

      const travel = {
        data: Array.from({ length: 51 }).map((_, i) => ({
          id: i + 1,
          coord: `53.900${i % 5},27.566${i % 5}`,
          address: `Addr ${i + 1}`,
          travelImageThumbUrl: 'thumb.jpg',
          categoryName: 'Test',
        })),
      }

      const { queryByTestId } = await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          travel={travel as any}
        />
      )

      await act(async () => {})

      // MarkerClusterGroup should be rendered
      expect(queryByTestId('marker-cluster-group')).toBeTruthy()
    })

    it('renders backend clusters through ServerClusterLayer when server cluster data is available', async () => {
      mockMapClustersResult = {
        ...mockMapClustersResult,
        data: {
          clusters: [
            {
              id: 'server-cluster-1',
              center: { lat: 53.9, lng: 27.56 },
              count: 42,
              bounds: { south: 53.8, west: 27.4, north: 54.0, east: 27.7 },
              previewItems: [
                {
                  id: 10,
                  lat: '53.9',
                  lng: '27.56',
                  coord: '53.9,27.56',
                  address: 'Server point',
                  categoryName: 'Test',
                  travelImageThumbUrl: 'thumb.jpg',
                  imageUrl: 'image.jpg',
                  urlTravel: '/travels/server',
                },
              ],
            },
          ],
          markers: [],
          totalCount: 42,
          source: 'server',
          generatedAt: '2026-07-04T00:00:00Z',
        },
      }

      const { queryByTestId } = await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          travel={{
            data: [{ id: 1, coord: '53.9,27.5667', address: 'Fallback Address' }],
          } as any}
          mapClusterFilters={{ query: 'замок', category: [5] }}
        />
      )

      await act(async () => {})

      const { useMapClusters } = require('@/hooks/map/useMapClusters')
      expect(useMapClusters).toHaveBeenCalledWith(
        expect.objectContaining({
          filters: { query: 'замок', category: [5] },
        })
      )
      expect(queryByTestId('cluster-layer')).toBeTruthy()
      expect(mockClusterLayerProps).toHaveBeenCalled()
      expect(mockClusterLayerProps.mock.calls.at(-1)?.[0]?.clusters?.[0]).toEqual(
        expect.objectContaining({
          // Geometric key (#1347) — the backend id is re-hashed per request.
          key: '53.9000|27.5600|42',
          count: 42,
          center: [53.9, 27.56],
        })
      )
      // #2451 — the place layer stays mounted next to the cluster layer (no layer
      // swap at the backend cluster/marker threshold), but the client fallback
      // points are NOT drawn under backend clusters.
      expect(mockMarkerClusterGroupProps.mock.calls.at(-1)?.[0]?.points).toEqual([])
    })

    it('draws backend markers and single-point clusters as places while clusters are shown (#2451)', async () => {
      const serverPoint = (id: number, lat: number, lng: number) => ({
        id,
        lat: String(lat),
        lng: String(lng),
        coord: `${lat},${lng}`,
        address: `Server place ${id}`,
        categoryName: 'Test',
        urlTravel: `/travels/server-${id}`,
      })
      mockMapClustersResult = {
        ...mockMapClustersResult,
        isError: false,
        data: {
          clusters: [
            {
              id: 'multi',
              center: { lat: 53.9, lng: 27.56 },
              count: 12,
              bounds: { south: 53.8, west: 27.4, north: 54.0, east: 27.7 },
              previewItems: [serverPoint(1, 53.9, 27.56)],
            },
            {
              id: 'single',
              center: { lat: 53.95, lng: 27.6 },
              count: 1,
              bounds: { south: 53.95, west: 27.6, north: 53.95, east: 27.6 },
              previewItems: [serverPoint(2, 53.95, 27.6)],
            },
          ],
          markers: [serverPoint(3, 53.91, 27.58)],
          totalCount: 14,
          source: 'server',
          generatedAt: '2026-10-17T00:00:00Z',
        },
      }

      await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          travel={{ data: [{ id: 99, coord: '53.9,27.5667', address: 'Client point' }] } as any}
        />
      )
      await act(async () => {})

      const clusters = mockClusterLayerProps.mock.calls.at(-1)?.[0]?.clusters ?? []
      expect(clusters.map((cluster: any) => cluster.count)).toEqual([12])
      const points = mockMarkerClusterGroupProps.mock.calls.at(-1)?.[0]?.points ?? []
      expect(points.map((point: any) => point.address).sort()).toEqual([
        'Server place 2',
        'Server place 3',
      ])
    })

    it('filters backend clusters by selected radius before rendering', async () => {
      mockMapClustersResult = {
        ...mockMapClustersResult,
        data: {
          clusters: [
            {
              id: 'inside-cluster',
              center: { lat: 53.9, lng: 27.56 },
              count: 5,
              bounds: { south: 53.89, west: 27.55, north: 53.91, east: 27.57 },
              previewItems: [],
            },
            {
              id: 'outside-cluster',
              center: { lat: 54.04, lng: 27.56 },
              count: 7,
              bounds: { south: 54.03, west: 27.55, north: 54.05, east: 27.57 },
              previewItems: [],
            },
          ],
          markers: [],
          totalCount: 12,
          source: 'server',
          generatedAt: '2026-07-04T00:00:00Z',
        },
      }

      await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          radius="10"
          travel={{
            data: [{ id: 1, coord: '53.9,27.5667', address: 'Fallback Address' }],
          } as any}
          mapClusterFilters={{ lat: 53.9, lng: 27.5667, radius: 10 }}
        />
      )

      await act(async () => {})

      expect(mockClusterLayerProps).toHaveBeenCalled()
      const renderedClusters = mockClusterLayerProps.mock.calls.at(-1)?.[0]?.clusters ?? []
      expect(renderedClusters).toHaveLength(1)
      // Cluster keys are geometric (#1347), not the per-request backend id.
      expect(renderedClusters[0]).toEqual(
        expect.objectContaining({ key: '53.9000|27.5600|5', center: [53.9, 27.56] }),
      )
    })

    it('falls back to local MarkerClusterGroup when backend clusters fail', async () => {
      mockMapClustersResult = {
        ...mockMapClustersResult,
        isError: true,
        data: {
          clusters: [
            {
              id: 'ignored-server-cluster',
              center: { lat: 53.9, lng: 27.56 },
              count: 42,
              bounds: { south: 53.8, west: 27.4, north: 54.0, east: 27.7 },
              previewItems: [],
            },
          ],
          markers: [],
          totalCount: 42,
          source: 'server',
          generatedAt: '2026-07-04T00:00:00Z',
        },
      }

      const { queryByTestId } = await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          travel={{
            data: [{ id: 1, coord: '53.9,27.5667', address: 'Fallback Address' }],
          } as any}
        />
      )

      await act(async () => {})

      expect(queryByTestId('marker-cluster-group')).toBeTruthy()
      expect(mockMarkerClusterGroupProps).toHaveBeenCalledWith(
        expect.objectContaining({
          points: [expect.objectContaining({ address: 'Fallback Address' })],
        })
      )
    })

    // Регрессия бага фильтра карты: категория выбрана, но её имя не смапилось в
    // числовой backend-ID → серверный кластер-эндпоинт вернул ВСЕ точки. Флаг
    // categoryFilterUnresolved должен заставить карту рендерить клиентски
    // name-отфильтрованные маркеры, а не (нефильтрованные) серверные кластеры,
    // иначе снятие категории не убирает маркеры.
    it('ignores server clusters and renders client markers when category filter is unresolved', async () => {
      mockMapClustersResult = {
        ...mockMapClustersResult,
        isError: false,
        data: {
          clusters: [
            {
              id: 'unfiltered-server-cluster',
              center: { lat: 53.9, lng: 27.56 },
              count: 42,
              bounds: { south: 53.8, west: 27.4, north: 54.0, east: 27.7 },
              previewItems: [],
            },
          ],
          markers: [],
          totalCount: 42,
          source: 'server',
          generatedAt: '2026-07-04T00:00:00Z',
        },
      }

      const { queryByTestId } = await renderWithProviders(
        <MapPageComponent
          {...defaultProps}
          mode="radius"
          categoryFilterUnresolved
          travel={{
            data: [{ id: 1, coord: '53.9,27.5667', address: 'Client Filtered Address' }],
          } as any}
        />
      )

      await act(async () => {})

      // Серверные кластеры не рендерятся — карта на клиентском name-фильтре.
      expect(queryByTestId('marker-cluster-group')).toBeTruthy()
      expect(mockMarkerClusterGroupProps).toHaveBeenCalledWith(
        expect.objectContaining({
          points: [expect.objectContaining({ address: 'Client Filtered Address' })],
        })
      )
    })
  })

  describe('My location button and location permissions', () => {
    it('renders "Мое местоположение" button and centers map on user location when clicked', async () => {
      const { useMap } = require('react-leaflet')
      const mockSetView = jest.fn()

      // Переопределяем мок useMap для отслеживания setView
      useMap.mockReturnValue({
        fitBounds: jest.fn(),
        setView: mockSetView,
        closePopup: jest.fn(),
        getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
        getZoom: jest.fn(() => 11),
        on: jest.fn(),
        off: jest.fn(),
      })

      const { Platform } = require('react-native')
      ;(Platform as any).OS = 'web'
      const previousInnerWidth = (window as any).innerWidth
      ;(window as any).innerWidth = 390

      const props = {
        ...defaultProps,
        mode: 'radius' as const,
        // Используем координаты, которые не распознаются как fallback Минска (отличие > 0.02)
        coordinates: { latitude: 54.5, longitude: 30.0 },
      }

      try {
        const { getByLabelText } = await renderWithProviders(<MapPageComponent {...props} />)
        await act(async () => {})

        // Кнопка показывает "Вернуться к моему местоположению" когда userLocation доступна
        const myLocationButton = await waitFor(() => getByLabelText('\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u043C\u043E\u0435\u043C\u0443 \u043C\u0435\u0441\u0442\u043E\u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u044E'))
        expect(myLocationButton).toBeTruthy()

        // ??????? ?? ?????? ? ?????????, ??? setView ??? ??????
        await fireEvent.press(myLocationButton as any)
        expect(mockSetView).toHaveBeenCalled()
      } finally {
        ;(window as any).innerWidth = previousInnerWidth
      }
    })

    it('renders floating map controls on desktop web when user location is available', async () => {
      const props = {
        ...defaultProps,
        mode: 'radius' as const,
        // Используем координаты, которые не распознаются как fallback Минска (отличие > 0.02)
        coordinates: { latitude: 54.5, longitude: 30.0 },
      }

      const { getByLabelText } = await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})

      await waitFor(() => {
        expect(getByLabelText('\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u043C\u043E\u0435\u043C\u0443 \u043C\u0435\u0441\u0442\u043E\u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u044E')).toBeTruthy()
      })
    })

    it('handles denied location permission without crashing', async () => {
      const ExpoLocation = require('expo-location')

      // Следующий вызов запроса прав вернёт статус denied
      ;(ExpoLocation.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        status: 'denied',
      })

      const props = {
        ...defaultProps,
        mode: 'radius' as const,
      }

      const result = await renderWithProviders(<MapPageComponent {...props} />)
      await act(async () => {})

      // Достаточно того, что компонент отрендерился без ошибок
      expect(result).toBeTruthy()
    })
  })
})
