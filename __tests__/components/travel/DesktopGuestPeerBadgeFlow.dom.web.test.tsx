import type { Root } from 'react-dom/client'
import type { PeerBadgeReceived } from '@/api/achievements'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let createRoot: typeof import('react-dom/client').createRoot
let Flow: typeof import('@/components/travel/details/DesktopGuestPeerBadgeFlow.web').default
let mockPublish: jest.Mock<boolean, [HTMLElement, number, () => void]>
let mockOwner: HTMLElement
let mockAllowed = false
let stateImmediatelyAfterCommit: string | null = null
let host: HTMLDivElement
let root: Root
let pendingFrames: Map<number, FrameRequestCallback>
let frameId: number
let originalRaf: typeof window.requestAnimationFrame
let originalCancel: typeof window.cancelAnimationFrame

const EMPTY: PeerBadgeReceived[] = []
const badges = (name: string): PeerBadgeReceived[] => [{
  badge: { slug: name, name, imageUrl: null, target: 'travel' },
  count: 1,
  grantedByMe: false,
}]

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => {
    const React = require('react')
    const actual = jest.requireActual('react-native-web')
    return {
      ...actual,
      View: React.forwardRef(function DOMView(props: Record<string, unknown>, ref: import('react').Ref<unknown>) {
        const domRef = React.useRef(null)
        React.useImperativeHandle(ref, () => domRef.current, [])
        return React.createElement(actual.View, { ...props, ref: domRef })
      }),
    }
  })
  jest.doMock('@/components/travel/details/TravelDetailsDeferredTransition', () => ({
    publishNaturalDeferredGrowth: (node: HTMLElement, frameTime: number, commit: () => void) => mockPublish(node, frameTime, commit),
  }))
  jest.doMock('@/components/travel/details/travelDetailsDeferredGeometry', () => ({
    connectedDOMView: (node: unknown) => node instanceof HTMLElement && node.isConnected ? node : null,
    findMeasuredScrollOwner: () => mockOwner,
    watchOwnerScroll: jest.fn(),
  }))
  ;({ createElement, act } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  Flow = require('@/components/travel/details/DesktopGuestPeerBadgeFlow.web').default
})

beforeEach(() => {
  host = document.createElement('div')
  mockOwner = document.createElement('div')
  mockOwner.append(host)
  document.body.append(mockOwner)
  root = createRoot(host)
  mockAllowed = false
  stateImmediatelyAfterCommit = null
  mockPublish = jest.fn((node, _frameTime, commit) => {
    if (!mockAllowed) return false
    commit()
    // Real react-dom flushSync must already have written the leaf before
    // control returns to the ancestor registry. No fake render here.
    stateImmediatelyAfterCommit = node.querySelector('[data-peer-content]')?.textContent ?? null
    return true
  })
  pendingFrames = new Map()
  frameId = 0
  originalRaf = window.requestAnimationFrame
  originalCancel = window.cancelAnimationFrame
  window.requestAnimationFrame = callback => { const id = ++frameId; pendingFrames.set(id, callback); return id }
  window.cancelAnimationFrame = id => { pendingFrames.delete(id) }
})

afterEach(() => {
  act(() => root.unmount())
  mockOwner.remove()
  window.requestAnimationFrame = originalRaf
  window.cancelAnimationFrame = originalCancel
})

function renderFlow(received: PeerBadgeReceived[], key = 'travel-a') {
  act(() => root.render(createElement(Flow, {
    key,
    received,
    children: (items: PeerBadgeReceived[]) => items.length ? createElement('button', { 'data-peer-content': true }, items.map(x => x.badge.name).join(',')) : null,
  })))
}

function stepFrame() {
  const entry = pendingFrames.entries().next().value as [number, FrameRequestCallback] | undefined
  if (!entry) throw new Error('expected a scheduled frame')
  pendingFrames.delete(entry[0])
  act(() => entry[1](performance.now()))
}

const content = () => host.querySelector<HTMLElement>('[data-peer-content]')

it('keeps the first late guest payload out of natural flow until a quiet transaction then commits synchronously', () => {
  renderFlow(EMPTY)
  const leaf = host.querySelector<HTMLElement>('[data-testid="travel-details-peer-badges-natural-flow"]')!
  expect(leaf.children).toHaveLength(0)
  expect(leaf.style.height).toBe('')
  expect(leaf.style.minHeight).toBe('')
  expect(pendingFrames.size).toBe(0)

  const first = badges('first')
  renderFlow(first)
  expect(content()).toBeNull()
  expect(pendingFrames.size).toBe(1)
  stepFrame()
  expect(mockPublish).toHaveBeenCalledTimes(1)
  expect(content()).toBeNull()
  expect(pendingFrames.size).toBe(1)

  mockAllowed = true
  stepFrame()
  expect(mockPublish).toHaveBeenCalledTimes(2)
  expect(stateImmediatelyAfterCommit).toBe('first')
  expect(content()?.textContent).toBe('first')
  expect(pendingFrames.size).toBe(0)
  expect(leaf.style.height).toBe('')

  // Once mounted, the original public content updates directly. Stable keys
  // preserve the actual existing focusable element under later data updates.
  const button = content()!
  button.focus()
  renderFlow(badges('next'))
  expect(content()).toBe(button)
  expect(document.activeElement).toBe(button)
  expect(button.textContent).toBe('next')
  expect(mockPublish).toHaveBeenCalledTimes(2)
  renderFlow(EMPTY)
  expect(content()).toBeNull()
  expect(leaf.children).toHaveLength(0)
  expect(pendingFrames.size).toBe(0)
})

it('does not stage an initially available positive payload or add a height reserve', () => {
  renderFlow(badges('cached'))
  expect(content()?.textContent).toBe('cached')
  expect(mockPublish).not.toHaveBeenCalled()
  expect(pendingFrames.size).toBe(0)
  const leaf = host.querySelector<HTMLElement>('[data-testid="travel-details-peer-badges-natural-flow"]')!
  expect(leaf.style.height).toBe('')
  expect(leaf.style.minHeight).toBe('')
})

it('cancels a superseded data frame and uses only the replacement payload', () => {
  renderFlow(EMPTY)
  renderFlow(badges('old'))
  const stale = [...pendingFrames.values()][0]
  renderFlow(badges('new'))
  expect(pendingFrames.size).toBe(1)
  expect([...pendingFrames.values()][0]).not.toBe(stale)
  // Simulate even a callback already dequeued when React cancels it.
  act(() => stale(performance.now()))
  expect(content()).toBeNull()
  expect(mockPublish).not.toHaveBeenCalled()
  mockAllowed = true
  stepFrame()
  expect(stateImmediatelyAfterCommit).toBe('new')
})

it('cancels on travel key change or auth branch unmount and fences stale callbacks', () => {
  renderFlow(EMPTY, 'travel-a')
  renderFlow(badges('travel-a-late'), 'travel-a')
  const staleVisit = [...pendingFrames.values()][0]
  renderFlow(EMPTY, 'travel-b')
  expect(pendingFrames.size).toBe(0)
  act(() => staleVisit(performance.now()))
  expect(mockPublish).not.toHaveBeenCalled()
  expect(content()).toBeNull()

  renderFlow(badges('travel-b-late'), 'travel-b')
  const staleAuthBranch = [...pendingFrames.values()][0]
  // The actual parent chooses its ordinary authenticated subtree, so the
  // deferred guest branch unmounts immediately; never delay permissions.
  act(() => root.render(createElement('button', { 'data-auth-content': true }, 'authenticated')))
  expect(pendingFrames.size).toBe(0)
  act(() => staleAuthBranch(performance.now()))
  expect(mockPublish).not.toHaveBeenCalled()
  expect(content()).toBeNull()
  expect(host.querySelector('[data-auth-content]')?.textContent).toBe('authenticated')
})
