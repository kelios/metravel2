import { act, renderHook } from '@testing-library/react-native'

import { useMapPopupAutoPan } from '@/components/MapPage/Map/useMapPopupAutoPan'

describe('useMapPopupAutoPan', () => {
  const originalRequestAnimationFrame = global.requestAnimationFrame
  const originalCancelAnimationFrame = global.cancelAnimationFrame
  const originalResizeObserver = global.ResizeObserver
  let resizeObserverInstances: Array<{
    callback: ResizeObserverCallback
    disconnected: boolean
    observe: jest.Mock
    disconnect: jest.Mock
    trigger: (contentRect?: { width: number; height: number }) => void
  }> = []
  const popupStyle = () => ({ setProperty: jest.fn() })

  beforeEach(() => {
    jest.useFakeTimers()
    global.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      callback(0)
      return 1
    }) as typeof requestAnimationFrame
    global.cancelAnimationFrame = jest.fn()
    resizeObserverInstances = []
    ;(global as any).ResizeObserver = class ResizeObserverMock {
      callback: ResizeObserverCallback
      disconnected = false
      observe = jest.fn()
      disconnect = jest.fn(() => {
        this.disconnected = true
      })

      constructor(callback: ResizeObserverCallback) {
        this.callback = callback
        resizeObserverInstances.push({
          callback,
          disconnected: false,
          observe: this.observe,
          disconnect: this.disconnect,
          trigger: (contentRect?: { width: number; height: number }) => {
            if (this.disconnected) return
            const entries = contentRect
              ? ([{ contentRect }] as unknown as ResizeObserverEntry[])
              : []
            this.callback(entries, this as unknown as ResizeObserver)
          },
        })
      }
    } as any
  })

  afterEach(() => {
    jest.runOnlyPendingTimers()
    jest.useRealTimers()
    global.requestAnimationFrame = originalRequestAnimationFrame
    global.cancelAnimationFrame = originalCancelAnimationFrame
    ;(global as any).ResizeObserver = originalResizeObserver
  })

  it('uses mobile top auto-pan padding on narrow web viewports', async () => {
    const mapRef = { current: null }

    const { result } = await renderHook(() =>
      useMapPopupAutoPan({
        mapRef,
        mapPaneWidth: 393,
        popupBottomOffset: 0,
      })
    )

    expect(result.current.popupAutoPanPadding).toEqual(
      expect.objectContaining({
        autoPan: false,
        closeOnClick: false,
        keepInView: false,
        autoPanPaddingTopLeft: [12, 152],
        autoPanPaddingBottomRight: [12, 72],
      })
    )
  })

  it('re-centers popup into the mobile safe area when it overlaps the header and chips area', async () => {
    const panBy = jest.fn()
    const listeners = new Map<string, (...args: any[]) => void>()
    const on = jest.fn((event: string, callback: (...args: any[]) => void) => {
      listeners.set(event, callback)
    })
    const off = jest.fn((event: string) => {
      listeners.delete(event)
    })

    const mapEl = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 393,
        bottom: 852,
        width: 393,
        height: 852,
      }),
    } as HTMLElement

    const popupEl = {
      style: popupStyle(),
      getBoundingClientRect: () => ({
        left: 96,
        top: 90,
        right: 296,
        bottom: 390,
        width: 200,
        height: 300,
      }),
      querySelector: jest.fn(() => null),
    } as unknown as HTMLElement

    const mapRef = {
      current: {
        getContainer: () => mapEl,
        panBy,
        on,
        off,
      },
    }

    const { result } = await renderHook(() =>
      useMapPopupAutoPan({
        mapRef,
        mapPaneWidth: 393,
        popupBottomOffset: 0,
      })
    )

    result.current.popupAutoPanPadding.eventHandlers.popupopen({
      popup: {
        getElement: () => popupEl,
      },
    })

    expect(panBy).toHaveBeenCalledWith([0, -226], { animate: true, duration: 0.2 })
    expect(on).toHaveBeenCalledWith('popupclose', expect.any(Function))
    // moveend listener should NOT be registered: it caused screen jitter via
    // panBy -> moveend -> scheduleRun -> panBy feedback loops and yanked the
    // map back on user-initiated panning while the popup was open.
    expect(on).not.toHaveBeenCalledWith('moveend', expect.any(Function))
  })

  it('keeps observing popup size changes after the first second and corrects horizontal overflow', async () => {
    const panBy = jest.fn()
    const on = jest.fn()
    const off = jest.fn()
    const originalInnerWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })

    let popupWidth = 360

    const mapEl = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 1280,
        bottom: 900,
        width: 1280,
        height: 900,
      }),
    } as HTMLElement

    const popupEl = {
      style: popupStyle(),
      getBoundingClientRect: () => ({
        left: 940,
        top: 180,
        right: 940 + popupWidth,
        bottom: 560,
        width: popupWidth,
        height: 380,
      }),
      querySelector: jest.fn(() => null),
    } as unknown as HTMLElement

    const mapRef = {
      current: {
        getContainer: () => mapEl,
        panBy,
        on,
        off,
      },
    }

    const { result } = await renderHook(() =>
      useMapPopupAutoPan({
        mapRef,
        mapPaneWidth: 393,
        popupBottomOffset: 0,
      })
    )

    result.current.popupAutoPanPadding.eventHandlers.popupopen({
      popup: {
        getElement: () => popupEl,
      },
    })

    expect(resizeObserverInstances).toHaveLength(1)
    expect(panBy).toHaveBeenCalledWith([44, 0], { animate: true, duration: 0.2 })

    panBy.mockClear()

    // The first ResizeObserver callback reports a real size (differs from the
    // initial 0x0 baseline), so it schedules a debounced horizontal re-pan.
    await act(() => {
      resizeObserverInstances[0]?.trigger({ width: popupWidth, height: 380 })
      jest.advanceTimersByTime(120)
    })
    expect(panBy).toHaveBeenCalledWith([44, 0], { animate: true, duration: 0.2 })

    panBy.mockClear()

    // A subsequent callback reporting the SAME size is skipped (no debounce
    // scheduled, no redundant re-pan).
    await act(() => {
      resizeObserverInstances[0]?.trigger({ width: popupWidth, height: 380 })
      jest.advanceTimersByTime(120)
    })
    expect(panBy).not.toHaveBeenCalled()

    await act(() => {
      jest.advanceTimersByTime(1500)
    })

    popupWidth = 390

    // A real size change well after the first second still schedules a debounced
    // horizontal re-pan so late image decode can keep the popup unclipped without
    // vertically jerking the photo.
    await act(() => {
      resizeObserverInstances[0]?.trigger({ width: popupWidth, height: 380 })
      jest.advanceTimersByTime(120)
    })

    expect(panBy).toHaveBeenCalledWith([74, 0], { animate: true, duration: 0.2 })

    Object.defineProperty(window, 'innerWidth', {
      value: originalInnerWidth,
      configurable: true,
    })
  })

  it('pans desktop popup horizontally only when it overflows the safe area', async () => {
    const panBy = jest.fn()
    const on = jest.fn()
    const off = jest.fn()

    // Map spans the full browser viewport, so the viewport clamp matches the
    // map's safe-right edge and the test exercises pure safe-area overflow.
    const originalInnerWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })

    const mapEl = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 1280,
        bottom: 900,
        width: 1280,
        height: 900,
      }),
    } as HTMLElement

    // Popup overflows the safe right edge: safeRight = 1280 - 24 = 1256, popup.right = 1300.
    const popupEl = {
      style: popupStyle(),
      getBoundingClientRect: () => ({
        left: 940,
        top: 180,
        right: 1300,
        bottom: 560,
        width: 360,
        height: 380,
      }),
      querySelector: jest.fn(() => null),
    } as unknown as HTMLElement

    const mapRef = {
      current: {
        getContainer: () => mapEl,
        panBy,
        on,
        off,
      },
    }

    const { result } = await renderHook(() =>
      useMapPopupAutoPan({
        mapRef,
        mapPaneWidth: 1280,
        popupBottomOffset: 0,
      })
    )

    result.current.popupAutoPanPadding.eventHandlers.popupopen({
      popup: {
        getElement: () => popupEl,
      },
    })

    // safeRight = 1280 - 24 = 1256, popup.right = 1300 → overflowRight = 44.
    expect(panBy).toHaveBeenCalledWith([44, 0], { animate: true, duration: 0.2 })

    Object.defineProperty(window, 'innerWidth', {
      value: originalInnerWidth,
      configurable: true,
    })
  })

  it('does not pan desktop popup when it fits inside the safe area', async () => {
    const panBy = jest.fn()
    const on = jest.fn()
    const off = jest.fn()

    // Map spans the full browser viewport so the viewport clamp coincides with
    // the map safe-right edge; popup.right = 1220 fits within 1256.
    const originalInnerWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true })

    const mapEl = {
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: 1280,
        bottom: 900,
        width: 1280,
        height: 900,
      }),
    } as HTMLElement

    const popupEl = {
      style: popupStyle(),
      getBoundingClientRect: () => ({
        left: 860,
        top: 180,
        right: 1220,
        bottom: 560,
        width: 360,
        height: 380,
      }),
      querySelector: jest.fn(() => null),
    } as unknown as HTMLElement

    const mapRef = {
      current: {
        getContainer: () => mapEl,
        panBy,
        on,
        off,
      },
    }

    const { result } = await renderHook(() =>
      useMapPopupAutoPan({
        mapRef,
        mapPaneWidth: 1280,
        popupBottomOffset: 0,
      })
    )

    result.current.popupAutoPanPadding.eventHandlers.popupopen({
      popup: {
        getElement: () => popupEl,
      },
    })

    expect(panBy).not.toHaveBeenCalled()

    Object.defineProperty(window, 'innerWidth', {
      value: originalInnerWidth,
      configurable: true,
    })
  })

  it('caps desktop content to the actual map safe area including the external tip', async () => {
    const style = popupStyle()
    const panBy = jest.fn()
    const mapRef = {
      current: {
        getContainer: () => ({
          getBoundingClientRect: () => ({
            left: 0, top: 91, right: 1280, bottom: 735, width: 1280, height: 644,
          }),
        }),
        panBy,
        on: jest.fn(),
        off: jest.fn(),
      },
    }
    const popupEl = {
      style,
      getBoundingClientRect: () => ({
        left: 400, top: 168, right: 760, bottom: 711, width: 360, height: 543,
      }),
      querySelector: jest.fn(() => null),
    }
    const { result } = await renderHook(() =>
      useMapPopupAutoPan({ mapRef, mapPaneWidth: 1280, popupBottomOffset: 0 })
    )
    result.current.popupAutoPanPadding.eventHandlers.popupopen({
      popup: { getElement: () => popupEl },
    })
    expect(style.setProperty).toHaveBeenCalledWith('--metravel-popup-max-h', '524px')
    expect(panBy).not.toHaveBeenCalled()
    await act(() => {
      resizeObserverInstances[0]?.trigger({ width: 360, height: 543 })
      jest.advanceTimersByTime(120)
    })
    expect(style.setProperty).toHaveBeenCalledTimes(1)
    expect(panBy).not.toHaveBeenCalled()
  })

  // #2451 — the sheet height is read lazily: a sheet snap must not hand the
  // marker layer a new popupProps object (nor re-render the map).
  it('keeps popupProps identity when the bottom-sheet getter value changes', async () => {
    let offset = 120
    const getOffset = () => offset
    const mapRef = { current: null }
    const { result, rerender } = await renderHook(() =>
      useMapPopupAutoPan({ mapRef, mapPaneWidth: 393, popupBottomOffset: getOffset }),
    )
    const first = result.current.popupAutoPanPadding
    offset = 480
    await rerender({})
    expect(result.current.popupAutoPanPadding).toBe(first)
  })
})
