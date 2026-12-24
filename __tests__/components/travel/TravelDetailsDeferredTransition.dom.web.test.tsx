import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let useLayoutEffect: typeof import('react').useLayoutEffect
let useRuntimeSettle: typeof import('@/components/travel/details/useDeferredSectionRuntimeSettle').useDeferredSectionRuntimeSettle
let createRoot: typeof import('react-dom/client').createRoot
let publishNaturalDeferredGrowth: typeof import('@/components/travel/details/TravelDetailsDeferredTransition').publishNaturalDeferredGrowth
let Transition: typeof import('@/components/travel/details/TravelDetailsDeferredTransition').TravelDetailsDeferredTransition
let ShareTripCta: typeof import('@/components/travel/details/sections/TravelArticleShareTripCta').default
let mockCtaAuth = { authReady: false, isAuthenticated: false, userId: null as string | null }
let mockNonDOMViewRef: object | null = null
let Platform: typeof import('react-native').Platform

class MeasuredResizeObserver {
  static instances: MeasuredResizeObserver[] = []
  targets = new Set<Element>()
  constructor(readonly callback: ResizeObserverCallback) { MeasuredResizeObserver.instances.push(this) }
  observe(target: Element) { this.targets.add(target) }
  unobserve(target: Element) { this.targets.delete(target) }
  disconnect() { this.targets.clear() }
}

beforeAll(() => {
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: MeasuredResizeObserver })
  jest.resetModules()
  jest.doMock('react-native', () => {
    const React = require('react')
    const actual = jest.requireActual('react-native-web')
    const View = React.forwardRef(function ViewRefBoundary(props: Record<string, unknown>, ref: import('react').Ref<unknown>) {
      const domRef = React.useRef(null)
      const nativeHandle = mockNonDOMViewRef
      // Match RNW's stable forwarded ref: detaching on each commit would make
      // an established parent look unmeasured during its child layout effect.
      React.useImperativeHandle(ref, () => nativeHandle ?? domRef.current, [nativeHandle])
      return React.createElement(actual.View, { ...props, ref: domRef })
    })
    return { ...actual, View }
  })
  jest.doMock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
  jest.doMock('@/context/AuthContext', () => ({ useAuth: () => mockCtaAuth }))
  ;({ createElement, act, useLayoutEffect } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ Platform } = require('react-native'))
  Transition = require('@/components/travel/details/TravelDetailsDeferredTransition').TravelDetailsDeferredTransition
  publishNaturalDeferredGrowth = require('@/components/travel/details/TravelDetailsDeferredTransition').publishNaturalDeferredGrowth
  useRuntimeSettle = require('@/components/travel/details/useDeferredSectionRuntimeSettle').useDeferredSectionRuntimeSettle
  ShareTripCta = require('@/components/travel/details/sections/TravelArticleShareTripCta').default
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
})

const rect = (top: number, height: number, width = 390) => ({
  top, bottom: top + height, left: 0, right: width, width, height, x: 0, y: top,
  toJSON: () => ({}),
}) as DOMRect

type FixtureOptions = {
  initialTop?: number
  anchorTop?: number
  anchorHeight?: number
  ownerTop?: number
  ownerHeight?: number
  naturalAnchor?: boolean
  disconnectedAfterRelease?: boolean
  noScrollOwner?: boolean
  differentOwner?: boolean
  precedingOverlay?: 'fixed' | 'absolute' | 'sticky'
  precedingOffscreenFlow?: boolean
  runtimeGrowth?: number
  optional?: boolean
  transitionTestId?: string
  measureRuntimeChild?: (leaf: HTMLElement | null) => number
}

function fixture(options: FixtureOptions = {}) {
  const initialTop = options.initialTop ?? 26400
  const anchorTop = options.anchorTop ?? 195.96875
  const ownerHeight = options.ownerHeight ?? 790
  const ownerTop = options.ownerTop ?? 54
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  const anchor = document.createElement('div')
  owner.style.overflowY = options.noScrollOwner ? 'hidden' : 'auto'
  anchor.dataset.testid = 'actual-following-footer-frame'
  owner.append(mount)
  if (options.differentOwner) host.append(owner, anchor)
  else { owner.append(anchor); host.append(owner) }
  if (options.precedingOverlay) {
    const overlay = document.createElement('div')
    overlay.style.position = options.precedingOverlay
    overlay.getBoundingClientRect = () => rect(100, 100)
    owner.insertBefore(overlay, anchor)
  }
  if (options.precedingOffscreenFlow) {
    const previous = document.createElement('div')
    previous.getBoundingClientRect = () => rect(-250, 100)
    owner.insertBefore(previous, anchor)
  }
  document.body.append(host)
  let runtimeWidth = 390
  let top = initialTop
  let root: Root
  const writes: number[] = []
  const testId = options.transitionTestId ?? 'measured-transition'
  const runtimeTestId = `${testId}-runtime`
  const transition = () => mount.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!
  const released = () => !!transition() && transition().style.minHeight !== '100vh'
  const runtimeLayer = () => mount.querySelector<HTMLElement>(`[data-testid="${runtimeTestId}"]`)
  const measureRuntimeChild = options.measureRuntimeChild ?? ((leaf: HTMLElement | null) =>
    Number.parseFloat(leaf?.style.height || '0') + Number.parseFloat(leaf?.style.marginBottom || '0'))
  const baselineHeight = options.optional ? 0 : options.runtimeGrowth == null ? 844 : 873
  // Browser flow model follows the actual committed container height and CSS.
  // Absolute child's intrinsic height does not affect its parent's flow height.
  const layoutDelta = () => {
    const declaredHeight = Number.parseFloat(transition()?.style.height || '0')
    const runtime = runtimeLayer()
    const intrinsicHeight = measureRuntimeChild(runtime?.firstElementChild as HTMLElement | null)
    const uncontrolledIntrinsic = runtime && getComputedStyle(runtime).position !== 'absolute' ? intrinsicHeight : 0
    const flowHeight = Math.max(declaredHeight, uncontrolledIntrinsic, released() ? 0 : baselineHeight)
    return flowHeight - baselineHeight
  }
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.dataset.testid === runtimeTestId) {
      return rect(0, measureRuntimeChild(this.firstElementChild as HTMLElement | null), runtimeWidth)
    }
    return originalRect.call(this)
  }
  // Genuine DOM lifecycle + an independent browser geometry/clamp model.
  // React changes the real reserve style; measurements follow that style,
  // rather than injecting a fabricated ready callback into the product hook.
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, get: () => ownerHeight },
    clientWidth: { configurable: true, get: () => runtimeWidth },
    scrollHeight: { configurable: true, get: () => 26848 + layoutDelta() + ownerHeight },
    scrollTop: {
      configurable: true,
      get: () => {
        const max = 26848 + layoutDelta()
        if (options.naturalAnchor) top = initialTop + layoutDelta()
        top = Math.max(0, Math.min(max, top))
        return top
      },
      set: value => { top = Math.max(0, Math.min(owner.scrollHeight - ownerHeight, value)); writes.push(top) },
    },
  })
  owner.getBoundingClientRect = () => rect(ownerTop, ownerHeight)
  anchor.getBoundingClientRect = () => rect(anchorTop + initialTop - owner.scrollTop + layoutDelta(), options.anchorHeight ?? 930)
  if (options.disconnectedAfterRelease) Object.defineProperty(anchor, 'isConnected', { configurable: true, get: () => !released() })
  const render = (ready: boolean, pending = false, child: ReactNode = options.optional ? null : createElement('div', { 'data-testid': 'actual-runtime-leaf', style: { height: options.runtimeGrowth == null ? 702 : ready ? 873 + options.runtimeGrowth : 873 } }), runtimeVisibilityReady?: boolean) => {
    act(() => {
      root ??= createRoot(mount)
      root.render(createElement(Transition, { isMobile: true, pending, placeholder: createElement('div', { 'data-testid': 'actual-placeholder-leaf' }), reserveHeight: options.optional ? undefined : '100vh', runtimeFrameReady: options.optional || ready, runtimeVisibilityReady, allowEmptyRuntime: options.optional, testID: testId, children: child }))
    })
  }
  render(false)
  const currentCallbacks = () => MeasuredResizeObserver.instances.filter(observer => runtimeLayer() && observer.targets.has(runtimeLayer()!)).map(observer => observer.callback)
  const resizeRuntime = (height: number, width = runtimeWidth) => {
    const layer = runtimeLayer()!
    const leaf = layer.firstElementChild as HTMLElement
    const callbacks = currentCallbacks()
    act(() => {
      runtimeWidth = width
      owner.style.width = `${width}px`
      leaf.style.height = `${height}px`
      for (const callback of callbacks) callback([{ target: layer } as ResizeObserverEntry], {} as ResizeObserver)
    })
  }
  const renderTree = (tree: ReactNode) => { act(() => root.render(tree)) }
  const cleanup = () => { act(() => root.unmount()); host.remove(); HTMLElement.prototype.getBoundingClientRect = originalRect }
  return { owner, anchor, writes, render, renderTree, transition, resizeRuntime, currentCallbacks, cleanup }
}

it.each([
  ['near bottom', 26400, 26258, 1],
  ['partial bottom clamp', 26800, 26658, 1],
  ['exact bottom natural clamp', 26848, 26706, 0],
] as const)('preserves the genuine following frame before paint: %s', (_name, initialTop, expectedTop, writes) => {
  const f = fixture({ initialTop })
  const before = f.anchor.getBoundingClientRect().top
  expect(f.transition().style.minHeight).toBe('100vh')
  f.render(true)
  expect(f.owner.scrollTop).toBe(expectedTop)
  expect(f.writes).toHaveLength(writes)
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  expect(f.transition().style.minHeight).toBe('')
  expect(f.transition().querySelector('[data-testid="actual-placeholder-leaf"]')).toBeNull()
  f.cleanup()
})

it('releases a visible reserve after the wheel and scroll batch has finished', () => {
  jest.useFakeTimers()
  const f = fixture()
  try {
    f.transition().getBoundingClientRect = () => rect(0, f.transition().style.minHeight === '100vh' ? 844 : 702)
    f.owner.dispatchEvent(new Event('wheel'))
    f.render(true)
    expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
    expect(f.transition().style.minHeight).toBe('100vh')
    expect(f.writes).toEqual([])

    act(() => { jest.advanceTimersByTime(60) })
    f.owner.scrollTop = 26600
    f.writes.length = 0
    f.owner.dispatchEvent(new Event('scroll'))
    const afterWheel = f.anchor.getBoundingClientRect().top
    act(() => { jest.advanceTimersByTime(60) })
    expect(f.transition().style.minHeight).toBe('100vh')

    act(() => { jest.advanceTimersByTime(60) })
    expect(f.transition().style.minHeight).toBe('')
    expect(f.anchor.getBoundingClientRect().top).toBe(afterWheel)
    expect(f.writes).toEqual([26458])
  } finally {
    f.cleanup()
    jest.useRealTimers()
  }
})

it.each(['fixed', 'absolute', 'sticky'] as const)('skips a pinned %s overlay and preserves the actual following flow frame', precedingOverlay => {
  const f = fixture({ precedingOverlay })
  const before = f.anchor.getBoundingClientRect().top
  f.render(true)
  expect(f.writes).toEqual([26258])
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  f.cleanup()
})

it('does not double compensate genuine browser scroll anchoring', () => {
  const f = fixture({ naturalAnchor: true })
  const before = f.anchor.getBoundingClientRect().top
  f.render(true)
  expect(f.owner.scrollTop).toBe(26258)
  expect(f.writes).toHaveLength(0)
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  f.cleanup()
})

it('preserves a visible following section when an intervening flow frame is already above the viewport', () => {
  const f = fixture({ precedingOffscreenFlow: true })
  try {
    const before = f.anchor.getBoundingClientRect().top
    f.render(true)
    expect(f.anchor.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([26258])
  } finally { f.cleanup() }
})

it.each(['opacity', 'visibility', 'hidden-parent'] as const)('does not compensate an undrawn following frame: %s', hidden => {
  const f = fixture()
  try {
    if (hidden === 'opacity') f.anchor.style.opacity = '0'
    else if (hidden === 'visibility') f.anchor.style.visibility = 'hidden'
    else {
      const parent = document.createElement('div')
      parent.style.opacity = '0'
      parent.setAttribute('inert', '')
      f.anchor.before(parent)
      parent.append(f.anchor)
      parent.getBoundingClientRect = () => f.anchor.getBoundingClientRect()
    }
    f.render(true)
    expect(f.writes).toHaveLength(0)
  } finally { f.cleanup() }
})

it.each([
  ['below fold', { anchorTop: 900 }],
  ['above fold', { anchorTop: -1200, anchorHeight: 200 }],
  ['outside owner clipping but inside window', { anchorTop: 600, ownerTop: 200, ownerHeight: 300 }],
  ['no genuine scroll owner', { noScrollOwner: true }],
  ['following frame belongs to another owner', { differentOwner: true }],
  ['disconnected following frame', { disconnectedAfterRelease: true }],
] as const)('releases reserve without touching a non-visible/invalid anchor: %s', (_name, options) => {
  const f = fixture(options)
  f.render(true)
  expect(f.writes).toHaveLength(0)
  expect(f.transition().style.minHeight).toBe('')
  expect(f.transition().dataset.reserveReleaseState).toBe('released')
  f.cleanup()
})

it('reports an impossible top clamp explicitly instead of claiming preserved geometry', () => {
  const f = fixture({ initialTop: 10 })
  const before = f.anchor.getBoundingClientRect().top
  f.render(true)
  expect(f.owner.scrollTop).toBe(0)
  expect(Math.abs(f.anchor.getBoundingClientRect().top - before)).toBeGreaterThan(1)
  expect(f.transition().dataset.reserveReleaseState).toBe('clamped')
  expect(f.transition().style.minHeight).toBe('')
  f.cleanup()
})

it.each(['nonempty', 'empty', 'error'])('releases the measured %s frame without leaving permanent reserved space', state => {
  const f = fixture()
  f.render(true, false, createElement('div', { 'data-testid': `actual-${state}-frame`, style: { height: 702 } }))
  expect(f.transition().querySelector(`[data-testid="actual-${state}-frame"]`)).not.toBeNull()
  expect(f.transition().style.minHeight).toBe('')
  expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  f.cleanup()
})

it('clears capture/readiness when pending resets for a new travel, then measures anew', () => {
  const f = fixture()
  f.render(true)
  f.render(false, true)
  expect(f.transition().style.minHeight).toBe('100vh')
  expect(f.transition().dataset.reserveReleaseState).toBe('reserved')
  const writes = f.writes.length
  f.render(false, true)
  expect(f.writes).toHaveLength(writes)
  const newBefore = f.anchor.getBoundingClientRect().top
  f.render(true)
  expect(f.writes).toHaveLength(writes + 1)
  expect(f.anchor.getBoundingClientRect().top).toBe(newBefore)
  expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  f.cleanup()
})


it('keeps an unready tall runtime measurable at current width without changing following flow', () => {
  const f = fixture({ runtimeGrowth: 2600, initialTop: 22800 })
  const before = f.anchor.getBoundingClientRect().top
  const height = f.owner.scrollHeight
  const layer = f.transition().querySelector<HTMLElement>('[data-testid="measured-transition-runtime"]')!
  expect(getComputedStyle(layer).position).toBe('absolute')
  expect(getComputedStyle(layer).width).toBe('100%')
  expect(getComputedStyle(f.transition()).overflowX).toBe('hidden')
  expect(getComputedStyle(f.transition()).overflowY).toBe('hidden')
  expect(layer.hasAttribute('inert')).toBe(true)
  expect(layer.getAttribute('aria-hidden')).toBe('true')
  expect(f.transition().dataset.deferredTransitionState).toBe('measuring-runtime')
  f.render(false, false, createElement('div', { style: { height: 3473 }, 'data-testid': 'actual-tall-runtime' }))
  expect(f.owner.scrollHeight).toBe(height)
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toHaveLength(0)
  f.render(true)
  expect(f.owner.scrollTop).toBe(25400)
  expect(f.writes).toEqual([25400])
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  expect(f.transition().style.minHeight).toBe('')
  f.cleanup()
})

it('does not double compensate a naturally browser-anchored signed growth reveal', () => {
  const f = fixture({ runtimeGrowth: 2600, initialTop: 22800, naturalAnchor: true })
  const before = f.anchor.getBoundingClientRect().top
  f.render(true)
  expect(f.owner.scrollTop).toBe(25400)
  expect(f.writes).toHaveLength(0)
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  f.cleanup()
})

it('shows opt-in actual loading tree with honest state while reserve stays until settling', () => {
  const f = fixture({ runtimeGrowth: 2600, initialTop: 22800 })
  const before = f.anchor.getBoundingClientRect().top
  f.render(false, false, createElement('div', { 'data-testid': 'actual-loading-tree', style: { height: 3473 } }), true)
  const layer = f.transition().querySelector<HTMLElement>('[data-testid="measured-transition-runtime"]')!
  expect(layer.hasAttribute('inert')).toBe(false)
  expect(layer.getAttribute('aria-hidden')).toBeNull()
  expect(f.transition().querySelector('[data-testid="actual-placeholder-leaf"]')).toBeNull()
  expect(f.transition().querySelector('[data-testid="actual-loading-tree"]')).not.toBeNull()
  expect(f.transition().dataset.deferredTransitionState).toBe('shown-pending')
  expect(f.transition().dataset.reserveReleaseState).toBe('reserved')
  expect(f.transition().style.minHeight).toBe('100vh')
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual([25400])
  f.render(true, false, createElement('div', { 'data-testid': 'actual-loaded-tree', style: { height: 3473 } }), true)
  expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
  expect(f.transition().style.minHeight).toBe('')
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual([25400])
  f.cleanup()
})

it.each([false, true])('commits actual opt-in visible growth and shrink before paint (browser anchoring=%s)', naturalAnchor => {
  const f = fixture({ initialTop: 22800, runtimeGrowth: 2600, naturalAnchor })
  f.render(false, false, createElement('div', { 'data-testid': 'actual-loading-tree', style: { height: 873 } }), true)
  const before = f.anchor.getBoundingClientRect().top
  expect(f.transition().style.height).toBe('873px')
  expect(f.transition().dataset.deferredTransitionState).toBe('shown-pending')
  f.resizeRuntime(3473)
  expect(f.transition().style.height).toBe('3473px')
  expect(f.transition().style.minHeight).toBe('100vh')
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.owner.scrollTop).toBe(25400)
  expect(f.writes).toEqual(naturalAnchor ? [] : [25400])
  f.resizeRuntime(873)
  expect(f.transition().style.height).toBe('873px')
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.owner.scrollTop).toBe(22800)
  expect(f.writes).toEqual(naturalAnchor ? [] : [25400, 22800])
  f.cleanup()
})

it.each([false, true])('skips anchor traversal for unchanged observer frames and still preserves later growth (optional=%s)', optional => {
  const initialHeight = optional ? 0 : 702
  const f = fixture({ initialTop: 600, optional })
  f.render(true, false, createElement('div', { style: { height: initialHeight } }))
  const before = f.anchor.getBoundingClientRect().top
  const beforeScrollTop = f.owner.scrollTop
  f.writes.length = 0
  const computedStyle = jest.spyOn(window, 'getComputedStyle')
  const ownerRect = jest.spyOn(f.owner, 'getBoundingClientRect')
  const anchorRect = jest.spyOn(f.anchor, 'getBoundingClientRect')
  try {
    expect(f.currentCallbacks().length).toBeGreaterThan(0)
    for (let notification = 0; notification < 3; notification++) f.resizeRuntime(initialHeight)
    f.resizeRuntime(initialHeight, 320)
    expect(f.transition().style.height).toBe(`${initialHeight}px`)
    expect(computedStyle).not.toHaveBeenCalled()
    expect(ownerRect).not.toHaveBeenCalled()
    expect(anchorRect).not.toHaveBeenCalled()
    expect(f.writes).toEqual([])

    f.resizeRuntime(initialHeight + 200, 320)
    expect(f.transition().style.height).toBe(`${initialHeight + 200}px`)
    expect(computedStyle).toHaveBeenCalled()
    expect(anchorRect).toHaveBeenCalled()
    expect(f.anchor.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([beforeScrollTop + 200])
  } finally {
    computedStyle.mockRestore()
    ownerRect.mockRestore()
    anchorRect.mockRestore()
    f.cleanup()
  }
})

it('uses the current width frame and rejects nonpositive resize measurements', () => {
  const f = fixture({ initialTop: 22800, runtimeGrowth: 2600 })
  f.render(false, false, createElement('div', { style: { height: 873 } }), true)
  const before = f.anchor.getBoundingClientRect().top
  f.resizeRuntime(3473, 0)
  expect(f.transition().style.height).toBe('873px')
  expect(f.writes).toHaveLength(0)
  f.resizeRuntime(3473, 320)
  expect(f.transition().style.height).toBe('3473px')
  expect(f.transition().querySelector<HTMLElement>('[data-testid="measured-transition-runtime"]')!.getBoundingClientRect().width).toBe(320)
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual([25400])
  f.resizeRuntime(0, 320)
  expect(f.transition().style.height).toBe('3473px')
  expect(f.writes).toEqual([25400])
  f.cleanup()
})

it('reports opt-in visible shrink at an impossible owner top as clamped at settled release', () => {
  const f = fixture({ initialTop: 10 })
  f.render(false, false, createElement('div', { style: { height: 844 } }), true)
  const before = f.anchor.getBoundingClientRect().top
  f.resizeRuntime(702)
  expect(f.transition().style.minHeight).toBe('100vh')
  f.render(true, false, createElement('div', { style: { height: 702 } }), true)
  expect(f.owner.scrollTop).toBe(0)
  expect(Math.abs(f.anchor.getBoundingClientRect().top - before)).toBeGreaterThan(1)
  expect(f.transition().dataset.reserveReleaseState).toBe('clamped')
  f.cleanup()
})

it('rejects queued measured updates from the previous pending visit', () => {
  const f = fixture({ initialTop: 22800, runtimeGrowth: 2600 })
  f.render(false, false, createElement('div', { style: { height: 873 } }), true)
  const callbacks = f.currentCallbacks()
  expect(callbacks.length).toBeGreaterThan(0)
  const staleLayer = f.transition().querySelector('[data-testid="measured-transition-runtime"]')!
  f.render(false, true)
  const writes = f.writes.length
  act(() => { for (const callback of callbacks) callback([{ target: staleLayer } as ResizeObserverEntry], {} as ResizeObserver) })
  expect(f.transition().style.height).toBe('')
  expect(f.transition().dataset.deferredTransitionState).toBe('placeholder')
  expect(f.writes).toHaveLength(writes)
  f.render(false, false, createElement('div', { style: { height: 873 } }), true)
  const before = f.anchor.getBoundingClientRect().top
  f.resizeRuntime(3473)
  expect(f.transition().style.height).toBe('3473px')
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  f.cleanup()
})

it('fails closed for unsupported observation instead of exposing untracked opt-in growth', () => {
  const installed = window.ResizeObserver
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined })
  try {
    const f = fixture()
    f.render(false, false, createElement('div', { style: { height: 702 } }), true)
    expect(f.transition().dataset.deferredTransitionState).toBe('measuring-runtime')
    expect(f.transition().querySelector('[data-testid="actual-placeholder-leaf"]')).not.toBeNull()
    f.render(true)
    expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
    expect(f.transition().style.minHeight).toBe('')
    f.cleanup()
  } finally { Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: installed }) }
})

it.each([undefined, false])('keeps default/non-opt-in runtime hidden until settling (%s)', runtimeVisibilityReady => {
  const f = fixture()
  f.render(false, false, createElement('div', { 'data-testid': 'actual-default-loading', style: { height: 702 } }), runtimeVisibilityReady)
  expect(f.transition().dataset.deferredTransitionState).toBe('measuring-runtime')
  expect(f.transition().querySelector('[data-testid="actual-placeholder-leaf"]')).not.toBeNull()
  expect(f.transition().querySelector('[data-testid="measured-transition-runtime"]')?.getAttribute('aria-hidden')).toBe('true')
  expect(f.transition().style.minHeight).toBe('100vh')
  expect(f.writes).toHaveLength(0)
  f.cleanup()
})

it('pending/reset wins over opt-in, then current mounted tree can reveal again', () => {
  const f = fixture()
  f.render(false, false, createElement('div', { style: { height: 702 } }), true)
  expect(f.transition().dataset.deferredTransitionState).toBe('shown-pending')
  f.render(false, true, createElement('div', { style: { height: 702 } }), true)
  expect(f.transition().dataset.deferredTransitionState).toBe('placeholder')
  expect(f.transition().querySelector('[data-testid="measured-transition-runtime"]')).toBeNull()
  expect(f.transition().style.minHeight).toBe('100vh')
  const before = f.anchor.getBoundingClientRect().top
  f.render(false, false, createElement('div', { style: { height: 702 } }), true)
  expect(f.transition().dataset.deferredTransitionState).toBe('shown-pending')
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  f.cleanup()
})

it.each(['new resetKey', 'inactive then same key'] as const)('fences FIRST commit readiness and stale callbacks for %s', boundary => {
  jest.useFakeTimers()
  const timers = jest.spyOn(global, 'setTimeout')
  const f = fixture()
  const commits: Array<{ key: string; active: boolean; settled: boolean; transitionState: string | undefined; reserve: string }> = []
  let currentLayout: ReturnType<typeof useRuntimeSettle>['onRuntimeFrameLayout']
  function RealSettleConsumer({ visitKey, active }: { visitKey: string; active: boolean }) {
    const result = useRuntimeSettle({ resetKey: visitKey, active })
    currentLayout = result.onRuntimeFrameLayout
    // This runs in the FIRST layout commit, before passive reset/timeout effects.
    // Retain every commit so later act/effects cannot conceal transient TRUE.
    useLayoutEffect(() => {
      commits.push({ key: visitKey, active, settled: result.settled, transitionState: f.transition().dataset.deferredTransitionState, reserve: f.transition().style.minHeight })
    })
    return createElement(Transition, {
      isMobile: true, pending: !active, placeholder: createElement('div', { 'data-testid': 'actual-placeholder-leaf' }),
      reserveHeight: '100vh', runtimeFrameReady: result.settled, runtimeVisibilityReady: false,
      testID: 'measured-transition', children: createElement('div', { style: { height: 702 } }),
    })
  }
  const layout = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 390, height } } }) as Parameters<typeof currentLayout>[0]
  try {
    f.renderTree(createElement(RealSettleConsumer, { visitKey: 'old', active: true }))
    const oldLayout = currentLayout!
    const oldTimeout = timers.mock.calls.find(([, ms]) => ms === 6000)![0] as () => void
    act(() => { oldLayout(layout(702)); jest.advanceTimersByTime(320) })
    expect(commits.some(commit => commit.key === 'old' && commit.settled)).toBe(true)
    expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
    act(() => oldLayout(layout(704)))
    const oldQuiet = timers.mock.calls.filter(([, ms]) => ms === 320).at(-1)![0] as () => void
    if (boundary === 'inactive then same key') {
      const start = commits.length
      f.renderTree(createElement(RealSettleConsumer, { visitKey: 'old', active: false }))
      expect(commits[start].settled).toBe(false)
      expect(commits[start].transitionState).toBe('placeholder')
    }
    const nextKey = boundary === 'new resetKey' ? 'new' : 'old'
    const first = commits.length
    f.renderTree(createElement(RealSettleConsumer, { visitKey: nextKey, active: true }))
    expect(commits[first]).toMatchObject({ key: nextKey, active: true, settled: false, transitionState: 'measuring-runtime', reserve: '100vh' })
    const newLayout = currentLayout!
    act(() => { newLayout(layout(702)); oldLayout(layout(999)); oldQuiet(); oldTimeout(); jest.advanceTimersByTime(319) })
    expect(f.transition().dataset.deferredTransitionState).toBe('measuring-runtime')
    expect(commits.slice(first).every(commit => !commit.settled)).toBe(true)
    act(() => jest.advanceTimersByTime(1))
    expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
    expect(commits.at(-1)!.settled).toBe(true)
    // Stale delivery AFTER new readiness must not revoke or replace it either.
    act(() => { oldLayout(layout(1200)); oldQuiet(); oldTimeout(); jest.advanceTimersByTime(320) })
    expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
    expect(commits.at(-1)!.settled).toBe(true)
  } finally {
    f.cleanup()
    timers.mockRestore()
    jest.useRealTimers()
  }
})

it('retains current-visit fail-open at6000ms without premature readiness from an old timeout', () => {
  jest.useFakeTimers()
  const timers = jest.spyOn(global, 'setTimeout')
  const f = fixture()
  const commits: Array<{ key: string; settled: boolean }> = []
  function RealSettleConsumer({ visitKey }: { visitKey: string }) {
    const result = useRuntimeSettle({ resetKey: visitKey, active: true })
    useLayoutEffect(() => { commits.push({ key: visitKey, settled: result.settled }) })
    return createElement(Transition, {
      isMobile: true, pending: false, placeholder: createElement('div'), reserveHeight: '100vh',
      runtimeFrameReady: result.settled, testID: 'measured-transition', children: createElement('div', { style: { height: 702 } }),
    })
  }
  try {
    f.renderTree(createElement(RealSettleConsumer, { visitKey: 'old' }))
    const oldTimeout = timers.mock.calls.find(([, ms]) => ms === 6000)![0] as () => void
    act(() => jest.advanceTimersByTime(6000))
    expect(commits.at(-1)).toEqual({ key: 'old', settled: true })
    const first = commits.length
    f.renderTree(createElement(RealSettleConsumer, { visitKey: 'new' }))
    expect(commits[first]).toEqual({ key: 'new', settled: false })
    act(() => { oldTimeout(); jest.advanceTimersByTime(5999) })
    expect(commits.slice(first).every(commit => !commit.settled)).toBe(true)
    act(() => jest.advanceTimersByTime(1))
    expect(commits.at(-1)).toEqual({ key: 'new', settled: true })
    act(() => oldTimeout())
    expect(commits.at(-1)).toEqual({ key: 'new', settled: true })
    expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
  } finally {
    f.cleanup()
    timers.mockRestore()
    jest.useRealTimers()
  }
})

it.each(['native-handle', 'detached-DOM'] as const)('keeps actual renderer %s refs unmeasured without mutating style or observing them', async kind => {
  const ref = kind === 'native-handle' ? { nativeTag: 11 } : document.createElement('div')
  if (ref instanceof HTMLElement) ref.style.height = '41px'
  const mount = document.createElement('div')
  document.body.append(mount)
  const root = createRoot(mount)
  const transition = () => mount.querySelector<HTMLElement>('[data-testid="non-DOM-ref-boundary"]')!
  const element = (ready: boolean) => createElement(Transition, {
    isMobile: true, pending: false, placeholder: createElement('div'), reserveHeight: '100vh',
    runtimeFrameReady: ready, runtimeVisibilityReady: true, testID: 'non-DOM-ref-boundary', children: createElement('div'),
  })
  mockNonDOMViewRef = ref
  try {
    await act(() => root.render(element(false)))
    expect(transition().dataset.deferredTransitionState).toBe('measuring-runtime')
    await act(() => root.render(element(true)))
    expect(transition().dataset.deferredTransitionState).toBe('measuring-runtime')
    expect(transition().dataset.reserveReleaseState).toBe('reserved')
    expect(MeasuredResizeObserver.instances.some(observer => observer.targets.has(ref as Element))).toBe(false)
    if (ref instanceof HTMLElement) expect(ref.style.height).toBe('41px')
    else expect(ref).not.toHaveProperty('style')
  } finally {
    await act(() => root.unmount())
    mockNonDOMViewRef = null
    mount.remove()
  }
})

it.each([false, true])('keeps native placeholder/children parity without DOM reserve/scroll correction (optional=%s)', optional => {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
  try {
    const f = fixture({ optional })
    f.render(false, true)
    expect(f.transition()).toBeNull()
    expect(f.owner.querySelector('[data-testid="actual-placeholder-leaf"]')).not.toBeNull()
    f.render(true, false, createElement('div', { 'data-testid': 'actual-runtime-leaf', style: { height: 702 } }), true)
    expect(f.transition()).toBeNull()
    expect(f.owner.querySelector('[data-testid="actual-runtime-leaf"]')).not.toBeNull()
    expect(f.owner.querySelector('[data-testid="actual-placeholder-leaf"]')).toBeNull()
    expect(f.writes).toHaveLength(0)
    f.cleanup()
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  }
})

it.each([
  ['description', 224, 32, 379],
  ['popular', 125, 32, 505],
  ['footer after narrow inline author', 168, 16, 110],
] as const)('preserves the visible %s across an actual optional insertion and removal before paint', (section, height, marginBottom, anchorTop) => {
  const f = fixture({ optional: true, initialTop: 600, anchorTop })
  f.anchor.dataset.testid = `actual-${section}-frame`
  expect(f.transition().style.height).toBe('0px')
  expect(f.transition().dataset.deferredTransitionState).toBe('runtime')
  f.owner.scrollTop = 650
  f.writes.length = 0
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, createElement('div', { style: { height, marginBottom } }))
  expect(f.transition().style.height).toBe(`${height + marginBottom}px`)
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.owner.scrollTop).toBe(650 + height + marginBottom)
  f.render(true, false, null)
  expect(f.transition().style.height).toBe('0px')
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual([650 + height + marginBottom, 650])
  f.cleanup()
})

it('releases the hidden share invitation for a late owner without moving the visible following frame', () => {
  const pendingHeight = 68
  const f = fixture({
    optional: true,
    initialTop: 600,
    transitionTestId: 'travel-article-share-trip-transition',
    measureRuntimeChild: (leaf) => leaf ? pendingHeight : 0,
  })
  const article = { id: 42, name: 'Travel fixture', userIds: '7' } as import('@/types/types').Travel
  try {
    f.renderTree(createElement(ShareTripCta, { travel: article, isMobile: false }))
    expect(f.transition().style.height).toBe(`${pendingHeight}px`)
    expect(f.transition().querySelector('[aria-hidden="true"] [aria-disabled="true"]')).not.toBeNull()

    f.owner.scrollTop = 650
    f.writes.length = 0
    const before = f.anchor.getBoundingClientRect().top

    mockCtaAuth = { authReady: true, isAuthenticated: true, userId: '7' }
    f.renderTree(createElement(ShareTripCta, { travel: { ...article }, isMobile: false }))

    expect(f.transition().style.height).toBe('0px')
    expect(f.transition().querySelector('[role="button"]')).toBeNull()
    expect(f.anchor.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([650 - pendingHeight])
  } finally {
    mockCtaAuth = { authReady: false, isAuthenticated: false, userId: null }
    f.cleanup()
  }
})

it.each([false, true])('uses the existing real owner correction for optional growth/shrink (natural anchoring=%s)', naturalAnchor => {
  const f = fixture({ optional: true, initialTop: 600, naturalAnchor })
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, createElement('div', { style: { height: 256 } }))
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  f.render(true, false, null)
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual(naturalAnchor ? [] : [856, 600])
  f.cleanup()
})

// #2772: on a fresh article the reader sits at the very top. Growth of an early
// deferred section must push the following frame down, not scroll the reader
// past the title and hero to keep that frame in place.
it.each([224, 1084])('keeps the reader at the owner top when an optional frame grows by %ipx', height => {
  const f = fixture({ optional: true, initialTop: 0, anchorTop: 379 })
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, createElement('div', { style: { height } }))
  expect(f.transition().style.height).toBe(`${height}px`)
  expect(f.owner.scrollTop).toBe(0)
  expect(f.writes).toHaveLength(0)
  expect(f.anchor.getBoundingClientRect().top).toBe(before + height)
  f.cleanup()
})

it('still preserves the reading frame once the reader has left the owner top', () => {
  const f = fixture({ optional: true, initialTop: 1, anchorTop: 379 })
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, createElement('div', { style: { height: 224 } }))
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual([225])
  f.cleanup()
})

// #3396: a menu jump parks «Популярные» at the reading line (owner top 54, header
// bottom 72, line 96). «Похожие статьи» then grows below it, above the still
// visible «Комментарии». Holding «Комментарии» scrolled the chosen section away
// by the whole block: 758px on desktop, 1393px on a phone.
// #3430: the block leaving again has no anchor either, and its slack is on
// screen, so the occupied height is held instead of pulling «Комментарии» up.
it.each([758, 1393])('lets a late block that starts below the reading line push the following frame down by %ipx', height => {
  const f = fixture({ optional: true, initialTop: 600, anchorTop: 606 })
  f.transition().getBoundingClientRect = () => rect(605, Number.parseFloat(f.transition().style.height || '0'))
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, createElement('div', { style: { height } }))
  expect(f.transition().style.height).toBe(`${height}px`)
  expect(f.owner.scrollTop).toBe(600)
  expect(f.writes).toHaveLength(0)
  expect(f.anchor.getBoundingClientRect().top).toBe(before + height)
  f.render(true, false, null)
  expect(f.writes).toHaveLength(0)
  expect(f.transition().style.height).toBe(`${height}px`)
  expect(f.anchor.getBoundingClientRect().top).toBe(before + height)
  f.cleanup()
})

it.each([72, 96])('still holds the frame under the reading line when a block is inserted at %ipx, not below the line', top => {
  const f = fixture({ optional: true, initialTop: 600, anchorTop: top })
  f.transition().getBoundingClientRect = () => rect(top, 0)
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, createElement('div', { style: { height: 224 } }))
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual([824])
  f.cleanup()
})

it.each([{ anchorTop: 900 }, { differentOwner: true }, { noScrollOwner: true }])('does not scroll for an optional frame without a visible same-owner anchor: %j', options => {
  const f = fixture({ optional: true, initialTop: 600, ...options })
  f.render(true, false, createElement('div', { style: { height: 256 } }))
  expect(f.transition().style.height).toBe('256px')
  expect(f.writes).toHaveLength(0)
  f.cleanup()
})

it('exposes an impossible optional shrink as clamped instead of claiming it was anchored', () => {
  const f = fixture({ optional: true, initialTop: 10 })
  f.render(true, false, createElement('div', { style: { height: 256 } }))
  f.owner.scrollTop = 10
  f.writes.length = 0
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, null)
  expect(f.owner.scrollTop).toBe(0)
  expect(f.anchor.getBoundingClientRect().top).not.toBe(before)
  expect(f.transition().dataset.reserveReleaseState).toBe('clamped')
  f.cleanup()
})

it('fences optional resize callbacks from a previous pending visit', () => {
  const f = fixture({ optional: true, initialTop: 600 })
  const callbacks = f.currentCallbacks()
  const previousLayer = f.transition().querySelector('[data-testid="measured-transition-runtime"]')!
  f.render(false, true)
  act(() => { for (const callback of callbacks) callback([{ target: previousLayer } as ResizeObserverEntry], {} as ResizeObserver) })
  expect(f.transition().style.height).toBe('')
  expect(f.writes).toHaveLength(0)
  f.render(true, false, null)
  expect(f.transition().style.height).toBe('0px')
  f.cleanup()
})

it('renders optional content in ordinary flow when pre-paint resize observation is unavailable', () => {
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined })
  const f = fixture({ optional: true })
  try {
    f.render(true, false, createElement('div', { 'data-testid': 'actual-optional-content', style: { height: 256 } }))
    expect(f.transition().querySelector('[data-testid="actual-optional-content"]')).not.toBeNull()
    expect(f.transition().querySelector('[data-testid="measured-transition-runtime"]')).toBeNull()
    expect(f.transition().style.height).toBe('')
    expect(f.writes).toHaveLength(0)
    f.render(true, false, null)
    expect(f.transition().childElementCount).toBe(0)
  } finally {
    f.cleanup()
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: MeasuredResizeObserver })
  }
})

it('clears a previous measured optional height when resize observation becomes unavailable', () => {
  const f = fixture({ optional: true })
  try {
    f.render(true, false, createElement('div', { style: { height: 256 } }))
    expect(f.transition().style.height).toBe('256px')
    const callbacks = f.currentCallbacks()
    const staleLayer = f.transition().querySelector('[data-testid="measured-transition-runtime"]')!
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined })
    f.render(true, false, createElement('div', { 'data-testid': 'fallback-optional-content', style: { height: 335 } }))
    act(() => { for (const callback of callbacks) callback([{ target: staleLayer } as ResizeObserverEntry], {} as ResizeObserver) })
    expect(f.transition().style.height).toBe('')
    expect(f.transition().querySelector('[data-testid="fallback-optional-content"]')).not.toBeNull()
    expect(f.transition().querySelector('[data-testid="measured-transition-runtime"]')).toBeNull()
  } finally {
    f.cleanup()
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: MeasuredResizeObserver })
  }
})

it('reconciles a signed preceding-frame height change while its following map is visible', () => {
  const f = fixture({ optional: true, initialTop: 20400, anchorTop: 201.96875 })
  f.anchor.dataset.testid = 'actual-map-flow-frame'
  f.render(true, false, createElement('div', { style: { height: 480 } }))
  const before = f.anchor.getBoundingClientRect().top
  f.render(true, false, createElement('div', { style: { height: 335 } }))
  expect(f.anchor.getBoundingClientRect().top).toBe(before)
  expect(f.writes).toEqual([20880, 20735])
  f.cleanup()
})

it('keeps the optional server markup stable with and without browser resize observation', () => {
  const { renderToString } = require('react-dom/server.node') as typeof import('react-dom/server')
  const element = createElement(Transition, {
    isMobile: true, pending: false, placeholder: null, runtimeFrameReady: true,
    allowEmptyRuntime: true, testID: 'optional-server-boundary', children: null,
  })
  const withObserver = renderToString(element)
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined })
  try {
    expect(renderToString(element)).toBe(withObserver)
  } finally {
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: MeasuredResizeObserver })
  }
})

it.each([
  [false, false, true, false, false], [true, false, true, false, false],
  [false, true, true, false, false], [true, true, true, false, false],
  [false, false, false, false, false], [true, false, false, false, false],
  [true, false, true, true, false],
  [true, false, true, true, true],
] as const)('preserves the original inner Popular anchor through nested measured parents (outer=%s, natural=%s, settled=%s, responsive ancestor=%s, layout commit=%s)', (outer, natural, settled, responsiveAncestor, layoutCommit) => {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  const comments = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount, comments)
  host.append(owner)
  document.body.append(host)
  let top = 600
  let parentWidth = 390
  const writes: number[] = []
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
  const height = (id: string) => Math.max(Number.parseFloat(node(id)?.style.height || '0'), Number.parseFloat(node(id)?.style.minHeight || '0'))
  const flowHeight = () => height(outer ? 'nested-outer' : 'nested-sidebar')
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, value: 790 },
    clientWidth: { configurable: true, value: 390 },
    scrollHeight: { configurable: true, get: () => 4000 + flowHeight() },
    scrollTop: { configurable: true, get: () => natural ? 600 + height('nested-navigation') : top, set: value => { top = value; writes.push(top) } },
  })
  owner.getBoundingClientRect = () => rect(54, 790)
  // Popular is inside the absolute sidebar runtime; Comments follows the
  // sidebar's independent normal-flow height. Each reads actual DOM styles.
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    const shift = owner.scrollTop - 600
    switch (this.dataset.testid) {
      case 'nested-navigation-runtime': {
        const leaf = this.firstElementChild as HTMLElement
        return rect(0, Number.parseFloat(leaf.style.height) + Number.parseFloat(leaf.style.marginBottom || '0'))
      }
      case 'nested-sidebar-runtime': return rect(0, 822 + height('nested-navigation'), parentWidth)
      case 'nested-outer-runtime': return rect(0, height('nested-sidebar'), parentWidth)
      case 'nested-popular': return rect(505 + height('nested-navigation') - shift, 317)
      default: return originalRect.call(this)
    }
  }
  comments.getBoundingClientRect = () => rect(50 + flowHeight() - (owner.scrollTop - 600), 930)
  const root = createRoot(mount)
  const tree = (navigationHeight: number) => {
    const navigation = createElement(Transition, {
      isMobile: true, pending: false, placeholder: null, runtimeFrameReady: true,
      allowEmptyRuntime: true, testID: 'nested-navigation',
      children: createElement('div', { 'data-testid': 'nested-navigation-content', style: { height: navigationHeight, marginBottom: navigationHeight ? 32 : 0 } }),
    })
    const sidebar = createElement(Transition, {
      isMobile: true, pending: false, placeholder: null, runtimeFrameReady: settled, runtimeVisibilityReady: true,
      reserveHeight: 822, testID: 'nested-sidebar',
      children: createElement('div', null, navigation, createElement('div', { 'data-testid': 'nested-popular' })),
    })
    return outer ? createElement(Transition, {
      isMobile: true, pending: false, placeholder: null, runtimeFrameReady: settled, runtimeVisibilityReady: true,
      reserveHeight: 822, testID: 'nested-outer', children: sidebar,
    }) : sidebar
  }
  const resize = (id: string) => {
    const layer = node(`${id}-runtime`)
    for (const observer of MeasuredResizeObserver.instances.filter(candidate => candidate.targets.has(layer))) {
      observer.callback([{ target: layer } as ResizeObserverEntry], observer as unknown as ResizeObserver)
    }
  }
  try {
    act(() => root.render(tree(0)))
    writes.length = 0
    const before = node('nested-popular').getBoundingClientRect().top
    expect(before).toBe(505)
    expect(comments.getBoundingClientRect().top).toBe(872)
    act(() => {
      if (responsiveAncestor) parentWidth = 320
      if (layoutCommit) root.render(tree(125))
      else {
        node('nested-navigation-content').style.height = '125px'
        node('nested-navigation-content').style.marginBottom = '32px'
        resize('nested-navigation')
      }
    })
    // Ancestor flow must already be current before another ResizeObserver
    // delivery; otherwise Comments enters view and is compensated a second time.
    const immediateSidebarHeight = height('nested-sidebar')
    const immediateOuterHeight = outer ? height('nested-outer') : 979
    act(() => { resize('nested-sidebar'); if (outer) resize('nested-outer') })
    expect(node('nested-popular').getBoundingClientRect().top).toBe(before + (responsiveAncestor ? 157 : 0))
    expect(writes).toEqual(natural || responsiveAncestor ? [] : [757])
    expect(immediateSidebarHeight).toBe(979)
    expect(immediateOuterHeight).toBe(979)
    act(() => {
      node('nested-navigation-content').style.height = '0px'
      node('nested-navigation-content').style.marginBottom = '0px'
      resize('nested-navigation')
    })
    expect(height('nested-sidebar')).toBe(822)
    if (outer) expect(height('nested-outer')).toBe(822)
    act(() => { resize('nested-sidebar'); if (outer) resize('nested-outer') })
    expect(node('nested-popular').getBoundingClientRect().top).toBe(before + (responsiveAncestor ? 157 : 0))
    expect(writes).toEqual(natural ? [] : responsiveAncestor ? [443] : [757, 600])
  } finally {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
  }
})


it.each([
  [false, 'observer', false, false, undefined], [true, 'observer', false, false, undefined],
  [false, 'layout-commit', false, false, undefined], [true, 'layout-commit', false, false, undefined],
  [false, 'observer', true, false, undefined], [true, 'observer', true, false, undefined],
  [false, 'layout-commit', true, false, undefined], [true, 'layout-commit', true, false, undefined],
  [false, 'observer', true, true, undefined], [true, 'layout-commit', true, true, undefined],
  [false, 'observer', true, false, 'width'],
  [false, 'layout-commit', true, false, 'height'],
  [false, 'layout-commit', true, false, 'reserve'],
] as const)('preserves both frames for nested geometry and visible following Comments for own payload/release (natural=%s, delivery=%s, hidden Comments runtime=%s, Popular first=%s, reflow=%s)', (natural, delivery, hiddenComments, popularFirst, reflow) => {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount)
  host.append(owner)
  document.body.append(host)
  const initialTop = 22382
  let top = initialTop
  let adjustment = 0
  let popularGrowth = 0
  let settledSidebar = false
  let visitKey = 1
  let frameWidth = 390
  let ownerHeight = 790
  let currentReserve: number | '100vh' = reflow === 'height' ? '100vh' : 844
  const writes: number[] = []
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="slack-${id}"]`)!
  const height = (id: string) => Number.parseFloat(node(id)?.style.height || '0')
  const sidebarFlow = () => {
    const minHeight = node('sidebar')?.style.minHeight || '0'
    const reserve = Number.parseFloat(minHeight) * (minHeight.endsWith('vh') ? window.innerHeight / 100 : 1)
    return Math.max(reserve, height('sidebar'))
  }
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, get: () => ownerHeight },
    clientWidth: { configurable: true, get: () => frameWidth },
    scrollHeight: { configurable: true, get: () => 30000 + height('outer') },
    scrollTop: {
      configurable: true,
      get: () => natural ? initialTop + sidebarFlow() - 844 + adjustment : top,
      set: value => { top = value; adjustment = value - initialTop - sidebarFlow() + 844; writes.push(value) },
    },
  })
  owner.getBoundingClientRect = () => rect(54, ownerHeight, frameWidth)
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    const shift = owner.scrollTop - initialTop
    switch (this.dataset.testid) {
      case 'slack-navigation-runtime': {
        const leaf = this.firstElementChild as HTMLElement
        return rect(0, Number.parseFloat(leaf.style.height) + Number.parseFloat(leaf.style.marginBottom || '0'), frameWidth)
      }
      case 'slack-sidebar': return rect((hiddenComments ? -238.03125 : -103.03125) - shift, sidebarFlow())
      case 'slack-sidebar-runtime': return rect(0, 822 + height('navigation') + popularGrowth, frameWidth)
      case 'slack-sidebar-content': return rect((hiddenComments ? -238.03125 : -103.03125) - shift, 822 + height('navigation') + popularGrowth)
      case 'slack-outer-runtime': return rect(0, sidebarFlow() + (hiddenComments ? 844 : 930), frameWidth)
      case 'slack-popular': return rect((hiddenComments ? 187.96875 : 322.96875) + height('navigation') - shift, 364 + popularGrowth)
      case 'slack-comments': return rect((hiddenComments ? 605.96875 : 740.96875) + sidebarFlow() - 844 - shift, hiddenComments ? 844 : 930)
      case 'slack-comments-transition-runtime': return rect(0, 226)
      default: return originalRect.call(this)
    }
  }
  const root = createRoot(mount)
  const resize = (id: string) => {
    const layer = node(`${id}-runtime`)
    for (const observer of MeasuredResizeObserver.instances.filter(candidate => candidate.targets.has(layer))) {
      observer.callback([{ target: layer } as ResizeObserverEntry], observer as unknown as ResizeObserver)
    }
  }
  const tree = (navigationHeight: number) => createElement(Transition, {
    isMobile: true, pending: false, placeholder: null, runtimeFrameReady: true,
    testID: 'slack-outer', children: createElement('div', null,
      createElement(Transition, {
        key: visitKey, isMobile: true, pending: false, placeholder: null, runtimeFrameReady: settledSidebar, runtimeVisibilityReady: true,
        reserveHeight: currentReserve, testID: 'slack-sidebar', children: createElement('div', { 'data-testid': 'slack-sidebar-content' },
          createElement(Transition, {
            isMobile: true, pending: false, placeholder: null, runtimeFrameReady: true,
            allowEmptyRuntime: true, testID: 'slack-navigation',
            children: createElement('div', { 'data-testid': 'slack-navigation-content', style: { height: navigationHeight, marginBottom: navigationHeight ? 32 : 0 } }),
          }),
          createElement('div', { 'data-testid': 'slack-popular' }),
        ),
      }),
      createElement('div', { 'data-testid': 'slack-comments', style: hiddenComments ? undefined : { height: 930 } },
        hiddenComments ? createElement(Transition, {
          isMobile: true, pending: false, runtimeFrameReady: false, reserveHeight: 844,
          placeholder: createElement('div', { style: { height: 226 } }), testID: 'slack-comments-transition',
          children: createElement('div', { style: { height: 226 } }),
        }) : null,
      ),
    ),
  })
  try {
    act(() => root.render(tree(0)))
    owner.scrollTop = initialTop
    writes.length = 0
    const readingAnchor = node('popular')
    const beforeComments = node('comments').getBoundingClientRect().top
    let before = readingAnchor.getBoundingClientRect().top
    expect(before).toBe(hiddenComments ? 187.96875 : 322.96875)
    if (hiddenComments) {
      expect(node('comments-transition').dataset.deferredTransitionState).toBe('measuring-runtime')
      expect(getComputedStyle(node('comments-transition-runtime')).opacity).toBe('0')
    }
    expect(height('sidebar')).toBe(822)
    expect(sidebarFlow()).toBe(844)
    if (popularFirst) {
      popularGrowth = 2494
      act(() => { resize('sidebar'); resize('outer') })
      // Own payload growth preserves the already-visible following Comments.
      // The Popular top legitimately scrolls by its added payload height.
      expect(node('comments').getBoundingClientRect().top).toBe(beforeComments)
      expect(readingAnchor.getBoundingClientRect().top).toBe(before - popularGrowth)
      expect(height('sidebar')).toBe(3338)
      expect(owner.scrollTop).toBe(initialTop + popularGrowth)
      expect(writes).toEqual(natural ? [] : [initialTop + popularGrowth])
      writes.length = 0
      before = readingAnchor.getBoundingClientRect().top
    }
    act(() => {
      if (delivery === 'layout-commit') root.render(tree(125))
      else {
        node('navigation-content').style.height = '125px'
        node('navigation-content').style.marginBottom = '32px'
        resize('navigation')
      }
      resize('sidebar')
      resize('outer')
    })
    expect(height('navigation')).toBe(157)
    expect(height('sidebar')).toBe(1001 + popularGrowth)
    expect(height('outer')).toBe((hiddenComments ? 1845 : 1931) + popularGrowth)
    // Preserve the actual22 reserve slack: flow844→1001 grows157 just like
    // the leaf, so both the inner reading frame and following Comments agree.
    expect(readingAnchor.getBoundingClientRect().top).toBe(before)
    expect(node('comments').getBoundingClientRect().top).toBe(beforeComments)
    expect(owner.scrollTop).toBe(initialTop + 157 + popularGrowth)
    expect(writes).toEqual(natural ? [] : [initialTop + 157 + popularGrowth])
    if (hiddenComments && !natural && !popularFirst) {
      // The Comments wrapper is drawn even while its absolute runtime is
      // measuring. Preserve its original paint position during own payload growth.
      popularGrowth = 2494
      act(() => { resize('sidebar'); resize('outer') })
      expect(height('sidebar')).toBe(3495)
      expect(readingAnchor.getBoundingClientRect().top).toBe(before - popularGrowth)
      expect(node('comments').getBoundingClientRect().top).toBe(beforeComments)
      expect(owner.scrollTop).toBe(initialTop + 157 + popularGrowth)
      expect(writes).toEqual([initialTop + 157, initialTop + 157 + popularGrowth])
      before = readingAnchor.getBoundingClientRect().top
    }
    // Duplicate observations/React children commits cannot collect the same
    // slack twice. Shrink and a second growth preserve both existing frames.
    const stableWrites = writes.slice()
    act(() => { resize('sidebar'); resize('outer'); root.render(tree(125)) })
    expect(height('sidebar')).toBe(1001 + popularGrowth)
    expect(writes).toEqual(stableWrites)
    act(() => root.render(tree(0)))
    expect(height('sidebar')).toBe(844 + popularGrowth)
    expect(readingAnchor.getBoundingClientRect().top).toBe(before)
    expect(node('comments').getBoundingClientRect().top).toBe(beforeComments)
    act(() => root.render(tree(125)))
    expect(height('sidebar')).toBe(1001 + popularGrowth)
    expect(readingAnchor.getBoundingClientRect().top).toBe(before)
    expect(node('comments').getBoundingClientRect().top).toBe(beforeComments)
    const beforeReleaseWrites = writes.slice()
    settledSidebar = true
    act(() => root.render(tree(125)))
    // Release only the actual22 blank reserve under the same visible-following
    // ownership. Inner content moves22 while Comments remains at its original top.
    expect(node('sidebar').style.minHeight).toBe('')
    expect(height('sidebar')).toBe(979 + popularGrowth)
    expect(readingAnchor.getBoundingClientRect().top).toBe(before + 22)
    expect(owner.scrollTop).toBe(initialTop + 135 + popularGrowth)
    expect(node('comments').getBoundingClientRect().top).toBe(beforeComments)
    expect(writes).toEqual(natural ? beforeReleaseWrites : [...beforeReleaseWrites, initialTop + 135 + popularGrowth])
    const releasedWrites = writes.slice()
    act(() => { resize('sidebar'); resize('outer') })
    expect(writes).toEqual(releasedWrites)
    // A different DOM visit starts with its current822/844 geometry, without
    // carrying padding or disposed observers from the previous settled visit.
    settledSidebar = false
    visitKey++
    popularGrowth = 0
    act(() => root.render(tree(0)))
    expect(height('sidebar')).toBe(822)
    expect(sidebarFlow()).toBe(844)
    // The new visit no longer contains the previous2494 payload. Establish its
    // reading position before testing anchoring in that fresh coordinate frame.
    owner.scrollTop = initialTop
    act(() => root.render(tree(125)))
    expect(height('sidebar')).toBe(1001)
    if (reflow) {
      const beforeReflowWrites = writes.slice()
      if (reflow === 'width') {
        frameWidth = 320
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: frameWidth })
      } else if (reflow === 'height') {
        ownerHeight = 846
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
      } else currentReserve = 900
      act(() => { root.render(tree(125)); resize('sidebar'); resize('outer') })
      expect(height('sidebar')).toBe(979)
      expect(writes).toEqual(beforeReflowWrites)
      // The next same-frame content mutation owns a fresh coordinate frame;
      // stale22 padding must neither return nor steal its genuine anchor.
      const sameWidthPopular = node('popular').getBoundingClientRect().top
      const sameWidthComments = node('comments').getBoundingClientRect().top
      act(() => root.render(tree(200)))
      expect(height('sidebar')).toBe(1054)
      expect(node('popular').getBoundingClientRect().top).toBe(sameWidthPopular)
      expect(node('comments').getBoundingClientRect().top).toBe(sameWidthComments)
      expect(node('sidebar').dataset.reserveReleaseState).not.toBe('clamped')
    }
  } finally {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 })
  }
})


it.each([false, true])('responsive reflow does not turn settled geometry into a new deferred anchor transaction (optional=%s)', optional => {
  const f = fixture({ initialTop: 10, optional, anchorTop: optional ? -700 : undefined })
  try {
    f.render(true, false, createElement('div', { style: { height: 873 } }))
    f.owner.scrollTop = 10
    f.writes.length = 0
    const releaseState = f.transition().dataset.reserveReleaseState
    f.resizeRuntime(702, 320)
    expect(f.transition().style.height).toBe('702px')
    expect(f.owner.scrollTop).toBe(10)
    expect(f.writes).toEqual([])
    expect(f.transition().dataset.reserveReleaseState).toBe(releaseState)
  } finally { f.cleanup() }
})


it('records a width-only reflow before preserving the next same-width content update', () => {
  const f = fixture({ initialTop: 600 })
  try {
    f.render(true, false, createElement('div', { style: { height: 873 } }))
    f.writes.length = 0
    f.resizeRuntime(873, 320)
    expect(f.writes).toEqual([])
    const before = f.anchor.getBoundingClientRect().top
    f.resizeRuntime(1000, 320)
    expect(f.anchor.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([756])
    expect(f.transition().dataset.reserveReleaseState).toBe('anchored')
  } finally { f.cleanup() }
})

it('allows genuine bottom clamping during settled responsive shrink without a synthetic owner write', () => {
  const f = fixture({ initialTop: 26848 })
  try {
    f.render(true, false, createElement('div', { style: { height: 873 } }))
    f.owner.scrollTop = f.owner.scrollHeight - f.owner.clientHeight
    f.writes.length = 0
    const state = f.transition().dataset.reserveReleaseState
    f.resizeRuntime(702, 320)
    expect(f.owner.scrollTop).toBe(f.owner.scrollHeight - f.owner.clientHeight)
    expect(f.writes).toEqual([])
    expect(f.transition().dataset.reserveReleaseState).toBe(state)
  } finally { f.cleanup() }
})

// Production Sidebar has ONE aggregate child containing Near, Navigation and
// Popular. A payload can make that previously offscreen child intersect the
// viewport; its post-insertion bounds cannot replace the visible Comments frame.
type AggregateFirstPublication = { placeholderHeight: number; readingOffset?: number; scrollBeforePublication?: boolean }

function aggregateSidebarFixture(rawHeight: number, commentsTop: number, natural: boolean, delivery: 'observer' | 'layout-commit', visibleFollowing = true, firstPublication?: AggregateFirstPublication) {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount)
  host.append(owner)
  document.body.append(host)
  const initialTop = firstPublication?.readingOffset ?? 23035
  const baselineHeight = firstPublication?.placeholderHeight ?? 844
  let runtimeVisible = !firstPublication
  let top = firstPublication ? 0 : initialTop
  let adjustment = firstPublication ? -initialTop : 0
  let payload = 0
  let near = 0
  let settled = false
  const writes: number[] = []
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="aggregate-${id}"]`)!
  const height = (id: string) => Number.parseFloat(node(id)?.style.height || '0')
  const flow = () => Math.max(Number.parseFloat(node('sidebar')?.style.minHeight || '0'), height('sidebar'), height('sidebar-placeholder-content'))
  const intrinsic = () => rawHeight + payload + near + height('navigation')
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, value: 790 },
    clientWidth: { configurable: true, value: 390 },
    scrollHeight: { configurable: true, get: () => 30000 + height('outer') },
    scrollTop: {
      configurable: true,
      get: () => natural ? Math.max(0, initialTop + flow() - baselineHeight + adjustment) : top,
      set: value => { top = value; adjustment = value - initialTop - flow() + baselineHeight; writes.push(value) },
    },
  })
  owner.getBoundingClientRect = () => rect(54, 790)
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    const shift = owner.scrollTop - initialTop
    const sidebarTop = commentsTop - baselineHeight - shift
    switch (this.dataset.testid) {
      case 'aggregate-sidebar': return rect(sidebarTop, flow())
      case 'aggregate-sidebar-runtime': return rect(sidebarTop, intrinsic())
      case 'aggregate-sidebar-runtime-frame': return rect(sidebarTop, intrinsic())
      case 'aggregate-popular': return rect(sidebarTop + rawHeight - 396 + near + height('navigation'), 364 + payload)
      case 'aggregate-navigation-runtime': return rect(0, Number.parseFloat((this.firstElementChild as HTMLElement).style.height || '0'))
      case 'aggregate-comments': return rect(commentsTop + flow() - baselineHeight - shift, 844)
      case 'aggregate-comments-transition-runtime': return rect(0, 226)
      case 'aggregate-outer-runtime': return rect(sidebarTop, flow() + 844)
      default: return originalRect.call(this)
    }
  }
  const root = createRoot(mount)
  const tree = (navigation = 0) => createElement(Transition, {
    isMobile: true, pending: false, placeholder: null, runtimeFrameReady: true, testID: 'aggregate-outer',
    children: createElement('div', null,
      createElement(Transition, {
        isMobile: true, pending: false,
        placeholder: firstPublication ? createElement('div', { 'data-testid': 'aggregate-sidebar-placeholder-content', style: { height: firstPublication.placeholderHeight } }) : null,
        runtimeFrameReady: settled, runtimeVisibilityReady: runtimeVisible,
        reserveHeight: 844, testID: 'aggregate-sidebar',
        children: createElement('div', { 'data-testid': 'aggregate-sidebar-runtime-frame' },
          createElement('div', { 'data-testid': 'aggregate-near' }),
          createElement(Transition, {
            isMobile: true, pending: false, placeholder: null, runtimeFrameReady: true, allowEmptyRuntime: true,
            testID: 'aggregate-navigation', children: createElement('div', { style: { height: navigation } }),
          }),
          createElement('div', { 'data-testid': 'aggregate-popular' }),
        ),
      }),
      createElement('div', { 'data-testid': 'aggregate-comments', style: visibleFollowing ? undefined : { opacity: 0 } },
        createElement(Transition, {
          isMobile: true, pending: false, runtimeFrameReady: false, reserveHeight: 844,
          testID: 'aggregate-comments-transition', placeholder: null, children: createElement('div', { style: { height: 226 } }),
        }),
      ),
    ),
  })
  const resize = (id: string) => {
    const layer = node(`${id}-runtime`)
    for (const observer of MeasuredResizeObserver.instances.filter(candidate => candidate.targets.has(layer))) {
      observer.callback([{ target: layer } as ResizeObserverEntry], observer as unknown as ResizeObserver)
    }
  }
  const update = () => act(() => {
    if (delivery === 'layout-commit') root.render(tree(height('navigation')))
    else { resize('sidebar'); resize('outer') }
  })
  act(() => root.render(tree()))
  owner.scrollTop = firstPublication?.scrollBeforePublication === false ? 0 : initialTop
  writes.length = 0
  return {
    node, height, flow, owner, writes, initialTop,
    publish: () => { runtimeVisible = true; act(() => root.render(tree(height('navigation')))) },
    payload: (value: number) => { payload = value; update() },
    near: (value: number) => { near = value; update() },
    navigation: (value: number) => act(() => root.render(tree(value))),
    release: () => { settled = true; act(() => root.render(tree(height('navigation')))) },
    repeat: update,
    cleanup: () => { act(() => root.unmount()); host.remove(); HTMLElement.prototype.getBoundingClientRect = originalRect },
  }
}

it.each([
  [613, 87.96875, 2494, false, 'observer'], [613, 87.96875, 2494, true, 'observer'],
  [613, 87.96875, 2494, false, 'layout-commit'], [613, 87.96875, 2494, true, 'layout-commit'],
  [822, 740.96875, 2630, false, 'observer'], [822, 740.96875, 2630, true, 'observer'],
  [822, 740.96875, 2630, false, 'layout-commit'], [822, 740.96875, 2630, true, 'layout-commit'],
] as const)('keeps visible Comments across real aggregate payload/release (raw=%s, y=%s, payload=%s, natural=%s, delivery=%s)', (raw, y, payload, natural, delivery) => {
  const f = aggregateSidebarFixture(raw, y, natural, delivery)
  try {
    const before = f.node('comments').getBoundingClientRect().top
    expect(f.flow()).toBe(844)
    expect(f.height('sidebar')).toBe(raw)
    if (raw === 613) expect(f.node('sidebar-runtime-frame').getBoundingClientRect().bottom).toBeLessThan(54)
    f.payload(payload)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    expect(f.owner.scrollTop).toBe(f.initialTop + payload)
    expect(f.writes).toEqual(natural ? [] : [f.initialTop + payload])
    expect(f.flow()).toBe(844 + payload)
    f.repeat()
    expect(f.writes).toEqual(natural ? [] : [f.initialTop + payload])
    f.payload(payload - 100)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    f.payload(payload)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    f.release()
    expect(f.flow()).toBe(raw + payload)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    expect(f.owner.scrollTop).toBe(f.initialTop + payload - (844 - raw))
    f.near(209)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    f.navigation(157)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
  } finally { f.cleanup() }
})

it.each([
  [613, 87.96875, false], [613, 87.96875, true],
  [822, 740.96875, false], [822, 740.96875, true],
] as const)('keeps the visible following frame when releasing conserved reserve (raw=%s, y=%s, natural=%s)', (raw, y, natural) => {
  const f = aggregateSidebarFixture(raw, y, natural, 'observer')
  try {
    const before = f.node('comments').getBoundingClientRect().top
    f.navigation(157)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    f.writes.length = 0
    f.release()
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    expect(f.owner.scrollTop).toBe(f.initialTop + 157 - (844 - raw))
    expect(f.writes).toEqual(natural ? [] : [f.initialTop + 157 - (844 - raw)])
  } finally { f.cleanup() }
})

it.each([false, true])('uses a drawn runtime only as the release fallback without a visible following frame (natural=%s)', natural => {
  const f = aggregateSidebarFixture(822, 740.96875, natural, 'observer', false)
  try {
    f.navigation(157)
    const before = f.node('sidebar-runtime-frame').getBoundingClientRect().top
    f.release()
    expect(f.node('sidebar-runtime-frame').getBoundingClientRect().top).toBe(before)
    expect(f.flow()).toBe(979)
  } finally { f.cleanup() }
})

// The reader can reach the already-painted Comments placeholder before the
// sidebar's first visible measurement. Preserve that existing reading frame,
// not a sibling newly constructed in the sidebar's runtime payload.
it.each([
  [32, 170.3125, false], [32, 170.3125, true],
  [32, 770.3125, false], [32, 770.3125, true],
  [157, 170.3125, false], [157, 170.3125, true],
  [157, 770.3125, false], [157, 770.3125, true],
] as const)('preserves already-visible Comments through first sidebar publication (growth=%s, y=%s, natural=%s)', (growth, y, natural) => {
  const f = aggregateSidebarFixture(949 + growth, y, natural, 'observer', true, { placeholderHeight: 949 })
  try {
    const comments = f.node('comments')
    const before = comments.getBoundingClientRect().top
    const beforeOuter = f.height('outer')
    expect(before).toBe(y)
    expect(f.owner.scrollTop).toBe(f.initialTop)
    expect(f.node('outer').dataset.deferredTransitionState).toBe('runtime')
    expect(f.node('sidebar').dataset.deferredTransitionState).toBe('measuring-runtime')
    expect(f.node('sidebar').style.height).toBe('')
    expect(f.node('sidebar-placeholder-content')).not.toBeNull()
    expect(f.flow()).toBe(949)
    expect(beforeOuter).toBe(949 + 844)
    expect(getComputedStyle(f.node('comments-transition-runtime')).opacity).toBe('0')
    expect(getComputedStyle(comments).opacity).not.toBe('0')

    f.publish()
    expect(f.node('comments')).toBe(comments)
    expect(comments.getBoundingClientRect().top).toBe(before)
    expect(f.node('sidebar-placeholder-content')).toBeNull()
    expect(f.node('sidebar').dataset.deferredTransitionState).toBe('shown-pending')
    expect(f.flow()).toBe(949 + growth)
    expect(f.height('outer')).toBe(beforeOuter + growth)
    expect(f.owner.scrollTop).toBe(f.initialTop + growth)
    expect(f.writes).toEqual(natural ? [] : [f.initialTop + growth])

    // Repeated observer delivery and a real React children commit must not
    // compensate the same publication twice; later growth has its own delta.
    f.repeat()
    f.publish()
    expect(comments.getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual(natural ? [] : [f.initialTop + growth])
    f.navigation(157)
    expect(comments.getBoundingClientRect().top).toBe(before)
    expect(f.flow()).toBe(949 + growth + 157)
    expect(f.height('outer')).toBe(beforeOuter + growth + 157)
    expect(f.owner.scrollTop).toBe(f.initialTop + growth + 157)
    expect(f.writes).toEqual(natural ? [] : [f.initialTop + growth, f.initialTop + growth + 157])
    f.repeat()
    expect(f.writes).toEqual(natural ? [] : [f.initialTop + growth, f.initialTop + growth + 157])
  } finally { f.cleanup() }
})

it.each([
  [32, 0], [157, 0],
  [32, 23035], [157, 23035],
] as const)('does not scroll first sidebar publication without an existing visible reading frame (growth=%s, scrollTop=%s)', (growth, readingOffset) => {
  // At a fresh page start the949px sidebar begins at the owner top54 and
  // Comments follows at1003. At a reading offset the same below-viewport
  // geometry must likewise not manufacture a visible anchor.
  const f = aggregateSidebarFixture(949 + growth, 1003, false, 'observer', true, { placeholderHeight: 949, readingOffset })
  try {
    const before = f.node('comments').getBoundingClientRect().top
    expect(f.node('sidebar').getBoundingClientRect().top).toBe(54)
    expect(before).toBeGreaterThanOrEqual(844)
    expect(f.owner.scrollTop).toBe(readingOffset)
    f.publish()
    expect(f.flow()).toBe(949 + growth)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before + growth)
    expect(f.owner.scrollTop).toBe(readingOffset)
    expect(f.writes).toEqual([])
    f.repeat()
    f.publish()
    expect(f.owner.scrollTop).toBe(readingOffset)
    expect(f.writes).toEqual([])
  } finally { f.cleanup() }
})

it.each([32, 157])('preserves later growth after the same aggregate first publishes before the reader arrives (first growth=%s)', growth => {
  const f = aggregateSidebarFixture(949 + growth, 170.3125, false, 'observer', true, { placeholderHeight: 949, scrollBeforePublication: false })
  try {
    expect(f.owner.scrollTop).toBe(0)
    expect(f.node('comments').getBoundingClientRect().top).toBeGreaterThan(844)
    f.publish()
    expect(f.flow()).toBe(949 + growth)
    expect(f.height('outer')).toBe(949 + growth + 844)
    expect(f.owner.scrollTop).toBe(0)
    expect(f.writes).toEqual([])
    f.owner.scrollTop = f.initialTop + growth
    f.writes.length = 0
    const before = f.node('comments').getBoundingClientRect().top
    expect(before).toBe(170.3125)
    f.navigation(157)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    expect(f.owner.scrollTop).toBe(f.initialTop + growth + 157)
    expect(f.writes).toEqual([f.initialTop + growth + 157])
    f.repeat()
    f.publish()
    expect(f.node('comments').getBoundingClientRect().top).toBe(before)
    expect(f.writes).toEqual([f.initialTop + growth + 157])
  } finally { f.cleanup() }
})

// #3396 in the production topology: the leaf with «Похожие»/arrows sits after
// «Популярные» inside the sidebar aggregate, whose own start is far above the
// viewport. The change enters the flow at the leaf, so its position decides.
it.each(['observer', 'layout-commit'] as const)('lets Comments take late leaf growth that starts below the reading line (delivery=%s)', delivery => {
  const f = aggregateSidebarFixture(822, 740.96875, false, delivery)
  try {
    f.node('navigation').getBoundingClientRect = () => rect(500, f.height('navigation'))
    const before = f.node('comments').getBoundingClientRect().top
    f.navigation(758)
    expect(f.height('navigation')).toBe(758)
    expect(f.writes).toEqual([])
    expect(f.owner.scrollTop).toBe(f.initialTop)
    expect(f.node('comments').getBoundingClientRect().top).toBe(before + 758)
    f.repeat()
    expect(f.writes).toEqual([])
  } finally { f.cleanup() }
})

// A real natural-flow leaf (not another measured transition) changes the inner
// runtime immediately. The old path leaves the outer flow stale until its RO.
it('publishes a delayed natural desktop peer leaf through its outer registry before the next observer', () => {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount)
  host.append(owner)
  document.body.append(host)
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
  const height = (id: string) => Number.parseFloat(node(id)?.style.height || '0')
  const base = 5119
  const growth = 155
  const initialTop = 4700
  let scrollTop = initialTop
  const writes: number[] = []
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, value: 790 },
    clientWidth: { configurable: true, value: 966 },
    scrollHeight: { configurable: true, get: () => 1800 + height('natural-peer-outer') },
    scrollTop: { configurable: true, get: () => scrollTop, set: v => { scrollTop = v; writes.push(v) } },
  })
  owner.getBoundingClientRect = () => rect(54, 790, 966)
  const originalTimeline = Object.getOwnPropertyDescriptor(document, 'timeline')
  Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: 50 } })
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    switch (this.dataset.testid) {
      case 'natural-peer-outer-runtime': return rect(54 - scrollTop, base + height('natural-peer-content'), 966)
      case 'natural-peer-outer': return rect(54 - scrollTop, height('natural-peer-outer'), 966)
      case 'natural-peer-leaf': return rect(-4500 - (scrollTop - initialTop), height('natural-peer-content'), 966)
      case 'natural-peer-footer': return rect(200 + height('natural-peer-content') - (scrollTop - initialTop), 493, 966)
      default: return originalRect.call(this)
    }
  }
  const root = createRoot(mount)
  try {
    act(() => root.render(createElement(Transition, {
      isMobile: false, pending: false, placeholder: null, runtimeFrameReady: true,
      testID: 'natural-peer-outer',
      children: createElement('div', null,
        createElement('div', { 'data-testid': 'natural-peer-leaf' }, createElement('div', { 'data-testid': 'natural-peer-content', style: { height: 0 } })),
        createElement('div', { 'data-testid': 'natural-peer-footer' }),
      ),
    })))
    expect(height('natural-peer-outer')).toBe(base)
    const before = node('natural-peer-footer').getBoundingClientRect().top
    const leaf = node('natural-peer-leaf')
    const content = node('natural-peer-content')
    // Negative control: the reverted original path is natural mutation with
    // no leaf transaction. Outer remains stale even though runtime grew.
    content.style.height = `${growth}px`
    expect(node('natural-peer-outer-runtime').getBoundingClientRect().height).toBe(base + growth)
    expect(height('natural-peer-outer')).toBe(base)
    expect(node('natural-peer-footer').getBoundingClientRect().top).toBe(before + growth)
    content.style.height = '0px'
    writes.length = 0
    const commit = jest.fn(() => { content.style.height = `${growth}px` })
    owner.dispatchEvent(new Event('scroll'))
    act(() => expect(publishNaturalDeferredGrowth(leaf, performance.now() - 1, commit)).toBe(false))
    expect(commit).not.toHaveBeenCalled()
    expect(height('natural-peer-content')).toBe(0)
    act(() => expect(publishNaturalDeferredGrowth(leaf, performance.now() + 100, commit)).toBe(true))
    expect(commit).toHaveBeenCalledTimes(1)
    expect(height('natural-peer-content')).toBe(growth)
    expect(height('natural-peer-outer')).toBe(base + growth)
    expect(node('natural-peer-footer').getBoundingClientRect().top).toBe(before)
    expect(writes).toEqual([initialTop + growth])
    // Deliberately late outer RO must not publish or correct again.
    const runtime = node('natural-peer-outer-runtime')
    act(() => {
      for (const observer of MeasuredResizeObserver.instances.filter(o => o.targets.has(runtime))) {
        observer.callback([{ target: runtime } as ResizeObserverEntry], observer as unknown as ResizeObserver)
      }
    })
    expect(height('natural-peer-outer')).toBe(base + growth)
    expect(writes).toEqual([initialTop + growth])
  } finally {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    if (originalTimeline) Object.defineProperty(document, 'timeline', originalTimeline)
    else Reflect.deleteProperty(document, 'timeline')
  }
})

// Real desktop failure: 113 px of prior outer held slack was consumed by a
// 155 px natural peer growth. The inner follower moved 155 while the owner's
// maximum increased only 42. Preserve the existing gap, not an estimate.
it('conserves a measured held tail through natural peer growth at the scroll end, then releases it away from view', () => {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  const following = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount, following)
  host.append(owner)
  document.body.append(host)
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
  const height = (id: string) => Number.parseFloat(node(id)?.style.height || '0')
  const base = 5371
  const growth = 155
  const gap = 113
  const ownerHeight = 770
  const restHeight = 32461
  const initialTop = base + restHeight - ownerHeight
  let scrollTop = initialTop
  let runtimeShrink = 0
  const writes: number[] = []
  const maxScroll = () => restHeight + height('held-peer-outer') - ownerHeight
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, value: ownerHeight },
    clientWidth: { configurable: true, value: 966 },
    scrollHeight: { configurable: true, get: () => restHeight + height('held-peer-outer') },
    scrollTop: { configurable: true, get: () => scrollTop, set: v => { scrollTop = Math.max(0, Math.min(maxScroll(), v)); writes.push(scrollTop) } },
  })
  owner.getBoundingClientRect = () => rect(54, ownerHeight, 966)
  following.getBoundingClientRect = () => rect(740 + height('held-peer-outer') - base - (scrollTop - initialTop), 40, 966)
  const originalTimeline = Object.getOwnPropertyDescriptor(document, 'timeline')
  Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() - 1 } })
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  const originalRaf = window.requestAnimationFrame
  const originalCancel = window.cancelAnimationFrame
  const frames = new Map<number, FrameRequestCallback>()
  let frameId = 0
  window.requestAnimationFrame = callback => { const id = ++frameId; frames.set(id, callback); return id }
  window.cancelAnimationFrame = id => { frames.delete(id) }
  const step = () => {
    const callbacks = [...frames.values()]
    frames.clear()
    act(() => { for (const callback of callbacks) callback(performance.now() + 100) })
  }
  HTMLElement.prototype.getBoundingClientRect = function () {
    const top = -4685 - (scrollTop - initialTop)
    switch (this.dataset.testid) {
      case 'held-peer-outer-runtime': return rect(top, base - runtimeShrink + height('held-peer-content'), 966)
      case 'held-peer-outer': return rect(top, height('held-peer-outer'), 966)
      case 'held-peer-leaf': return rect(top, height('held-peer-content'), 966)
      case 'held-peer-footer': return rect(200 + height('held-peer-content') - (scrollTop - initialTop), 493, 966)
      default: return originalRect.call(this)
    }
  }
  const root = createRoot(mount)
  const resizeOuter = () => {
    const runtime = node('held-peer-outer-runtime')
    act(() => {
      for (const observer of MeasuredResizeObserver.instances.filter(o => o.targets.has(runtime))) {
        observer.callback([{ target: runtime } as ResizeObserverEntry], observer as unknown as ResizeObserver)
      }
    })
  }
  try {
    act(() => root.render(createElement(Transition, {
      isMobile: false, pending: false, placeholder: null, runtimeFrameReady: true,
      testID: 'held-peer-outer',
      children: createElement('div', null,
        createElement('div', { 'data-testid': 'held-peer-leaf' }, createElement('div', { 'data-testid': 'held-peer-content', style: { height: 0 } })),
        createElement('div', { 'data-testid': 'held-peer-footer' }),
      ),
    })))
    expect(height('held-peer-outer')).toBe(base)
    expect(owner.scrollTop).toBe(maxScroll())
    const before = node('held-peer-footer').getBoundingClientRect().top
    // Establish the real held gap through the production RO shrink path in
    // a scrolled frame. No private ref or fabricated spacer is injected.
    runtimeShrink = gap
    owner.dispatchEvent(new Event('scroll'))
    resizeOuter()
    expect(node('held-peer-outer-runtime').getBoundingClientRect().height).toBe(base - gap)
    expect(height('held-peer-outer')).toBe(base)
    expect(maxScroll()).toBe(initialTop)
    expect(writes).toEqual([])

    const leaf = node('held-peer-leaf')
    const content = node('held-peer-content')
    const commit = jest.fn(() => { content.style.height = `${growth}px` })
    act(() => expect(publishNaturalDeferredGrowth(leaf, performance.now() + 100, commit)).toBe(true))
    expect(commit).toHaveBeenCalledTimes(1)
    expect(height('held-peer-content')).toBe(growth)
    expect(node('held-peer-outer-runtime').getBoundingClientRect().height).toBe(base - gap + growth)
    // Old 531 path absorbed 113 and published only +42. Current owner must
    // receive exactly the real +155 while keeping only the existing 113 gap.
    expect(height('held-peer-outer')).toBe(base + growth)
    expect(maxScroll()).toBe(initialTop + growth)
    expect(owner.scrollTop).toBe(maxScroll())
    expect(node('held-peer-footer').getBoundingClientRect().top).toBe(before)
    expect(writes).toEqual([initialTop + growth])
    resizeOuter()
    for (let i = 0; i < 4; i++) step()
    // A visible tail at the scroll end cannot be removed by clamping the
    // reader's visible content, even after the publication frame is quiet.
    expect(height('held-peer-outer')).toBe(base + growth)
    expect(node('held-peer-footer').getBoundingClientRect().top).toBe(before)
    expect(writes).toEqual([initialTop + growth])

    // Move upward far enough that the authentic tail is below the viewport.
    // The existing listener releases it with no extra correction or gap.
    scrollTop -= 300
    owner.dispatchEvent(new Event('scroll'))
    const away = owner.scrollTop
    for (let i = 0; i < 4; i++) step()
    expect(height('held-peer-outer')).toBe(base - gap + growth)
    expect(owner.scrollTop).toBe(away)
    expect(writes).toEqual([initialTop + growth])
    resizeOuter()
    expect(writes).toEqual([initialTop + growth])
  } finally {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    window.requestAnimationFrame = originalRaf
    window.cancelAnimationFrame = originalCancel
    if (originalTimeline) Object.defineProperty(document, 'timeline', originalTimeline)
    else Reflect.deleteProperty(document, 'timeline')
  }
})

// First rating publication used to skip the existing quiet-frame hold because
// measuredHeight is absent even though its actual pending skeleton is drawn.
it.each([
  ['legacy', false, 174, false],
  ['guest desktop rating', true, 174, false],
  ['empty optional flow', true, 0, false],
  ['explicit rating open', true, 174, true],
] as const)('uses measured pending geometry for initial growth only when opted in: %s', (_label, deferInitialGrowth, pendingHeight, forceOpen) => {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  const footer = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount, footer)
  host.append(owner)
  document.body.append(host)
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  const actualHeight = 314
  const growth = actualHeight - pendingHeight
  const initialTop = 1000
  let scrollTop = initialTop
  const writes: number[] = []
  const flowHeight = () => {
    const inline = node('initial-rating')?.style.height
    return inline ? Number.parseFloat(inline) : pendingHeight
  }
  const maxScroll = () => initialTop + flowHeight() - pendingHeight
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, value: 770 },
    clientWidth: { configurable: true, value: 966 },
    scrollHeight: { configurable: true, get: () => maxScroll() + owner.clientHeight },
    scrollTop: { configurable: true, get: () => scrollTop, set: v => { scrollTop = Math.min(maxScroll(), Math.max(0, v)); writes.push(scrollTop) } },
  })
  owner.getBoundingClientRect = () => rect(78, 770, 966)
  footer.getBoundingClientRect = () => rect(300 + flowHeight() - pendingHeight - (scrollTop - initialTop), 420, 966)
  const originalTimeline = Object.getOwnPropertyDescriptor(document, 'timeline')
  Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() - 1 } })
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  const originalRaf = window.requestAnimationFrame
  const originalCancel = window.cancelAnimationFrame
  const frames = new Map<number, FrameRequestCallback>()
  let frameId = 0
  window.requestAnimationFrame = callback => { const id = ++frameId; frames.set(id, callback); return id }
  window.cancelAnimationFrame = id => { frames.delete(id) }
  const step = () => {
    const callbacks = [...frames.values()]
    frames.clear()
    act(() => { for (const callback of callbacks) callback(performance.now() + 100) })
  }
  HTMLElement.prototype.getBoundingClientRect = function () {
    switch (this.dataset.testid) {
      case 'initial-rating': return rect(-500, flowHeight(), 966)
      case 'initial-rating-placeholder': return rect(-500, pendingHeight, 966)
      case 'initial-rating-runtime': return rect(-500, actualHeight, 966)
      default: return originalRect.call(this)
    }
  }
  const root = createRoot(mount)
  const render = (pending: boolean, defer = deferInitialGrowth) => act(() => root.render(createElement(Transition, {
    isMobile: false, pending, runtimeFrameReady: true, allowEmptyRuntime: true,
    deferInitialGrowth: defer, testID: 'initial-rating',
    placeholder: createElement('div', { style: { height: pendingHeight } }),
    children: createElement('button', { 'data-rating-control': true }, 'Rate'),
  })))
  try {
    render(true)
    expect(flowHeight()).toBe(pendingHeight)
    expect(node('initial-rating-runtime')).toBeNull()
    const before = footer.getBoundingClientRect().top
    owner.dispatchEvent(new Event('scroll'))
    render(false)
    if (deferInitialGrowth && pendingHeight > 0) {
      // Old behavior grows immediately during this React commit. Opt-in
      // retains the actual drawn skeleton, with the measuring tree inert.
      expect(flowHeight()).toBe(pendingHeight)
      expect(node('initial-rating-placeholder')).not.toBeNull()
      expect(node('initial-rating-runtime')?.getAttribute('aria-hidden')).toBe('true')
      expect(getComputedStyle(node('initial-rating-runtime')!).opacity).toBe('0')
      expect(writes).toEqual([])
      expect(frames.size).toBeGreaterThan(0)
      if (forceOpen) render(false, false)
      else step()
    }
    expect(flowHeight()).toBe(actualHeight)
    expect(footer.getBoundingClientRect().top).toBe(before)
    expect(writes).toEqual([initialTop + growth])
    expect(node('initial-rating-placeholder')).toBeNull()
    expect(node('initial-rating-runtime')?.getAttribute('aria-hidden')).not.toBe('true')
    const runtime = node('initial-rating-runtime')!
    act(() => {
      for (const observer of MeasuredResizeObserver.instances.filter(o => o.targets.has(runtime))) {
        observer.callback([{ target: runtime } as ResizeObserverEntry], observer as unknown as ResizeObserver)
      }
    })
    for (let i = 0; i < 2; i++) step()
    expect(writes).toEqual([initialTop + growth])
    expect(footer.getBoundingClientRect().top).toBe(before)
  } finally {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    window.requestAnimationFrame = originalRaf
    window.cancelAnimationFrame = originalCancel
    if (originalTimeline) Object.defineProperty(document, 'timeline', originalTimeline)
    else Reflect.deleteProperty(document, 'timeline')
  }
})

// Exact c62 early rating failure: 253 px of existing outer held gap, rating
// placeholder174→runtime314. The old quiet publication consumed 140 of that
// gap and left scroll range unchanged. Use the same verified ancestor token as
// natural peer growth, before the measured child writes its first flow height.
it('conserves a measured ancestor held tail through the first quiet desktop guest rating growth', () => {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount)
  host.append(owner)
  document.body.append(host)
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  const height = (id: string) => Number.parseFloat(node(id)?.style.height || '0')
  const base = 5371
  const gap = 253
  const placeholderHeight = 174
  const actualRatingHeight = 314
  const growth = actualRatingHeight - placeholderHeight
  const ownerHeight = 770
  const restHeight = 32461
  const initialTop = base + restHeight - ownerHeight
  let scrollTop = initialTop
  let runtimeShrink = 0
  const writes: number[] = []
  const ratingFlow = () => node('held-rating')?.style.height ? height('held-rating') : placeholderHeight
  const maxScroll = () => restHeight + height('held-rating-outer') - ownerHeight
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, value: ownerHeight },
    clientWidth: { configurable: true, value: 966 },
    scrollHeight: { configurable: true, get: () => restHeight + height('held-rating-outer') },
    scrollTop: { configurable: true, get: () => scrollTop, set: v => { scrollTop = Math.max(0, Math.min(maxScroll(), v)); writes.push(scrollTop) } },
  })
  owner.getBoundingClientRect = () => rect(78, ownerHeight, 966)
  const originalTimeline = Object.getOwnPropertyDescriptor(document, 'timeline')
  Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: performance.now() - 1 } })
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  const originalRaf = window.requestAnimationFrame
  const originalCancel = window.cancelAnimationFrame
  const frames = new Map<number, FrameRequestCallback>()
  let frameId = 0
  window.requestAnimationFrame = callback => { const id = ++frameId; frames.set(id, callback); return id }
  window.cancelAnimationFrame = id => { frames.delete(id) }
  const step = () => {
    const callbacks = [...frames.values()]
    frames.clear()
    act(() => { for (const callback of callbacks) callback(performance.now() + 100) })
  }
  HTMLElement.prototype.getBoundingClientRect = function () {
    const top = -4685 - (scrollTop - initialTop)
    switch (this.dataset.testid) {
      case 'held-rating-outer-runtime': return rect(top, base - runtimeShrink + ratingFlow() - placeholderHeight, 966)
      case 'held-rating-outer': return rect(top, height('held-rating-outer'), 966)
      case 'held-rating': return rect(top, ratingFlow(), 966)
      case 'held-rating-placeholder': return rect(top, placeholderHeight, 966)
      case 'held-rating-runtime': return rect(top, actualRatingHeight, 966)
      case 'held-rating-footer': return rect(200 + ratingFlow() - placeholderHeight - (scrollTop - initialTop), 420, 966)
      default: return originalRect.call(this)
    }
  }
  const root = createRoot(mount)
  const render = (pending: boolean) => act(() => root.render(createElement(Transition, {
    isMobile: false, pending: false, placeholder: null, runtimeFrameReady: true,
    testID: 'held-rating-outer',
    children: createElement('div', null,
      createElement(Transition, {
        isMobile: false, pending, runtimeFrameReady: true, allowEmptyRuntime: true,
        deferInitialGrowth: true, testID: 'held-rating',
        placeholder: createElement('div', { style: { height: placeholderHeight } }),
        children: createElement('button', { 'data-rating-control': true }, 'Rate'),
      }),
      createElement('div', { 'data-testid': 'held-rating-footer' }),
    ),
  })))
  const resize = (id: string) => {
    const runtime = node(id)!
    act(() => {
      for (const observer of MeasuredResizeObserver.instances.filter(o => o.targets.has(runtime))) {
        observer.callback([{ target: runtime } as ResizeObserverEntry], observer as unknown as ResizeObserver)
      }
    })
  }
  try {
    render(true)
    expect(height('held-rating-outer')).toBe(base)
    expect(owner.scrollTop).toBe(maxScroll())
    const before = node('held-rating-footer')!.getBoundingClientRect().top
    // Establish the exact prior gap through production shrink + RO logic.
    runtimeShrink = gap
    owner.dispatchEvent(new Event('scroll'))
    resize('held-rating-outer-runtime')
    expect(node('held-rating-outer-runtime')!.getBoundingClientRect().height).toBe(base - gap)
    expect(height('held-rating-outer')).toBe(base)
    expect(writes).toEqual([])

    render(false)
    expect(ratingFlow()).toBe(placeholderHeight)
    expect(node('held-rating-runtime')?.getAttribute('aria-hidden')).toBe('true')
    expect(height('held-rating-outer')).toBe(base)
    expect(node('held-rating-footer')!.getBoundingClientRect().top).toBe(before)
    for (let i = 0; i < 4; i++) step()
    expect(ratingFlow()).toBe(actualRatingHeight)
    expect(node('held-rating-placeholder')).toBeNull()
    expect(node('held-rating-runtime')?.getAttribute('aria-hidden')).not.toBe('true')
    expect(node('held-rating-outer-runtime')!.getBoundingClientRect().height).toBe(base - gap + growth)
    // c62 left outer unchanged (253→113 consumed). This transaction grows the
    // occupied flow by the actual 140, without inventing a new gap.
    expect(height('held-rating-outer')).toBe(base + growth)
    expect(owner.scrollTop).toBe(initialTop + growth)
    expect(owner.scrollTop).toBe(maxScroll())
    expect(node('held-rating-footer')!.getBoundingClientRect().top).toBe(before)
    expect(writes).toEqual([initialTop + growth])
    resize('held-rating-runtime')
    resize('held-rating-outer-runtime')
    for (let i = 0; i < 4; i++) step()
    expect(height('held-rating-outer')).toBe(base + growth)
    expect(writes).toEqual([initialTop + growth])

    scrollTop -= 500
    owner.dispatchEvent(new Event('scroll'))
    const away = owner.scrollTop
    for (let i = 0; i < 4; i++) step()
    expect(height('held-rating-outer')).toBe(base - gap + growth)
    expect(owner.scrollTop).toBe(away)
    expect(writes).toEqual([initialTop + growth])
  } finally {
    act(() => root.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    window.requestAnimationFrame = originalRaf
    window.cancelAnimationFrame = originalCancel
    if (originalTimeline) Object.defineProperty(document, 'timeline', originalTimeline)
    else Reflect.deleteProperty(document, 'timeline')
  }
})
