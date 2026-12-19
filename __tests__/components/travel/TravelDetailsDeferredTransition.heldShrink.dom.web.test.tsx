// #3430: Chrome scores a content move in a frame whose scroll steps also moved the
// owner by the size of the move, whatever compensation the same frame applies.
// On prod «Рядом» resolved empty (338 → 121 px) in such a frame while «Комментарии»
// were visible: the anchored shrink still counted 0.27 (Hexenstieg, 390×844).
// A shrink is published below the viewport, or under the anchor in a frame without
// an owner scroll; until then the occupied height is held.
import type { Root } from 'react-dom/client'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let MeasuredFlow: typeof import('@/components/travel/details/TravelDetailsDeferredTransition').TravelDetailsMeasuredFlow

let observerCallback: (() => void) | null = null
const observedTargets = new Map<Element, () => void>()
class ControlledResizeObserver {
  constructor(private callback: () => void) { observerCallback = callback }
  observe(target: Element) { observedTargets.set(target, this.callback) }
  unobserve(target: Element) { observedTargets.delete(target) }
  disconnect() {
    for (const [target, callback] of observedTargets) {
      if (callback === this.callback) observedTargets.delete(target)
    }
  }
}

const OWNER_TOP = 54
const OWNER_HEIGHT = 790
const FULL = 1400
const EMPTY = FULL - 217

beforeAll(() => {
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: ControlledResizeObserver })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement, act } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  MeasuredFlow = require('@/components/travel/details/TravelDetailsDeferredTransition').TravelDetailsMeasuredFlow
})

const rect = (top: number, height: number) => ({
  top, bottom: top + height, left: 0, right: 390, width: 390, height, x: 0, y: top, toJSON: () => ({}),
}) as DOMRect

function nearAboveCommentsFixture(nearTop: number, {
  deferOffscreenShrink = false,
  isMobile = true,
  full = FULL,
  empty = EMPTY,
} = {}) {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  const comments = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount, comments)
  host.append(owner)
  document.body.append(host)
  const initialTop = 44560
  let top = initialTop
  let runtimeHeight = full
  let ownerHeight = OWNER_HEIGHT
  const writes: number[] = []
  const frames: FrameRequestCallback[] = []
  const transition = () => mount.querySelector<HTMLElement>('[data-testid="near-transition"]')!
  const transitionTop = () => nearTop - (top - initialTop)
  const flowHeight = () => Number.parseFloat(transition()?.style.height || '0')
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, get: () => ownerHeight },
    clientWidth: { configurable: true, get: () => 390 },
    scrollHeight: { configurable: true, get: () => 48000 + flowHeight() },
    scrollTop: { configurable: true, get: () => top, set: (value: number) => { top = value; writes.push(value) } },
  })
  owner.getBoundingClientRect = () => rect(OWNER_TOP, ownerHeight)
  comments.getBoundingClientRect = () => rect(transitionTop() + flowHeight(), 844)
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.dataset.testid === 'near-transition') return rect(transitionTop(), flowHeight())
    if (this.dataset.testid === 'near-transition-runtime') return rect(transitionTop(), runtimeHeight)
    return originalRect.call(this)
  }
  const originalFrame = window.requestAnimationFrame
  window.requestAnimationFrame = (callback: FrameRequestCallback) => frames.push(callback)
  let root: Root
  act(() => {
    root = createRoot(mount)
    root.render(createElement(MeasuredFlow, {
      isMobile, deferOffscreenShrink, testID: 'near-transition', children: createElement('div', { style: { height: full } }),
    }))
  })
  // The reader stands at the step position after the first publication.
  top = initialTop
  writes.length = 0
  // The reader's step lands in this frame's scroll steps, before the resize.
  const resolveEmptyWhileScrolling = () => {
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() } })
    owner.dispatchEvent(new Event('scroll'))
    runtimeHeight = empty
    act(() => observerCallback?.())
  }
  // Same frame as a reader scroll, but the runtime grew. The follower is already
  // on screen, so the published height stays until a frame that did not scroll.
  const resolveGrowthWhileScrolling = (nextHeight: number) => {
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() } })
    owner.dispatchEvent(new Event('scroll'))
    runtimeHeight = nextHeight
    act(() => observerCallback?.())
  }
  // No input has landed yet; the observer reports the empty shelf before
  // the next scroll step (potentially queued after this delivery).
  const resolveEmptyBeforeReaderStep = () => {
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() } })
    runtimeHeight = empty
    act(() => observerCallback?.())
  }
  // The reader's step is written by a task earlier in this painted frame: its
  // scroll event comes only with the frame's scroll steps, after the resize.
  const resolveEmptyAfterPendingStep = () => {
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() } })
    top += 400
    runtimeHeight = empty
    act(() => observerCallback?.())
  }
  // The shrink arrives with a React commit (a task) in a quiet frame: a later
  // task of the same frame may still scroll, so the commit cannot publish it.
  const resolveEmptyInCommit = () => {
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() } })
    runtimeHeight = empty
    act(() => root.render(createElement(MeasuredFlow, {
      isMobile, deferOffscreenShrink, testID: 'near-transition', children: createElement('div', { style: { height: empty } }),
    })))
  }
  const scrollStep = (pixels: number) => {
    top += pixels
    owner.dispatchEvent(new Event('scroll'))
  }
  const quietFrame = (time = performance.now() + 1) => act(() => {
    const pending = frames.splice(0)
    for (const callback of pending) callback(time)
  })
  const resizeOwner = (height: number, signal: 'resize' | 'orientationchange' | 'owner-observer') => act(() => {
    ownerHeight = height
    if (signal === 'owner-observer') observedTargets.get(owner)?.()
    else window.dispatchEvent(new Event(signal))
  })
  const cleanup = () => {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    window.requestAnimationFrame = originalFrame
    delete (document as { timeline?: unknown }).timeline
  }
  return { owner, comments, transition, writes, resolveEmptyWhileScrolling, resolveGrowthWhileScrolling, resolveEmptyBeforeReaderStep, resolveEmptyAfterPendingStep, resolveEmptyInCommit, scrollStep, quietFrame, resizeOwner, pendingFrames: () => frames.length, cleanup, scrollTop: () => top }
}

it('holds a visible growth that arrives in a frame with an owner scroll', () => {
  const f = nearAboveCommentsFixture(400 - FULL)
  const grown = FULL + 400
  try {
    const before = f.comments.getBoundingClientRect().top
    f.resolveGrowthWhileScrolling(grown)
    expect(f.transition().style.height).toBe(`${FULL}px`)
    expect(f.comments.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([])
    f.quietFrame()
    expect(f.transition().style.height).toBe(`${grown}px`)
    expect(f.comments.getBoundingClientRect().top).toBe(before)
  } finally {
    f.cleanup()
  }
})

it('holds a visible anchored shrink that arrives in a frame with an owner scroll', () => {
  const f = nearAboveCommentsFixture(400 - FULL)
  try {
    const before = f.comments.getBoundingClientRect().top
    f.resolveEmptyWhileScrolling()
    expect(f.transition().style.height).toBe(`${FULL}px`)
    expect(f.comments.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([])
  } finally {
    f.cleanup()
  }
})

it('holds the shrink when a reader step is still pending in the painted frame', () => {
  const f = nearAboveCommentsFixture(400 - FULL + 400)
  try {
    f.resolveEmptyAfterPendingStep()
    expect(f.transition().style.height).toBe(`${FULL}px`)
    expect(f.writes).toEqual([])
  } finally {
    f.cleanup()
  }
})

it('defers an anchored shrink delivered by a React commit to the frame rendering steps', () => {
  const f = nearAboveCommentsFixture(400 - FULL)
  try {
    const before = f.comments.getBoundingClientRect().top
    f.resolveEmptyInCommit()
    expect(f.transition().style.height).toBe(`${FULL}px`)
    expect(f.writes).toEqual([])
    f.quietFrame()
    expect(f.transition().style.height).toBe(`${EMPTY}px`)
    expect(f.comments.getBoundingClientRect().top).toBe(before)
  } finally {
    f.cleanup()
  }
})

it('publishes the held shrink under the anchor in the next frame without an owner scroll', () => {
  const f = nearAboveCommentsFixture(400 - FULL)
  try {
    const before = f.comments.getBoundingClientRect().top
    f.resolveEmptyWhileScrolling()
    f.quietFrame()
    expect(f.transition().style.height).toBe(`${EMPTY}px`)
    expect(f.comments.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([44560 - (FULL - EMPTY)])
  } finally {
    f.cleanup()
  }
})

// #3434: a quiet attempt correctly stops while slack is visible and no following
// anchor is drawn. Changing only the visible owner can then make it safe without
// a runtime resize or another reader scroll; that geometry must wake the retry.
it.each(['resize', 'orientationchange', 'owner-observer'] as const)('retries a retained height after %s makes its slack offscreen', (signal) => {
  const f = nearAboveCommentsFixture(OWNER_TOP + OWNER_HEIGHT - EMPTY - 100)
  try {
    f.resolveEmptyWhileScrolling()
    f.quietFrame()
    expect(f.transition().style.height).toBe(`${FULL}px`)
    expect(f.pendingFrames()).toBe(0)

    f.resizeOwner(600, signal)
    f.quietFrame()

    expect(f.transition().style.height).toBe(`${EMPTY}px`)
    expect(f.writes).toEqual([])
    expect(f.comments.getBoundingClientRect().top).toBeGreaterThan(OWNER_TOP + 600)
  } finally {
    f.cleanup()
  }
})

it('keeps visible unanchored slack after an unsafe resize without polling quiet frames', () => {
  const f = nearAboveCommentsFixture(OWNER_TOP + OWNER_HEIGHT - EMPTY - 100)
  try {
    f.resolveEmptyWhileScrolling()
    f.quietFrame()
    const commentsTop = f.comments.getBoundingClientRect().top

    f.resizeOwner(750, 'resize')
    f.quietFrame()

    expect(f.transition().style.height).toBe(`${FULL}px`)
    expect(f.comments.getBoundingClientRect().top).toBe(commentsTop)
    expect(f.writes).toEqual([])
    expect(f.pendingFrames()).toBe(0)
  } finally {
    f.cleanup()
  }
})

it('publishes a shrink below the viewport at once: it moves nothing drawn', () => {
  const f = nearAboveCommentsFixture(OWNER_TOP + OWNER_HEIGHT - EMPTY + 100)
  try {
    f.resolveEmptyWhileScrolling()
    expect(f.transition().style.height).toBe(`${EMPTY}px`)
    expect(f.writes).toEqual([])
  } finally {
    f.cleanup()
  }
})

// #4310: the three-card Similar placeholder shrank to zero while Comments
// was still below the viewport. The next 1200px reader step entered precisely
// that slack: without the hold, Comments appeared at y=160 instead of staying
// below the viewport at y=1547.
it.each(['commit', 'observer'] as const)('rechecks an offscreen mobile shelf shrink from a %s in the reader frame', (delivery) => {
  const f = nearAboveCommentsFixture(1360, { deferOffscreenShrink: true, full: 1387, empty: 0 })
  try {
    if (delivery === 'commit') f.resolveEmptyInCommit()
    else f.resolveEmptyBeforeReaderStep()

    expect(f.transition().style.height).toBe('1387px')
    expect(f.comments.getBoundingClientRect().top).toBe(2747)
    const scrollingFrameTime = performance.now()
    f.scrollStep(1200)
    f.quietFrame(scrollingFrameTime)
    expect(f.transition().style.height).toBe('1387px')
    expect(f.comments.getBoundingClientRect().top).toBe(1547)
    expect(f.writes).toEqual([])

    // Even in a quiet frame, releasing now would pull offscreen content in.
    f.quietFrame()
    expect(f.transition().style.height).toBe('1387px')
    expect(f.writes).toEqual([])

    f.scrollStep(800)
    f.quietFrame()
    expect(f.transition().style.height).toBe('0px')
    expect(f.comments.getBoundingClientRect().top).toBe(747)
    expect(f.writes).toEqual([44560 + 2000 - 1387])
  } finally {
    f.cleanup()
  }
})

it('releases the mobile shelf in a quiet frame if it remains offscreen', () => {
  const f = nearAboveCommentsFixture(1360, { deferOffscreenShrink: true, full: 1387, empty: 0 })
  try {
    f.resolveEmptyInCommit()
    expect(f.transition().style.height).toBe('1387px')
    f.quietFrame()
    expect(f.transition().style.height).toBe('0px')
    expect(f.comments.getBoundingClientRect().top).toBe(1360)
    expect(f.writes).toEqual([])
  } finally {
    f.cleanup()
  }
})

it('leaves the immediate offscreen shrink on a desktop flow without the opt-in', () => {
  const f = nearAboveCommentsFixture(1360, { isMobile: false, full: 1387, empty: 0 })
  try {
    f.resolveEmptyInCommit()
    expect(f.transition().style.height).toBe('0px')
    expect(f.writes).toEqual([])
  } finally {
    f.cleanup()
  }
})

// #4310: holding only the combined shelf is insufficient. The optional
// Similar cards, then the already-drawn articles navigation are two nested
// rows. A 757.5 px shrink cannot move the navigation *inside* the held shelf.
it('keeps already-drawn desktop navigation stable across an inner Similar shrink and a wheel step', () => {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount)
  host.append(owner)
  document.body.append(host)

  const INITIAL_SCROLL = 15000
  const SIMILAR = 757.5
  const ARROWS = 162
  let scrollTop = INITIAL_SCROLL
  let similar = SIMILAR
  const writes: number[] = []
  const frames = new Map<number, FrameRequestCallback>()
  let frameID = 0
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
  const flow = (id: string) => Number.parseFloat(node(id)?.style.height || '0')
  const start = () => 942 - (scrollTop - INITIAL_SCROLL)
  const desktopRect = (top: number, height: number) => ({ ...rect(top, height), width: 1440, right: 1440 })
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, value: OWNER_HEIGHT },
    clientWidth: { configurable: true, value: 1440 },
    scrollHeight: { configurable: true, value: 30000 },
    scrollTop: { configurable: true, get: () => scrollTop, set: (value: number) => { scrollTop = value; writes.push(value) } },
  })
  owner.getBoundingClientRect = () => desktopRect(OWNER_TOP, OWNER_HEIGHT)
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    switch (this.dataset.testid) {
      case 'related': return desktopRect(start(), flow('related'))
      case 'related-runtime': return desktopRect(start(), flow('similar') + ARROWS)
      case 'similar': return desktopRect(start(), flow('similar'))
      case 'similar-runtime': return desktopRect(start(), similar)
      case 'related-nav': return desktopRect(start() + flow('similar'), ARROWS)
      default: return originalRect.call(this)
    }
  }
  const originalFrame = window.requestAnimationFrame
  const originalCancel = window.cancelAnimationFrame
  window.requestAnimationFrame = (callback: FrameRequestCallback) => { frames.set(++frameID, callback); return frameID }
  window.cancelAnimationFrame = (id: number) => { frames.delete(id) }
  const frame = (time = performance.now() + 1) => act(() => {
    const queue = [...frames.values()]
    frames.clear()
    queue.forEach(callback => callback(time))
  })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
  Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() } })
  let root: Root
  try {
    act(() => {
      root = createRoot(mount)
      root.render(createElement(MeasuredFlow, {
        isMobile: false, testID: 'related',
        children: createElement('div', null,
          createElement(MeasuredFlow, {
            isMobile: false, testID: 'similar', deferOffscreenShrink: true, children: createElement('div'),
          }),
          createElement('nav', { 'data-testid': 'related-nav' },
            createElement('button', null, 'Previous'), createElement('button', null, 'Next')),
        ),
      }))
    })
    expect(flow('related')).toBe(SIMILAR + ARROWS)
    const nav = node('related-nav')
    similar = 0
    act(() => observedTargets.get(node('similar-runtime'))?.())
    expect(flow('similar')).toBe(SIMILAR)
    expect(nav.getBoundingClientRect().top).toBe(1699.5)

    const wheelFrame = performance.now()
    scrollTop += 1200
    owner.dispatchEvent(new Event('scroll'))
    frame(wheelFrame)
    expect(flow('related')).toBe(SIMILAR + ARROWS)
    expect(nav.getBoundingClientRect().top).toBe(499.5)
    expect(nav.querySelectorAll('button')).toHaveLength(2)
    expect(writes).toEqual([])

    frame()
    expect(flow('similar')).toBe(0)
    expect(flow('related')).toBe(ARROWS)
    expect(nav.getBoundingClientRect().top).toBe(499.5)
    expect(writes).toEqual([INITIAL_SCROLL + 1200 - SIMILAR])
  } finally {
    act(() => root?.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    window.requestAnimationFrame = originalFrame
    window.cancelAnimationFrame = originalCancel
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    delete (document as { timeline?: unknown }).timeline
  }
})

// Another section's release owns this painted frame: the held shrink waits for
// the claim to lapse, then lands under the anchor — not starved, not doubled.
it('retries a held shrink after another transition owned the release frame', () => {
  const f = nearAboveCommentsFixture(400 - FULL)
  try {
    const { claimOwnerRelease } = require('@/components/travel/details/travelDetailsDeferredGeometry')
    const before = f.comments.getBoundingClientRect().top
    expect(claimOwnerRelease(f.owner, document.createElement('div'))).toBe(true)
    f.resolveEmptyWhileScrolling()
    f.quietFrame()
    expect(f.transition().style.height).toBe(`${FULL}px`)
    f.quietFrame()
    expect(f.transition().style.height).toBe(`${FULL}px`)
    f.quietFrame()
    expect(f.transition().style.height).toBe(`${EMPTY}px`)
    expect(f.comments.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([44560 - (FULL - EMPTY)])
  } finally {
    f.cleanup()
  }
})

// #3430: sidebar (−1365 px) and comments (−163 px) released in one painted frame
// at the page end; the browser clamped the scroll by their sum and Chrome scored
// the comments by the difference (0.148 on 390). One transition per frame.
it('lets one transition own the releases of a painted frame', async () => {
  const { claimOwnerRelease } = require('@/components/travel/details/travelDetailsDeferredGeometry')
  const owner = document.createElement('div')
  const sidebar = document.createElement('div')
  const comments = document.createElement('div')
  expect(claimOwnerRelease(owner, sidebar)).toBe(true)
  expect(claimOwnerRelease(owner, sidebar)).toBe(true)
  expect(claimOwnerRelease(owner, comments)).toBe(false)
  await new Promise((resolve) => setTimeout(resolve, 80))
  expect(claimOwnerRelease(owner, comments)).toBe(true)
})

// #3430: the sidebar placeholder (2368 px, «Похожие» included) is held while the
// early runtime is short (981 px). That held part is occupied height, not
// reserve slack: once «Похожие» arrive (runtime 2368) the flow stayed 2368 +
// 1387 = 3755 px and pushed the footer out of view on 390 (CLS 0.90).
it('does not count a held placeholder as conserved reserve slack', () => {
  const { TravelDetailsDeferredTransition: Transition } = require('@/components/travel/details/TravelDetailsDeferredTransition')
  const PLACEHOLDER = 2368
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  const following = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount, following)
  host.append(owner)
  document.body.append(host)
  let runtimeHeight = 981
  const transition = () => mount.querySelector<HTMLElement>('[data-testid="sidebar-transition"]')!
  const flowHeight = () => Number.parseFloat(transition()?.style.height || '0') || PLACEHOLDER
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, get: () => OWNER_HEIGHT },
    clientWidth: { configurable: true, get: () => 390 },
    scrollHeight: { configurable: true, get: () => 50000 },
    scrollTop: { configurable: true, get: () => 45987, set: () => {} },
  })
  owner.getBoundingClientRect = () => rect(OWNER_TOP, OWNER_HEIGHT)
  following.getBoundingClientRect = () => rect(-2123 + flowHeight(), 844)
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.dataset.testid === 'sidebar-transition') return rect(-2123, flowHeight())
    if (this.dataset.testid === 'sidebar-transition-runtime') return rect(-2123, runtimeHeight)
    if (this.dataset.testid === 'sidebar-transition-placeholder') return rect(-2123, PLACEHOLDER)
    return originalRect.call(this)
  }
  let root: Root
  const render = () => act(() => {
    root ??= createRoot(mount)
    root.render(createElement(Transition, {
      isMobile: true, pending: false, placeholder: createElement('div', { style: { height: PLACEHOLDER } }),
      reserveHeight: '100vh', runtimeFrameReady: false, runtimeVisibilityReady: true,
      testID: 'sidebar-transition', children: createElement('div', { style: { height: runtimeHeight } }),
    }))
  })
  try {
    render()
    expect(transition().style.height).toBe(`${PLACEHOLDER}px`)
    runtimeHeight = PLACEHOLDER
    act(() => observerCallback?.())
    expect(transition().style.height).toBe(`${PLACEHOLDER}px`)
  } finally {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
  }
})
