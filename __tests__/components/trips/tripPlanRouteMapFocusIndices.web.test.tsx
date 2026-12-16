import { createWebMapTestRuntime, type WebMapTestRuntime } from '@/__tests__/helpers/webMapTestRuntime'
// #2058: web-карта конструктора подгоняет кадр под точки дня из списка.
import React from 'react'
let act: typeof import('react').act
let fireEvent: typeof import('@testing-library/react/pure').fireEvent
let render: typeof import('@testing-library/react/pure').render
let waitFor: typeof import('@testing-library/react/pure').waitFor

import type { RoutePoint } from '@/api/plannedTrips'
let TripPlanRouteMap: typeof import('@/components/trips/planning/TripPlanRouteMap.web').default
import { FOCUS_POINT_ZOOM } from '@/components/trips/planning/tripPlanRouteMap.types'

const mockFitBounds = jest.fn()
const mockSetView = jest.fn()
// Подписки на `zoomend`: по ним подгонка, пришедшая во время анимации зума,
// дожидается её конца (`afterZoomAnimation`).
const mockZoomEndHandlers = new Set<() => void>()
const mockMap = {
  setView: mockSetView,
  fitBounds: mockFitBounds,
  stop: jest.fn(),
  getZoom: () => 10,
  _animatingZoom: false,
  on: jest.fn((type: string, handler: () => void) => {
    if (type === 'zoomend') mockZoomEndHandlers.add(handler)
  }),
  off: jest.fn((type: string, handler: () => void) => {
    if (type === 'zoomend') mockZoomEndHandlers.delete(handler)
  }),
}
/** Leaflet закончил анимацию зума: `_animatingZoom` снят, затем `zoomend`. */
const finishZoomAnimation = async () => {
  mockMap._animatingZoom = false
  await act(() => {
    Array.from(mockZoomEndHandlers).forEach((handler) => handler())
  })
}

jest.mock('@/utils/ensureLeafletCss', () => ({ ensureLeafletCss: jest.fn() }))

jest.mock('@/utils/loadLeafletRuntime', () => ({
  loadLeafletRuntime: async () => ({
    L: {
      divIcon: (options: unknown) => options,
      latLngBounds: (positions: unknown) => ({ positions }),
    },
    RL: {
      Marker: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
      Popup: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
      Polyline: () => null,
      useMap: () => mockMap,
      useMapEvents: () => null,
    },
  }),
}))

jest.mock('@/components/MapPage/Map/MapCanvas', () => {
  const ReactModule = require('react') as typeof React
  return {
    MapCanvas: ({
      children,
      onMapRef,
    }: {
      children?: (engine: unknown) => React.ReactNode
      onMapRef?: (map: unknown) => void
    }) => {
      const mapRef = ReactModule.useRef({
        getCenter: () => ({ lat: 47.5, lng: 11 }),
        getZoom: () => 10,
      })
      ReactModule.useEffect(() => {
        onMapRef?.(mapRef.current)
      }, [onMapRef])
      return <>{children?.({})}</>
    },
  }
})

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () =>
    new Proxy({}, { get: (_t, key) => String(key) }) as unknown as Record<string, string>,
}))

const point = (index: number, lng: number, lat: number): RoutePoint => ({
  id: `p${index}`,
  type: 'custom',
  name: `Точка ${index + 1}`,
  description: null,
  coordinates: [lng, lat],
  placeId: null,
})

// День 1 — Краков, день 2 — три точки под Мюнхеном.
const route: RoutePoint[] = [
  point(0, 19.94, 50.06),
  point(1, 11.58, 48.14),
  point(2, 11.6, 48.1),
  point(3, 11.7, 48.05),
]

const EXPAND = 'Развернуть карту на весь экран'

describe('TripPlanRouteMap (web): focusIndices', () => {
  beforeEach(() => {
    mockFitBounds.mockClear()
    mockSetView.mockClear()
    mockMap.stop.mockClear()
    mockMap._animatingZoom = false
    mockZoomEndHandlers.clear()
    delete (mockMap as { _onZoomTransitionEnd?: unknown })._onZoomTransitionEnd
    delete (mockMap as { _mapPane?: unknown })._mapPane
    delete (mockMap as { __metravelZoomEndGuarded?: unknown }).__metravelZoomEndGuarded
    delete (mockMap as { __metravelZoomReleaseTurn?: unknown }).__metravelZoomReleaseTurn
  })

  it('#2059 подгонка под весь маршрут отступает под каплю маркера и кнопки карты', async () => {
    const utils = await render(<TripPlanRouteMap route={route} />)
    await waitFor(() => utils.getByLabelText(EXPAND))

    expect(mockFitBounds).toHaveBeenCalledTimes(1)
    expect(mockFitBounds.mock.calls[0][1]).toEqual({
      paddingTopLeft: [28, 116],
      paddingBottomRight: [28, 28],
      maxZoom: 13,
    })
  })

  it('подгоняет кадр под точки дня, а не под весь маршрут', async () => {
    const utils = await render(<TripPlanRouteMap route={route} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    mockFitBounds.mockClear()

    await utils.rerender(<TripPlanRouteMap route={route} focusIndices={{ indices: [1, 2, 3], token: 1 }} />)

    expect(mockFitBounds).toHaveBeenCalledTimes(1)
    expect(mockFitBounds).toHaveBeenLastCalledWith(
      { positions: [[48.14, 11.58], [48.1, 11.6], [48.05, 11.7]] },
      // #2059: сверху — кнопки карты и высота капли, снизу — атрибуция.
      { paddingTopLeft: [28, 116], paddingBottomRight: [28, 28], maxZoom: FOCUS_POINT_ZOOM },
    )
  })

  it('день из одной точки центрует карту на ней', async () => {
    const utils = await render(<TripPlanRouteMap route={route} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    mockSetView.mockClear()

    await utils.rerender(<TripPlanRouteMap route={route} focusIndices={{ indices: [0], token: 1 }} />)

    expect(mockSetView).toHaveBeenLastCalledWith([50.06, 19.94], FOCUS_POINT_ZOOM)
  })

  it('догрузившийся трек из файла не перебивает показанный день, оптовая замена маршрута — перебивает', async () => {
    const focusIndices = { indices: [1, 2, 3], token: 1 }
    const utils = await render(<TripPlanRouteMap route={route} focusIndices={focusIndices} routeReplacementToken={0} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    mockFitBounds.mockClear()

    // Трек приходит позже точек: подгонка под «весь маршрут + трек» раньше
    // уводила кадр с дня, и перетаскивание в нём попадало в пустое место.
    const track: [number, number][] = [[19.9, 50.0], [11.5, 48.2]]
    await utils.rerender(
      <TripPlanRouteMap route={route} focusIndices={focusIndices} routeReplacementToken={0} originalTrackSegments={[track]} />,
    )
    expect(mockFitBounds).not.toHaveBeenCalled()

    await utils.rerender(
      <TripPlanRouteMap route={route} focusIndices={focusIndices} routeReplacementToken={1} originalTrackSegments={[track]} />,
    )
    expect(mockFitBounds).toHaveBeenCalledTimes(1)
  })

  it('разворот дня во время анимации зума ждёт её конца: Leaflet выбросил бы подгонку молча', async () => {
    const utils = await render(<TripPlanRouteMap route={route} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    mockFitBounds.mockClear()

    // Подгонка под весь маршрут ещё анимирует зум, а человек уже развернул день.
    mockMap._animatingZoom = true
    const focusIndices = { indices: [1, 2, 3], token: 1 }
    await utils.rerender(<TripPlanRouteMap route={route} focusIndices={focusIndices} />)
    expect(mockFitBounds).not.toHaveBeenCalled()

    // Пока запрос ждёт, точка дня переехала: кадр встанет по свежим координатам,
    // а подгонка под весь маршрут показанный день уже не перебивает.
    const moved = [...route.slice(0, 3), point(3, 11.8, 48.0)]
    await utils.rerender(<TripPlanRouteMap route={moved} focusIndices={focusIndices} />)
    expect(mockFitBounds).not.toHaveBeenCalled()

    await finishZoomAnimation()
    expect(mockFitBounds).toHaveBeenCalledTimes(1)
    expect(mockFitBounds).toHaveBeenLastCalledWith(
      { positions: [[48.14, 11.58], [48.1, 11.6], [48.0, 11.8]] },
      expect.objectContaining({ maxZoom: FOCUS_POINT_ZOOM }),
    )
    expect(mockZoomEndHandlers.size).toBe(0)

    // Токен применён: следующая анимация тот же день не повторяет.
    await utils.rerender(<TripPlanRouteMap route={[...moved]} focusIndices={focusIndices} />)
    expect(mockFitBounds).toHaveBeenCalledTimes(1)
  })

  it('точка из списка во время анимации зума центруется после неё', async () => {
    const utils = await render(<TripPlanRouteMap route={route} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    mockSetView.mockClear()

    mockMap._animatingZoom = true
    await utils.rerender(<TripPlanRouteMap route={route} focusPoint={{ lat: 48.1, lng: 11.6, token: 1 }} />)
    expect(mockSetView).not.toHaveBeenCalled()

    await finishZoomAnimation()
    expect(mockSetView).toHaveBeenCalledTimes(1)
    expect(mockSetView).toHaveBeenLastCalledWith([48.1, 11.6], FOCUS_POINT_ZOOM)
  })

  it('#4263 уход с карты во время зума не читает уже снятый слой', async () => {
    const pane = { _leaflet_pos: { x: 3, y: 1 } }
    let reads = 0
    const zoomMap = mockMap as typeof mockMap & {
      _mapPane?: { _leaflet_pos: { x: number; y: number } }
      _onZoomTransitionEnd?: (this: typeof mockMap & { _mapPane?: { _leaflet_pos: { x: number } } }) => void
    }
    zoomMap._mapPane = pane
    zoomMap._animatingZoom = true
    zoomMap._onZoomTransitionEnd = function () {
      if (!this._animatingZoom) return
      this._animatingZoom = false
      reads += this._mapPane!._leaflet_pos.x
    }

    const utils = await render(<TripPlanRouteMap route={route} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    zoomMap._animatingZoom = true
    await utils.unmount()
    delete zoomMap._mapPane

    expect(() => zoomMap._onZoomTransitionEnd?.()).not.toThrow()
    expect(reads).toBe(0)
    expect(mockMap.stop).toHaveBeenCalled()
  })

  it('отмонтированная карта не подгоняет кадр по запоздалому zoomend', async () => {
    const utils = await render(<TripPlanRouteMap route={route} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    mockFitBounds.mockClear()

    mockMap._animatingZoom = true
    await utils.rerender(<TripPlanRouteMap route={route} focusIndices={{ indices: [1, 2, 3], token: 1 }} />)
    await utils.unmount()

    expect(mockZoomEndHandlers.size).toBe(0)
    await finishZoomAnimation()
    expect(mockFitBounds).not.toHaveBeenCalled()
  })

  it('тот же токен не повторяет подгонку ни на рендере, ни после разворота на весь экран', async () => {
    const focusIndices = { indices: [1, 2, 3], token: 1 }
    const utils = await render(<TripPlanRouteMap route={route} focusIndices={focusIndices} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    const dayFits = () =>
      mockFitBounds.mock.calls.filter(([bounds]) => (bounds as { positions: unknown[] }).positions.length === 3)
    expect(dayFits()).toHaveLength(1)

    await utils.rerender(<TripPlanRouteMap route={[...route]} focusIndices={focusIndices} />)
    fireEvent.click(utils.getByLabelText(EXPAND))

    expect(dayFits()).toHaveLength(1)

    await utils.rerender(<TripPlanRouteMap route={route} focusIndices={{ indices: [1, 2, 3], token: 2 }} />)
    expect(dayFits()).toHaveLength(2)
  })

  it('точки без пригодных координат кадр не трогают', async () => {
    const broken: RoutePoint[] = [
      ...route,
      { ...point(4, 0, 0), coordinates: null },
    ]
    const utils = await render(<TripPlanRouteMap route={broken} />)
    await waitFor(() => utils.getByLabelText(EXPAND))
    mockFitBounds.mockClear()
    mockSetView.mockClear()

    await utils.rerender(<TripPlanRouteMap route={broken} focusIndices={{ indices: [4], token: 1 }} />)

    expect(mockFitBounds).not.toHaveBeenCalled()
    expect(mockSetView).not.toHaveBeenCalled()
  })
})

let web: WebMapTestRuntime<typeof TripPlanRouteMap>
beforeAll(() => {
  web = createWebMapTestRuntime(React, () => require('@/components/trips/planning/TripPlanRouteMap.web').default)
  TripPlanRouteMap = web.subject
  ;({ fireEvent, render, waitFor } = web)
  act = React.act
  expect.extend(web.matchers)
})
afterEach(() => web.cleanup())
afterAll(() => expect.extend(require('@testing-library/react-native/matchers')))
