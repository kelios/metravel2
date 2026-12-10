// #3855: прод 10.12.2026, статья 470, 1280×800, быстрая прокрутка. Ленивая секция
// карты сменила свой кадр загрузки (1660 px) на три измеряемых блока: экскурсии,
// карта маршрута, точки. Блоки меряются по одному в одном коммите. После первого
// предок публиковал частичный кадр (1660 → 52 px), «Рядом» въезжал в экран, и
// следующие блоки привязывались к нему в этой временной позиции: прокрутка
// уходила на +1252 и +1887 px при росте 1531 px, CLS 0.5476.
//
// Видимый следующий блок стоит на месте, прокрутка компенсирует ровно рост.
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let Suspense: typeof import('react').Suspense
let createRoot: typeof import('react-dom/client').createRoot
let MeasuredFlow: typeof import('@/components/travel/details/TravelDetailsDeferredTransition').TravelDetailsMeasuredFlow

const observedTargets = new Map<Element, () => void>()
class ControlledResizeObserver {
  constructor(private callback: () => void) {}
  observe(target: Element) { observedTargets.set(target, this.callback) }
  unobserve(target: Element) { observedTargets.delete(target) }
  disconnect() {
    for (const [target, callback] of observedTargets) {
      if (callback === this.callback) observedTargets.delete(target)
    }
  }
}

const OWNER_TOP = 78
const OWNER_HEIGHT = 722
const FALLBACK = 1660
const HEADER = 52
const LEAF_IDS = ['payload-excursions', 'payload-route', 'payload-points'] as const
type LeafId = typeof LEAF_IDS[number]
type Leaves = Record<LeafId, number>
// Прод-геометрия: payload больше кадра загрузки (рост 1531 px).
const GROWING: Leaves = { 'payload-excursions': 0, 'payload-route': 1252, 'payload-points': 1887 }
// Payload меньше кадра загрузки: удержанная высота обязана уйти в тихом кадре.
const SHRINKING: Leaves = { 'payload-excursions': 0, 'payload-route': 300, 'payload-points': 400 }
const payloadHeight = (leaves: Leaves) => LEAF_IDS.reduce((sum, leaf) => sum + leaves[leaf], HEADER)
const FOLLOWER_TOP = 281

beforeAll(() => {
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: ControlledResizeObserver })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  ;({ createElement, act, Suspense } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  MeasuredFlow = require('@/components/travel/details/TravelDetailsDeferredTransition').TravelDetailsMeasuredFlow
})

const rect = (top: number, height: number) => ({
  top, bottom: top + height, left: 400, right: 1200, width: 800, height, x: 400, y: top, toJSON: () => ({}),
}) as DOMRect

function freshPayloadFixture(LEAVES: Leaves) {
  const host = document.createElement('div')
  const owner = document.createElement('div')
  const mount = document.createElement('div')
  const follower = document.createElement('div')
  owner.style.overflowY = 'auto'
  owner.append(mount, follower)
  host.append(owner)
  document.body.append(host)
  const initialTop = 76690
  let top = initialTop
  const writes: number[] = []
  const node = (id: string) => mount.querySelector<HTMLElement>(`[data-testid="${id}"]`)
  const height = (id: string) => Number.parseFloat(node(id)?.style.height || '0')
  const mapTop = () => FOLLOWER_TOP - FALLBACK - (top - initialTop)
  const leafTop = (id: LeafId) => {
    let y = mapTop() + HEADER
    for (const leaf of LEAF_IDS) {
      if (leaf === id) return y
      y += height(leaf)
    }
    return y
  }
  let ready = false
  const mapHeights: number[] = []
  Object.defineProperties(owner, {
    clientHeight: { configurable: true, get: () => OWNER_HEIGHT },
    clientWidth: { configurable: true, get: () => 1280 },
    scrollHeight: { configurable: true, get: () => 90000 + height('payload-map') },
    scrollTop: { configurable: true, get: () => top, set: (value: number) => { top = value; writes.push(value) } },
  })
  owner.getBoundingClientRect = () => ({ ...rect(OWNER_TOP, OWNER_HEIGHT), left: 0, right: 1280, width: 1280, x: 0 })
  follower.getBoundingClientRect = () => rect(mapTop() + height('payload-map'), 1200)
  const originalRect = HTMLElement.prototype.getBoundingClientRect
  HTMLElement.prototype.getBoundingClientRect = function () {
    const id = this.dataset.testid || ''
    if (id === 'payload-map') return rect(mapTop(), height(id))
    if (id === 'payload-map-runtime') {
      const leaves = LEAF_IDS.reduce((sum, leaf) => sum + height(leaf), 0)
      return rect(mapTop(), ready ? HEADER + leaves : FALLBACK)
    }
    if (id in LEAVES) return rect(leafTop(id as LeafId), height(id))
    if (id.endsWith('-runtime') && id.slice(0, -'-runtime'.length) in LEAVES) {
      const leaf = id.slice(0, -'-runtime'.length) as LeafId
      return rect(leafTop(leaf), LEAVES[leaf])
    }
    return originalRect.call(this)
  }
  let resolvePayload!: () => void
  const gate = new Promise<void>(resolve => { resolvePayload = resolve })
  function Payload(): ReactNode {
    if (!ready) throw gate
    return createElement('div', null,
      createElement('div', { style: { height: HEADER } }),
      ...LEAF_IDS.map(leaf => createElement(MeasuredFlow, {
        key: leaf, isMobile: false, testID: leaf, children: createElement('div', { style: { height: LEAVES[leaf] } }),
      })),
    )
  }
  const frames: FrameRequestCallback[] = []
  const originalFrame = window.requestAnimationFrame
  window.requestAnimationFrame = (callback: FrameRequestCallback) => frames.push(callback)
  let root: Root | undefined
  const mountFallback = async () => {
    await act(async () => {
      root = createRoot(mount)
      root.render(createElement(MeasuredFlow, {
        isMobile: false, testID: 'payload-map',
        children: createElement(Suspense, { fallback: createElement('div', { style: { height: FALLBACK } }) }, createElement(Payload)),
      }))
      await Promise.resolve()
    })
    writes.length = 0
    // Every height written to the map frame, in write order.
    const style = node('payload-map')!.style
    const accessor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(style), 'height')!
    Object.defineProperty(style, 'height', {
      configurable: true,
      get() { return accessor.get!.call(this) },
      set(value: string) { mapHeights.push(Number.parseFloat(value)); accessor.set!.call(this, value) },
    })
  }
  const resolvePayloadCommit = () => act(async () => { ready = true; resolvePayload(); await gate })
  // The map's own observer sees the whole payload.
  const observeMap = () => act(() => observedTargets.get(node('payload-map-runtime')!)?.())
  const quietFrames = () => act(() => {
    for (let guard = 0; frames.length && guard < 10; guard += 1) {
      for (const callback of frames.splice(0)) callback(performance.now() + 1)
    }
  })
  const cleanup = () => {
    act(() => root?.unmount())
    host.remove()
    HTMLElement.prototype.getBoundingClientRect = originalRect
    window.requestAnimationFrame = originalFrame
  }
  return {
    follower, writes, mapHeights, mountFallback, resolvePayloadCommit, observeMap, quietFrames, cleanup,
    mapHeight: () => height('payload-map'), scrolled: () => top - initialTop,
  }
}

it('keeps the visible following section in place while a fresh map payload is measured leaf by leaf', async () => {
  const fixture = freshPayloadFixture(GROWING)
  try {
    await fixture.mountFallback()
    expect(fixture.mapHeight()).toBe(FALLBACK)
    expect(fixture.follower.getBoundingClientRect().top).toBe(FOLLOWER_TOP)
    await fixture.resolvePayloadCommit()
    // No partial frame of the payload was published below the occupied height.
    expect(Math.min(...fixture.mapHeights, FALLBACK)).toBe(FALLBACK)
    expect(fixture.follower.getBoundingClientRect().top).toBe(FOLLOWER_TOP)
    // The map's own observer commits the whole payload as one transaction.
    fixture.observeMap()
    expect(fixture.mapHeight()).toBe(payloadHeight(GROWING))
    expect(fixture.follower.getBoundingClientRect().top).toBe(FOLLOWER_TOP)
    expect(fixture.scrolled()).toBe(payloadHeight(GROWING) - FALLBACK)
    expect(fixture.writes.length).toBeLessThanOrEqual(2)
  } finally {
    fixture.cleanup()
  }
})

// The held height must not stick: a whole payload smaller than the loading
// frame leaves through the held release in a quiet frame, still anchored.
it('publishes a whole fresh payload smaller than the loading frame in a quiet frame', async () => {
  const fixture = freshPayloadFixture(SHRINKING)
  try {
    await fixture.mountFallback()
    await fixture.resolvePayloadCommit()
    expect(Math.min(...fixture.mapHeights, FALLBACK)).toBe(FALLBACK)
    expect(fixture.follower.getBoundingClientRect().top).toBe(FOLLOWER_TOP)
    fixture.observeMap()
    fixture.quietFrames()
    expect(fixture.mapHeight()).toBe(payloadHeight(SHRINKING))
    expect(fixture.follower.getBoundingClientRect().top).toBe(FOLLOWER_TOP)
    expect(fixture.scrolled()).toBe(payloadHeight(SHRINKING) - FALLBACK)
  } finally {
    fixture.cleanup()
  }
})
