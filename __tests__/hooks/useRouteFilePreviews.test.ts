import { renderHook, waitFor, act } from '@testing-library/react-native'
import { Platform } from 'react-native'

import i18n from '@/i18n/instance'
import { useRouteFilePreviews } from '@/hooks/useRouteFilePreviews'

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: jest.fn(() => ({
    primary: '#111',
    info: '#222',
    success: '#333',
    warning: '#444',
    accent: '#555',
    primaryDark: '#666',
    infoDark: '#777',
    successDark: '#888',
    warningDark: '#999',
    accentDark: '#aaa',
  })),
}))

jest.mock('@/hooks/useTravelRouteFiles', () => ({
  useTravelRouteFiles: jest.fn(() => ({
    data: [],
    isLoading: false,
    isFetching: false,
  })),
}))

jest.mock('@/api/travelRoutes', () => ({
  downloadTravelRouteFileBlob: jest.fn(),
}))

jest.mock('@/utils/routeFileElevation', () => ({
  addMissingRouteElevation: jest.fn(async (preview) => preview),
}))

jest.mock('@/utils/routeFileParser', () => ({
  buildElevationProfile: jest.fn(() => []),
  parseRouteFileGeometry: jest.fn(() => ({
    hasIndependentPoints: false,
    lines: [],
    points: [],
  })),
  // Identity for these clean-track fixtures; the real fn only strips teleport
  // fragments, which none of these previews contain.
  sanitizeRoutePreview: jest.fn((preview) => preview),
}))

const { useTravelRouteFiles } = jest.requireMock('@/hooks/useTravelRouteFiles') as {
  useTravelRouteFiles: jest.Mock
}
const { downloadTravelRouteFileBlob } = jest.requireMock('@/api/travelRoutes') as {
  downloadTravelRouteFileBlob: jest.Mock
}
const { addMissingRouteElevation } = jest.requireMock('@/utils/routeFileElevation') as {
  addMissingRouteElevation: jest.Mock
}
const { buildElevationProfile, parseRouteFileGeometry } = jest.requireMock('@/utils/routeFileParser') as {
  buildElevationProfile: jest.Mock
  parseRouteFileGeometry: jest.Mock
}

describe('useRouteFilePreviews', () => {
  const originalPlatform = Platform.OS

  beforeEach(() => {
    jest.clearAllMocks()
    ;(Platform as any).OS = 'web'
    useTravelRouteFiles.mockReturnValue({
      data: [],
      isLoading: false,
      isFetching: false,
    })
    parseRouteFileGeometry.mockReturnValue({
      hasIndependentPoints: false,
      lines: [],
      points: [],
    })
    buildElevationProfile.mockReturnValue([])
    addMissingRouteElevation.mockImplementation(async (preview) => preview)
  })

  afterEach(() => {
    ;(Platform as any).OS = originalPlatform
  })

  it('enables route files query on web before the map is opened when travel id exists', async () => {
    await renderHook(() =>
      useRouteFilePreviews({
        travelId: 528,
        canRenderHeavy: true,
        shouldRender: false,
        shouldForceRenderMap: false,
      }),
    )

    expect(useTravelRouteFiles).toHaveBeenCalledWith(528, {
      enabled: true,
    })
  })

  it('translates completed preview labels without downloading/parsing tracks again', async () => {
    const theme = jest.requireMock('@/hooks/useTheme').useThemedColors as jest.Mock
    const colors = theme()
    theme.mockReturnValue(colors)
    const sourceLine = [{ coord: '50,19' }, { coord: '50.1,19.1' }]
    useTravelRouteFiles.mockReturnValue({ data: [{ id: 77, original_name: 'route.gpx', ext: 'gpx' }], isLoading: false, isFetching: false })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<gpx/>' })
    parseRouteFileGeometry.mockReturnValue({ hasIndependentPoints: false, lines: [sourceLine, sourceLine], points: [] })
    const { result, rerender } = await renderHook(() => useRouteFilePreviews({ travelId: 88, canRenderHeavy: true, shouldRender: true, shouldForceRenderMap: false }))
    await waitFor(() => expect(result.current.routePreviewItems).toHaveLength(2))
    const downloads = downloadTravelRouteFileBlob.mock.calls.length
    const parses = parseRouteFileGeometry.mock.calls.length
    const initialItems = result.current.routePreviewItems
    await rerender({})
    expect(result.current.routePreviewItems).toBe(initialItems)
    try {
      await act(async () => { await i18n.changeLanguage('en') })
      expect(result.current.routePreviewItems[0].label).toBe('route.gpx • track 1')
      expect(result.current.routePreviewItems[1].label).toBe('route.gpx • track 2')
      const translatedItems = result.current.routePreviewItems
      await rerender({})
      expect(result.current.routePreviewItems).toBe(translatedItems)
      expect(downloadTravelRouteFileBlob).toHaveBeenCalledTimes(downloads)
      expect(parseRouteFileGeometry).toHaveBeenCalledTimes(parses)
    } finally { await act(async () => { await i18n.changeLanguage('ru') }) }
  })

  it('uses explicit source segments instead of a flattened server preview', async () => {
    const lines = [
      [{ coord: '50,20' }, { coord: '50.001,20' }],
      [{ coord: '50.007,20' }, { coord: '50.008,20' }],
    ];
    useTravelRouteFiles.mockReturnValue({
      data: [{ id: 77, original_name: 'route.gpx', ext: 'gpx', preview: { linePoints: lines.flat(), elevationProfile: [] } }],
      isLoading: false, isFetching: false,
    });
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<gpx/>' });
    parseRouteFileGeometry.mockReturnValue({ hasIndependentPoints: false, lines, points: [] });
    const { result } = await renderHook(() => useRouteFilePreviews({ travelId: 88, canRenderHeavy: true, shouldRender: true, shouldForceRenderMap: false }));
    await waitFor(() => expect(result.current.routePreviewItems.map(item => item.preview.linePoints)).toEqual(lines));
  });

  it('reports loading while route files request is still in flight', async () => {
    useTravelRouteFiles.mockReturnValue({
      data: [],
      isLoading: true,
      isFetching: false,
    })

    const { result } = await renderHook(() =>
      useRouteFilePreviews({
        travelId: 528,
        canRenderHeavy: true,
        shouldRender: false,
        shouldForceRenderMap: false,
      }),
    )

    expect(result.current.isRoutePreviewLoading).toBe(true)
  })

  it('waits for terrain elevation before publishing a height-less KML preview', async () => {
    const sourceLine = [{ coord: '49.81,6.42' }, { coord: '49.82,6.43' }]
    const enriched = {
      linePoints: [{ coord: '49.81,6.42', elevation: 165 }, { coord: '49.82,6.43', elevation: 210 }],
      elevationProfile: [{ distanceKm: 0, elevationM: 165 }, { distanceKm: 1.3, elevationM: 210 }],
    }
    useTravelRouteFiles.mockReturnValue({
      data: [{ id: 44, original_name: 'Mullerthal_Trail_Route_1.kml', ext: 'kml' }],
      isLoading: false,
      isFetching: false,
    })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<kml/>' })
    parseRouteFileGeometry.mockReturnValue({ hasIndependentPoints: false, lines: [sourceLine], points: [] })
    let finishElevation!: (preview: typeof enriched) => void
    addMissingRouteElevation.mockImplementationOnce(() => new Promise((resolve) => { finishElevation = resolve }))
    const { result } = await renderHook(() => useRouteFilePreviews({
      travelId: 761, canRenderHeavy: true, shouldRender: true, shouldForceRenderMap: false,
    }))
    await waitFor(() => expect(addMissingRouteElevation.mock.calls[0]?.[0]).toEqual({ linePoints: sourceLine, elevationProfile: [] }))
    expect(result.current.isRoutePreviewLoading).toBe(true)
    expect(result.current.isRoutePreviewReady).toBe(false)
    expect(result.current.routePreviewItems).toEqual([])
    await act(async () => { finishElevation(enriched) })
    await waitFor(() => expect(result.current.isRoutePreviewReady).toBe(true))
    expect(result.current.primaryRoutePreview).toEqual(enriched)
    expect(result.current.isRoutePreviewLoading).toBe(false)
  })

  it('uses server preview only after source XML confirms a line-only file', async () => {
    const serverPreview = {
      linePoints: [
        { coord: '49.28,19.84', elevation: 905 },
        { coord: '49.24,19.79', elevation: 1145 },
      ],
      elevationProfile: [
        { distanceKm: 0, elevationM: 905 },
        { distanceKm: 7.48, elevationM: 1145 },
      ],
    }
    useTravelRouteFiles.mockReturnValue({
      data: [
        {
          id: 18,
          original_name: 'route.gpx',
          ext: 'gpx',
          preview: serverPreview,
        },
      ],
      isLoading: false,
      isFetching: false,
    })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<gpx/>' })
    parseRouteFileGeometry.mockReturnValue({
      hasIndependentPoints: false,
      lines: [serverPreview.linePoints],
      points: [],
    })

    const { result } = await renderHook(() =>
      useRouteFilePreviews({
        travelId: 563,
        canRenderHeavy: true,
        shouldRender: true,
        shouldForceRenderMap: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.primaryRoutePreview).toEqual(serverPreview)
    })
    expect(downloadTravelRouteFileBlob).toHaveBeenCalledWith(563, 18)
    expect(parseRouteFileGeometry).toHaveBeenCalledWith('<gpx/>', 'gpx')
  })

  it('uses the actual gx track source instead of incompatible legacy server preview', async () => {
    const sourceLine = [{ coord: '50,19', elevation: 200 }, { coord: '50.01,19.01', elevation: 210 }]
    const serverPreview = { linePoints: [{ coord: '0,0' }, { coord: '0,1' }], elevationProfile: [] }
    useTravelRouteFiles.mockReturnValue({ data: [{ id: 45, original_name: 'recording.kml', ext: 'kml', preview: serverPreview }], isLoading: false, isFetching: false })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<kml/>' })
    parseRouteFileGeometry.mockReturnValue({ hasIndependentPoints: false, requiresSourcePreview: true, lines: [sourceLine], points: [] })
    const { result } = await renderHook(() => useRouteFilePreviews({ travelId: 762, canRenderHeavy: true, shouldRender: true, shouldForceRenderMap: false }))
    await waitFor(() => expect(result.current.primaryRoutePreview?.linePoints).toEqual(sourceLine))
  })

  it('falls back to download+parse when the server preview is absent (old deployments)', async () => {
    const parsedPreview = {
      linePoints: [
        { coord: '49.28,19.84', elevation: 905 },
        { coord: '49.24,19.79', elevation: 1145 },
      ],
      elevationProfile: [
        { distanceKm: 0, elevationM: 905 },
        { distanceKm: 7.48, elevationM: 1145 },
      ],
    }
    useTravelRouteFiles.mockReturnValue({
      data: [{ id: 18, original_name: 'route.gpx', ext: 'gpx' }],
      isLoading: false,
      isFetching: false,
    })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<gpx/>' })
    parseRouteFileGeometry.mockReturnValue({
      hasIndependentPoints: false,
      lines: [parsedPreview.linePoints],
      points: [],
    })
    buildElevationProfile.mockReturnValue(parsedPreview.elevationProfile)

    const { result } = await renderHook(() =>
      useRouteFilePreviews({
        travelId: 563,
        canRenderHeavy: true,
        shouldRender: true,
        shouldForceRenderMap: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.primaryRoutePreview).toEqual(parsedPreview)
    })
    expect(downloadTravelRouteFileBlob).toHaveBeenCalledWith(563, 18)
  })

  it('turns a point-only file into named markers and ignores a false server line', async () => {
    const falseServerPreview = {
      linePoints: [{ coord: '50.01,19.81' }, { coord: '50.02,19.82' }],
      elevationProfile: [
        { distanceKm: 0, elevationM: 0 },
        { distanceKm: 250, elevationM: 0 },
      ],
    }
    useTravelRouteFiles.mockReturnValue({
      data: [
        {
          id: 31,
          original_name: 'parks.kml',
          ext: 'kml',
          preview: falseServerPreview,
        },
      ],
      isLoading: false,
      isFetching: false,
    })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<kml/>' })
    parseRouteFileGeometry.mockReturnValue({
      hasIndependentPoints: true,
      lines: [],
      points: [
        { coord: '50.01,19.81', name: 'Park 1' },
        { coord: '50.02,19.82', name: 'Park 2' },
      ],
    })

    const { result } = await renderHook(() =>
      useRouteFilePreviews({
        travelId: 737,
        canRenderHeavy: true,
        shouldRender: true,
        shouldForceRenderMap: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.routeFilePoints).toHaveLength(2)
    })
    expect(result.current.routeFilePoints).toEqual([
      { id: 'route-file-31-point-0', coord: '50.01,19.81', name: 'Park 1' },
      { id: 'route-file-31-point-1', coord: '50.02,19.82', name: 'Park 2' },
    ])
    expect(result.current.routePreviewItems).toEqual([])
    expect(result.current.primaryRoutePreview).toBeNull()
  })

  it('uses source lines for a mixed file so independent points never enter the route', async () => {
    const contaminatedServerPreview = {
      linePoints: [{ coord: '50,19' }, { coord: '52.1,23.7' }, { coord: '52.2,23.8' }],
      elevationProfile: [],
    }
    const sourceLine = [{ coord: '52.1,23.7' }, { coord: '52.2,23.8' }]
    useTravelRouteFiles.mockReturnValue({
      data: [
        {
          id: 32,
          original_name: 'mixed.gpx',
          ext: 'gpx',
          preview: contaminatedServerPreview,
        },
      ],
      isLoading: false,
      isFetching: false,
    })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<gpx/>' })
    parseRouteFileGeometry.mockReturnValue({
      hasIndependentPoints: true,
      lines: [sourceLine],
      points: [{ coord: '50,19', name: 'POI' }],
    })

    const { result } = await renderHook(() =>
      useRouteFilePreviews({
        travelId: 738,
        canRenderHeavy: true,
        shouldRender: true,
        shouldForceRenderMap: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.primaryRoutePreview?.linePoints).toEqual(sourceLine)
    })
    expect(result.current.primaryRoutePreview?.linePoints).not.toEqual(contaminatedServerPreview.linePoints)
    expect(result.current.routeFilePoints).toHaveLength(1)
  })

  it('disqualifies the server preview for an unnamed structural point', async () => {
    const serverPreview = {
      linePoints: [{ coord: '50,19' }, { coord: '52.1,23.7' }, { coord: '52.2,23.8' }],
      elevationProfile: [],
    }
    const sourceLine = [{ coord: '52.1,23.7' }, { coord: '52.2,23.8' }]
    useTravelRouteFiles.mockReturnValue({
      data: [
        {
          id: 33,
          original_name: 'unnamed-point.gpx',
          ext: 'gpx',
          preview: serverPreview,
        },
      ],
      isLoading: false,
      isFetching: false,
    })
    downloadTravelRouteFileBlob.mockResolvedValue({ text: '<gpx/>' })
    parseRouteFileGeometry.mockReturnValue({
      hasIndependentPoints: true,
      lines: [sourceLine],
      points: [],
    })

    const { result } = await renderHook(() =>
      useRouteFilePreviews({
        travelId: 739,
        canRenderHeavy: true,
        shouldRender: true,
        shouldForceRenderMap: false,
      }),
    )

    await waitFor(() => {
      expect(result.current.primaryRoutePreview?.linePoints).toEqual(sourceLine)
    })
    expect(result.current.primaryRoutePreview?.linePoints).not.toEqual(serverPreview.linePoints)
    expect(result.current.routeFilePoints).toEqual([])
  })
})
