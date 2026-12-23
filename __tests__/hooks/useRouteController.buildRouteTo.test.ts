import { act, renderHook } from '@testing-library/react-native'

const mockRequestCollapse = jest.fn()
const mockRequestPanelCollapse = jest.fn()
const mockFocusOnCoord = jest.fn()
const mockOpenPopupForCoord = jest.fn()
const mockSetMode = jest.fn()
const mockClearRoute = jest.fn()
const mockStartRouteTo = jest.fn((): { ok: true } | { ok: false; error: string } => ({ ok: true }))
const mockSetEndpoint = jest.fn((..._args: unknown[]) => mockSetEndpointResult)
let mockSetEndpointResult: { ok: true } | { ok: false; error: string } = { ok: true }

let mockBottomSheetState: 'collapsed' | 'quarter' | 'half' | 'full' = 'half'
let mockStorePoints: any[] = []

jest.mock('@/stores/bottomSheetStore', () => ({
  useBottomSheetStore: {
    getState: () => ({
      state: mockBottomSheetState,
      requestCollapse: mockRequestCollapse,
    }),
  },
}))

jest.mock('@/stores/mapPanelStore', () => ({
  useMapPanelStore: {
    getState: () => ({
      requestCollapse: mockRequestPanelCollapse,
    }),
  },
}))

jest.mock('@/hooks/useRouteStoreAdapter', () => ({
  useRouteStoreAdapter: () => ({
    mode: 'radius',
    setMode: mockSetMode,
    transportMode: 'car',
    setTransportMode: jest.fn(),
    routePoints: [],
    startAddress: '',
    endAddress: '',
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
    points: [],
    isBuilding: false,
    error: null,
    setBuilding: jest.fn(),
    setError: jest.fn(),
    updatePoint: jest.fn(),
    removePoint: jest.fn(),
    swapStartEnd: jest.fn(),
    clearRoute: mockClearRoute,
  }),
}))

jest.mock('@/stores/routeStore', () => ({
  useRouteStore: {
    getState: () => ({
      points: mockStorePoints,
      setEndpoint: mockSetEndpoint,
      startRouteTo: mockStartRouteTo,
    }),
  },
}))

jest.mock('@/utils/logger', () => ({
  logMessage: jest.fn(),
}))

const mockShowRoutePointAddedToast = jest.fn()
const mockShowRoutePointRejectedToast = jest.fn()
jest.mock('@/utils/mapToasts', () => ({
  showRoutePointAddedToast: (...args: unknown[]) => mockShowRoutePointAddedToast(...args),
  showRoutePointRejectedToast: (...args: unknown[]) => mockShowRoutePointRejectedToast(...args),
}))

import { useRouteController } from '@/hooks/map/useRouteController'

describe('useRouteController.buildRouteTo', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockBottomSheetState = 'half'
    mockRequestCollapse.mockClear()
    mockRequestPanelCollapse.mockClear()
    mockFocusOnCoord.mockClear()
    mockOpenPopupForCoord.mockClear()
    mockSetMode.mockClear()
    mockClearRoute.mockClear()
    mockStartRouteTo.mockReset().mockReturnValue({ ok: true })
    mockSetEndpoint.mockClear()
    mockShowRoutePointAddedToast.mockClear()
    mockShowRoutePointRejectedToast.mockClear()
    mockSetEndpointResult = { ok: true }
    mockStorePoints = []
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('ignores malformed coordinate text before map focus or route mutation', async () => {
    const { result } = await renderHook(() => useRouteController({
      mapUiApi: { focusOnCoord: mockFocusOnCoord, openPopupForCoord: mockOpenPopupForCoord },
    }));
    await act(() => {
      result.current.focusPlace({ coord: '5 0;20' } as any);
      result.current.buildRouteTo({ coord: '5 0x;20junk' } as any);
      result.current.addRoutePointFromTravel({ coord: '50,20junk' } as any);
      jest.advanceTimersByTime(600);
    });
    expect(mockFocusOnCoord).not.toHaveBeenCalled();
    expect(mockOpenPopupForCoord).not.toHaveBeenCalled();
    expect(mockStartRouteTo).not.toHaveBeenCalled();
    expect(mockSetEndpoint).not.toHaveBeenCalled();
  });

  it('uses the exact popup key once for a linked place', async () => {
    const { result } = await renderHook(() => useRouteController({
      mapUiApi: { focusOnCoord: mockFocusOnCoord, openPopupForCoord: mockOpenPopupForCoord },
    }));

    await act(() => {
      result.current.focusPlace({ coord: '53.9793698, 26.9763966' } as any, 'point:356');
      jest.advanceTimersByTime(520);
    });

    expect(mockFocusOnCoord).toHaveBeenCalledWith('53.979370,26.976397', { zoom: 16 });
    expect(mockOpenPopupForCoord.mock.calls).toEqual([['53.979370,26.976397', 'point:356']]);
  });

  it('collapses the mobile bottom sheet before opening a popup for the target point', async () => {
    const { result } = await renderHook(() =>
      useRouteController({
        mapUiApi: {
          focusOnCoord: mockFocusOnCoord,
          openPopupForCoord: mockOpenPopupForCoord,
        } as any,
      })
    )

    await act(() => {
      result.current.buildRouteTo({ coord: '50.0619474, 19.9368564' } as any)
    })

    expect(mockRequestPanelCollapse).toHaveBeenCalledTimes(1)
    expect(mockFocusOnCoord).toHaveBeenCalledWith('50.061947,19.936856', { zoom: 14 })

    await act(() => {
      jest.advanceTimersByTime(519)
    })
    expect(mockOpenPopupForCoord).not.toHaveBeenCalled()

    await act(() => {
      jest.advanceTimersByTime(1)
    })
    expect(mockOpenPopupForCoord).toHaveBeenCalledWith('50.0619474,19.9368564')
    expect(mockOpenPopupForCoord).toHaveBeenCalledWith('50.0619474, 19.9368564')
    expect(mockOpenPopupForCoord).toHaveBeenCalledWith('50.061947,19.936856')
  })

  it('switches to route mode and creates start/end points from origin to swiped place', async () => {
    const { result } = await renderHook(() =>
      useRouteController({
        originCoordinates: { latitude: 53.9, longitude: 27.5667 },
        mapUiApi: {
          focusOnCoord: mockFocusOnCoord,
          openPopupForCoord: mockOpenPopupForCoord,
        } as any,
      })
    )

    await act(() => {
      result.current.buildRouteTo({
        coord: '50.0619474, 19.9368564',
        address: 'Krakow place',
      } as any)
    })

    expect(mockStartRouteTo).toHaveBeenCalledWith(
      { coordinates: { lat: 50.0619474, lng: 19.9368564 }, address: 'Krakow place' },
      { coordinates: { lat: 53.9, lng: 27.5667 }, address: 'Мое местоположение' },
    )
  })

  it('does not request collapse when the bottom sheet is already collapsed', async () => {
    mockBottomSheetState = 'collapsed'

    const { result } = await renderHook(() =>
      useRouteController({
        mapUiApi: {
          focusOnCoord: mockFocusOnCoord,
          openPopupForCoord: mockOpenPopupForCoord,
        } as any,
      })
    )

    await act(() => {
      result.current.buildRouteTo({ coord: '50.0619474, 19.9368564' } as any)
      jest.advanceTimersByTime(420)
    })

    expect(mockRequestCollapse).not.toHaveBeenCalled()
    expect(mockOpenPopupForCoord).toHaveBeenCalled()
  })

  it('adds a tapped place as a route point without opening a popup', async () => {
    const { result } = await renderHook(() =>
      useRouteController({
        mapUiApi: {
          focusOnCoord: mockFocusOnCoord,
          openPopupForCoord: mockOpenPopupForCoord,
        } as any,
      })
    )

    await act(() => {
      result.current.addRoutePointFromTravel({
        coord: '50.0619474, 19.9368564',
        address: 'Krakow place',
      } as any)
      jest.runOnlyPendingTimers()
    })

    expect(mockSetMode).toHaveBeenCalledWith('route')
    expect(mockSetEndpoint).toHaveBeenCalledWith(
      'start',
      { lat: 50.0619474, lng: 19.9368564 },
      'Krakow place',
      undefined,
    )
    expect(mockShowRoutePointAddedToast).toHaveBeenCalledWith(1, true)
    expect(mockFocusOnCoord).toHaveBeenCalledWith(
      '50.061947,19.936856',
      expect.objectContaining({ zoom: expect.any(Number) }),
    )
    expect(mockOpenPopupForCoord).not.toHaveBeenCalled()
  })

  // #3598: отказ валидатора показывается, а не подменяется тостом «Точка добавлена».
  it('reports a rejected route point instead of claiming it was added', async () => {
    mockStorePoints = [{ id: 'start', coordinates: { lat: 50.0619, lng: 19.9368 } }]
    mockSetEndpointResult = { ok: false, error: 'Точка слишком близко к "Старт" (12 м)' }
    const { result } = await renderHook(() =>
      useRouteController({ mapUiApi: { focusOnCoord: mockFocusOnCoord, openPopupForCoord: mockOpenPopupForCoord } as any })
    )

    await act(() => {
      result.current.addRoutePointFromTravel({ coord: '50.0619474, 19.9368564', address: 'Krakow place' } as any)
      jest.runOnlyPendingTimers()
    })

    expect(mockSetEndpoint).toHaveBeenCalledWith('end', { lat: 50.0619474, lng: 19.9368564 }, 'Krakow place', undefined)
    expect(mockShowRoutePointRejectedToast).toHaveBeenCalledWith('Точка слишком близко к "Старт" (12 м)')
    expect(mockShowRoutePointAddedToast).not.toHaveBeenCalled()
  })

  it('reports a refused destination when building a route from the current location', async () => {
    mockStartRouteTo.mockReturnValueOnce({ ok: false, error: 'Точка слишком близко' })
    const { result } = await renderHook(() => useRouteController({
      originCoordinates: { latitude: 50.0619, longitude: 19.9368 },
      mapUiApi: null,
    }))

    await act(() => {
      result.current.buildRouteTo({ coord: '50.0619474, 19.9368564', address: 'Krakow place' } as any)
    })

    expect(mockShowRoutePointRejectedToast).toHaveBeenCalledWith('Точка слишком близко')
    expect(mockClearRoute).not.toHaveBeenCalled()
  })

  it('validates a replacement before clearing waypoints from a saved route', async () => {
    mockStorePoints = [{ id: 'start' }, { id: 'waypoint' }, { id: 'end' }]
    mockSetEndpointResult = { ok: false, error: 'Точка слишком близко' }
    const { result } = await renderHook(() => useRouteController({ mapUiApi: null }))

    await act(() => {
      result.current.addRoutePointFromTravel({ coord: '50.0619474, 19.9368564', address: 'Krakow place' } as any)
    })

    expect(mockSetEndpoint).toHaveBeenCalledWith('end', { lat: 50.0619474, lng: 19.9368564 }, 'Krakow place', { clearWaypoints: true })
    expect(mockClearRoute).not.toHaveBeenCalled()
    expect(mockShowRoutePointRejectedToast).toHaveBeenCalledWith('Точка слишком близко')
  })
  it('acknowledges guarded URL focus only when dispatched and prevents stale popup timers', async () => {
    const { result } = await renderHook(() => useRouteController({
      mapUiApi: { focusOnCoord: mockFocusOnCoord, openPopupForCoord: mockOpenPopupForCoord },
    }))
    let active = true
    expect(result.current.focusPlace({ coord: '52,21' }, 'point:42', () => active)).toBe(true)
    active = false
    await act(() => jest.runOnlyPendingTimers())
    expect(mockOpenPopupForCoord).not.toHaveBeenCalled()
    expect(result.current.focusPlace({ coord: '52,21' }, undefined, () => active)).toBe(false)
    active = true
    expect(result.current.focusPlace({ coord: '53,21' }, undefined, () => active)).toBe(true)
    await act(() => jest.runOnlyPendingTimers())
    expect(mockOpenPopupForCoord).toHaveBeenCalledWith('53,21')
    mockFocusOnCoord.mockImplementationOnce(() => { throw new Error('not ready') })
    expect(result.current.focusPlace({ coord: '54,21' }, 'point:43', () => active)).toBe(false)
  })

})
