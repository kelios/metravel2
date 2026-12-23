import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Platform } from 'react-native'

import { useTravelDetailsNavigation } from '@/hooks/useTravelDetailsNavigation'

jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
  DeviceEventEmitter: { addListener: jest.fn(() => ({ remove: jest.fn() })) },
}))
jest.mock('@/hooks/useScrollNavigation', () => ({ useScrollNavigation: jest.fn() }))
jest.mock('@/hooks/useActiveSection', () => ({ useActiveSection: jest.fn() }))
jest.mock('@/components/travel/details/TravelDetailsDeferred', () => ({
  followArticlePermalink: jest.requireActual('@/hooks/travelArticlePermalink.web').followArticlePermalink,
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
