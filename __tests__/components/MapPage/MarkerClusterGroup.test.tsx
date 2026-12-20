import React from 'react'
import { act, render } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import i18n from '@/i18n/instance'
import MarkerClusterGroup from '@/components/MapPage/Map/MarkerClusterGroup'

const mockCreatePortal = jest.fn(
  (
    children: React.ReactNode,
    _container: Element | DocumentFragment,
    key?: string | null,
  ) => <React.Fragment key={key ?? undefined}>{children}</React.Fragment>,
)

jest.mock('react-dom', () => ({
  createPortal: (
    children: React.ReactNode,
    container: Element | DocumentFragment,
    key?: string | null,
  ) => mockCreatePortal(children, container, key),
}))

type TestMarker = {
  bindPopup: jest.Mock
  bindTooltip: jest.Mock
  openPopup?: jest.Mock
  on: jest.MockedFunction<(eventName: string, handler: (event: any) => void) => TestMarker>
}

describe('MarkerClusterGroup', () => {
  const originalDocument = global.document
  const renderWithClient = async (ui: React.ReactElement) => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    })

    return {
      queryClient,
      ...await render(
        <QueryClientProvider client={queryClient}>
          {ui}
        </QueryClientProvider>,
      ),
    }
  }

  beforeEach(() => {
    jest.clearAllMocks()
    ;(global as any).document = {
      createElement: jest.fn(() => ({
        className: '',
        setAttribute: jest.fn(),
        innerHTML: '',
      })),
    }
  })

  afterEach(() => {
    ;(global as any).document = originalDocument
  })

  it('reveals exact article point IDs inside the shared cluster without opening the popup', async () => {
    const makeMarker = () => {
      const element = originalDocument.createElement('button')
      const handlers = new Map<string, () => void>()
      const marker = {
        bindPopup: jest.fn(),
        bindTooltip: jest.fn(),
        openPopup: jest.fn(),
        getElement: () => element,
        on: jest.fn((event: string, handler: () => void) => handlers.set(event, handler)),
        off: jest.fn(),
      }
      return { element, handlers, marker }
    }
    const first = makeMarker()
    const second = makeMarker()
    const group = {
      addLayers: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
      zoomToShowLayer: jest.fn(),
    }
    const map = { addLayer: jest.fn(), removeLayer: jest.fn(), invalidateSize: jest.fn(), getMaxZoom: () => 19 }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn().mockReturnValueOnce(first.marker).mockReturnValueOnce(second.marker),
      divIcon: jest.fn(),
    }
    const coord = '53.9,27.56'
    const baseProps = {
      L,
      useMap: () => map,
      points: [{ id: '1', coord, address: 'Первый' }, { id: '2', coord, address: 'Второй' }],
      markerIcon: {},
      PopupContent: () => null,
      Popup: () => null,
      popupProps: { closeOnClick: false },
    }
    const { queryClient, rerender } = await renderWithClient(
      <MarkerClusterGroup
        {...baseProps}
        routePointSelection={{ selectedPointId: 2, highlightedPoint: { coord, key: 'first-focus', pointId: 2 } }}
      />,
    )

    await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) })
    expect(group.addLayers).toHaveBeenCalledWith([first.marker, second.marker])
    expect(first.marker.bindPopup).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ closeOnClick: false }),
    )
    expect(L.markerClusterGroup).toHaveBeenCalledWith(
      expect.objectContaining({ disableClusteringAtZoom: 20, spiderfyOnMaxZoom: true }),
    )
    expect(group.zoomToShowLayer).toHaveBeenCalledTimes(1)
    expect(group.zoomToShowLayer).toHaveBeenLastCalledWith(second.marker, expect.any(Function))
    expect(map.invalidateSize).toHaveBeenCalledWith({ animate: false, pan: false })
    expect(map.invalidateSize.mock.invocationCallOrder[0]).toBeLessThan(
      group.zoomToShowLayer.mock.invocationCallOrder[0],
    )
    expect(first.element.getAttribute('aria-pressed')).toBe('false')
    expect(second.element.getAttribute('aria-pressed')).toBe('true')

    const revealSecond = group.zoomToShowLayer.mock.calls[0][1]
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup
          {...baseProps}
          routePointSelection={{ selectedPointId: '1', highlightedPoint: { coord, key: 'second-focus', pointId: '1' } }}
        />
      </QueryClientProvider>,
    )
    await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())) })
    expect(group.zoomToShowLayer).toHaveBeenLastCalledWith(first.marker, expect.any(Function))
    revealSecond()
    first.handlers.get('add')?.()
    expect(first.element.getAttribute('data-point-id')).toBe('1')
    expect(first.element.getAttribute('aria-pressed')).toBe('true')
    expect(first.element.classList.contains('metravel-travel-highlighted-marker')).toBe(true)
    expect(second.element.getAttribute('aria-pressed')).toBe('false')
    expect(second.element.classList.contains('metravel-travel-highlighted-marker')).toBe(false)
    expect(first.marker.openPopup).not.toHaveBeenCalled()
    expect(second.marker.openPopup).not.toHaveBeenCalled()
    expect(group.addLayers).toHaveBeenCalledTimes(1)
  })

  it('forwards popup options and binds untrusted addresses as text nodes', async () => {
    const address = '<svg/onload=alert(1)>'
    const popupOpen = jest.fn()
    const markerHandlers = new Map<string, (event: any) => void>()
    const marker = {} as TestMarker
    marker.bindPopup = jest.fn()
    marker.bindTooltip = jest.fn()
    marker.on = jest.fn((eventName: string, handler: (event: any) => void): TestMarker => {
      markerHandlers.set(eventName, handler)
      return marker
    })
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = {
      addLayer: jest.fn(),
      removeLayer: jest.fn(),
      fitBounds: jest.fn(),
      getContainer: jest.fn(() => ({ clientWidth: 1280, clientHeight: 900 })),
    }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => marker),
      divIcon: jest.fn(),
    }

    await renderWithClient(
      <MarkerClusterGroup
        L={L}
        useMap={() => map}
        points={[
          {
            id: 1,
            coord: '53.9,27.56',
            address,
          } as any,
        ]}
        markerIcon={{}}
        PopupContent={() => null}
        Popup={() => null}
        popupProps={{
          className: 'metravel-place-popup',
          keepInView: true,
          autoPanPaddingTopLeft: [24, 140],
          autoPanPaddingBottomRight: [24, 140],
          eventHandlers: {
            popupopen: popupOpen,
          },
        }}
      />,
    )

    expect(marker.bindPopup).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        className: 'metravel-place-popup',
        keepInView: true,
        autoPanPaddingTopLeft: [24, 140],
        autoPanPaddingBottomRight: [24, 140],
      })
    )

    const [tooltip] = marker.bindTooltip.mock.calls[0]
    expect(tooltip).toBeInstanceOf(HTMLElement)
    expect(tooltip.textContent).toBe(address)
    expect(tooltip.childElementCount).toBe(0)

    const popupEvent = { popup: { getElement: jest.fn() } }
    markerHandlers.get('popupopen')?.(popupEvent)

    expect(popupOpen).toHaveBeenCalledWith(popupEvent)
  })

  it('defers popup opening to marker click follow-up when a handler is present', async () => {
    const markerHandlers = new Map<string, (event: any) => void>()
    const marker = {} as TestMarker
    marker.bindPopup = jest.fn()
    marker.bindTooltip = jest.fn()
    marker.openPopup = jest.fn()
    marker.on = jest.fn((eventName: string, handler: (event: any) => void): TestMarker => {
      markerHandlers.set(eventName, handler)
      return marker
    })
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = {
      addLayer: jest.fn(),
      removeLayer: jest.fn(),
    }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => marker),
      divIcon: jest.fn(),
    }
    const onMarkerClick = jest.fn()

    await renderWithClient(
      <MarkerClusterGroup
        L={L}
        useMap={() => map}
        points={[
          {
            id: 1,
            coord: '53.9,27.56',
            address: 'Минск',
          } as any,
        ]}
        markerIcon={{}}
        PopupContent={() => null}
        Popup={() => null}
        onMarkerClick={onMarkerClick}
      />,
    )

    markerHandlers.get('click')?.({
      originalEvent: { stopPropagation: jest.fn() },
      target: marker,
    })

    expect(marker.openPopup).not.toHaveBeenCalled()
    expect(onMarkerClick).toHaveBeenCalledTimes(1)
    expect(onMarkerClick.mock.calls[0][2]).toBe(marker)
  })

  it('renders popup content through a portal into the Leaflet popup container', async () => {
    const markerHandlers = new Map<string, (event: any) => void>()
    const marker = {} as TestMarker
    marker.bindPopup = jest.fn()
    marker.bindTooltip = jest.fn()
    marker.on = jest.fn((eventName: string, handler: (event: any) => void): TestMarker => {
      markerHandlers.set(eventName, handler)
      return marker
    })
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = {
      addLayer: jest.fn(),
      removeLayer: jest.fn(),
      closePopup: jest.fn(),
    }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => marker),
      divIcon: jest.fn(),
    }

    await renderWithClient(
      <MarkerClusterGroup
        L={L}
        useMap={() => map}
        points={[
          {
            id: 1,
            coord: '53.9,27.56',
            address: 'Минск',
          } as any,
        ]}
        markerIcon={{}}
        PopupContent={() => null}
        Popup={() => null}
      />,
    )

    await act(() => {
      markerHandlers.get('popupopen')?.({})
    })

    expect(mockCreatePortal).toHaveBeenCalledTimes(1)

    const popupTree = mockCreatePortal.mock.calls[0]?.[0]
    const popupContainer = mockCreatePortal.mock.calls[0]?.[1]
    expect(React.isValidElement(popupTree)).toBe(true)
    expect(popupTree.type).toBeDefined()
    expect(popupTree.props.point.id).toBe(1)
    expect(popupTree.props.closePopup).toEqual(expect.any(Function))
    expect(popupContainer?.className).toBe('metravel-cluster-popup-root')
  })

  it('does not bind or open Leaflet popup when mobile bottom-card mode suppresses popups', async () => {
    const markerHandlers = new Map<string, (event: any) => void>()
    const marker = {} as TestMarker
    marker.bindPopup = jest.fn()
    marker.bindTooltip = jest.fn()
    marker.openPopup = jest.fn()
    marker.on = jest.fn((eventName: string, handler: (event: any) => void): TestMarker => {
      markerHandlers.set(eventName, handler)
      return marker
    })
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = {
      addLayer: jest.fn(),
      removeLayer: jest.fn(),
    }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => marker),
      divIcon: jest.fn(),
    }
    const onMarkerClick = jest.fn()

    await renderWithClient(
      <MarkerClusterGroup
        L={L}
        useMap={() => map}
        points={[
          {
            id: 1,
            coord: '53.9,27.56',
            address: 'Минск',
          } as any,
        ]}
        markerIcon={{}}
        PopupContent={() => null}
        Popup={() => null}
        suppressLeafletPopupOnSelect
        onMarkerClick={onMarkerClick}
      />,
    )

    expect(marker.bindPopup).not.toHaveBeenCalled()

    markerHandlers.get('click')?.({
      originalEvent: { stopPropagation: jest.fn() },
      target: marker,
    })

    expect(marker.openPopup).not.toHaveBeenCalled()
    expect(onMarkerClick).toHaveBeenCalledTimes(1)
    expect(mockCreatePortal).not.toHaveBeenCalled()
  })

  it('keeps Leaflet markers mounted when only popup React content changes', async () => {
    const marker = {} as TestMarker
    marker.bindPopup = jest.fn()
    marker.bindTooltip = jest.fn()
    marker.on = jest.fn((): TestMarker => marker)
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = {
      addLayer: jest.fn(),
      removeLayer: jest.fn(),
      closePopup: jest.fn(),
    }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => marker),
      divIcon: jest.fn(),
    }
    const points = [
      {
        id: 1,
        coord: '53.9,27.56',
        address: 'Минск',
      } as any,
    ]
    const markerIcon = {}
    const FirstPopupContent = () => null
    const SecondPopupContent = () => null

    const { queryClient, rerender } = await renderWithClient(
      <MarkerClusterGroup
        L={L}
        useMap={() => map}
        points={points}
        markerIcon={markerIcon}
        PopupContent={FirstPopupContent}
        Popup={() => null}
      />,
    )

    const clearLayersCalls = group.clearLayers.mock.calls.length
    const addLayersCalls = group.addLayers.mock.calls.length
    // Mount adds the marker; it must NOT tear the (empty) group down first — the
    // sync effect diffs by key instead of clear+rebuild (#1347).
    expect(addLayersCalls).toBeGreaterThan(0)
    expect(clearLayersCalls).toBe(0)

    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup
          L={L}
          useMap={() => map}
          points={points}
          markerIcon={markerIcon}
          PopupContent={SecondPopupContent}
          Popup={() => null}
        />
      </QueryClientProvider>,
    )

    expect(group.clearLayers).toHaveBeenCalledTimes(clearLayersCalls)
    expect(group.addLayers).toHaveBeenCalledTimes(addLayersCalls)
  })

  // #1347 — the server-cluster query re-keys on every viewport change, so the same
  // places arrive as a brand-new array on every pan. Rebuilding all markers there is
  // what froze the mobile map.
  it('diffs markers by key: a new array with the same points touches nothing', async () => {
    const makeMarker = () => {
      const marker = {} as TestMarker & { off: jest.Mock; unbindPopup: jest.Mock }
      marker.bindPopup = jest.fn()
      marker.bindTooltip = jest.fn()
      marker.off = jest.fn()
      marker.unbindPopup = jest.fn()
      marker.on = jest.fn((): any => marker)
      return marker
    }
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      removeLayers: jest.fn(),
      removeLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = { addLayer: jest.fn(), removeLayer: jest.fn(), closePopup: jest.fn() }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => makeMarker()),
      divIcon: jest.fn(),
    }
    const markerIcon = {}
    const pointA = { id: 1, coord: '53.9,27.56', address: 'Минск' } as any
    const pointB = { id: 2, coord: '53.8,27.40', address: 'Дзержинск' } as any
    const props = (points: any[]) => ({
      L,
      useMap: () => map,
      points,
      markerIcon,
      PopupContent: () => null,
      Popup: () => null,
    })

    const { queryClient, rerender } = await renderWithClient(
      <MarkerClusterGroup {...(props([pointA, pointB]) as any)} />,
    )
    expect(L.marker).toHaveBeenCalledTimes(2)
    expect(group.addLayers).toHaveBeenCalledTimes(1)

    // Same two points, fresh array + fresh objects (what a refetch produces).
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props([{ ...pointA }, { ...pointB }]) as any)} />
      </QueryClientProvider>,
    )
    expect(L.marker).toHaveBeenCalledTimes(2)
    expect(group.addLayers).toHaveBeenCalledTimes(1)
    expect(group.removeLayers).not.toHaveBeenCalled()
    expect(group.clearLayers).not.toHaveBeenCalled()

    // One point leaves, one arrives → exactly one create and one removal.
    const pointC = { id: 3, coord: '54.0,27.90', address: 'Логойск' } as any
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props([pointA, pointC]) as any)} />
      </QueryClientProvider>,
    )
    expect(L.marker).toHaveBeenCalledTimes(3)
    expect(group.addLayers).toHaveBeenCalledTimes(2)
    expect(group.addLayers.mock.calls[1][0]).toHaveLength(1)
    expect(group.removeLayers).toHaveBeenCalledTimes(1)
    expect(group.removeLayers.mock.calls[0][0]).toHaveLength(1)
    expect(group.clearLayers).not.toHaveBeenCalled()
  })

  // #1347 — the parent keeps a coord→marker index that MapUiApi.openPopupForCoord uses
  // to open a place card from the list. With clear+rebuild it was re-published on every
  // data change; the diff must keep it whole, including survivors.
  it('republishes the whole marker index after a diff, and only drops orphaned coords', async () => {
    const makeMarker = () => {
      const marker: any = {}
      marker.bindPopup = jest.fn()
      marker.bindTooltip = jest.fn()
      marker.off = jest.fn()
      marker.unbindPopup = jest.fn()
      marker.on = jest.fn(() => marker)
      marker.openPopup = jest.fn()
      return marker
    }
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      removeLayers: jest.fn(),
      removeLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = { addLayer: jest.fn(), removeLayer: jest.fn(), closePopup: jest.fn() }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => makeMarker()),
      divIcon: jest.fn(),
    }
    // Two places share one address, plus a third elsewhere.
    const shared = '53.9,27.56'
    const a = { id: 1, coord: shared, address: 'Дом 1', urlPopupKey: 'point:1' } as any
    const b = { id: 2, coord: shared, address: 'Дом 2' } as any
    const c = { id: 3, coord: '54.0,27.90', address: 'Логойск' } as any

    const index = new Map<string, any>()
    const onMarkerInstance = jest.fn((coord: string, marker: any | null) => {
      if (marker) index.set(coord, marker)
      else index.delete(coord)
    })
    const markerIcon = {}
    const PopupContent = () => null
    const Popup = () => null
    const props = (points: any[]) => ({
      L,
      useMap: () => map,
      points,
      markerIcon,
      PopupContent,
      Popup,
      onMarkerInstance,
    })

    const { queryClient, rerender } = await renderWithClient(
      <MarkerClusterGroup {...(props([a, b, c]) as any)} />,
    )
    expect(index.get(shared)).toBeTruthy()
    expect(index.get('point:1')).toBeTruthy()
    expect(index.get('point:1')).not.toBe(index.get(shared))
    expect(index.get('54.0,27.90')).toBeTruthy()

    // b leaves. Its coord is still owned by a, so the shared entry must survive.
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props([a, c]) as any)} />
      </QueryClientProvider>,
    )
    expect(index.get(shared)).toBeTruthy()
    expect(index.get('point:1')).toBe(index.get(shared))
    expect(index.get('54.0,27.90')).toBeTruthy()

    // c leaves — nobody owns its coord any more.
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props([a]) as any)} />
      </QueryClientProvider>,
    )
    expect(index.get(shared)).toBeTruthy()
    expect(index.has('54.0,27.90')).toBe(false)

    const urlFallback = index.get('point:1')
    urlFallback.isPopupOpen = () => true
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props([{ ...a, placeId: 'published-place' }, b]) as any)} />
      </QueryClientProvider>,
    )
    const published = index.get('point:1')
    expect(published).not.toBe(urlFallback)
    expect(published.openPopup).toHaveBeenCalledTimes(1)
    expect(index.get(shared).openPopup).not.toHaveBeenCalled()

    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props([b]) as any)} />
      </QueryClientProvider>,
    )
    expect(index.get(shared)).toBeTruthy()
    expect(index.has('point:1')).toBe(false)
  })

  // #1347 — a surviving key must not freeze stale content: the marker is never
  // re-created, so a changed address/coord has to be detected as a replacement.
  it('re-creates a marker when the same place changes coordinates or content', async () => {
    const group = {
      addLayers: jest.fn(),
      addLayer: jest.fn(),
      removeLayers: jest.fn(),
      removeLayer: jest.fn(),
      clearLayers: jest.fn(),
      on: jest.fn(),
      off: jest.fn(),
    }
    const map = { addLayer: jest.fn(), removeLayer: jest.fn(), closePopup: jest.fn() }
    const L = {
      markerClusterGroup: jest.fn(() => group),
      marker: jest.fn(() => {
        const m: any = {}
        m.bindPopup = jest.fn()
        m.bindTooltip = jest.fn()
        m.off = jest.fn()
        m.unbindPopup = jest.fn()
        m.on = jest.fn(() => m)
        return m
      }),
      divIcon: jest.fn(),
    }
    // Stable identities: a fresh markerIcon/PopupContent per render would trip the
    // "marker options changed" rebuild and mask what this test measures.
    const markerIcon = {}
    const PopupContent = () => null
    const Popup = () => null
    const props = (point: any) => ({
      L,
      useMap: () => map,
      points: [point],
      markerIcon,
      PopupContent,
      Popup,
    })

    const { queryClient, rerender } = await renderWithClient(
      <MarkerClusterGroup {...(props({ id: 7, coord: '53.9,27.56', address: 'Старый' }) as any)} />,
    )
    expect(L.marker).toHaveBeenCalledTimes(1)

    // Same id, same coord, new address → replaced.
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props({ id: 7, coord: '53.9,27.56', address: 'Новый' }) as any)} />
      </QueryClientProvider>,
    )
    expect(L.marker).toHaveBeenCalledTimes(2)
    expect(group.removeLayers).toHaveBeenCalledTimes(1)

    // Same id, moved → replaced again.
    await rerender(
      <QueryClientProvider client={queryClient}>
        <MarkerClusterGroup {...(props({ id: 7, coord: '54.1,27.90', address: 'Новый' }) as any)} />
      </QueryClientProvider>,
    )
    expect(L.marker).toHaveBeenCalledTimes(3)
    expect(group.removeLayers).toHaveBeenCalledTimes(2)
  })

  // #1624 — leaflet.markercluster builds cluster icons itself (`iconCreateFunction`
  // only supplies the divIcon html/size), so the group never gets a chance to set an
  // accessible name at construction time. Two independent hooks are supposed to catch
  // every cluster: a post-sync sweep over `map.eachLayer` (covers the very first
  // batch) and a `map.on('layeradd', ...)` listener (covers every later re-cluster).
  describe('cluster accessible names (#1624)', () => {
    class FakeMarkerCluster {
      _icon: any
      constructor(icon: any, childCount: number) {
        this._icon = icon
        this.getChildCount = () => childCount
      }
      getChildCount: () => number
    }

    const makeIcon = () => {
      const attrs: Record<string, string> = {}
      return {
        getAttribute: (key: string) => (key in attrs ? attrs[key] : null),
        setAttribute: (key: string, value: string) => {
          attrs[key] = value
        },
      }
    }

    it('activates only named /map client cluster icons, once per plain key, and releases stale bindings', async () => {
      const icon = () => {
        const element = document.createElement('div')
        element.setAttribute('role', 'button')
        element.tabIndex = 0
        return element
      }
      const press = (element: HTMLElement, key: string, extra: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true, ...extra })
        element.dispatchEvent(event)
        return event.defaultPrevented
      }
      const first = icon()
      const bootstrap = new FakeMarkerCluster(first, 30)
      const serverIcon = icon()
      const neverClient = { _icon: serverIcon }
      const handlers = new Map<string, (event: { layer: unknown }) => void>()
      const group = { addLayers: jest.fn(), addLayer: jest.fn(), clearLayers: jest.fn(), on: jest.fn(), off: jest.fn() }
      const map = {
        addLayer: jest.fn(), removeLayer: jest.fn(),
        on: jest.fn((name, handler) => handlers.set(name, handler)),
        off: jest.fn((name) => handlers.delete(name)),
        eachLayer: jest.fn((apply) => { apply(bootstrap); apply(neverClient) }),
      }
      const marker = {} as TestMarker
      marker.bindPopup = jest.fn()
      marker.bindTooltip = jest.fn()
      marker.on = jest.fn(() => marker)
      const L = {
        markerClusterGroup: jest.fn(() => group), marker: jest.fn(() => marker),
        divIcon: jest.fn(), MarkerCluster: FakeMarkerCluster,
      }
      const view = await renderWithClient(
        <MarkerClusterGroup
          L={L} useMap={() => map} points={[{ id: 1, coord: '53.9,27.56', address: 'Минск' } as any]}
          enableClusterKeyboard markerIcon={{}} PopupContent={() => null} Popup={() => null}
        />,
      )
      const clicked = jest.fn()
      first.addEventListener('click', clicked)
      expect(first.getAttribute('aria-label')).toBe('Кластер: 30 точек')
      expect(press(first, 'Enter')).toBe(true)
      expect(press(first, ' ', { repeat: true })).toBe(true)
      expect(clicked).toHaveBeenCalledTimes(1)
      handlers.get('layeradd')?.({ layer: bootstrap })
      expect(press(first, ' ')).toBe(true)
      for (const flags of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }]) {
        expect(press(first, 'Enter', flags)).toBe(false)
      }
      expect(press(serverIcon, 'Enter')).toBe(false)
      expect(press(first, 'Tab')).toBe(false)
      first.click()
      expect(clicked).toHaveBeenCalledTimes(3)
      handlers.get('layerremove')?.({ layer: bootstrap })
      expect(press(first, 'Enter')).toBe(false)
      const replacement = icon()
      const replacementClick = jest.fn()
      replacement.addEventListener('click', replacementClick)
      bootstrap._icon = replacement
      handlers.get('layeradd')?.({ layer: bootstrap })
      expect(press(replacement, 'Enter')).toBe(true)
      expect(replacementClick).toHaveBeenCalledTimes(1)
      await view.unmount()
      expect(press(replacement, ' ')).toBe(false)
      expect(handlers.has('layerremove')).toBe(false)
    })

    it('labels existing clusters across locale changes without recreating the map/markers (#2442)', async () => {
      const clusterIcon = makeIcon()
      const fakeCluster = new FakeMarkerCluster(clusterIcon, 5)
      const marker = {} as TestMarker
      marker.bindPopup = jest.fn()
      marker.bindTooltip = jest.fn()
      marker.on = jest.fn((): TestMarker => marker)
      const group = {
        addLayers: jest.fn(),
        addLayer: jest.fn(),
        clearLayers: jest.fn(),
        on: jest.fn(),
        off: jest.fn(),
      }
      const map = {
        addLayer: jest.fn(),
        removeLayer: jest.fn(),
        on: jest.fn(),
        off: jest.fn(),
        eachLayer: jest.fn((callback: (layer: any) => void) => {
          callback(fakeCluster)
        }),
      }
      const L = {
        markerClusterGroup: jest.fn(() => group),
        marker: jest.fn(() => marker),
        divIcon: jest.fn(),
        MarkerCluster: FakeMarkerCluster,
      }

      await renderWithClient(
        <MarkerClusterGroup
          L={L}
          useMap={() => map}
          points={[{ id: 1, coord: '53.9,27.56', address: 'Минск' } as any]}
          markerIcon={{}}
          PopupContent={() => null}
          Popup={() => null}
        />,
      )

      expect(map.eachLayer).toHaveBeenCalled()
      expect(clusterIcon.getAttribute('aria-label')).toBe('Кластер: 5 точек')
      const markerCount = L.marker.mock.calls.length
      const groupCount = L.markerClusterGroup.mock.calls.length
      try {
        await act(async () => { await i18n.changeLanguage('en') })
        expect(clusterIcon.getAttribute('aria-label')).not.toBe('Кластер: 5 точек')
        expect(clusterIcon.getAttribute('aria-label')).toContain('5')
        expect(L.marker).toHaveBeenCalledTimes(markerCount)
        expect(L.markerClusterGroup).toHaveBeenCalledTimes(groupCount)
        expect(group.clearLayers).not.toHaveBeenCalled()
      } finally { await act(async () => { await i18n.changeLanguage('ru') }) }
    })

    it('labels a cluster reported later through the map layeradd event, and ignores non-cluster layers', async () => {
      const clusterIcon = makeIcon()
      const fakeCluster = new FakeMarkerCluster(clusterIcon, 3)
      const plainMarkerIcon = makeIcon()
      const plainLayer = { _icon: plainMarkerIcon }
      const marker = {} as TestMarker
      marker.bindPopup = jest.fn()
      marker.bindTooltip = jest.fn()
      marker.on = jest.fn((): TestMarker => marker)
      const group = {
        addLayers: jest.fn(),
        addLayer: jest.fn(),
        clearLayers: jest.fn(),
        on: jest.fn(),
        off: jest.fn(),
      }
      const layerAddHandlers: Array<(event: any) => void> = []
      const map = {
        addLayer: jest.fn(),
        removeLayer: jest.fn(),
        on: jest.fn((eventName: string, handler: (event: any) => void) => {
          if (eventName === 'layeradd') layerAddHandlers.push(handler)
        }),
        off: jest.fn(),
      }
      const L = {
        markerClusterGroup: jest.fn(() => group),
        marker: jest.fn(() => marker),
        divIcon: jest.fn(),
        MarkerCluster: FakeMarkerCluster,
      }

      await renderWithClient(
        <MarkerClusterGroup
          L={L}
          useMap={() => map}
          points={[{ id: 1, coord: '53.9,27.56', address: 'Минск' } as any]}
          markerIcon={{}}
          PopupContent={() => null}
          Popup={() => null}
        />,
      )

      expect(layerAddHandlers.length).toBeGreaterThan(0)

      // A regular marker layer is not an `L.MarkerCluster` — must stay untouched.
      layerAddHandlers.forEach((handler) => handler({ layer: plainLayer }))
      expect(plainMarkerIcon.getAttribute('aria-label')).toBeNull()

      // The actual cluster layer must be labelled.
      layerAddHandlers.forEach((handler) => handler({ layer: fakeCluster }))
      expect(clusterIcon.getAttribute('aria-label')).toBe('Кластер: 3 точки')
    })

    it('does not throw when `L.MarkerCluster`, `map.on` or `map.eachLayer` are unavailable (degenerate host)', async () => {
      const marker = {} as TestMarker
      marker.bindPopup = jest.fn()
      marker.bindTooltip = jest.fn()
      marker.on = jest.fn((): TestMarker => marker)
      const group = {
        addLayers: jest.fn(),
        addLayer: jest.fn(),
        clearLayers: jest.fn(),
        on: jest.fn(),
        off: jest.fn(),
      }
      // No `on`/`off`/`eachLayer` — matches every pre-existing test's map mock above.
      const map = { addLayer: jest.fn(), removeLayer: jest.fn() }
      const L = {
        markerClusterGroup: jest.fn(() => group),
        marker: jest.fn(() => marker),
        divIcon: jest.fn(),
      }

      await expect(
        renderWithClient(
          <MarkerClusterGroup
            L={L}
            useMap={() => map}
            points={[{ id: 1, coord: '53.9,27.56', address: 'Минск' } as any]}
            markerIcon={{}}
            PopupContent={() => null}
            Popup={() => null}
          />,
        ),
      ).resolves.toBeDefined()
    })
  })
})
