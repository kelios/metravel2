import tatry from '@/__tests__/fixtures/accessDecisions/1000.json'
import tyniec from '@/__tests__/fixtures/accessDecisions/422.json'
import { Suspense, createContext, type ReactNode } from 'react';
import { render as renderTree, act } from '@testing-library/react-native'
import type { RenderResult } from '@testing-library/react-native'
import { Animated, Platform } from 'react-native'
import { TravelDetailsDeferredTransition, TravelDetailsMeasuredFlow } from '@/components/travel/details/TravelDetailsDeferredTransition'

type TransitionProps = Parameters<typeof TravelDetailsDeferredTransition>[0]
type CapturedProps = Omit<TransitionProps, 'pending' | 'placeholder'> & { pending?: boolean; placeholder?: ReactNode }
const mockTransitionScope = createContext<Map<string, CapturedProps> | null>(null)

let mockResponsiveWidth = 1366
let mockHasResolvableAuthor = false
const mockAuthorCardSpy: jest.Mock<any, any> = jest.fn(() => null)
const mockMapSectionSpy: jest.Mock<any, any> = jest.fn(() => null)
const mockSidebarSectionSpy: jest.Mock<any, any> = jest.fn(() => null)
const mockSidebarLifecycle: string[] = []
const mockFooterSectionSpy: jest.Mock<any, any> = jest.fn(() => null)
const mockCommentsSectionSpy: jest.Mock<any, any> = jest.fn(() => null)
const mockTravelDescriptionSpy: jest.Mock<any, any> = jest.fn(() => null)
type ObserverEntry = {
  callback: IntersectionObserverCallback
  observe: jest.Mock
  disconnect: jest.Mock
}

jest.mock('@/components/travel/details/TravelDetailsDeferredTransition', () => {
  const React = require('react')
  const actual = jest.requireActual('@/components/travel/details/TravelDetailsDeferredTransition')
  return {
    ...actual,
    TravelDetailsDeferredTransition: jest.fn((props: TransitionProps) => {
      const scope = React.useContext(mockTransitionScope)
      scope?.set(props.testID, props)
      return React.createElement(actual.TravelDetailsDeferredTransition, props)
    }),
    TravelDetailsMeasuredFlow: jest.fn((props: Parameters<typeof TravelDetailsMeasuredFlow>[0]) => {
      const scope = React.useContext(mockTransitionScope)
      scope?.set(props.testID, props)
      return React.createElement(actual.TravelDetailsMeasuredFlow, props)
    }),
  }
})

jest.mock('@/components/travel/AuthorCard', () => ({
  __esModule: true,
  default: (props: any) => mockAuthorCardSpy(props),
  hasResolvableAuthor: () => mockHasResolvableAuthor,
}))

jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useResponsiveWidth: () => mockResponsiveWidth,
}))

jest.mock('@/components/travel/ShareButtons', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/components/travel/CommentsSection', () => ({
  __esModule: true,
  CommentsSection: (props: any) => mockCommentsSectionSpy(props),
}))

jest.mock('@/components/travel/TravelRatingSection', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/components/travel/TravelDescription', () => ({
  __esModule: true,
  default: (props: any) => mockTravelDescriptionSpy(props),
}))

jest.mock('@/components/travel/TravelDetailSkeletons', () => ({
  AuthorSectionSkeleton: () => null,
  CommentsSkeleton: () => null,
  FooterSectionSkeleton: () => null,
  MapSectionSkeleton: () => null,
  RatingSectionSkeleton: () => null,
}))
jest.mock('@/components/travel/NearTravelListSkeleton', () => ({
  SidebarSectionSkeleton: () => null,
}))

jest.mock('@/components/travel/details/sections/TravelDetailsMapSection', () => ({
  __esModule: true,
  TravelDetailsMapSection: (props: any) => mockMapSectionSpy(props),
}))

jest.mock('@/components/travel/details/sections/TravelDetailsSidebarSection', () => {
  const React = require('react')
  return {
    __esModule: true,
    TravelDetailsSidebarSection: (props: any) => {
      // #2917: экземпляр сайдбара помечает своё рождение и смерть id статьи, с
      // которой смонтирован, — так видно, пережил ли он смену статьи.
      // Ленивое начальное состояние фиксирует id на момент монтирования: оно
      // меняется только вместе с экземпляром, поэтому эффект и видит remount.
      const [mountedTravelId] = React.useState(() => props.travel.id)
      React.useEffect(() => {
        mockSidebarLifecycle.push(`mount:${mountedTravelId}`)
        return () => { mockSidebarLifecycle.push(`unmount:${mountedTravelId}`) }
      }, [mountedTravelId])
      return mockSidebarSectionSpy(props)
    },
  }
})

jest.mock('@/components/travel/details/sections/TravelDetailsFooterSection', () => ({
  __esModule: true,
  TravelDetailsFooterSection: (props: any) => mockFooterSectionSpy(props),
}))

// Advancing timers past the author/rating fallback mounts sections that need
// app providers; they are irrelevant to the deferred reserve contract.
jest.mock('@/components/travel/details/TravelPeerBadgesSection', () => ({
  __esModule: true,
  default: () => null,
  TravelPeerBadgesSection: () => null,
}))

describe('TravelDeferredSections (web author defer)', () => {
  const originalIntersectionObserver = global.IntersectionObserver
  let observers: ObserverEntry[] = []

  beforeEach(() => {
    jest.mocked(TravelDetailsDeferredTransition).mockClear()
    jest.mocked(TravelDetailsMeasuredFlow).mockClear()
    jest.useFakeTimers()
    Platform.OS = 'web'
    Platform.select = (obj: any) => obj.web || obj.default
    observers = []
    class MockIntersectionObserver {
      callback: IntersectionObserverCallback
      observe = jest.fn()
      disconnect = jest.fn()

      constructor(callback: IntersectionObserverCallback) {
        this.callback = callback
        observers.push(this as unknown as ObserverEntry)
      }
    }
    ;(global as any).IntersectionObserver = MockIntersectionObserver
    ;(window as any).IntersectionObserver = MockIntersectionObserver
    mockAuthorCardSpy.mockClear()
    mockMapSectionSpy.mockClear()
    mockSidebarSectionSpy.mockClear()
    mockFooterSectionSpy.mockClear()
    mockCommentsSectionSpy.mockClear()
    mockTravelDescriptionSpy.mockClear()
  })

  afterEach(() => {
    jest.useRealTimers()
    ;(global as any).IntersectionObserver = originalIntersectionObserver
    ;(window as any).IntersectionObserver = originalIntersectionObserver
  })

  it('skips author card on desktop web (author is in sidebar)', async () => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')

    const travel: any = {
      id: 1,
      name: 'Immediate author travel',
      description: '<p>Test description</p>',
      gallery: [],
      youtube_link: null,
      recommendation: '',
      plus: '',
      minus: '',
      rating: 0,
      rating_count: 0,
      user_rating: null,
    }

    const anchors: any = {
      description: { current: null },
      video: { current: null },
      comments: { current: null },
      map: { current: null },
      gallery: { current: null },
      recommendation: { current: null },
      plus: { current: null },
      minus: { current: null },
      points: { current: null },
      near: { current: null },
      popular: { current: null },
      excursions: { current: null },
    }

    await renderTree(
      <Suspense fallback={null}>
        <TravelDeferredSections
          travel={travel}
          isMobile={false}
          forceOpenKey={null}
          anchors={anchors}
          scrollY={new Animated.Value(0)}
          viewportHeight={900}
          scrollToMapSection={() => {}}
        />
      </Suspense>,
    )

    // On desktop, author is shown in the sidebar (CompactSideBarTravel),
    // so DesktopAuthorSection returns null and AuthorCard is not rendered here.
    expect(mockAuthorCardSpy).not.toHaveBeenCalled()
  })

  it('registers a zero-reserve narrow web author owner before load and replaces the article lifecycle', async () => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
    const anchors: any = Object.fromEntries(['comments', 'description', 'excursions', 'gallery', 'map', 'minus',
      'near', 'plus', 'points', 'popular', 'recommendation', 'video'].map(key => [key, { current: null }]))
    const lifecycle: string[] = []
    const transitions = new Map<string, CapturedProps>()
    const marker = 'travel-details-inline-author-transition'
    const sections = (id: number, isMobile = false) => (
      <mockTransitionScope.Provider value={transitions}><Suspense fallback={null}>
        <TravelDeferredSections travel={{ id, gallery: [] }} isMobile={isMobile}
          forceOpenKey={null} anchors={anchors} scrollToMapSection={() => {}} />
      </Suspense></mockTransitionScope.Provider>
    )
    mockResponsiveWidth = 1024
    mockHasResolvableAuthor = true
    mockAuthorCardSpy.mockImplementation(({ travel }) => {
      const React = require('react')
      const [mountedTravelId] = React.useState(travel.id)
      React.useEffect(() => {
        lifecycle.push(`mount:${mountedTravelId}`)
        return () => { lifecycle.push(`unmount:${mountedTravelId}`) }
      }, [mountedTravelId])
      return null
    })
    let tree: RenderResult | undefined
    try {
      tree = await renderTree(sections(41))
      expect(transitions.get(marker)).toMatchObject({ isMobile: false, children: null })
      expect(transitions.get(marker)?.reserveHeight).toBeUndefined()
      expect(transitions.get(marker)?.pending).toBeUndefined()
      expect(lifecycle).toEqual([])

      await act(async () => { jest.advanceTimersByTime(300) })
      await act(async () => { jest.advanceTimersByTime(600) })
      expect(tree.getByTestId('travel-details-author')).toBeTruthy()
      expect(lifecycle).toEqual(['mount:41'])

      await tree.rerender(sections(42))
      expect(lifecycle).toEqual(['mount:41', 'unmount:41'])
      await act(async () => { jest.advanceTimersByTime(300) })
      await act(async () => { jest.advanceTimersByTime(600) })
      expect(mockAuthorCardSpy.mock.calls.at(-1)?.[0].travel.id).toBe(42)
      expect(lifecycle).toEqual(['mount:41', 'unmount:41', 'mount:42'])

      transitions.clear()
      mockResponsiveWidth = 1366
      await tree.rerender(sections(43))
      expect(transitions.has(marker)).toBe(false)
      transitions.clear()
      mockResponsiveWidth = 390
      await tree.rerender(sections(44, true))
      expect(transitions.has(marker)).toBe(false)
    } finally {
      if (tree) await tree.unmount()
      mockResponsiveWidth = 1366
      mockHasResolvableAuthor = false
      mockAuthorCardSpy.mockImplementation(() => null)
    }
  })

  it('measures the late mobile author and rating blocks instead of pushing a visible footer', async () => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
    const anchors: any = Object.fromEntries(['comments', 'description', 'excursions', 'gallery', 'map', 'minus',
      'near', 'plus', 'points', 'popular', 'recommendation', 'video'].map(key => [key, { current: null }]))
    const transitions = new Map<string, CapturedProps>()
    const tree = await renderTree(
      <mockTransitionScope.Provider value={transitions}><Suspense fallback={null}>
        <TravelDeferredSections travel={{ id: 51, gallery: [] }} isMobile
          forceOpenKey={null} anchors={anchors} scrollToMapSection={() => {}} />
      </Suspense></mockTransitionScope.Provider>,
    )
    try {
      // Оба блока стоят выше футера; без резерва они приходят по наблюдателю
      // и должны входить в общую геометрию якоря, как на десктопе.
      expect(transitions.get('travel-details-mobile-author-transition')).toMatchObject({ isMobile: true, pending: true })
      expect(transitions.get('travel-details-mobile-author-transition')?.reserveHeight).toBeUndefined()
      expect(transitions.get('travel-details-rating-transition')).toMatchObject({ isMobile: true, pending: true })
      expect(transitions.has('travel-details-inline-author-transition')).toBe(false)
    } finally {
      await tree.unmount()
    }
  })

  it('keeps heavy sections deferred while resolving the footer in the post-LCP tree', async () => {
    const {
      TravelDeferredSections,
      shouldLoadFooterSectionForPlatform,
    } = require('@/components/travel/details/TravelDetailsDeferred.tsx')

    expect(shouldLoadFooterSectionForPlatform('web', false)).toBe(true)
    expect(shouldLoadFooterSectionForPlatform('ios', false)).toBe(false)
    expect(shouldLoadFooterSectionForPlatform('android', true)).toBe(true)

    const travel: any = {
      id: 2,
      name: 'Deferred below the fold travel',
      description: '<p>Test description</p>',
      gallery: [],
      youtube_link: null,
      recommendation: '',
      plus: '',
      minus: '',
      rating: 0,
      rating_count: 0,
      user_rating: null,
    }

    const anchors: any = {
      description: { current: null },
      video: { current: null },
      comments: { current: null },
      map: { current: null },
      gallery: { current: null },
      recommendation: { current: null },
      plus: { current: null },
      minus: { current: null },
      points: { current: null },
      near: { current: null },
      popular: { current: null },
      excursions: { current: null },
    }

    await renderTree(
      <Suspense fallback={null}>
        <TravelDeferredSections
          travel={travel}
          isMobile={false}
          forceOpenKey={null}
          anchors={anchors}
          scrollY={new Animated.Value(0)}
          viewportHeight={900}
          scrollToMapSection={() => {}}
        />
      </Suspense>,
    )
    await act(async () => { jest.advanceTimersByTime(400) })

    expect(mockMapSectionSpy).not.toHaveBeenCalled()
    expect(mockSidebarSectionSpy).not.toHaveBeenCalled()
    expect(mockCommentsSectionSpy).not.toHaveBeenCalled()
  })

  it('renders sidebar and comments immediately when opened via section navigation', async () => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')

    const travel: any = {
      id: 4,
      name: 'Deferred force-open travel',
      description: '<p>Test description</p>',
      gallery: [],
      youtube_link: null,
      recommendation: '',
      plus: '',
      minus: '',
      rating: 0,
      rating_count: 0,
      user_rating: null,
    }

    const anchors: any = {
      description: { current: null },
      video: { current: null },
      comments: { current: null },
      map: { current: null },
      gallery: { current: null },
      recommendation: { current: null },
      plus: { current: null },
      minus: { current: null },
      points: { current: null },
      near: { current: null },
      popular: { current: null },
      excursions: { current: null },
    }

    await renderTree(
      <Suspense fallback={null}>
        <TravelDeferredSections
          travel={travel}
          isMobile={false}
          forceOpenKey="near"
          anchors={anchors}
          scrollY={new Animated.Value(0)}
          viewportHeight={900}
          scrollToMapSection={() => {}}
        />
      </Suspense>,
    )

    // forceOpenKey='near' makes the deferred wrapper mount the sidebar section
    // (the sidebar itself doesn't consume forceOpenKey — loading is decided here).
    expect(mockSidebarSectionSpy).toHaveBeenCalled()

    mockSidebarSectionSpy.mockClear()
    mockCommentsSectionSpy.mockClear()

    await renderTree(
      <Suspense fallback={null}>
        <TravelDeferredSections
          travel={travel}
          isMobile={false}
          forceOpenKey="comments"
          anchors={anchors}
          scrollY={new Animated.Value(0)}
          viewportHeight={900}
          scrollToMapSection={() => {}}
        />
      </Suspense>,
    )

    expect(mockCommentsSectionSpy).toHaveBeenCalled()
  })

  it('keeps comments loadable even when travel metadata has no comment thread fields', async () => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')

    const travel: any = {
      id: 5,
      name: 'Deferred comments metadata travel',
      description: '<p>Test description</p>',
      gallery: [],
      youtube_link: null,
      recommendation: '',
      plus: '',
      minus: '',
      rating: 0,
      rating_count: 0,
      user_rating: null,
      comments_count: null,
      comment_count: null,
      thread_id: null,
      comment_thread_id: null,
    }

    const anchors: any = {
      description: { current: null },
      video: { current: null },
      comments: { current: null },
      map: { current: null },
      gallery: { current: null },
      recommendation: { current: null },
      plus: { current: null },
      minus: { current: null },
      points: { current: null },
      near: { current: null },
      popular: { current: null },
      excursions: { current: null },
    }

    await renderTree(
      <Suspense fallback={null}>
        <TravelDeferredSections
          travel={travel}
          isMobile={false}
          forceOpenKey="comments"
          anchors={anchors}
          scrollY={new Animated.Value(0)}
          viewportHeight={900}
          scrollToMapSection={() => {}}
        />
      </Suspense>,
    )

    expect(mockCommentsSectionSpy.mock.calls).toEqual(
      expect.arrayContaining([
        [
          expect.objectContaining({
            autoload: true,
            canLoadComments: true,
            lazyLoad: true,
          }),
          undefined,
        ],
      ]),
    )
  })

  it('passes mounted and settled signals separately and rejects stale travel callbacks', async () => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
    const travel: any = {
      id: 6,
      name: 'Stable deferred upstream travel',
      description: '<p>Test description</p>',
      gallery: [],
    }
    const anchors: any = {
      comments: { current: null },
      description: { current: null },
      excursions: { current: null },
      gallery: { current: null },
      map: { current: null },
      minus: { current: null },
      near: { current: null },
      plus: { current: null },
      points: { current: null },
      popular: { current: null },
      recommendation: { current: null },
      video: { current: null },
    }
    const layoutEvent = (height: number) => ({
      nativeEvent: { layout: { height, width: 920, x: 0, y: 0 } },
    })
    // This renderer has disconnected/null DOM refs: it verifies caller signals,
    // not visibility or geometry. The real RNW/ReactDOM Transition suite proves
    // positive DOM measurements, pre-paint display and reserve/anchor behavior.
    // Props belong to a mounted root. Both roots below render transitions with
    // the same IDs, so a global last-call spy can read the other tree's state.
    const sidebarTransitions = new Map<string, CapturedProps>()
    const commentsTransitions = new Map<string, CapturedProps>()
    const transitionProps = (scope: Map<string, CapturedProps>, testID: string) => () => scope.get(testID)!

    let sidebarTree: RenderResult
    sidebarTree = await renderTree(
      <mockTransitionScope.Provider value={sidebarTransitions}><Suspense fallback={null}>
        <TravelDeferredSections
          travel={travel}
          isMobile={false}
          forceOpenKey="near"
          anchors={anchors}
          scrollToMapSection={() => {}}
        />
      </Suspense></mockTransitionScope.Provider>,
    )

    const sidebarTransition = transitionProps(sidebarTransitions, 'travel-details-sidebar-transition')
    expect(sidebarTransition().runtimeFrameReady).toBe(false)

    const sidebarRuntimeLayout = mockSidebarSectionSpy.mock.calls.at(-1)?.[0]?.onRuntimeFrameReady
    expect(sidebarRuntimeLayout).toEqual(expect.any(Function))
    const previousFetchState = mockSidebarSectionSpy.mock.calls.at(-1)?.[0]?.onFetchState

    const sidebarVisibilityLayout = mockSidebarSectionSpy.mock.calls.at(-1)?.[0]?.onRuntimeVisibilityReady
    expect(sidebarVisibilityLayout).toEqual(expect.any(Function))
    expect(sidebarTransition().runtimeFrameReady).toBe(false)
    await act(async () => { sidebarVisibilityLayout(layoutEvent(300)) })
    expect(sidebarTransition().runtimeVisibilityReady).toBe(true)
    expect(sidebarTransition().runtimeFrameReady).toBe(false)

    // First real frame is not the settled frame: `Популярные` is still growing.
    await act(async () => {
      sidebarRuntimeLayout(layoutEvent(300))
      jest.advanceTimersByTime(200)
    })
    expect(sidebarTransition().runtimeVisibilityReady).toBe(true)
    expect(sidebarTransition().runtimeFrameReady).toBe(false)

    // A new height restarts the quiet window instead of releasing the reserve.
    await act(async () => {
      sidebarRuntimeLayout(layoutEvent(548))
      jest.advanceTimersByTime(200)
    })
    expect(sidebarTransition().runtimeVisibilityReady).toBe(true)
    expect(sidebarTransition().runtimeFrameReady).toBe(false)

    await act(async () => {
      jest.advanceTimersByTime(400)
    })
    expect(sidebarTransition().runtimeFrameReady).toBe(true)

    // Old travel callbacks must not expose a new visit, even on back navigation.
    await sidebarTree!.rerender(<mockTransitionScope.Provider value={sidebarTransitions}><Suspense fallback={null}><TravelDeferredSections
      travel={{ ...travel, id: 999 }} isMobile={false} forceOpenKey="near"
      anchors={anchors} scrollToMapSection={() => {}} /></Suspense></mockTransitionScope.Provider>)
    const newTransition = transitionProps(sidebarTransitions, 'travel-details-sidebar-transition')
    await act(async () => { sidebarVisibilityLayout(layoutEvent(300)) })
    expect(newTransition().runtimeVisibilityReady).toBe(false)
    expect(newTransition().runtimeFrameReady).toBe(false)
    // The old settle/layout callback must also belong to its original visit.
    await act(async () => {
      sidebarRuntimeLayout(layoutEvent(548))
      jest.advanceTimersByTime(400)
    })
    expect(newTransition().runtimeFrameReady).toBe(false)
    const newVisibilityLayout = mockSidebarSectionSpy.mock.calls.at(-1)?.[0]?.onRuntimeVisibilityReady
    await act(async () => { newVisibilityLayout(layoutEvent(300)) })
    expect(newTransition().runtimeVisibilityReady).toBe(true)
    expect(newTransition().runtimeFrameReady).toBe(false)

    // Same-size loaded lists need no extra ResizeObserver event. The current
    // mounted frame, not the previous article or an unverified idle report,
    // feeds the unchanged quiet-window measurement.
    const fetchState = mockSidebarSectionSpy.mock.calls.at(-1)?.[0]?.onFetchState
    const frame = document.createElement('div')
    const measure = jest.fn(() => ({ width: 390, height: 981 }) as DOMRect)
    frame.getBoundingClientRect = measure
    document.body.append(frame)
    try {
      await act(async () => {
        previousFetchState(true, frame)
        previousFetchState(false, frame)
        fetchState(false, frame)
        fetchState(true, frame)
        jest.advanceTimersByTime(319)
      })
      expect(measure).not.toHaveBeenCalled()
      expect(newTransition().runtimeFrameReady).toBe(false)
      await act(async () => {
        fetchState(false, frame)
        jest.advanceTimersByTime(319)
      })
      expect(measure).toHaveBeenCalledTimes(1)
      expect(newTransition().runtimeFrameReady).toBe(false)
      // #4304: a request that starts inside the quiet window cancels it.
      await act(async () => {
        fetchState(true, frame)
        jest.advanceTimersByTime(1000)
      })
      expect(newTransition().runtimeFrameReady).toBe(false)
      await act(async () => {
        fetchState(false, frame)
        jest.advanceTimersByTime(319)
      })
      expect(newTransition().runtimeFrameReady).toBe(false)
      await act(async () => { jest.advanceTimersByTime(1) })
      expect(newTransition().runtimeFrameReady).toBe(true)
    } finally { frame.remove() }

    mockCommentsSectionSpy.mockClear()
    await renderTree(
      <mockTransitionScope.Provider value={commentsTransitions}><Suspense fallback={null}>
        <TravelDeferredSections
          travel={travel}
          isMobile={false}
          forceOpenKey="comments"
          anchors={anchors}
          scrollToMapSection={() => {}}
        />
      </Suspense></mockTransitionScope.Provider>,
    )

    const commentsTransition = transitionProps(commentsTransitions, 'travel-details-comments-transition')
    expect(commentsTransition().runtimeFrameReady).toBe(false)
    expect(commentsTransition().runtimeVisibilityReady).toBeUndefined()

    // A section whose data never arrives must still become interactive: the
    // fail-open timeout releases the reserve without a single layout event.
    await act(async () => {
      jest.advanceTimersByTime(6000)
    })
    expect(commentsTransition().runtimeFrameReady).toBe(true)
  })

  // #2917: при SPA-переходе смонтированные списки сайдбара получали новый
  // `travel`, их near-запрос стартовал с ключом новой статьи и тут же обрывался
  // сбросом прогрессивного гейта. Экземпляр сайдбара принадлежит одной статье.
  it('remounts the sidebar instance when the travel changes instead of re-keying a live one', async () => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
    const anchors: any = Object.fromEntries(['comments', 'description', 'excursions', 'gallery', 'map', 'minus',
      'near', 'plus', 'points', 'popular', 'recommendation', 'video'].map((key) => [key, { current: null }]))
    const travelOf = (id: number): any => ({ id, name: `Travel ${id}`, description: '<p>Test</p>', gallery: [] })
    const transitions = new Map<string, CapturedProps>()
    const sections = (travel: any) => (
      <mockTransitionScope.Provider value={transitions}><Suspense fallback={null}>
        <TravelDeferredSections travel={travel} isMobile={false} forceOpenKey="near" anchors={anchors} scrollToMapSection={() => {}} />
      </Suspense></mockTransitionScope.Provider>
    )
    mockSidebarLifecycle.length = 0
    let tree: RenderResult
    tree = await renderTree(sections(travelOf(6)))
    expect(mockSidebarLifecycle).toEqual(['mount:6'])

    await tree.rerender(sections(travelOf(7)))
    expect(mockSidebarLifecycle).toEqual(['mount:6', 'unmount:6', 'mount:7'])
    expect(mockSidebarSectionSpy.mock.calls.at(-1)?.[0]?.travel.id).toBe(7)
  })

  it.each([true, false])('#4310: terminal navigation host is mobile web only (mobile=%s)', async (isMobile) => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
    const anchors: any = Object.fromEntries(['comments', 'description', 'excursions', 'gallery', 'map', 'minus',
      'near', 'plus', 'points', 'popular', 'recommendation', 'video'].map(key => [key, { current: null }]))
    const tree = await renderTree(<Suspense fallback={null}>
      <TravelDeferredSections travel={{ id: 7, gallery: [] }} isMobile={isMobile} forceOpenKey="near" anchors={anchors} scrollToMapSection={() => {}} />
    </Suspense>)
    const props = mockSidebarSectionSpy.mock.calls.at(-1)?.[0]
    expect(props?.travel.id).toBe(7)
    const marker = 'travel-details-mobile-navigation-end'
    const output = JSON.stringify(tree.toJSON())
    if (isMobile) {
      expect(props.renderNavigationAtEnd).toEqual(expect.any(Function))
      expect(output).toContain(JSON.stringify({ type: 'div', props: { 'data-testid': marker }, children: [] }))
    } else {
      expect(props.renderNavigationAtEnd).toBeUndefined()
      expect(output).not.toContain(marker)
    }
  })

  // #4356: реальные блоки — 2509 px (9 правил) на 390 px и 1037 px (8 правил) на 1440 px.
  it.each([
    [true, tyniec, 2520],
    [false, tatry, 920],
    [true, undefined, null],
    [true, { rules: 'broken' }, null],
  ])('reserves the access block before the map module (mobile=%s)', async (isMobile, decision, height) => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
    const anchors: any = Object.fromEntries(['comments', 'description', 'excursions', 'gallery', 'map', 'minus',
      'near', 'plus', 'points', 'popular', 'recommendation', 'video'].map(key => [key, { current: null }]))
    const transitions = new Map<string, CapturedProps>()
    await renderTree(
      <mockTransitionScope.Provider value={transitions}>
        <TravelDeferredSections travel={{ id: 4356, gallery: [], access_decision_v1: decision } as any}
          isMobile={isMobile} forceOpenKey={null} anchors={anchors} scrollToMapSection={jest.fn()} />
      </mockTransitionScope.Provider>,
    )
    const placeholder = await renderTree(<>{transitions.get('travel-details-map-transition')!.placeholder}</>)
    const reserve = placeholder.queryByTestId('travel-access-decision-reserve', { includeHiddenElements: true })
    if (height) expect(reserve).toHaveStyle({ height })
    else expect(reserve).toBeNull()
  })

  it.each([undefined, 0, 2])('reserves profiles before the map module, retaining navigation anchors (count=%s)', async count => {
    const { TravelDeferredSections } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
    const anchors: any = Object.fromEntries(['comments', 'description', 'excursions', 'gallery', 'map', 'minus',
      'near', 'plus', 'points', 'popular', 'recommendation', 'video'].map(key => [key, { current: null }]))
    const travel: any = { id: 3382, gallery: [], route_track_files_count: count }
    const transitions = new Map<string, CapturedProps>()
    const scrollToMapSection = jest.fn()
    const sections = (forceOpenKey: string | null) => (
      <mockTransitionScope.Provider value={transitions}>
        <TravelDeferredSections travel={travel} isMobile forceOpenKey={forceOpenKey} anchors={anchors} scrollToMapSection={scrollToMapSection} />
      </mockTransitionScope.Provider>
    )
    let tree: RenderResult
    tree = await renderTree(sections(null))
    expect(transitions.get('travel-details-map-transition')).toMatchObject({ pending: true })
    const placeholder = await renderTree(<>{transitions.get('travel-details-map-transition')!.placeholder}</>)
    if (count) expect(placeholder.getByTestId('route-elevation-profiles-reserve', { includeHiddenElements: true })).toHaveStyle({ height: 1120 })
    else expect(placeholder.queryByTestId('route-elevation-profiles-reserve', { includeHiddenElements: true })).toBeNull()
    expect(mockMapSectionSpy).not.toHaveBeenCalled()
    await tree.rerender(sections('map'))
    const transition = transitions.get('travel-details-map-transition')!
    expect(transition).toMatchObject({ pending: false })
    expect(transition.reserveHeight).toBeUndefined()
    expect(mockMapSectionSpy).toHaveBeenCalled()
    const mapProps = mockMapSectionSpy.mock.calls.at(-1)![0]
    expect(mapProps.travel).toBe(travel)
    expect(mapProps.anchors).toBe(anchors)
    expect(mapProps.scrollToMapSection).toBe(scrollToMapSection)
    expect(mapProps.forceOpenKey).toBe('map')
  })
})

it('scopes initial rating growth deferral to the ready desktop guest without an explicit rating jump', () => {
  const { shouldDeferInitialDesktopRatingGrowth } = require('@/components/travel/details/TravelDetailsDeferred.tsx')
  const guest = { platform: 'web' as const, isMobile: false, width: 1366, readyGuest: true, forceOpenKey: null }
  expect(shouldDeferInitialDesktopRatingGrowth(guest)).toBe(true)
  expect(shouldDeferInitialDesktopRatingGrowth({ ...guest, readyGuest: false })).toBe(false)
  expect(shouldDeferInitialDesktopRatingGrowth({ ...guest, forceOpenKey: 'rating' })).toBe(false)
  expect(shouldDeferInitialDesktopRatingGrowth({ ...guest, isMobile: true, width: 390 })).toBe(false)
  expect(shouldDeferInitialDesktopRatingGrowth({ ...guest, width: 0 })).toBe(false)
  expect(shouldDeferInitialDesktopRatingGrowth({ ...guest, width: 820 })).toBe(false)
  expect(shouldDeferInitialDesktopRatingGrowth({ ...guest, platform: 'ios' })).toBe(false)
  expect(shouldDeferInitialDesktopRatingGrowth({ ...guest, platform: 'android' })).toBe(false)
})
