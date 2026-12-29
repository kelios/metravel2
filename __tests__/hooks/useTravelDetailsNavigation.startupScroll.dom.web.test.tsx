import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Platform } from 'react-native'

import { useTravelDetailsNavigation } from '@/hooks/useTravelDetailsNavigation'
import { focusQuickJumpTarget, captureArticleAtFallbackActivation } from '@/components/travel/details/quickJumpFocus.web'

jest.mock('@/components/travel/details/quickJumpFocus', () => jest.requireActual('@/components/travel/details/quickJumpFocus.web'))

jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
  DeviceEventEmitter: { addListener: jest.fn(() => ({ remove: jest.fn() })) },
}))
jest.mock('@/hooks/useScrollNavigation', () => ({ useScrollNavigation: jest.fn() }))
jest.mock('@/hooks/useActiveSection', () => ({ useActiveSection: jest.fn() }))
let mockDelayLayoutImport = false
let mockPendingLayout: (() => void) | null = null
jest.mock('@/components/travel/details/TravelDetailsDeferred', () => ({
  followArticlePermalink: (request: Parameters<typeof import('@/hooks/travelArticlePermalink.web').followArticlePermalink>[0]) => {
    const follow = () => jest.requireActual('@/hooks/travelArticlePermalink.web').followArticlePermalink(request)
    if (mockDelayLayoutImport && request.layoutOnly) { mockPendingLayout = follow; return () => {} }
    return follow()
  },
}))

async function resolvePermalinkModule() {
  await act(async () => { await Promise.resolve() })
}

const mockScrollNavigation = jest.requireMock('@/hooks/useScrollNavigation').useScrollNavigation as jest.Mock
const mockActiveSection = jest.requireMock('@/hooks/useActiveSection').useActiveSection as jest.Mock

// A mounted hook drives real DOM scrollTop and bubbling input events. JSDOM
// has no native wheel scrolling, so the fixture applies the resulting position
// explicitly. This proves the timer/input contract, not production causality.
describe('travel startup reset yields to the current reader', () => {
  let root: Root | null
  let host: HTMLDivElement
  let owner: HTMLDivElement
  let child: HTMLDivElement
  let available: boolean
  let latest: ReturnType<typeof useTravelDetailsNavigation>
  let initialScrollTo: jest.Mock
  let sectionScrollTo: jest.Mock
  let setActiveSection: jest.Mock
  let originalWindowScrollTo: typeof window.scrollTo
  let originalScrollingElement: PropertyDescriptor | undefined

  function Probe({ slug, isHydratingServerArticle, headerOffset = 72 }: { slug: string, isHydratingServerArticle?: boolean, headerOffset?: number }) {
    latest = useTravelDetailsNavigation({ headerOffset, slug, isHydratingServerArticle, startTransition: callback => callback() })
    return null
  }

  function mount(slug = 'minsk') {
    root = createRoot(host)
    act(() => { root!.render(createElement(Probe, { slug })) })
  }

  function resizeHeader(headerOffset: number) {
    act(() => { root!.render(createElement(Probe, { slug: 'minsk', headerOffset })) })
  }

  function tick(ms: number) {
    act(() => { jest.advanceTimersByTime(ms) })
  }

  function revealOwner() {
    available = true
    document.body.append(owner)
  }

  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockDelayLayoutImport = false
    mockPendingLayout = null
    ;(Platform as unknown as { OS: string }).OS = 'web'
    window.history.replaceState(null, '', '/travels/minsk')
    root = null
    host = document.createElement('div')
    document.body.append(host)
    owner = document.createElement('div')
    owner.dataset.testid = 'travel-details-scroll'
    owner.style.overflowY = 'auto'
    Object.defineProperties(owner, {
      scrollHeight: { configurable: true, value: 2400 },
      clientHeight: { configurable: true, value: 400 },
    })
    owner.getBoundingClientRect = () => ({ top: 54, bottom: 454, x: 0, y: 54, width: 390, height: 400 }) as DOMRect
    child = document.createElement('div')
    owner.append(child)
    owner.scrollTo = jest.fn((options: ScrollToOptions | number, y?: number) => {
      owner.scrollTop = typeof options === 'number' ? y ?? 0 : Number(options.top ?? (options as { y?: number }).y ?? 0)
    }) as typeof owner.scrollTo
    available = false
    originalWindowScrollTo = window.scrollTo
    window.scrollTo = jest.fn()
    originalScrollingElement = Object.getOwnPropertyDescriptor(document, 'scrollingElement')
    Object.defineProperty(document, 'scrollingElement', { configurable: true, value: document.documentElement })
    document.documentElement.scrollTop = 0
    initialScrollTo = jest.fn((options: { y: number }) => { if (available) owner.scrollTo({ top: options.y }) })
    sectionScrollTo = jest.fn(() => { if (available) owner.scrollTop = 600 })
    setActiveSection = jest.fn()
    mockScrollNavigation.mockReturnValue({
      anchors: { gallery: { current: null }, map: { current: null }, comments: { current: null } },
      scrollTo: sectionScrollTo,
      scrollRef: { current: { scrollTo: initialScrollTo, getScrollableNode: () => available ? owner : null } },
    })
    mockActiveSection.mockReturnValue({ activeSection: 'gallery', setActiveSection })
  })

  function appendMeasuredPermalink(key: string) {
    const section = document.createElement('div')
    section.id = key
    section.tabIndex = -1
    section.getBoundingClientRect = () => ({
      top: 950 - owner.scrollTop,
      bottom: 1150 - owner.scrollTop,
      width: 390,
      height: 200,
    }) as DOMRect
    owner.appendChild(section)
    return section
  }

  it.each<[string, boolean]>([['map', false], ['map', true], ['comments', false], ['comments', true]])(
    'positions a late-mounted %s permalink and focuses it only when the reader asked (%s)',
    async (key, readerMoved) => {
      mount()
      revealOwner()
      act(() => { window.history.replaceState(null, '', '/travels/minsk#' + key) })
      act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key, focus: true } })) })
      tick(800)
      expect(owner.scrollTop).toBe(0)
      if (readerMoved) {
        owner.scrollTop = 320
        act(() => { child.dispatchEvent(new WheelEvent('wheel', { bubbles: true })) })
      }
      await resolvePermalinkModule()
      resizeHeader(100)
      const section = appendMeasuredPermalink(key)
      tick(500)
      expect(owner.scrollTop).toBe(readerMoved ? 320 : 850)
      expect(document.activeElement === section).toBe(!readerMoved)
      if (!readerMoved) {
        expect(section.getBoundingClientRect().top).toBe(100)
        child.tabIndex = 0
        child.focus()
        owner.scrollTop = 500
        resizeHeader(120)
        tick(500)
        expect(owner.scrollTop).toBe(500)
        expect(document.activeElement).toBe(child)
      }
    },
  )

  it.each(['map', 'comments'])(
    'keeps %s click focus when the menu path opens the same section without focus',
    async (key) => {
      mount()
      revealOwner()
      act(() => { window.history.replaceState(null, '', '/travels/minsk#' + key) })
      act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key, focus: true } })) })
      act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key } })) })
      tick(800)
      await resolvePermalinkModule()
      const section = appendMeasuredPermalink(key)
      tick(500)
      expect(section.getBoundingClientRect().top).toBe(72)
      expect(document.activeElement).toBe(section)
    },
  )

  it.each([[false, false], [false, true], [true, true]])('claims visible detail-zero AT origin despite owned scroll (reader=%s, synchronousMove=%s)', async (reader, synchronousMove) => {
    mount()
    revealOwner()
    const origin = document.createElement('button')
    let originTop = 54
    origin.getBoundingClientRect = () => ({ top: originTop - owner.scrollTop, bottom: originTop + 44 - owner.scrollTop, left: 10, right: 180, width: 170, height: 44 }) as DOMRect
    owner.prepend(origin)
    expect(document.activeElement).toBe(document.body)
    // The real route receives an explicit detail-zero activation, with no
    // ordinary keyboard focus on the initiating visible control.
    const activation = captureArticleAtFallbackActivation(origin)
    expect(activation?.origin).toBe(origin)
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments' } })) })
    // Synchronous navigation may move the trigger away before the route claims it.
    if (synchronousMove) originTop = -500
    act(() => { focusQuickJumpTarget('comments', undefined, origin, activation) })
    if (reader) {
      child.tabIndex = 0
      child.focus()
    }
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    const title = document.createElement('h2')
    title.getBoundingClientRect = () => {
      const top = section.getBoundingClientRect().top + 25
      return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect
    }
    section.append(title)
    tick(500)
    expect(document.activeElement).toBe(reader ? child : title)
    if (!reader) {
      expect(title.getBoundingClientRect().top).toBe(72)
      expect(origin.getBoundingClientRect().bottom).toBeLessThan(0)
      expect(title.tabIndex).toBe(-1)
    } else {
      expect(title.hasAttribute('tabindex')).toBe(false)
    }
  })

  it.each(['map', 'comments', 'points'])('claims one keyboard %s title transaction instead of competing region/eager focus', async key => {
    mount()
    revealOwner()
    const origin = document.createElement('button')
    owner.prepend(origin)
    origin.focus()
    if (key !== 'points') {
      act(() => { window.history.replaceState(null, '', '/travels/minsk#' + key) })
      // Existing desktop permalink action and common menu follow-up happen
      // before keyboard handoff. Neither may steal title focus afterwards.
      act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key, focus: true } })) })
    }
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key } })) })
    act(() => { focusQuickJumpTarget(key, 'Enter', origin) })
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink(key)
    section.dataset.sectionKey = key
    const title = document.createElement('h2')
    title.getBoundingClientRect = () => {
      const top = section.getBoundingClientRect().top + 25
      return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect
    }
    section.append(title)
    const regionFocus = jest.spyOn(section, 'focus')
    tick(500)
    expect(title.getBoundingClientRect().top).toBe(72)
    expect(document.activeElement).toBe(title)
    expect(title.tabIndex).toBe(-1)
    tick(2000)
    expect(regionFocus).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(title)
    owner.scrollTop = 500
    act(() => { child.dispatchEvent(new WheelEvent('wheel', { bubbles: true })) })
    tick(3000)
    expect(owner.scrollTop).toBe(500)
    expect(window.location.hash).toBe(key === 'points' ? '' : '#' + key)
  })

  it.each([false, true])('finds the real owner or nested scroller beyond ten lazy article wrappers (nested=%s)', async nested => {
    mount()
    revealOwner()
    const origin = document.createElement('button')
    owner.prepend(origin)
    origin.focus()
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments' } })) })
    act(() => { focusQuickJumpTarget('comments', 'Enter', origin) })
    await resolvePermalinkModule()
    const scroller = nested ? document.createElement('div') : owner
    if (nested) {
      scroller.style.overflowY = 'auto'
      scroller.getBoundingClientRect = owner.getBoundingClientRect
      Object.defineProperties(scroller, { scrollHeight: { value: 2400 }, clientHeight: { value: 400 } })
      scroller.scrollTo = jest.fn((options: ScrollToOptions) => { scroller.scrollTop = Number(options.top ?? 0) }) as typeof scroller.scrollTo
      owner.append(scroller)
    }
    let parent = scroller
    for (let i = 0; i < 12; i += 1) {
      const wrapper = document.createElement('div')
      parent.append(wrapper)
      parent = wrapper
    }
    const section = document.createElement('section')
    section.dataset.sectionKey = 'comments'
    const title = document.createElement('h2')
    let absolute = 975
    title.getBoundingClientRect = () => {
      const top = absolute - scroller.scrollTop
      return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect
    }
    section.append(title)
    parent.append(section)
    tick(500)
    expect(title.getBoundingClientRect().top).toBe(72)
    expect(document.activeElement).toBe(title)
    expect(title.tabIndex).toBe(-1)
    if (nested) expect(owner.scrollTop).toBe(0)
    // Deep traversal is not a license to reclaim a subsequent reader scroll.
    scroller.scrollTop -= 80
    const readerTop = scroller.scrollTop
    absolute += 100
    tick(1000)
    expect(scroller.scrollTop).toBe(readerTop)
  })

  it.each(['hidden', 'unbound', 'route'])('does not park a stale deep keyboard owner (%s)', async retirement => {
    mount()
    revealOwner()
    const origin = document.createElement('button')
    owner.prepend(origin)
    origin.focus()
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments' } })) })
    act(() => { focusQuickJumpTarget('comments', 'Enter', origin) })
    if (retirement === 'hidden') owner.hidden = true
    if (retirement === 'unbound') available = false
    if (retirement === 'route') act(() => { window.history.replaceState(null, '', '/travels/other') })
    await resolvePermalinkModule()
    let parent = owner
    for (let i = 0; i < 12; i += 1) {
      const wrapper = document.createElement('div')
      parent.append(wrapper)
      parent = wrapper
    }
    const section = document.createElement('section')
    section.dataset.sectionKey = 'comments'
    const title = document.createElement('h2')
    title.getBoundingClientRect = () => ({ top: 950 - owner.scrollTop, bottom: 973 - owner.scrollTop, left: 10, right: 380, width: 370, height: 23 }) as DOMRect
    section.append(title)
    parent.append(section)
    tick(1000)
    expect(owner.scrollTop).toBe(0)
    expect(title.hasAttribute('tabindex')).toBe(false)
    expect(document.activeElement).not.toBe(title)
  })

  it.each([false, true])('waits for exposed stable first-title geometry after late expansion, or cancels with reader intent (%s)', async reader => {
    mount()
    revealOwner()
    const origin = document.createElement('button')
    owner.prepend(origin)
    origin.focus()
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments' } })) })
    act(() => { focusQuickJumpTarget('comments', 'Enter', origin) })
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    const transition = document.createElement('div')
    transition.setAttribute('inert','')
    section.append(transition)
    const title = document.createElement('h2')
    let absolute = 975.5625
    let range = 2400
    Object.defineProperty(owner, 'scrollHeight', { configurable: true, get: () => range })
    title.getBoundingClientRect = () => {
      const top = absolute - owner.scrollTop
      return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect
    }
    transition.append(title)
    tick(450)
    expect(owner.scrollTop).toBe(0)
    expect(title.hasAttribute('tabindex')).toBe(false)
    transition.removeAttribute('inert')
    tick(300)
    const callsBefore = (owner.scrollTo as jest.Mock).mock.calls.length
    expect(owner.scrollTop).toBe(0)
    expect(document.activeElement).toBe(origin)
    expect(title.hasAttribute('tabindex')).toBe(false)
    // The real C36 exposure preceded another +775px range expansion.
    // Model the earlier smooth owner's motion and lazy expansion before
    // the first stable-pair receipt, not a permitted post-park exception.
    owner.scrollTop = 500
    range += 775
    absolute += 775
    tick(450)
    expect(owner.scrollTop).toBe(500)
    expect((owner.scrollTo as jest.Mock).mock.calls).toHaveLength(callsBefore)
    expect(title.hasAttribute('tabindex')).toBe(false)
    if (reader) {
      act(() => { child.dispatchEvent(new WheelEvent('wheel', { bubbles: true })) })
      owner.scrollTop = 620
    }
    tick(600)
    if (reader) {
      expect(owner.scrollTop).toBe(620)
      expect(title.hasAttribute('tabindex')).toBe(false)
      expect(document.activeElement).toBe(origin)
    } else {
      expect(title.getBoundingClientRect().top).toBe(72.5625)
      expect(document.activeElement).toBe(title)
      expect(title.tabIndex).toBe(-1)
    }
  })

  it.each(['none', 'wheel', 'focus', 'owner', 'rail-replaced', 'range-changed'] as const)(
    'aligns an actual first map park when its own scroll pins the rail (%s)', async retirement => {
      mount()
      revealOwner()
      const header = document.createElement('header')
      header.dataset.testid = 'main-header'
      header.getBoundingClientRect = () => ({ top: 0, bottom: 54, width: 390, height: 54 }) as DOMRect
      document.body.prepend(header)
      const origin = document.createElement('button')
      const rail = document.createElement('div')
      rail.dataset.travelQuickJumps = 'true'
      rail.append(origin)
      owner.prepend(rail)
      rail.getBoundingClientRect = () => {
        const top = Math.max(54, 1000 - owner.scrollTop)
        return { top, bottom: top + 53, width: 370, height: 53 } as DOMRect
      }
      try {
        origin.focus()
        act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'map' } })) })
        act(() => { focusQuickJumpTarget('map', 'Enter', origin) })
        await resolvePermalinkModule()
        const section = appendMeasuredPermalink('map')
        section.dataset.sectionKey = 'map'
        const title = document.createElement('h2')
        let absolute = 11707.953125, height = 16914
        Object.defineProperty(owner, 'scrollHeight', { configurable: true, get: () => height })
        title.getBoundingClientRect = () => {
          const top = absolute - owner.scrollTop
          return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect
        }
        section.append(title)
        owner.scrollTop = 587
        const ownScroll = owner.scrollTo as jest.Mock
        ownScroll.mockClear()
        ownScroll.mockImplementation((options: ScrollToOptions) => {
          owner.scrollTop = Number(options.top ?? 0)
          if (owner.scrollTop !== 11653) return
          if (retirement === 'wheel') child.dispatchEvent(new WheelEvent('wheel', { bubbles: true }))
          if (retirement === 'focus') { child.tabIndex = 0; child.focus() }
          if (retirement === 'owner') available = false
          if (retirement === 'rail-replaced') {
            const replacement = document.createElement('div')
            replacement.dataset.travelQuickJumps = 'true'
            replacement.getBoundingClientRect = rail.getBoundingClientRect
            rail.removeAttribute('data-travel-quick-jumps')
            owner.prepend(replacement)
          }
          if (retirement === 'range-changed') height += 102
        })
        tick(100)
        expect(ownScroll.mock.calls.map(([options]) => options.top)).toEqual(retirement === 'none' ? [11653, 11600] : [11653])
        if (retirement !== 'none') {
          expect(title.hasAttribute('tabindex')).toBe(false)
          expect(document.activeElement).not.toBe(title)
          return
        }
        expect(title.getBoundingClientRect().top).toBe(107.953125)
        expect(title.tabIndex).toBe(-1)
        expect(document.activeElement).toBe(title)
        // The observed later 102px correlated contraction is STILL terminal.
        // Our synchronous first park left the title exposed before that guard.
        absolute -= 102
        height -= 102
        owner.scrollTop -= 102
        tick(450)
        expect(owner.scrollTop).toBe(11498)
        expect(title.getBoundingClientRect().top).toBe(107.953125)
        expect(document.activeElement).toBe(title)
        tick(1000)
        expect(ownScroll).toHaveBeenCalledTimes(2)
      } finally { header.remove() }
    },
  )

  it.each(['wheel', 'keydown', 'pointerdown', 'touchstart', 'focusin', 'route', 'owner', 'deadline'])(
    'retires the keyboard lease during inert first-title wait (%s)', async reason => {
      mount()
      revealOwner()
      const origin = document.createElement('button')
      owner.prepend(origin)
      origin.focus()
      act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments' } })) })
      act(() => { focusQuickJumpTarget('comments', 'Enter', origin) })
      await resolvePermalinkModule()
      const section = appendMeasuredPermalink('comments')
      section.dataset.sectionKey = 'comments'
      const transition = document.createElement('div')
      transition.setAttribute('inert', '')
      transition.setAttribute('aria-hidden', 'true')
      section.append(transition)
      const title = document.createElement('h2')
      title.getBoundingClientRect = () => {
        const top = section.getBoundingClientRect().top + 25
        return { top, bottom: top + 23, left: 10, right: 380, width: 370, height: 23 } as DOMRect
      }
      transition.append(title)
      tick(450)
      expect(owner.scrollTop).toBe(0)
      expect(document.activeElement).toBe(origin)
      expect(title.hasAttribute('tabindex')).toBe(false)
      if (reason === 'focusin') {
        child.tabIndex = 0
        child.focus()
      } else if (reason === 'route') act(() => { window.history.replaceState(null, '', '/travels/other') })
      else if (reason === 'owner') available = false
      else if (reason === 'deadline') tick(6200)
      else act(() => {
        const event = reason === 'keydown' ? new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }) : new Event(reason, { bubbles: true })
        child.dispatchEvent(event)
      })
      owner.scrollTop = 320
      transition.removeAttribute('inert')
      transition.removeAttribute('aria-hidden')
      tick(1000)
      expect(owner.scrollTop).toBe(320)
      expect(title.hasAttribute('tabindex')).toBe(false)
      expect(document.activeElement).not.toBe(title)
    },
  )

  it.each(['map', 'comments'])('scrolls a delayed pasted %s fragment without forcing focus', async (key) => {
    window.history.replaceState(null, '', '/travels/minsk#' + key)
    mount()
    revealOwner()
    tick(800)
    expect(owner.scrollTop).toBe(0)
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink(key)
    tick(500)
    expect(section.getBoundingClientRect().top).toBe(72)
    expect(document.activeElement).not.toBe(section)
    owner.scrollTop = 500
    resizeHeader(100)
    tick(500)
    expect(owner.scrollTop).toBe(500)
    expect(document.activeElement).not.toBe(section)
  })

  it.each<[string, 'pasted' | 'hashchange' | 'keyboard', boolean]>([
    ['map', 'pasted', false], ['map', 'hashchange', false], ['map', 'keyboard', false],
    ['comments', 'pasted', false], ['comments', 'hashchange', false], ['comments', 'keyboard', false],
    ['comments', 'pasted', true], ['comments', 'hashchange', true],
  ])(
    'parks the actual mobile %s permalink below the sticky rail (%s, delayed=%s)',
    async (key, entry, late) => {
      if (entry === 'pasted') window.history.replaceState(null, '', '/travels/minsk#' + key)
      mount(); revealOwner()
      const rail = document.createElement('div'); rail.dataset.travelQuickJumps = 'true'
      rail.getBoundingClientRect = () => ({ top: 54, bottom: 107, width: 370, height: 53 }) as DOMRect
      if (!late) owner.append(rail)
      if (entry !== 'pasted') {
        const oldURL = window.location.href
        act(() => { window.history.replaceState(null, '', '/travels/minsk#' + key) })
        if (entry === 'keyboard') {
          act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key, focus: true } })) })
        } else {
          act(() => { window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: window.location.href })) })
        }
      }
      tick(0) // initial pasted-hash effect owns the same lazy permalink module
      await resolvePermalinkModule()
      const section = appendMeasuredPermalink(key)
      if (late) {
        tick(500)
        expect(section.getBoundingClientRect().top).toBe(72)
        owner.append(rail)
      }
      tick(500)
      expect(window.location.hash).toBe('#' + key)
      expect(section.getBoundingClientRect().top).toBe(107)
      expect(document.activeElement === section).toBe(entry === 'keyboard')
    },
  )

  it.each([72, 120])('uses the greater measured/caller inset for a document permalink (caller=%s)', callerOffset => {
    revealOwner()
    const header = document.createElement('header')
    header.dataset.testid = 'main-header'
    header.getBoundingClientRect = () => ({ top: 0, bottom: 100, width: 390, height: 100 }) as DOMRect
    document.body.prepend(header)
    const section = appendMeasuredPermalink('map')
    const controller = new AbortController()
    try {
      const { followArticlePermalink } = jest.requireActual('@/hooks/travelArticlePermalink.web') as typeof import('@/hooks/travelArticlePermalink.web')
      followArticlePermalink({
        key: 'map', href: window.location.href, focus: false, startedAt: Date.now(),
        signal: controller.signal, readScrollNode: () => owner, findScrollableContainer: () => null,
        headerOffset: { current: callerOffset },
      })
      tick(50)
      expect(window.scrollTo).toHaveBeenCalledWith({ top: window.scrollY + section.getBoundingClientRect().top - Math.max(callerOffset, 100), behavior: 'instant' })
    } finally { controller.abort(); header.remove() }
  })

  it('does not renew the permalink deadline when the header resizes', async () => {
    window.history.replaceState(null, '', '/travels/minsk#map')
    mount()
    revealOwner()
    tick(5950)
    resizeHeader(100)
    tick(200)
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink('map')
    resizeHeader(120)
    tick(1000)
    expect(owner.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(section)
  })

  it('checks the absolute deadline before a timer callback can position the target', async () => {
    window.history.replaceState(null, '', '/travels/minsk#map')
    mount()
    revealOwner()
    tick(800)
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink('map')
    jest.setSystemTime(Date.now() + 6200)
    tick(500)
    expect(owner.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(section)
  })

  it('scrolls a map target when the article scroller is nested past the short parent walk', async () => {
    let nest: HTMLElement = owner
    for (let wrap = 0; wrap < 14; wrap += 1) {
      const layer = document.createElement('div')
      nest.append(layer)
      nest = layer
    }
    mount()
    revealOwner()
    act(() => { window.history.replaceState(null, '', '/travels/minsk#map') })
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'map', focus: true } })) })
    await resolvePermalinkModule()
    const section = document.createElement('div')
    section.id = 'map'
    section.tabIndex = -1
    section.getBoundingClientRect = () => ({
      top: 950 - owner.scrollTop,
      bottom: 1150 - owner.scrollTop,
      width: 320,
      height: 200,
    }) as DOMRect
    nest.append(section)
    tick(500)
    expect(section.getBoundingClientRect().top).toBe(72)
    expect(document.activeElement).toBe(section)
  })

  it('keeps a clamped article scroll when the target sits past the scroll range', async () => {
    Object.defineProperties(owner, {
      scrollHeight: { configurable: true, value: 2400 },
      clientHeight: { configurable: true, value: 400 },
    })
    const scrollTo = jest.fn()
    owner.scrollTo = scrollTo as typeof owner.scrollTo
    mount()
    revealOwner()
    act(() => { window.history.replaceState(null, '', '/travels/minsk#comments') })
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments', focus: true } })) })
    await resolvePermalinkModule()
    const section = document.createElement('div')
    section.id = 'comments'
    section.tabIndex = -1
    section.getBoundingClientRect = () => ({
      top: 4000 - owner.scrollTop,
      bottom: 4200 - owner.scrollTop,
      width: 320,
      height: 200,
    }) as DOMRect
    owner.append(section)
    tick(500)
    expect(owner.scrollTop).toBe(2000)
    expect(scrollTo).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(section)
  })

  it('uses the native scrollTo y option when assigning scrollTop does not stick', async () => {
    let written = 0
    Object.defineProperty(owner, 'scrollTop', {
      configurable: true,
      get: () => written,
      set: () => {
        // A React Native ScrollView can ignore the assignment.
      },
    })
    owner.scrollTo = jest.fn((options: ScrollToOptions & { y?: number, animated?: boolean }) => {
      if (typeof options.y === 'number') written = options.y
    }) as typeof owner.scrollTo
    mount()
    revealOwner()
    act(() => { window.history.replaceState(null, '', '/travels/minsk#map') })
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'map', focus: true } })) })
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink('map')
    tick(500)
    expect(owner.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ y: 878, animated: false }))
    expect(owner.scrollTop).toBe(878)
    expect(section.getBoundingClientRect().top).toBe(72)
  })

  it('retries comments focus until the deferred frame is no longer inert', async () => {
    mount()
    revealOwner()
    act(() => { window.history.replaceState(null, '', '/travels/minsk#comments') })
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments', focus: true } })) })
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink('comments')
    const frame = document.createElement('div')
    frame.setAttribute('inert', '')
    owner.append(frame)
    frame.append(section)
    tick(500)
    expect(section.getBoundingClientRect().top).toBe(72)
    expect(document.activeElement).not.toBe(section)
    frame.removeAttribute('inert')
    tick(500)
    expect(document.activeElement).toBe(section)
  })

  it('does not navigate to a stale deferred fragment after the URL changes', async () => {
    window.history.replaceState(null, '', '/travels/minsk#map')
    mount()
    revealOwner()
    tick(800)
    window.history.replaceState(null, '', '/travels/minsk')
    await resolvePermalinkModule()
    const section = appendMeasuredPermalink('map')
    tick(500)
    expect(owner.scrollTop).toBe(0)
    expect(document.activeElement).not.toBe(section)
  })


  afterEach(() => {
    if (root) act(() => { root!.unmount() })
    jest.clearAllTimers()
    jest.useRealTimers()
    host.remove()
    owner.remove()
    window.scrollTo = originalWindowScrollTo
    if (originalScrollingElement) Object.defineProperty(document, 'scrollingElement', originalScrollingElement)
    else delete (document as unknown as { scrollingElement?: Element }).scrollingElement
    window.history.replaceState(null, '', '/')
  })

  it.each(['wheel', 'touchstart', 'scroll-key'] as const)(
    'does not erase %s reader position with the remaining startup retries',
    intent => {
      revealOwner()
      mount()
      tick(100)
      expect(owner.scrollTop).toBe(0)
      act(() => {
        const event = intent === 'wheel'
          ? new WheelEvent('wheel', { bubbles: true, deltaY: 600 })
          : intent === 'touchstart'
            ? new Event('touchstart', { bubbles: true })
            : new KeyboardEvent('keydown', { bubbles: true, key: 'PageDown' })
        child.dispatchEvent(event)
        owner.scrollTop = 600
        owner.dispatchEvent(new Event('scroll', { bubbles: false }))
      })
      expect(owner.scrollTop).toBe(600)
      tick(300)
      expect(owner.scrollTop).toBe(600)
    },
  )

  it.each(['wheel', 'touchstart', 'scroll-key'] as const)(
    'cancels pending availability retries when a newly revealed owner receives %s',
    intent => {
      mount()
      tick(40)
      revealOwner()
      act(() => {
        const event = intent === 'wheel'
          ? new WheelEvent('wheel', { bubbles: true, deltaY: 600 })
          : intent === 'touchstart'
            ? new Event('touchstart', { bubbles: true })
            : new KeyboardEvent('keydown', { bubbles: true, key: 'PageDown' })
        child.dispatchEvent(event)
        owner.scrollTop = 600
      })
      tick(300)
      expect(owner.scrollTop).toBe(600)
    },
  )

  it('expires pending availability resets before an explicit late-owner section jump', () => {
    mount()
    tick(40)
    revealOwner()
    act(() => { latest.openSection('map') })
    tick(0)
    expect(owner.scrollTop).toBe(600)
    tick(56)
    expect(owner.scrollTop).toBe(600)
  })

  it.each(['editable-arrow', 'typing-key'] as const)('keeps startup availability reset for %s', intent => {
    mount()
    tick(40)
    revealOwner()
    owner.scrollTop = 240
    const input = document.createElement('input')
    owner.append(input)
    const target = intent === 'editable-arrow' ? input : child
    target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: intent === 'editable-arrow' ? 'ArrowDown' : 'a' }))
    tick(100)
    expect(owner.scrollTop).toBe(0)
  })

  it('does not overwrite an explicit section jump at the next startup retry', () => {
    revealOwner()
    mount()
    tick(100)
    act(() => { latest.openSection('map') })
    tick(0)
    expect(sectionScrollTo).toHaveBeenCalledWith('map')
    expect(owner.scrollTop).toBe(600)
    tick(80)
    expect(owner.scrollTop).toBe(600)
  })

  // #3709: «Показать ещё» pressed while the section-open retries still run.
  it.each(['pointerdown', 'touchstart', 'wheel', 'keydown'] as const)(
    'stops section-open retries after %s inside the article',
    type => {
      revealOwner()
      mount()
      tick(100)
      act(() => { latest.openSection('points') })
      tick(150)
      const landed = sectionScrollTo.mock.calls.length
      expect(landed).toBeGreaterThan(0)
      act(() => { child.dispatchEvent(new Event(type, { bubbles: true })) })
      tick(1000)
      expect(sectionScrollTo).toHaveBeenCalledTimes(landed)
    },
  )

  it('re-aligns a comments heading after deferred upstream blocks grow beyond the initial retry window', async () => {
    revealOwner()
    mount()
    tick(100)
    let position = 950
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    const heading = document.createElement('h2')
    heading.tabIndex = -1
    section.append(heading)
    section.getBoundingClientRect = heading.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    sectionScrollTo.mockImplementation(() => { owner.scrollTop = position - 72 })
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(800)
    heading.focus({ preventScroll: true })
    expect(heading.getBoundingClientRect().top).toBe(72)
    const settledCalls = sectionScrollTo.mock.calls.length
    tick(900)
    expect(sectionScrollTo).toHaveBeenCalledTimes(settledCalls)
    // The added upstream block expands both the target's absolute position
    // and the physical scroll range. A fixed JSDOM scrollHeight would make
    // the expected 2218px scrollTop impossible in a browser (old max 2000).
    position += 1340
    Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: owner.scrollHeight + 1340 })
    tick(1100)
    expect(owner.scrollTop).toBe(position - 72)
    expect(heading.getBoundingClientRect().top).toBe(72)
    expect(document.activeElement).toBe(heading)
  })

  it.each(['comments', 'map', 'points'])('finishes an unparked %s jump at the measured sticky inset, then yields to silent reader movement', async key => {
    revealOwner()
    mount()
    tick(100)
    const rail = document.createElement('div')
    rail.dataset.travelQuickJumps = 'true'
    rail.getBoundingClientRect = () => ({ top: 54, bottom: 107, width: 370, height: 53 }) as DOMRect
    owner.append(rail)
    Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: 17621 })
    Object.defineProperty(owner, 'clientHeight', { configurable: true, value: 790 })
    let position = 15982.8
    const section = appendMeasuredPermalink(key)
    section.dataset.sectionKey = key
    const heading = document.createElement('h2')
    section.append(heading)
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 618, width: 370, height: 618 }) as DOMRect
    heading.getBoundingClientRect = () => ({ top: position - owner.scrollTop + 26.5, bottom: position - owner.scrollTop + 49.5, width: 174, height: 23 }) as DOMRect
    // The earlier smooth/reserve transaction overshot an unchanged goal.
    sectionScrollTo.mockImplementation(() => { owner.scrollTop = 15993 })
    act(() => { latest.openSection(key) })
    await resolvePermalinkModule()
    tick(800)
    expect(heading.getBoundingClientRect().top).toBeCloseTo(16.3)
    tick(600)
    expect(section.getBoundingClientRect().top).toBeCloseTo(107)
    expect(heading.getBoundingClientRect().top).toBeCloseTo(133.5)
    owner.scrollTop = 15000
    tick(800)
    position += 324
    tick(3000)
    expect(owner.scrollTop).toBe(15000)
  })

  it('ends the eager comments retries with an instant park and hands off pending scroll ownership', async () => {
    revealOwner(); mount(); tick(100)
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    const cancelPending = jest.fn()
    mockScrollNavigation.mockReturnValue({ ...mockScrollNavigation.mock.results.at(-1)?.value, cancelPendingWebScroll: cancelPending })
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule(); tick(800)
    expect(sectionScrollTo.mock.calls.at(-1)).toEqual(['comments', undefined, 'instant'])
    tick(500)
    expect(cancelPending).toHaveBeenCalledTimes(1)
    expect(section.getBoundingClientRect().top).toBe(72)
  })

  it.each(['anchored', 'silent-reader', 'reader-before-observation', 'explicit-reader', 'large-correlated-reader', 'replaced-owner', 'replaced-section'] as const)(
    'distinguishes a browser-anchored post-eager contraction from %s movement before comments handoff', async kind => {
      revealOwner()
      // The owner-identity case replaces the actual article node but keeps
      // its outer scrolling container, section and every numeric measurement.
      let article = owner
      if (kind === 'replaced-owner') {
        article = document.createElement('div')
        owner.append(article)
        const existing = mockScrollNavigation()
        mockScrollNavigation.mockReturnValue({ ...existing, scrollRef: { current: { ...existing.scrollRef.current, getScrollableNode: () => article } } })
      }
      mount(); tick(100)
      Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: 4000 })
      let position = 2000
      let section = appendMeasuredPermalink('comments')
      if (article !== owner) article.append(section)
      section.dataset.sectionKey = 'comments'
      const measure = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
      section.getBoundingClientRect = measure
      sectionScrollTo.mockImplementation(() => { owner.scrollTop = position - 72 })
      act(() => { latest.openSection('comments') })
      await resolvePermalinkModule(); tick(800)
      expect(owner.scrollTop).toBe(1928)
      // Deferred upstream shrink already left the heading high; the owner is
      // parked at its old target. This reproduces the observed V17 sequence.
      position -= 523
      Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: 3872 })
      if (kind === 'reader-before-observation') owner.scrollTop -= 80
      tick(250)
      const before = owner.scrollTop
      const viewportTop = section.getBoundingClientRect().top
      if (kind === 'explicit-reader') child.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }))
      const contraction = kind === 'large-correlated-reader' ? 100 : 14
      if (kind === 'replaced-owner') {
        const replacement = document.createElement('div')
        owner.append(replacement)
        replacement.append(section)
        article.remove()
        article = replacement
      }
      if (kind === 'replaced-section') {
        const replacement = document.createElement('div')
        replacement.dataset.sectionKey = 'comments'
        replacement.id = 'comments'
        replacement.getBoundingClientRect = measure
        section.replaceWith(replacement)
        section = replacement
      }
      if (kind !== 'silent-reader') {
        position -= contraction
        Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: 3872 - contraction })
      }
      owner.scrollTop -= contraction
      if (kind !== 'silent-reader') expect(section.getBoundingClientRect().top).toBe(viewportTop)
      tick(400)
      expect(owner.scrollTop).toBe(kind === 'anchored' ? position - 72 : before - contraction)
      if (kind === 'anchored') expect(section.getBoundingClientRect().top).toBe(72)
      // Neither a later silent scroll nor deferred growth may be overwritten.
      owner.scrollTop = 500
      tick(800)
      position += 500
      tick(4000)
      expect(owner.scrollTop).toBe(500)
    },
  )

  it('recognises a forced range shrink as layout instead of losing the parked comments target', async () => {
    revealOwner(); mount(); tick(100)
    let position = 1950
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    sectionScrollTo.mockImplementation(() => { owner.scrollTop = position - 72 })
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule(); tick(1300)
    expect(owner.scrollTop).toBe(1878)
    // Browser clamps the previous scrollTop to a newly shorter max. The
    // desired heading position is still reachable and must be corrected.
    position = 1750
    Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: 2200 })
    owner.scrollTop = 1800
    tick(900)
    expect(owner.scrollTop).toBe(1678)
  })

  it('clamps a comments goal at the current end and follows it when its range grows', async () => {
    revealOwner(); mount(); tick(100)
    let position = 2500
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    sectionScrollTo.mockImplementation(() => { owner.scrollTop = 2000 })
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule(); tick(1300)
    expect(owner.scrollTop).toBe(2000)
    Object.defineProperty(owner, 'scrollHeight', { configurable: true, value: 3000 })
    tick(900)
    expect(owner.scrollTop).toBe(position - 72)
  })

  it.each(['keydown', 'pointerdown', 'wheel', 'touchstart'] as const)('does not re-align deferred comments after reader %s', async type => {
    revealOwner()
    mount()
    tick(100)
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(800)
    const before = sectionScrollTo.mock.calls.length
    act(() => { child.dispatchEvent(new Event(type, { bubbles: true })) })
    tick(6000)
    expect(sectionScrollTo).toHaveBeenCalledTimes(before)
  })

  it('supersedes the deferred comments retries with a later map jump', async () => {
    revealOwner()
    mount()
    tick(100)
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(800)
    const before = sectionScrollTo.mock.calls.filter(([key]) => key === 'comments').length
    act(() => { latest.openSection('map') })
    tick(6000)
    expect(sectionScrollTo.mock.calls.filter(([key]) => key === 'comments')).toHaveLength(before)
    expect(sectionScrollTo.mock.calls.filter(([key]) => key === 'map')).toHaveLength(6)
  })

  it('rearms the comments geometry checks after the same section is explicitly reopened', async () => {
    revealOwner()
    mount()
    tick(100)
    let position = 950
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    sectionScrollTo.mockImplementation(() => { owner.scrollTop = position - 72 })
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(800)
    act(() => { child.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' })) })
    position += 200
    tick(1200)
    expect(section.getBoundingClientRect().top).toBe(272)
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(800)
    expect(section.getBoundingClientRect().top).toBe(72)
    position += 500
    tick(1200)
    expect(section.getBoundingClientRect().top).toBe(72)
  })

  it('realigns a focused comments permalink after later upstream growth without refocusing or undoing reader input', async () => {
    revealOwner()
    mount()
    tick(100)
    window.history.replaceState(null, '', '/travels/minsk#comments')
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments', focus: true } })) })
    await resolvePermalinkModule()
    let position = 950
    const section = appendMeasuredPermalink('comments')
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    const focus = jest.spyOn(section, 'focus')
    tick(800)
    expect(section.getBoundingClientRect().top).toBe(72)
    expect(document.activeElement).toBe(section)
    position += 500
    tick(1200)
    expect(section.getBoundingClientRect().top).toBe(72)
    expect(focus).toHaveBeenCalledTimes(1)
    section.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }))
    child.tabIndex = 0
    child.focus()
    owner.scrollTop = 500
    position += 400
    tick(3000)
    expect(owner.scrollTop).toBe(500)
    expect(document.activeElement).toBe(child)
  })

  it.each(['reader-scroll', 'popstate', 'hashchange'] as const)('leaves the reader in control of the primary comments jump after %s and subsequent upstream growth', async signal => {
    revealOwner()
    mount()
    tick(100)
    let position = 950
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    sectionScrollTo.mockImplementation(() => { owner.scrollTop = position - 72 })
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(1300)
    expect(section.getBoundingClientRect().top).toBe(72)
    if (signal !== 'reader-scroll') window.dispatchEvent(new Event(signal))
    owner.scrollTop = 500 // native scrollbar/AT can move without captured input
    tick(600)
    expect(owner.scrollTop).toBe(500)
    position += 500
    tick(4800)
    expect(owner.scrollTop).toBe(500)
  })

  it('keeps silent reader scrolling after a focused comments permalink even as upstream content grows', async () => {
    revealOwner()
    mount()
    tick(100)
    window.history.replaceState(null, '', '/travels/minsk#comments')
    act(() => { window.dispatchEvent(new CustomEvent('open-section', { detail: { key: 'comments', focus: true } })) })
    await resolvePermalinkModule()
    let position = 950
    const section = appendMeasuredPermalink('comments')
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    tick(1300)
    owner.scrollTop = 500
    tick(600)
    position += 500
    tick(4800)
    expect(owner.scrollTop).toBe(500)
    expect(document.activeElement).toBe(section)
  })

  it.each([[900, false], [900, true], [1800, false], [1800, true]])('preserves the parked baseline when the deferred layout module resolves at %sms (silent reader: %s)', async (resolveAt, readerMoved) => {
    mockDelayLayoutImport = true
    revealOwner()
    mount()
    tick(100)
    let position = 950
    const section = appendMeasuredPermalink('comments')
    section.dataset.sectionKey = 'comments'
    section.getBoundingClientRect = () => ({ top: position - owner.scrollTop, bottom: position - owner.scrollTop + 200, width: 390, height: 200 }) as DOMRect
    sectionScrollTo.mockImplementation(() => { owner.scrollTop = position - 72 })
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(800)
    expect(owner.scrollTop).toBe(878)
    if (readerMoved) owner.scrollTop = 500
    position += 500
    tick(Number(resolveAt) - 800)
    expect(mockPendingLayout).not.toBeNull()
    act(() => { mockPendingLayout!() })
    tick(1300)
    expect(owner.scrollTop).toBe(readerMoved ? 500 : 1378)
  })

  it('does not re-align stale deferred comments after an article URL change', async () => {
    revealOwner()
    mount()
    tick(100)
    act(() => { latest.openSection('comments') })
    await resolvePermalinkModule()
    tick(800)
    const before = sectionScrollTo.mock.calls.length
    window.history.replaceState(null, '', '/travels/other')
    tick(6000)
    expect(sectionScrollTo).toHaveBeenCalledTimes(before)
  })

  it('keeps section-open retries when input lands outside the article', () => {
    revealOwner()
    mount()
    tick(100)
    act(() => { latest.openSection('points') })
    tick(0)
    act(() => { host.dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    tick(1000)
    expect(sectionScrollTo.mock.calls.filter(([key]) => key === 'points')).toHaveLength(6)
  })

  it.each(['map', 'comments', 'rating'])('keeps an explicit %s hash jump while startup timers run', async (key) => {
    revealOwner()
    mount()
    tick(100)
    const realFragment = key === 'rating' ? null : appendMeasuredPermalink(key)
    act(() => {
      window.history.replaceState(null, '', `/travels/minsk#${key}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    tick(0)
    await resolvePermalinkModule()
    tick(80)
    if (realFragment) {
      expect(realFragment.getBoundingClientRect().top).toBe(72)
      expect(document.activeElement).not.toBe(realFragment)
    } else {
      expect(sectionScrollTo).toHaveBeenCalledWith(key)
      expect(owner.scrollTop).toBe(600)
    }
  })

  it('preserves the pre-hydration reader position until navigating to another article', () => {
    revealOwner()
    owner.scrollTop = 760
    root = createRoot(host)
    const render = (slug: string, isHydratingServerArticle = false) =>
      act(() => { root!.render(createElement(Probe, { slug, isHydratingServerArticle })) })
    render('minsk', true)
    render('minsk')
    tick(320)
    expect(owner.scrollTop).toBe(760)

    render('krakow')
    expect(owner.scrollTop).toBe(0)
    owner.scrollTop = 440
    render('minsk')
    expect(owner.scrollTop).toBe(0)
  })

  it('still resets a late owner before any reader interaction', () => {
    mount()
    tick(40)
    owner.scrollTop = 240
    revealOwner()
    tick(100)
    expect(owner.scrollTop).toBe(0)
    expect(owner.scrollTo).toHaveBeenCalled()
  })

  it('retries a found owner whose reset APIs fail until resetting it actually succeeds', () => {
    let readableTop = 240
    let writable = false
    Object.defineProperty(owner, 'scrollTop', {
      configurable: true,
      get: () => readableTop,
      set: value => {
        if (!writable) throw new Error('owner not ready for scroll writes')
        readableTop = Number(value)
      },
    })
    owner.scrollTo = jest.fn((options: ScrollToOptions) => {
      if (!writable) throw new Error('owner not ready for scroll calls')
      owner.scrollTop = Number(options.top ?? (options as { y?: number }).y ?? 0)
    }) as typeof owner.scrollTo
    revealOwner()
    mount()
    tick(40)
    expect(owner.scrollTop).toBe(240)
    writable = true
    tick(100)
    expect(owner.scrollTop).toBe(0)
    const callsAfterSuccess = (owner.scrollTo as jest.Mock).mock.calls.length
    tick(300)
    expect((owner.scrollTo as jest.Mock).mock.calls).toHaveLength(callsAfterSuccess)
  })

  it('does not let unrelated page wheel input cancel a late travel reset', () => {
    mount()
    tick(40)
    document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 600 }))
    owner.scrollTop = 240
    revealOwner()
    tick(100)
    expect(owner.scrollTop).toBe(0)
  })

  it('releases reader-intent listeners when all owner-availability retries expire', () => {
    const removeListener = jest.spyOn(window, 'removeEventListener')
    try {
      mount()
      tick(319)
      for (const name of ['wheel', 'touchstart', 'keydown']) {
        expect(removeListener.mock.calls.some(([event]) => event === name)).toBe(false)
      }
      tick(1)
      for (const name of ['wheel', 'touchstart', 'keydown']) {
        expect(removeListener.mock.calls.some(([event, listener, capture]) => (
          event === name && typeof listener === 'function' && capture === true
        ))).toBe(true)
      }
      owner.scrollTop = 600
      revealOwner()
      tick(300)
      expect(owner.scrollTop).toBe(600)
      expect(owner.scrollTo).not.toHaveBeenCalled()
    } finally {
      removeListener.mockRestore()
    }
  })

  it('starts a new reset generation on another travel and then yields to its reader', () => {
    revealOwner()
    mount()
    tick(100)
    child.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 600 }))
    owner.scrollTop = 600
    act(() => { root!.render(createElement(Probe, { slug: 'krakow' })) })
    tick(100)
    expect(owner.scrollTop).toBe(0)
    child.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 800 }))
    owner.scrollTop = 800
    tick(300)
    expect(owner.scrollTop).toBe(800)
  })

  it('clears pending startup work when the hook unmounts', () => {
    revealOwner()
    mount()
    tick(100)
    act(() => { root!.unmount() })
    root = null
    owner.scrollTop = 600
    tick(300)
    expect(owner.scrollTop).toBe(600)
  })

  it.each(['android', 'ios'])('retains the single initial native reset on %s', platform => {
    ;(Platform as unknown as { OS: string }).OS = platform
    revealOwner()
    owner.scrollTop = 240
    mount()
    expect(initialScrollTo).toHaveBeenCalledTimes(1)
    expect(initialScrollTo).toHaveBeenCalledWith({ y: 0, animated: false })
    owner.scrollTop = 600
    tick(500)
    expect(owner.scrollTop).toBe(600)
    expect(initialScrollTo).toHaveBeenCalledTimes(1)
  })
  it('leaves Back into a section entry to the body link that was clicked there (#4448)', () => {
    revealOwner()
    mount()
    tick(100)
    sectionScrollTo.mockClear()
    const oldURL = `${window.location.origin}/travels/minsk#mill`
    act(() => {
      window.history.replaceState({ articleReturn: { to: oldURL, part: 0, link: 2, top: 300, at: 1 } }, '', '/travels/minsk#rating')
      window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL }))
    })
    tick(1000)
    expect(sectionScrollTo).not.toHaveBeenCalled()

    act(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL: `${window.location.origin}/travels/minsk` }))
    })
    tick(1000)
    expect(sectionScrollTo).toHaveBeenCalledWith('rating')
  })
})
