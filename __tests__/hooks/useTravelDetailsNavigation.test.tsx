import { act, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

import { normalizeMalformedTravelHashUrl, useTravelDetailsNavigation } from '@/hooks/useTravelDetailsNavigation'

jest.mock('@/hooks/useScrollNavigation', () => ({
  useScrollNavigation: jest.fn(),
}))
jest.mock('@/hooks/useActiveSection', () => ({
  useActiveSection: jest.fn(),
}))
// The dedicated DOM suite runs the actual deferred geometry tracker; this
// bridge-only fixture must not load the real lazy article tree.
jest.mock('@/components/travel/details/TravelDetailsDeferred', () => ({
  followArticlePermalink: jest.fn(),
}))

const useScrollNavigation = jest.requireMock('@/hooks/useScrollNavigation')
  .useScrollNavigation as jest.Mock
const useActiveSection = jest.requireMock('@/hooks/useActiveSection')
  .useActiveSection as jest.Mock

describe('useTravelDetailsNavigation', () => {
  const originalOS = Platform.OS
  const originalSelect = Platform.select

  beforeEach(() => {
    Platform.OS = 'web'
    Platform.select = (obj: any) => obj.web ?? obj.default
    jest.useFakeTimers()
  })

  afterEach(() => {
    Platform.OS = originalOS
    Platform.select = originalSelect
    jest.useRealTimers()
  })

  it('normalizes malformed travel URL where query accidentally lands inside hash', () => {
    expect(
      normalizeMalformedTravelHashUrl(
        'http://localhost:8081/travels/krakovskie-dolinki#bedkowska?returnTo=%2Fsearch',
      ),
    ).toBe('/travels/krakovskie-dolinki?returnTo=%2Fsearch#bedkowska')

    expect(
      normalizeMalformedTravelHashUrl(
        'http://localhost:8081/travels/krakovskie-dolinki?returnTo=%2Fsearch#bedkowska',
      ),
    ).toBeNull()
  })

  it('scrolls to section after open-section event', async () => {
    const scrollTo = jest.fn()
    const scrollRef = {
      current: {
        scrollTo: jest.fn(),
        getScrollableNode: () => ({ getBoundingClientRect: jest.fn() }),
      },
    }

    useScrollNavigation.mockReturnValue({
      anchors: { gallery: { current: null }, map: { current: null } },
      scrollTo,
      scrollRef,
    })

    const setActiveSection = jest.fn()
    useActiveSection.mockReturnValue({
      activeSection: 'gallery',
      setActiveSection,
    })

    const startTransition = (cb: () => void) => cb()

    await renderHook(() =>
      useTravelDetailsNavigation({ headerOffset: 72, slug: 'minsk', startTransition })
    )

    await act(() => {})

    await act(() => {
      window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'map' } }))
    })

    await act(() => {
      jest.advanceTimersByTime(1200)
    })

    expect(scrollTo).toHaveBeenCalledWith('map')
    expect(setActiveSection).toHaveBeenCalledWith('gallery')
  })

  it('opens a lazy section directly without waiting for the global event bridge', async () => {
    const scrollTo = jest.fn()
    const scrollRef = {
      current: {
        scrollTo: jest.fn(),
        getScrollableNode: () => ({ getBoundingClientRect: jest.fn() }),
      },
    }

    useScrollNavigation.mockReturnValue({
      anchors: { gallery: { current: null }, comments: { current: null } },
      scrollTo,
      scrollRef,
    })
    useActiveSection.mockReturnValue({
      activeSection: 'gallery',
      setActiveSection: jest.fn(),
    })

    const startTransition = jest.fn((callback: () => void) => callback())
    const { result } = await renderHook(() =>
      useTravelDetailsNavigation({
        headerOffset: 72,
        slug: 'minsk',
        startTransition,
      }),
    )

    await act(() => result.current.openSection('comments'))
    expect(result.current.forceOpenKey).toBe('comments')
    expect(startTransition).not.toHaveBeenCalled()

    await act(() => jest.advanceTimersByTime(1200))
    expect(scrollTo).toHaveBeenCalledWith('comments')
  })

  it('starts one native transaction per section request and cancels it when the article changes', async () => {
    Platform.OS = 'android'
    const scrollTo = jest.fn()
    const cancelNativeScroll = jest.fn()
    const scrollRef = { current: { scrollTo: jest.fn() } }
    useScrollNavigation.mockReturnValue({ anchors: { map: { current: null } }, scrollTo, scrollRef, cancelNativeScroll })
    const setActiveSection = jest.fn()
    useActiveSection.mockReturnValue({ activeSection: 'gallery', setActiveSection })
    const startTransition = (callback: () => void) => callback()
    const { result, rerender } = await renderHook(
      ({ slug }) => useTravelDetailsNavigation({ headerOffset: 72, slug, startTransition }),
      { initialProps: { slug: 'krakow' } },
    )
    await act(() => result.current.openSection('map'))
    expect(result.current.forceOpenKey).toBe('map')
    await act(() => jest.advanceTimersByTime(1000))
    expect(scrollTo.mock.calls).toEqual([['map']])
    await act(() => result.current.openSection('map'))
    expect(scrollTo.mock.calls).toEqual([['map'], ['map']])
    const before = cancelNativeScroll.mock.calls.length
    await rerender({ slug: 'other-article' })
    expect(cancelNativeScroll.mock.calls.length).toBeGreaterThan(before)
    expect(scrollRef.current.scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false })
  })

  it('opens a whitelisted incoming native section only when the correct article is ready', async () => {
    Platform.OS = 'android'
    const scrollTo = jest.fn()
    const cancelNativeScroll = jest.fn()
    const scrollRef = { current: { scrollTo: jest.fn() } }
    useScrollNavigation.mockReturnValue({ anchors: { map: { current: null }, comments: { current: null } }, scrollTo, scrollRef, cancelNativeScroll })
    const setActiveSection = jest.fn()
    useActiveSection.mockReturnValue({ activeSection: 'gallery', setActiveSection })
    const startTransition = (callback: () => void) => callback()
    const { result, rerender } = await renderHook(
      ({ slug, nativeSection, ready }) => useTravelDetailsNavigation({ headerOffset: 72, slug, startTransition, nativeSection, nativeSectionReady: ready }),
      { initialProps: { slug: 'alpha', nativeSection: 'map', ready: false } },
    )
    expect(scrollTo).not.toHaveBeenCalled()
    await rerender({ slug: 'alpha', nativeSection: 'map', ready: true })
    expect(result.current.forceOpenKey).toBe('map')
    expect(scrollTo).toHaveBeenLastCalledWith('map')
    await rerender({ slug: 'alpha', nativeSection: 'comments', ready: true })
    expect(result.current.forceOpenKey).toBe('comments')
    expect(scrollTo).toHaveBeenLastCalledWith('comments')
    await rerender({ slug: 'beta', nativeSection: 'unknown', ready: true })
    expect(result.current.forceOpenKey).toBeNull()
    expect(scrollTo).toHaveBeenCalledTimes(2)
    expect(cancelNativeScroll).toHaveBeenCalled()
  })

  it('uses scrollRef node as scrollRoot when it can scroll by size (regression)', async () => {
    const scrollNode: any = {
      scrollHeight: 1000,
      clientHeight: 200,
      getBoundingClientRect: jest.fn(() => ({ top: 0, bottom: 200 } as any)),
    }
    const scrollRef = {
      current: {
        getScrollableNode: () => scrollNode,
        scrollTo: jest.fn(),
      },
    }

    useScrollNavigation.mockReturnValue({
      anchors: { gallery: { current: null } },
      scrollTo: jest.fn(),
      scrollRef,
    })

    const setActiveSection = jest.fn()
    useActiveSection.mockReturnValue({
      activeSection: 'gallery',
      setActiveSection,
    })

    const startTransition = (cb: () => void) => cb()

    const raf = window.requestAnimationFrame
    ;(window as any).requestAnimationFrame = (cb: FrameRequestCallback) => setTimeout(cb, 0)

    await renderHook(() => useTravelDetailsNavigation({ headerOffset: 72, slug: 'minsk', startTransition }))

    await act(() => {
      jest.runOnlyPendingTimers()
    })

    const calls = useActiveSection.mock.calls
    expect(calls.length).toBeGreaterThan(0)
    expect(calls[calls.length - 1][2]).toBe(scrollNode)

    ;(window as any).requestAnimationFrame = raf
  })

  it('retries scroll reset on web until the scroll container is available (regression)', async () => {
    const scrollTo = jest.fn()
    const scrollContainer = document.createElement('div') as any
    scrollContainer.setAttribute('data-testid', 'travel-details-scroll')
    Object.defineProperties(scrollContainer, {
      scrollHeight: { configurable: true, value: 1200 },
      clientHeight: { configurable: true, value: 400 },
    })
    scrollContainer.scrollTop = 240
    scrollContainer.getBoundingClientRect = jest.fn(() => ({ top: 0, bottom: 400 } as any))
    scrollContainer.scrollTo = jest.fn((arg: any) => {
      if (arg && typeof arg === 'object') {
        scrollContainer.scrollTop = Number(arg.top ?? arg.y ?? 0)
      }
    })

    const docScrollEl = document.documentElement as any
    Object.defineProperty(docScrollEl, 'scrollTop', { value: 180, writable: true })
    Object.defineProperty(document, 'scrollingElement', {
      configurable: true,
      value: docScrollEl,
    })

    const originalWindowScrollTo = window.scrollTo
    window.scrollTo = jest.fn() as any

    const scrollRef = {
      current: {
        scrollTo: jest.fn(),
        getScrollableNode: () => null,
      },
    }

    useScrollNavigation.mockReturnValue({
      anchors: { gallery: { current: null } },
      scrollTo,
      scrollRef,
    })

    const setActiveSection = jest.fn()
    useActiveSection.mockReturnValue({
      activeSection: 'gallery',
      setActiveSection,
    })

    jest.spyOn(window, 'getComputedStyle').mockImplementation((el: any) => {
      if (el === scrollContainer) {
        return { overflowY: 'auto' } as any
      }
      return { overflowY: 'visible' } as any
    })

    const startTransition = (cb: () => void) => cb()

    await renderHook(() => useTravelDetailsNavigation({ headerOffset: 72, slug: 'minsk', startTransition }))

    await act(() => {
      jest.advanceTimersByTime(40)
      document.body.appendChild(scrollContainer)
      jest.advanceTimersByTime(320)
    })

    expect(scrollRef.current.scrollTo).not.toHaveBeenCalled()
    expect(scrollContainer.scrollTo).toHaveBeenCalled()
    expect(scrollContainer.scrollTop).toBe(0)
    expect(docScrollEl.scrollTop).toBe(0)
    expect(window.scrollTo).toHaveBeenCalled()

    window.scrollTo = originalWindowScrollTo
    scrollContainer.remove()
  })

  it('does not reset web scroll to top when the current URL already contains a hash', async () => {
    const scrollTo = jest.fn()
    const scrollContainer = document.createElement('div') as any
    scrollContainer.setAttribute('data-testid', 'travel-details-scroll')
    Object.defineProperties(scrollContainer, {
      scrollHeight: { configurable: true, value: 1200 },
      clientHeight: { configurable: true, value: 400 },
    })
    scrollContainer.scrollTop = 240
    scrollContainer.getBoundingClientRect = jest.fn(() => ({ top: 0, bottom: 400 } as any))
    scrollContainer.scrollTo = jest.fn()

    const docScrollEl = document.documentElement as any
    Object.defineProperty(docScrollEl, 'scrollTop', { value: 180, writable: true })
    Object.defineProperty(document, 'scrollingElement', {
      configurable: true,
      value: docScrollEl,
    })

    const originalWindowScrollTo = window.scrollTo
    window.scrollTo = jest.fn() as any
    window.history.replaceState(null, '', '/travels/minsk?returnTo=%2Fsearch#section-1')

    const scrollRef = {
      current: {
        scrollTo: jest.fn(),
        getScrollableNode: () => null,
      },
    }

    useScrollNavigation.mockReturnValue({
      anchors: { gallery: { current: null } },
      scrollTo,
      scrollRef,
    })

    const setActiveSection = jest.fn()
    useActiveSection.mockReturnValue({
      activeSection: 'gallery',
      setActiveSection,
    })

    jest.spyOn(window, 'getComputedStyle').mockImplementation((el: any) => {
      if (el === scrollContainer) {
        return { overflowY: 'auto' } as any
      }
      return { overflowY: 'visible' } as any
    })

    const startTransition = (cb: () => void) => cb()

    await renderHook(() => useTravelDetailsNavigation({ headerOffset: 72, slug: 'minsk', startTransition }))

    await act(() => {
      jest.advanceTimersByTime(40)
      document.body.appendChild(scrollContainer)
      jest.advanceTimersByTime(320)
    })

    expect(scrollRef.current.scrollTo).not.toHaveBeenCalled()
    expect(scrollContainer.scrollTo).not.toHaveBeenCalled()
    expect(docScrollEl.scrollTop).toBe(180)
    expect(window.scrollTo).not.toHaveBeenCalled()

    window.scrollTo = originalWindowScrollTo
    scrollContainer.remove()
    window.history.replaceState(null, '', '/')
  })
})
