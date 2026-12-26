import { act, renderHook } from '@testing-library/react-native'
import { act as actDOM, createElement, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Platform } from 'react-native'

import { useTravelDetailsPerformance } from '@/hooks/useTravelDetailsPerformance'

jest.mock('@/components/travel/Slider.web', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/utils/performance', () => ({
  initPerformanceMonitoring: jest.fn(),
}))

jest.mock('@/components/travel/TravelDescription', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/components/travel/PointList', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/components/travel/NearTravelList', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/components/travel/PopularTravelList', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/components/travel/ToggleableMapSection', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@expo/vector-icons/MaterialIcons', () => ({
  __esModule: true,
  default: {},
}))

const initPerformanceMonitoring = jest.requireMock('@/utils/performance')
  .initPerformanceMonitoring as jest.Mock

describe('useTravelDetailsPerformance', () => {
  const originalOS = Platform.OS
  const heroTravel = {
    id: 1,
    name: 'Demo travel',
    gallery: [{ id: 'hero-1', url: 'https://example.com/hero.jpg' }],
  } as any

  beforeEach(() => {
    Platform.OS = 'web'
    jest.useFakeTimers()
    jest.clearAllMocks()
  })

  afterEach(() => {
    Platform.OS = originalOS
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('initializes performance helpers on non-happy paths after idle delay', async () => {
    await renderHook(() =>
      useTravelDetailsPerformance({ travel: undefined, isMobile: false, isLoading: false })
    )

    await act(async () => {
      jest.advanceTimersByTime(1000)
    })

    expect(initPerformanceMonitoring).toHaveBeenCalled()
  })

  it('does not initialize the idle observer after unmount or on native', async () => {
    const web = await renderHook(() => useTravelDetailsPerformance({
      travel: undefined, isMobile: false, isLoading: false,
    }))
    await web.unmount()
    await act(async () => { jest.advanceTimersByTime(1000); await Promise.resolve() })
    expect(initPerformanceMonitoring).not.toHaveBeenCalled()

    Platform.OS = 'ios'
    await renderHook(() => useTravelDetailsPerformance({
      travel: undefined, isMobile: false, isLoading: false,
    }))
    await act(async () => { jest.advanceTimersByTime(2000); await Promise.resolve() })
    expect(initPerformanceMonitoring).not.toHaveBeenCalled()
  })

  it('keeps performance helpers out of the early happy-path window', async () => {
    await renderHook(() =>
      useTravelDetailsPerformance({
        travel: { id: 1, name: 'Demo travel' } as any,
        isMobile: false,
        isLoading: false,
      })
    )

    await act(async () => {
      jest.advanceTimersByTime(1000)
    })

    expect(initPerformanceMonitoring).not.toHaveBeenCalled()
  })

  it('enables deferred loading once loading is complete', async () => {
    const { result } = await renderHook(() =>
      useTravelDetailsPerformance({ travel: undefined, isMobile: false, isLoading: false })
    )

    await act(() => {})
    expect(result.current.deferAllowed).toBe(true)
    expect(result.current.postLcpRuntimeReady).toBe(false)
  })

  it('preloads slider runtime automatically after LCP', async () => {
    const { result } = await renderHook(() =>
      useTravelDetailsPerformance({
        travel: heroTravel,
        isMobile: false,
        isLoading: false,
      })
    )

    expect(result.current.sliderReady).toBe(false)

    // Slider chunk is now gated by both lcpLoaded and deferAllowed.
    await act(async () => {
      result.current.setLcpLoaded(true)
    })

    await act(async () => {
      await Promise.resolve()
    })

    expect(result.current.deferAllowed).toBe(true)
    expect(result.current.sliderReady).toBe(true)
  })

  it('keeps post-LCP runtime blocked until LCP is ready', async () => {
    const { result } = await renderHook(() =>
      useTravelDetailsPerformance({
        travel: heroTravel,
        isMobile: false,
        isLoading: false,
      })
    )

    expect(result.current.deferAllowed).toBe(true)
    expect(result.current.heroEnhancersReady).toBe(false)
    expect(result.current.postLcpRuntimeReady).toBe(false)
  })

  it.each([false, true])('reads late automation in the LCP and monitoring effects (%s)', async (automation) => {
    const flag = Object.getOwnPropertyDescriptor(navigator, 'webdriver')
    Object.defineProperty(navigator, 'webdriver', { configurable: true, value: automation })
    try {
      const { result } = await renderHook(() => useTravelDetailsPerformance({ travel: heroTravel, isMobile: true, isLoading: false }))
      await act(async () => { result.current.setLcpLoaded(true) })
      expect(result.current.heroEnhancersReady).toBe(automation)
      expect(result.current.postLcpRuntimeReady).toBe(automation)
      await act(async () => { jest.advanceTimersByTime(1000); await Promise.resolve() })
      expect(initPerformanceMonitoring).toHaveBeenCalledTimes(automation ? 1 : 0)
    } finally {
      if (flag) Object.defineProperty(navigator, 'webdriver', flag)
      else Reflect.deleteProperty(navigator, 'webdriver')
    }
  })

  it('reads navigator again when LCP changes after the hook has mounted', async () => {
    const flag = Object.getOwnPropertyDescriptor(navigator, 'webdriver')
    Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false })
    try {
      const { result } = await renderHook(() => useTravelDetailsPerformance({ travel: heroTravel, isMobile: true, isLoading: false }))
      expect(result.current.postLcpRuntimeReady).toBe(false)
      Object.defineProperty(navigator, 'webdriver', { configurable: true, value: true })
      await act(async () => { result.current.setLcpLoaded(true) })
      expect(result.current.heroEnhancersReady).toBe(true)
      expect(result.current.postLcpRuntimeReady).toBe(true)
    } finally {
      if (flag) Object.defineProperty(navigator, 'webdriver', flag)
      else Reflect.deleteProperty(navigator, 'webdriver')
    }
  })

  it('releases the first-screen gate within the 1000 ms «Timeout policy» cap when the hero onLoad is lost', async () => {
    const { result } = await renderHook(() =>
      useTravelDetailsPerformance({
        travel: heroTravel,
        isMobile: false,
        isLoading: false,
      })
    )

    // The safety net is a timer, not an immediate release: the hero's own onLoad
    // gets the first chance to open the gate…
    expect(result.current.lcpLoaded).toBe(false)

    // …and a lost onLoad (SPA navigation onto a cached hero) keeps the
    // first-screen gate closed for at most 1000 ms (#2020).
    await act(() => {
      jest.advanceTimersByTime(1000)
    })

    expect(result.current.lcpLoaded).toBe(true)
  })

  it('unblocks the main runtime immediately when the travel has no hero gallery', async () => {
    const { result } = await renderHook(() =>
      useTravelDetailsPerformance({
        travel: { id: 503, name: 'No gallery travel', gallery: [] } as any,
        isMobile: false,
        isLoading: false,
      })
    )

    expect(result.current.deferAllowed).toBe(true)
    expect(result.current.heroEnhancersReady).toBe(true)
    expect(result.current.postLcpRuntimeReady).toBe(true)
    expect(result.current.lcpLoaded).toBe(false)
  })

  it('reveals hero enhancers and post-LCP runtime together on a single idle window after LCP', async () => {
    const { result } = await renderHook(() =>
      useTravelDetailsPerformance({
        travel: heroTravel,
        isMobile: false,
        isLoading: false,
      })
    )

    await act(async () => {
      result.current.setLcpLoaded(true)
    })

    await act(async () => {
      await Promise.resolve()
    })

    expect(result.current.heroEnhancersReady).toBe(false)
    expect(result.current.postLcpRuntimeReady).toBe(false)

    // #558: a single idle callback after LCP flips both gates in the same commit
    // instead of a 250→500 fixed-timer ladder, so chrome no longer steps in.
    await act(async () => {
      jest.advanceTimersByTime(250)
      await Promise.resolve()
    })

    expect(result.current.heroEnhancersReady).toBe(true)
    expect(result.current.postLcpRuntimeReady).toBe(true)
  })

  it('resets web gates during render on a cache-hit travel swap (isLoading stays false)', async () => {
    const firstTravel = {
      id: 1,
      name: 'First travel',
      gallery: [{ id: 'hero-1', url: 'https://example.com/a.jpg' }],
    } as any
    const secondTravel = {
      id: 2,
      name: 'Second travel',
      gallery: [{ id: 'hero-2', url: 'https://example.com/b.jpg' }],
    } as any

    const { result, rerender } = await renderHook(
      ({ travel }) =>
        useTravelDetailsPerformance({ travel, isMobile: false, isLoading: false }),
      { initialProps: { travel: firstTravel } }
    )

    // Bring the first travel's gates fully open (simulating the previous page).
    await act(async () => {
      result.current.setLcpLoaded(true)
    })
    await act(async () => {
      await Promise.resolve()
    })
    await act(() => {
      jest.advanceTimersByTime(500)
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(result.current.lcpLoaded).toBe(true)
    expect(result.current.postLcpRuntimeReady).toBe(true)
    expect(result.current.heroEnhancersReady).toBe(true)

    // SPA cache-hit navigation: same hook instance, isLoading never flips true.
    await act(async () => {
      await rerender({ travel: secondTravel })
    })

    // First render of the new travel must NOT carry the heavy gates over.
    expect(result.current.lcpLoaded).toBe(false)
    expect(result.current.postLcpRuntimeReady).toBe(false)
    expect(result.current.heroEnhancersReady).toBe(false)
    expect(result.current.sliderReady).toBe(false)

    // Then the idle effects re-reveal the chrome progressively.
    await act(async () => {
      result.current.setLcpLoaded(true)
    })
    await act(async () => {
      await Promise.resolve()
    })
    await act(() => {
      jest.advanceTimersByTime(500)
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(result.current.heroEnhancersReady).toBe(true)
    expect(result.current.postLcpRuntimeReady).toBe(true)
  })

  it.each(['travel-swap', 'loading'] as const)('cancels an old pending chrome reveal after %s', async boundary => {
    const { result, rerender } = await renderHook(
      ({ travel, isLoading }) => useTravelDetailsPerformance({ travel, isMobile: true, isLoading }),
      { initialProps: { travel: heroTravel, isLoading: false } },
    )
    await act(async () => { result.current.setLcpLoaded(true) })
    await act(() => { jest.advanceTimersByTime(100) })
    expect(result.current.postLcpRuntimeReady).toBe(false)

    await rerender({
      travel: boundary === 'travel-swap' ? { ...heroTravel, id: 2 } : heroTravel,
      isLoading: boundary === 'loading',
    })
    await act(async () => {
      jest.advanceTimersByTime(150)
      await Promise.resolve()
    })
    expect(result.current.heroEnhancersReady).toBe(false)
    expect(result.current.postLcpRuntimeReady).toBe(false)
    if (boundary === 'travel-swap') {
      expect(result.current.lcpLoaded).toBe(false)
      expect(result.current.sliderReady).toBe(false)
    } else {
      expect(result.current.deferAllowed).toBe(false)
    }
  })

  it.each(['sliderReady', 'heroEnhancersReady', 'postLcpRuntimeReady'] as const)('does not apply an already suspended %s reveal to the next travel', async gate => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    let latest!: ReturnType<typeof useTravelDetailsPerformance>
    const pending = new Promise<void>(() => {})
    function SliderChrome({ travelId, ready }: { travelId: number; ready: boolean }) {
      if (travelId === 1 && ready) throw pending
      return createElement('div', null, `${travelId}:${ready}`)
    }
    function Probe({ travel }: { travel: typeof heroTravel }) {
      latest = useTravelDetailsPerformance({ travel, isMobile: true, isLoading: false })
      return createElement(Suspense, { fallback: 'Loading' }, createElement(SliderChrome, { travelId: travel.id, ready: latest[gate] }))
    }
    try {
      await actDOM(async () => { root.render(createElement(Probe, { travel: heroTravel })) })
      await actDOM(async () => { latest.setLcpLoaded(true); await Promise.resolve() })
      await actDOM(async () => { jest.advanceTimersByTime(250); await Promise.resolve() })
      expect(host.textContent).toBe('1:false')
      await actDOM(async () => {
        flushSync(() => root.render(createElement(Probe, { travel: { ...heroTravel, id: 2 } })))
      })
      expect(host.textContent).toBe('2:false')
      expect(latest.lcpLoaded).toBe(false)
      expect(latest[gate]).toBe(false)
      await actDOM(async () => {
        flushSync(() => root.render(createElement(Probe, { travel: heroTravel })))
      })
      expect(host.textContent).toBe('1:false')
      expect(latest[gate]).toBe(false)
    } finally {
      await actDOM(async () => { root.unmount() })
      host.remove()
    }
  })

  it.each(['deferAllowed', 'heroEnhancersReady', 'postLcpRuntimeReady'] as const)('keeps an already suspended %s reveal closed while loading', async gate => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    let latest!: ReturnType<typeof useTravelDetailsPerformance>
    const pending = new Promise<void>(() => {})
    function Chrome({ loading, ready }: { loading: boolean; ready: boolean }) {
      if (!loading && ready) throw pending
      return createElement('div', null, `${loading}:${ready}`)
    }
    function Probe({ loading }: { loading: boolean }) {
      latest = useTravelDetailsPerformance({ travel: heroTravel, isMobile: true, isLoading: loading })
      return createElement(Suspense, { fallback: 'Loading' }, createElement(Chrome, { loading, ready: latest[gate] }))
    }
    try {
      await actDOM(async () => { root.render(createElement(Probe, { loading: false })) })
      await actDOM(async () => { latest.setLcpLoaded(true); await Promise.resolve() })
      await actDOM(async () => { jest.advanceTimersByTime(250); await Promise.resolve() })
      expect(host.textContent).toBe('false:false')
      await actDOM(async () => {
        flushSync(() => root.render(createElement(Probe, { loading: true })))
      })
      expect(host.textContent).toBe('true:false')
      expect(latest[gate]).toBe(false)
    } finally {
      await actDOM(async () => { root.unmount() })
      host.remove()
    }
  })

  it('keeps post-LCP chrome out of the critical path until LCP, then reveals it in one step', async () => {
    const { result } = await renderHook(() =>
      useTravelDetailsPerformance({
        travel: heroTravel,
        isMobile: false,
        isLoading: false,
      })
    )

    // Before LCP nothing post-LCP is revealed (chrome must not enter the critical path).
    expect(result.current.heroEnhancersReady).toBe(false)
    expect(result.current.postLcpRuntimeReady).toBe(false)

    await act(async () => {
      result.current.setLcpLoaded(true)
    })

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      jest.advanceTimersByTime(250)
      await Promise.resolve()
    })

    expect(result.current.heroEnhancersReady).toBe(true)
    expect(result.current.postLcpRuntimeReady).toBe(true)
  })
})
