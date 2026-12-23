import { generateStaticMapUrl, generateLeafletRouteSnapshot } from '@/utils/mapImageGenerator'

// The Leaflet lifecycle tests exercise the real ownership boundary but
// mock rasterization, whose DOM/pixel guards have independent browser coverage.
const mockOwnedCapture = jest.fn()
const mockNormalizeDarkPane = jest.fn()
const mockMapRemove = jest.fn()
const mockFitBounds = jest.fn()
const mockTileLayerOn = jest.fn()

const mockLeaflet = {
  map: jest.fn((_container?: HTMLElement) => ({
    fitBounds: mockFitBounds,
    remove: mockMapRemove,
  })),
  tileLayer: jest.fn(() => {
    const layer: any = {
      addTo: jest.fn().mockReturnThis(),
      on: mockTileLayerOn.mockImplementation((event: string, cb: () => void) => {
        if (event === 'load') {
          cb()
        }
        return layer
      }),
    }
    return layer
  }),
  latLng: jest.fn((lat: number, lng: number) => ({ lat, lng })),
  latLngBounds: jest.fn((coords: any[]) => ({ coords, isValid: jest.fn(() => true) })),
  divIcon: jest.fn((icon: any) => icon),
  marker: jest.fn(() => ({ addTo: jest.fn() })),
  polyline: jest.fn(() => ({ addTo: jest.fn() })),
}

jest.mock('leaflet', () => ({
  __esModule: true,
  default: mockLeaflet,
  ...mockLeaflet,
}))

jest.mock('@/utils/mapSnapshot/leafletRasterCompositor', () => ({
  captureOwnedLeafletRaster: (...args: unknown[]) => mockOwnedCapture(...args),
  normalizeOwnedDarkTilePane: (...args: unknown[]) => mockNormalizeDarkPane(...args),
}))

describe('generateStaticMapUrl', () => {
  const points = [
    { name: 'Moscow', lat: 55.75, lng: 37.61 },
    { name: 'SPB', lat: 59.93, lng: 30.31 },
  ]

  it('returns empty string when no points provided', () => {
    expect(generateStaticMapUrl([], {})).toBe('')
  })

  it('returns empty string without API key (dead OSM fallback removed)', () => {
    const url = generateStaticMapUrl(points, { width: 400, height: 300, zoom: 10 })
    expect(url).toBe('')
  })

  it('generates Google Maps URL when apiKey is provided', () => {
    const url = generateStaticMapUrl(points, { zoom: 8, apiKey: 'test-key' })
    expect(url).toContain('maps.googleapis.com')
    expect(url).toContain('test-key')
    expect(url).toContain('55.75')
  })
})

describe('generateLeafletRouteSnapshot', () => {
  beforeEach(() => {
    mockOwnedCapture.mockReset().mockReturnValue('data:image/png;base64,owned')
    mockNormalizeDarkPane.mockReset().mockReturnValue(true)
  })
  afterEach(() => {
    jest.useRealTimers()
    jest.clearAllTimers()
    mockMapRemove.mockClear()
    mockFitBounds.mockClear()
    mockTileLayerOn.mockClear()
    delete (window as any).L
  })

  it('returns null when no points provided', async () => {
    expect(await generateLeafletRouteSnapshot([])).toBeNull()
  })

  it('creates off-screen map snapshot and cleans up DOM', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    mockOwnedCapture.mockImplementation((container: HTMLElement, width: number, height: number, owner: HTMLElement) => {
      expect(owner).toBe(container)
      expect(container.isConnected).toBe(true)
      expect(width).toBe(320)
      expect(height).toBe(180)
      const attribution = container.querySelector('[data-testid="map-snapshot-attribution"]')
      expect(attribution?.textContent).toBe('© OpenStreetMap contributors')
      expect((attribution as HTMLElement | null)?.dataset.sourceAttribution).toContain(
        'openstreetmap.org/copyright',
      )
      return 'data:image/png;base64,leaflet'
    })

    const promise = generateLeafletRouteSnapshot(
      [
        { lat: 10, lng: 20 },
        { lat: 11, lng: 22 },
      ],
      { width: 320, height: 180, zoom: 9 }
    )

    await jest.advanceTimersByTimeAsync(7000)
    const result = await promise

    expect(result).toBe('data:image/png;base64,leaflet')
    expect(mockLeaflet.map).toHaveBeenCalled()
    expect(mockLeaflet.tileLayer).toHaveBeenCalledWith(
      expect.stringContaining('/proxy/tiles/osm/{z}/{x}/{y}.png'),
      expect.objectContaining({
        crossOrigin: 'anonymous',
        maxZoom: 19,
      }),
    )
    expect(mockMapRemove).toHaveBeenCalled()
    expect(document.querySelector('[id^="metravel-map-snapshot-"]')).toBeNull()
  })

  it('never captures a foreign live article map, including when own raster is refused', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    const foreignSection = document.createElement('section')
    foreignSection.dataset.mapForPdf = '1'
    const foreign = document.createElement('div')
    foreign.className = 'leaflet-container'
    foreign.textContent = 'Unrelated article route A'
    Object.defineProperties(foreign, {
      clientWidth: { value: 720 },
      clientHeight: { value: 360 },
    })
    foreignSection.appendChild(foreign)
    document.body.appendChild(foreignSection)
    const points = [{lat: 51, lng: 18, label: 'Own quest B'}]
    const options = {width: 325, height: 185, showLabels: true}
    mockOwnedCapture.mockReturnValueOnce(null)
    try {
      const first = generateLeafletRouteSnapshot(points, options)
      await jest.advanceTimersByTimeAsync(7000)
      expect(await first).toBeNull()
      const second = generateLeafletRouteSnapshot(points, options)
      await jest.advanceTimersByTimeAsync(7000)
      expect(await second).toBe('data:image/png;base64,owned')
      expect(mockOwnedCapture).toHaveBeenCalledTimes(2)
      for (const [container, width, height, owner] of mockOwnedCapture.mock.calls) {
        expect(container).not.toBe(foreign)
        expect(container).toBe(owner)
        expect([width, height]).toEqual([325, 185])
        expect(container.isConnected).toBe(false)
      }
      expect(mockLeaflet.latLng).toHaveBeenCalledWith(51, 18)
      expect(foreignSection.contains(foreign)).toBe(true)
      expect(foreign.textContent).toBe('Unrelated article route A')
      expect(mockMapRemove).toHaveBeenCalledTimes(2)
    } finally {
      foreignSection.remove()
    }
  })

  it('refuses zero ready requested tiles but admits partial tiles to the owned compositor', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    const withTiles = (ready: boolean) => (container?: HTMLElement) => {
      const tiles = document.createElement('div')
      tiles.className = 'leaflet-tile-pane'
      for (const complete of [false, ready]) {
        const image = document.createElement('img')
        image.className = 'leaflet-tile'
        Object.defineProperties(image, {
          complete: {value: complete},
          naturalWidth: {value: complete ? 256 : 0},
        })
        tiles.appendChild(image)
      }
      container!.appendChild(tiles)
      return {fitBounds: mockFitBounds, remove: mockMapRemove}
    }
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const snapshot = () => generateLeafletRouteSnapshot([{lat: 52, lng: 18}], {width: 326, height: 186})
    try {
      mockLeaflet.map.mockImplementationOnce(withTiles(false))
      const none = snapshot()
      await jest.advanceTimersByTimeAsync(7000)
      expect(await none).toBeNull()
      expect(mockOwnedCapture).not.toHaveBeenCalled()

      mockLeaflet.map.mockImplementationOnce(withTiles(true))
      const partial = snapshot()
      await jest.advanceTimersByTimeAsync(7000)
      expect(await partial).toBe('data:image/png;base64,owned')
      expect(mockOwnedCapture).toHaveBeenCalledTimes(1)
      expect(mockMapRemove).toHaveBeenCalledTimes(2)
      expect(document.querySelector('[id^="metravel-map-snapshot-"]')).toBeNull()
    } finally {
      warn.mockRestore()
    }
  })

  it('uses locally installed leaflet in test env without globals', async () => {
    jest.useFakeTimers()

    const promise = generateLeafletRouteSnapshot(
      [
        { lat: 10, lng: 20 },
        { lat: 11, lng: 22 },
      ],
      { width: 321, height: 181, zoom: 9 }
    )

    await jest.advanceTimersByTimeAsync(7000)
    const result = await promise

    expect(result).toBe('data:image/png;base64,owned')
    expect(mockLeaflet.map).toHaveBeenCalled()
    expect(document.getElementById('metravel-leaflet-snapshot-styles')).not.toBeNull()
  })

  it('creates snapshot for route line even when there are no point markers', async () => {
    jest.useFakeTimers()

    const promise = generateLeafletRouteSnapshot([], {
      width: 320,
      height: 180,
      zoom: 9,
      routeLine: [
        [10, 20],
        [11, 22],
      ],
    })

    await jest.advanceTimersByTimeAsync(7000)
    const result = await promise

    expect(result).toBe('data:image/png;base64,owned')
    expect(mockLeaflet.polyline).toHaveBeenCalled()
    expect(mockFitBounds).toHaveBeenCalled()
  })

  it('renders numbered markers without text callouts when labels are disabled', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    mockOwnedCapture.mockReturnValue('data:image/png;base64,number-only')

    const divIconCallIndex = mockLeaflet.divIcon.mock.calls.length
    const promise = generateLeafletRouteSnapshot(
      [{ lat: 10, lng: 20, label: 'This label must not be rendered' }],
      { width: 323, height: 183, zoom: 9, showLabels: false },
    )

    await jest.advanceTimersByTimeAsync(7000)
    expect(await promise).toBe('data:image/png;base64,number-only')

    const iconHtml = mockLeaflet.divIcon.mock.calls[divIconCallIndex]?.[0]?.html
    expect(iconHtml).toContain('>1</div>')
    expect(iconHtml).not.toContain('This label must not be rendered')
  })

  it('does not reuse cache when routeLine changes for same points', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet

    let imageSeq = 0
    mockOwnedCapture.mockImplementation(() => `data:image/png;base64,leaflet-${++imageSeq}`)

    const points = [
      { lat: 10, lng: 20, label: 'A' },
      { lat: 11, lng: 22, label: 'B' },
    ]

    const firstPromise = generateLeafletRouteSnapshot(points, {
      width: 320,
      height: 180,
      zoom: 9,
      routeLine: [
        [10, 20],
        [11, 22],
      ],
    })
    await jest.advanceTimersByTimeAsync(7000)
    const first = await firstPromise

    const secondPromise = generateLeafletRouteSnapshot(points, {
      width: 320,
      height: 180,
      zoom: 9,
      routeLine: [
        [10, 20],
        [12, 23],
      ],
    })
    await jest.advanceTimersByTimeAsync(7000)
    const second = await secondPromise

    expect(first).toBe('data:image/png;base64,leaflet-1')
    expect(second).toBe('data:image/png;base64,leaflet-2')
    expect(mockOwnedCapture).toHaveBeenCalledTimes(2)
  })

  it('does not share in-flight or completed rasters across delimiter-colliding labels and points', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    const one = [{lat: 51, lng: 17, label: 'A|51.000000,18.000000,B'}]
    const two = [{lat: 51, lng: 17, label: 'A'}, {lat: 51, lng: 18, label: 'B'}]
    const options = {width: 327, height: 187, showLabels: true}
    mockOwnedCapture
      .mockReturnValueOnce('data:image/png;base64,one')
      .mockReturnValueOnce('data:image/png;base64,two')
    const first = generateLeafletRouteSnapshot(one, options)
    const second = generateLeafletRouteSnapshot(two, options)
    await jest.advanceTimersByTimeAsync(7000)
    expect(await Promise.all([first, second])).toEqual([
      'data:image/png;base64,one', 'data:image/png;base64,two',
    ])
    expect(mockOwnedCapture).toHaveBeenCalledTimes(2)
    expect(await generateLeafletRouteSnapshot(one, options)).toBe('data:image/png;base64,one')
    expect(await generateLeafletRouteSnapshot(two, options)).toBe('data:image/png;base64,two')
    expect(mockOwnedCapture).toHaveBeenCalledTimes(2)
  })

  it('keys completed and in-flight snapshots by current theme and desktop tile appearance', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    const beforeTheme=document.documentElement.dataset.theme
    const width=Object.getOwnPropertyDescriptor(window,'innerWidth')
    const snapshot=()=>generateLeafletRouteSnapshot([{lat:54,lng:18}],{width:333,height:190})
    try {
      Object.defineProperty(window,'innerWidth',{configurable:true,value:1024})
      document.documentElement.dataset.theme='light'
      mockOwnedCapture.mockReturnValueOnce('data:image/png;base64,light')
      const first=snapshot();await jest.advanceTimersByTimeAsync(7000)
      expect(await first).toBe('data:image/png;base64,light')
      document.documentElement.dataset.theme='dark'
      mockOwnedCapture.mockReturnValueOnce('data:image/png;base64,dark')
      const dark=snapshot();await jest.advanceTimersByTimeAsync(7000)
      expect(await dark).toBe('data:image/png;base64,dark')
      expect(await snapshot()).toBe('data:image/png;base64,dark')
      Object.defineProperty(window,'innerWidth',{configurable:true,value:390})
      const moved=snapshot()
      await Promise.resolve()
      Object.defineProperty(window,'innerWidth',{configurable:true,value:1024})
      await jest.advanceTimersByTimeAsync(7000)
      expect(await moved).toBeNull()
      expect(mockOwnedCapture).toHaveBeenCalledTimes(2)
      expect(await snapshot()).toBe('data:image/png;base64,dark')
    } finally {
      if(beforeTheme===undefined)delete document.documentElement.dataset.theme
      else document.documentElement.dataset.theme=beforeTheme
      if(width)Object.defineProperty(window,'innerWidth',width)
    }
  })

  it('does not capture or cache a dark pane whose geometry normalization failed', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    mockNormalizeDarkPane.mockReturnValueOnce(false)
    const snapshot=()=>generateLeafletRouteSnapshot([{lat:54.1,lng:18}],{width:333,height:190})
    const first=snapshot();await jest.advanceTimersByTimeAsync(7000)
    expect(await first).toBeNull()
    expect(mockOwnedCapture).not.toHaveBeenCalled()
    expect(mockNormalizeDarkPane.mock.calls[0][0]).toBe(mockNormalizeDarkPane.mock.calls[0][1])
    expect(document.querySelector('[id^="metravel-map-snapshot-"]')).toBeNull()
    const retry=snapshot();await jest.advanceTimersByTimeAsync(7000)
    expect(await retry).toBe('data:image/png;base64,owned')
  })

  it('returns null, removes the exact offscreen container, and retries after map.remove throws', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    mockMapRemove.mockImplementationOnce(() => { throw new Error('Leaflet teardown failed') })
    const snapshot = () => generateLeafletRouteSnapshot([{lat: 53, lng: 18}], {width: 328, height: 188})
    const first = expect(snapshot()).resolves.toBeNull()
    await jest.advanceTimersByTimeAsync(7000)
    await first
    expect(mockOwnedCapture).toHaveBeenCalledTimes(1)
    expect(mockOwnedCapture.mock.calls[0][0].isConnected).toBe(false)
    expect(document.querySelector('[id^="metravel-map-snapshot-"]')).toBeNull()

    const second = expect(snapshot()).resolves.toBe('data:image/png;base64,owned')
    await jest.advanceTimersByTimeAsync(7000)
    await second
    expect(mockOwnedCapture).toHaveBeenCalledTimes(2)
    expect(mockOwnedCapture.mock.calls[1][0].isConnected).toBe(false)
    expect(mockMapRemove).toHaveBeenCalledTimes(2)
  })

  it('bounds completed snapshot weight and keeps concurrent work deduplicated', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    const image = 'data:image/png;base64,' + 'A'.repeat(350_000)
    const render = mockOwnedCapture.mockReturnValue(image)
    const snapshot = (index: number) =>
      generateLeafletRouteSnapshot([{ lat: 40, lng: 20 + index / 100 }])

    const first = snapshot(0)
    const concurrent = snapshot(0)
    await jest.advanceTimersByTimeAsync(7000)
    expect(await Promise.all([first, concurrent])).toEqual([image, image])
    expect(render).toHaveBeenCalledTimes(1)

    for (let index = 1; index < 30; index++) {
      const result = snapshot(index)
      await jest.advanceTimersByTimeAsync(7000)
      expect(await result).toBe(image)
    }
    const cached = snapshot(29)
    await jest.advanceTimersByTimeAsync(7000)
    expect(await cached).toBe(image)
    expect(render).toHaveBeenCalledTimes(30)

    const evicted = snapshot(18)
    await jest.advanceTimersByTimeAsync(7000)
    expect(await evicted).toBe(image)
    expect(render).toHaveBeenCalledTimes(31)
  })

  it('reuses recent small snapshots, skips oversized results and retries a failed capture', async () => {
    jest.useFakeTimers()
    ;(window as any).L = mockLeaflet
    const image = 'data:image/png;base64,small'
    const oversized = 'data:image/png;base64,' + 'A'.repeat(4 * 1024 * 1024)
    const render = mockOwnedCapture.mockReturnValue(image)
    const snapshot = async (index: number) => {
      const result = generateLeafletRouteSnapshot([{ lat: 50, lng: 20 + index / 100 }])
      await jest.advanceTimersByTimeAsync(7000)
      return result
    }
    for (let index = 0; index < 32; index++) expect(await snapshot(index)).toBe(image)
    expect(await snapshot(0)).toBe(image)
    expect(render).toHaveBeenCalledTimes(32)
    expect(await snapshot(32)).toBe(image)
    expect(await snapshot(0)).toBe(image)
    expect(render).toHaveBeenCalledTimes(33)
    expect(await snapshot(1)).toBe(image)
    expect(render).toHaveBeenCalledTimes(34)

    render.mockReturnValueOnce(oversized)
    expect(await snapshot(40)).toBe(oversized)
    expect(await snapshot(40)).toBe(image)
    expect(render).toHaveBeenCalledTimes(36)

    mockLeaflet.map.mockImplementationOnce(() => { throw new Error('map failed') })
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      expect(await snapshot(41)).toBeNull()
      expect(await snapshot(41)).toBe(image)
      expect(render).toHaveBeenCalledTimes(37)
    } finally {
      consoleError.mockRestore()
    }
  })
})
