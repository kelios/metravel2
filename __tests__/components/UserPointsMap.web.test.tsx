import { EventEmitter } from 'events'
import React from 'react'
import { createWebMapTestRuntime, type WebMapTestRuntime } from '@/__tests__/helpers/webMapTestRuntime'
let render: typeof import('@testing-library/react/pure').render
let waitFor: typeof import('@testing-library/react/pure').waitFor
let UserPointsMap: typeof import('@/components/UserPoints/UserPointsMap').UserPointsMap

let PointsListGrid: typeof import('@/components/UserPoints/PointsListGrid').PointsListGrid
const mockZoomEvents = new EventEmitter()
let mockZoomAnimating = false
let mockFrames: { requestAnimFrame: (fn: () => void) => number; cancelAnimFrame: (id: number) => void } | undefined
const mockSetView = jest.fn()
const mockFitBounds = jest.fn()
const mockReveal = jest.fn()
let mockIsDark = false
let mockWidth = 390
jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useResponsiveWidth: () => mockWidth,
}))
jest.mock('@/hooks/useTheme', () => ({
  ...jest.requireActual('@/hooks/useTheme'),
  useThemedColors: () => require('@/constants/designSystem').getThemedColors(mockIsDark),
}))


jest.mock('@/utils/leafletFix', () => ({}))

jest.mock('@/utils/ensureLeafletCss', () => ({
  ensureLeafletCss: () => {},
}))

jest.mock('@/components/MapPage/Map/useMapInstance', () => ({
  useMapInstance: () => require('react').useMemo(() => ({
    leafletBaseLayerRef: { current: null },
    leafletOverlayLayersRef: { current: new Map() },
    leafletControlRef: { current: null },
  }), []),
}))

// The web implementation must not initialize the unreachable native component.
jest.mock('@/components/UserPoints/UserPointsMapNative', () => {
  throw new Error('native personal map must not initialize on web');
});

jest.mock('leaflet', () => ({
  __esModule: true,
  default: {
    get Util() { return mockFrames },
    divIcon: jest.fn(),
    latLngBounds: () => ({ pad: jest.fn() }),
    markerClusterGroup: () => ({ zoomToShowLayer: mockReveal, addLayers: jest.fn(), clearLayers: jest.fn(), on: jest.fn(), off: jest.fn() }),
    marker: () => ({ options: {}, bindPopup: jest.fn(), on: jest.fn(), off: jest.fn() }),
  },
}))

jest.mock('react-leaflet', () => {
  const React = require('react')
  const { View } = require('react-native')

  const fakeMap = {
    getContainer: () => globalThis.document.querySelector('[data-testid="userpoints-map-container"]'),
    zoomControl: { getContainer: () => globalThis.document.querySelector('[data-testid="leaflet-zoom"]') },
    zoomIn: jest.fn(),
    zoomOut: jest.fn(),
    setView: mockSetView,
    flyTo: jest.fn(),
    closePopup: jest.fn(),
    fitBounds: mockFitBounds,
    getCenter: jest.fn(() => ({ lat: 53.9, lng: 27.5667 })),
    getZoom: jest.fn(() => mockZoomAnimating ? 8 : 11),
    get _animatingZoom() { return mockZoomAnimating },
    getSize: jest.fn(() => ({ x: 800, y: 600 })),
    on: mockZoomEvents.on.bind(mockZoomEvents),
    once: mockZoomEvents.once.bind(mockZoomEvents),
    off: mockZoomEvents.off.bind(mockZoomEvents),
    hasLayer: jest.fn(() => false),
    removeLayer: jest.fn(),
    addLayer: jest.fn(),
    invalidateSize: jest.fn(),
  }

  const MapContainer = React.forwardRef((props: any, ref: any) => {
    ;(globalThis as any).__lastUserPointsMapContainerProps = props

    const { whenReady } = props
    React.useEffect(() => {
      if (ref) {
        if (typeof ref === 'function') ref(fakeMap)
        else ref.current = fakeMap
      }
      whenReady?.()
    }, [whenReady, ref])

    return <div data-testid="userpoints-map-container" style={props.style}>
      <div data-testid="leaflet-zoom"><button type="button" onClick={event => event.stopPropagation()}>+</button></div>
      {props.children}
    </div>
  })

  return {
    __esModule: true,
    MapContainer,
    Marker: ({ children }: any) => <View testID="userpoints-marker">{children}</View>,
    Popup: ({ children }: any) => <View testID="userpoints-popup">{children}</View>,
    Polyline: () => <View testID="userpoints-polyline" />,
    useMap: () => fakeMap,
    useMapEvents: () => null,
  }
})

let web: WebMapTestRuntime<typeof UserPointsMap>
beforeAll(() => {
  web = createWebMapTestRuntime(React, () => {
    PointsListGrid = require('@/components/UserPoints/PointsListGrid').PointsListGrid
    return require('@/components/UserPoints/UserPointsMap').UserPointsMap
  })
  UserPointsMap = web.subject
  ;({ render, waitFor } = web)
  expect.extend(web.matchers)
})
afterEach(() => {
  mockZoomAnimating = false
  mockWidth = 390
  mockFrames = undefined
  web.cleanup()
  mockZoomEvents.removeAllListeners()
})
afterAll(() => expect.extend(require('@testing-library/react-native/matchers')))
beforeEach(() => { (globalThis as any).__lastUserPointsMapContainerProps = undefined })

test('UserPointsMap.web wires MapContainer via whenReady/ref and emits map UI api', async () => {
  const onMapUiApiReady = jest.fn()
  const screen = render(<UserPointsMap points={[]} onMapUiApiReady={onMapUiApiReady} />)

  await waitFor(() => {
    const calls = onMapUiApiReady.mock.calls
    const sawApi = calls.some(([arg]: any[]) => arg && typeof arg.zoomIn === 'function' && typeof arg.setOverlayEnabled === 'function')
    expect(sawApi).toBe(true)
    expect(screen.getByTestId('userpoints-map-container')).toBeTruthy()
  })

  const props = (globalThis as any).__lastUserPointsMapContainerProps
  expect(typeof props?.whenReady).toBe('function')
  expect(props?.whenCreated).toBeUndefined()
  // #3131: leaflet.markercluster требует maxZoom у карты, иначе бросает при addLayer.
  expect(props?.maxZoom).toBe(require('@/config/mapWebLayers').OSM_PROXY_MAX_ZOOM)
})

test.each([false, true])('uses the theme background on the actual Leaflet owner before tiles arrive (dark=%s)', async (isDark) => {
  mockIsDark = isDark
  const screen = await render(<UserPointsMap points={[]} />)
  await waitFor(() => {
    const props = (globalThis as any).__lastUserPointsMapContainerProps
    expect(props.style.background).toBe(require('@/constants/designSystem').getThemedColors(isDark).background)
    expect(props.style['--metravel-map-background']).toBe(require('@/constants/designSystem').getThemedColors(isDark).background)
    const owner = screen.getByTestId('userpoints-map-container')
    expect(owner).toHaveStyle({ background: require('@/constants/designSystem').getThemedColors(isDark).background })
    expect(owner.style.getPropertyValue('--metravel-map-background')).toBe(props.style['--metravel-map-background'])
  })
  await screen.unmount()
})

test('centers only on request, including repeated presses with an active point across the date line', async () => {
  const points = [
    { id: 1, latitude: 50, longitude: 179.9 },
    { id: 2, latitude: 50, longitude: -179.9 },
  ] as React.ComponentProps<typeof UserPointsMap>['points']
  const here = { lat: 51, lng: -179.75 }
  const screen = render(<UserPointsMap points={points} activePointId={1} />)
  await waitFor(() => expect(mockSetView).toHaveBeenCalledWith([50, 179.9], 14, expect.anything()))
  mockSetView.mockClear()
  screen.rerender(<UserPointsMap points={points} activePointId={1} center={here} />)
  expect(mockSetView).not.toHaveBeenCalled()
  for (let count = 1; count <= 2; count++) {
    screen.rerender(<UserPointsMap points={[...points]} activePointId={1} center={here} locateTarget={{ ...here }} />)
    expect(mockSetView).toHaveBeenLastCalledWith([51, 180.25], 12, expect.anything())
    expect(mockSetView.mock.calls.filter(([position]) => position[0] === 51)).toHaveLength(count)
  }
})

test('waits for a fit which Leaflet scheduled but has not started yet', async () => {
  const frames = new Map<number, () => void>()
  let id = 0
  mockFrames = { requestAnimFrame: fn => { frames.set(++id, fn); return id }, cancelAnimFrame: key => frames.delete(key) }
  const points = [{ id: 1, latitude: 50, longitude: 19 }, { id: 2, latitude: 51, longitude: 20 }] as React.ComponentProps<typeof UserPointsMap>['points']
  mockFitBounds.mockClear()
  mockFitBounds.mockImplementationOnce(() => mockFrames?.requestAnimFrame(() => { mockZoomAnimating = true }))
  const screen = render(<UserPointsMap points={points} />)
  await waitFor(() => expect(mockFitBounds).toHaveBeenCalled())
  mockSetView.mockClear()
  screen.rerender(<UserPointsMap points={points} locateTarget={{ lat: 52, lng: 21 }} />)
  screen.rerender(<UserPointsMap points={points} locateTarget={{ lat: 53, lng: 22 }} />)
  for (const fn of frames.values()) fn()
  expect(mockSetView).not.toHaveBeenCalled()
  mockZoomAnimating = false
  mockZoomEvents.emit('zoomend')
  expect(mockSetView).toHaveBeenCalledTimes(1)
  expect(mockSetView).toHaveBeenCalledWith([53, 22], 12, expect.anything())
})

test.each(['replace', 'select', 'leave', 'drag'])('delivers only the latest camera request after zoomend (%s)', async action => {
  const points = [{ id: 1, latitude: 50, longitude: 19 }, { id: 2, latitude: 51, longitude: 20 }] as React.ComponentProps<typeof UserPointsMap>['points']
  mockFitBounds.mockClear()
  const screen = render(<UserPointsMap points={points} />)
  await waitFor(() => expect(mockFitBounds).toHaveBeenCalled())
  mockSetView.mockClear()
  mockZoomAnimating = true
  const target = { lat: 52, lng: 21 }
  screen.rerender(<UserPointsMap points={points} locateTarget={target} />)
  if (action === 'replace') screen.rerender(<UserPointsMap points={points} locateTarget={{ lat: 53, lng: 22 }} />)
  if (action === 'select') screen.rerender(<UserPointsMap points={points} activePointId={1} />)
  if (action === 'leave') screen.unmount()
  if (action === 'drag') mockZoomEvents.emit('dragstart')
  expect(mockSetView).not.toHaveBeenCalled()
  mockZoomAnimating = false
  mockZoomEvents.emit('zoomend')
  mockZoomEvents.emit('zoomend')
  expect(mockSetView).toHaveBeenCalledTimes(action === 'leave' || action === 'drag' ? 0 : 1)
  if (action === 'drag') {
    screen.rerender(<UserPointsMap points={[points[0]]} locateTarget={target} />)
    expect(mockSetView).toHaveBeenLastCalledWith([50, 19], 14, expect.anything())
  }
  if (action === 'replace') expect(mockSetView).toHaveBeenCalledWith([53, 22], 12, expect.anything())
  if (action === 'select') expect(mockSetView).toHaveBeenCalledWith([50, 19], 14, expect.anything())
})

test('keeps a press while loading, then follows a new selection instead of replaying the press', async () => {
  mockSetView.mockClear()
  const points = [{ id: 8, latitude: 50, longitude: 19 }] as React.ComponentProps<typeof UserPointsMap>['points']
  const here = { lat: 51, lng: 20 }
  const screen = render(<UserPointsMap points={points} center={here} locateTarget={here} />)
  await waitFor(() => expect(mockSetView).toHaveBeenLastCalledWith([51, 20], 12, expect.anything()))
  screen.rerender(<UserPointsMap points={points} center={here} locateTarget={here} activePointId={8} />)
  expect(mockSetView).toHaveBeenLastCalledWith([50, 19], 14, expect.anything())
  expect(mockSetView).toHaveBeenCalledTimes(2)
})

test('centers after an ordinary click with saved points while passive updates leave the selection alone', async () => {
  mockSetView.mockClear()
  const points = [{ id: 8, latitude: 50, longitude: 19 }] as React.ComponentProps<typeof UserPointsMap>['points']
  const here = { lat: 51, lng: 20 }
  const screen = render(<UserPointsMap points={points} />)
  await waitFor(() => expect(mockSetView).toHaveBeenLastCalledWith([50, 19], 14, expect.anything()))
  mockSetView.mockClear()
  screen.rerender(<UserPointsMap points={points} center={here} />)
  expect(mockSetView).not.toHaveBeenCalled()
  screen.rerender(<UserPointsMap points={points} center={here} locateTarget={here} />)
  expect(mockSetView).toHaveBeenLastCalledWith([51, 20], 12, expect.anything())
  screen.rerender(<UserPointsMap points={points} center={{ ...here }} locateTarget={here} />)
  expect(mockSetView).toHaveBeenCalledTimes(1)
})

const gridProps = {
  styles: {} as React.ComponentProps<typeof PointsListGrid>['styles'],
  colors: { text: '#111' }, viewMode: 'map' as const, header: <></>,
  renderItem: () => <></>, renderEmpty: () => <></>, onRefresh: jest.fn(),
  currentLocation: null, onMapPress: jest.fn(), showManualAdd: false, manualCoords: null,
  manualColor: null, isLocating: false, showingRecommendations: false,
  onCloseRecommendations: jest.fn(), onRefreshRecommendations: jest.fn(),
  searchQuery: '', onSearch: jest.fn(), hasFilters: false, onResetFilters: jest.fn(),
}

test.each([false, true])('grid keeps GPS after first load and cancels the previous cluster reveal (active=%s)', async (active) => {
  const here = { lat: 51, lng: 20 }
  const points = [{ id: 8, latitude: 50, longitude: 19 }]
  const props = {
    ...gridProps,
    onLocateMe: async (onLocated?: (location: typeof here) => void) => onLocated?.(here),
    activePointId: active ? 8 : undefined,
  }
  const screen = render(<PointsListGrid {...props} activePointId={undefined} isLoading={!active} filteredPoints={active ? points : []} />)
  await screen.findByTestId('userpoints-map-container')
  jest.useFakeTimers()
  try {
    if (active) screen.rerender(<PointsListGrid {...props} isLoading={false} filteredPoints={points} />)
    mockSetView.mockClear()
    mockFitBounds.mockClear()
    mockReveal.mockClear()
    web.fireEvent.click(screen.getByLabelText('Моё местоположение'))
    if (!active) expect(mockSetView).not.toHaveBeenCalled()
    screen.rerender(<PointsListGrid {...props} currentLocation={here} isLoading={false} filteredPoints={points} />)
    await web.act(async () => { jest.advanceTimersByTime(1000) })
    expect(mockSetView).toHaveBeenLastCalledWith([51, 20], 12, expect.anything())
    expect(mockFitBounds).not.toHaveBeenCalled()
    expect(mockReveal).not.toHaveBeenCalled()
    screen.rerender(<PointsListGrid {...props} currentLocation={here} isLoading filteredPoints={points} />)
    screen.rerender(<PointsListGrid {...props} currentLocation={here} isLoading={false} filteredPoints={points} />)
    expect(mockSetView.mock.calls.filter(([position]) => position[0] === 51)).toHaveLength(1)
    screen.rerender(<PointsListGrid {...props} isLoading={false} filteredPoints={points} activePointId={undefined} />)
    screen.rerender(<PointsListGrid {...props} isLoading={false} filteredPoints={points} activePointId={8} />)
    await web.act(async () => { jest.advanceTimersByTime(1000) })
    expect(mockSetView).toHaveBeenLastCalledWith([50, 19], 14, expect.anything())
    expect(mockReveal).toHaveBeenCalledTimes(1)
  } finally {
    jest.useRealTimers()
  }
})

test.each([1, 2])('late category and pin attributes preserve GPS until a filter or selection changes the view (%i pins)', async count => {
  const here = { lat: 51, lng: 20 }
  const points = [
    { id: 8, latitude: 50, longitude: 19, categoryIds: [] },
    { id: 9, latitude: 52, longitude: 21, categoryIds: [] },
  ].slice(0, count)
  const props = {
    ...gridProps,
    isLoading: false,
    onLocateMe: async (onLocated?: (location: typeof here) => void) => onLocated?.(here),
  }
  const screen = render(<PointsListGrid {...props} filteredPoints={points} />)
  await screen.findByTestId('userpoints-map-container')
  web.fireEvent.click(screen.getByLabelText('Моё местоположение'))
  expect(mockSetView).toHaveBeenLastCalledWith([51, 20], 12, expect.anything())
  mockSetView.mockClear()
  mockFitBounds.mockClear()
  const enriched = points.map(pin => ({ ...pin, categoryIds: ['7'] }))
  screen.rerender(<PointsListGrid {...props} currentLocation={here} filteredPoints={enriched} />)
  const refreshed = enriched.map(pin => ({ ...pin, color: 'blue', status: 'visited' })).reverse()
  screen.rerender(<PointsListGrid {...props} currentLocation={here} filteredPoints={refreshed} />)
  expect(mockSetView).not.toHaveBeenCalled()
  expect(mockFitBounds).not.toHaveBeenCalled()

  const filtered = count === 1 ? [{ id: 12, latitude: 54, longitude: 23 }] : [points[1]]
  screen.rerender(<PointsListGrid {...props} currentLocation={here} filteredPoints={filtered} hasFilters />)
  expect(mockSetView).toHaveBeenLastCalledWith([filtered[0].latitude, filtered[0].longitude], 14, expect.anything())
  screen.rerender(<PointsListGrid {...props} currentLocation={here} filteredPoints={points} activePointId={8} />)
  expect(mockSetView).toHaveBeenLastCalledWith([50, 19], 14, expect.anything())
  mockSetView.mockClear()
  screen.rerender(<PointsListGrid {...props} currentLocation={here} filteredPoints={enriched} activePointId={8} />)
  expect(mockSetView).not.toHaveBeenCalled()
})

test.each(['fit-before-gps', 'drag-before-gps', 'fit-during-zoom', 'drag-during-load',
  'zoom-button-before-gps', 'double-click-before-gps', 'key-before-gps'])(
  'desktop grid gives a later user action priority over GPS (%s)', async action => {
    mockWidth = 1280
    const here = { lat: 51, lng: 20 }
    let reply: ((location: typeof here) => void) | undefined
    const props = {
      ...gridProps, panelTab: 'filters' as const, showMapSettings: true,
      filteredPoints: [{ id: 8, latitude: 50, longitude: 19 }, { id: 9, latitude: 52, longitude: 21 }],
      onLocateMe: async (onLocated?: typeof reply) => { reply = onLocated },
    }
    const screen = render(<PointsListGrid {...props} isLoading={action === 'drag-during-load'} />)
    const fit = await screen.findByLabelText('Показать все результаты на карте')
    await waitFor(() => expect(fit.getAttribute('aria-disabled')).not.toBe('true'))
    mockSetView.mockClear()
    mockFitBounds.mockClear()
    web.fireEvent.click(screen.getByLabelText('Моё местоположение'))
    expect(reply).toEqual(expect.any(Function))
    mockZoomAnimating = action === 'fit-during-zoom'
    if (mockZoomAnimating || action === 'drag-during-load') await web.act(() => { reply?.(here) })
    if (action.startsWith('fit')) web.fireEvent.click(fit)
    else if (action === 'zoom-button-before-gps') web.fireEvent.click(screen.getByText('+'))
    else if (action === 'double-click-before-gps') web.fireEvent.doubleClick(screen.getByTestId('userpoints-map-container'))
    else if (action === 'key-before-gps') web.fireEvent.keyDown(screen.getByTestId('userpoints-map-container'), { key: '+' })
    else await web.act(() => { mockZoomEvents.emit('dragstart') })
    if (action.endsWith('before-gps')) await web.act(() => { reply?.(here) })
    screen.rerender(<PointsListGrid {...props} isLoading={false} currentLocation={here} />)
    mockZoomAnimating = false
    mockZoomEvents.emit('zoomend')
    expect(mockSetView.mock.calls.filter(([position]) => position[0] === 51)).toHaveLength(0)
    expect(mockFitBounds).toHaveBeenCalledTimes(action.startsWith('fit') ? 1 : 0)
    web.fireEvent.click(screen.getByLabelText('Моё местоположение'))
    await web.act(() => { reply?.({ ...here }) })
    expect(mockSetView).toHaveBeenLastCalledWith([51, 20], 12, expect.anything())
  },
)
