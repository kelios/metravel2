import { observeHomeRailScroll } from '@/components/home/homeRailScroll'

const original = global.ResizeObserver
afterEach(() => {
  global.ResizeObserver = original
})

function setup() {
  let resize!: () => void
  const disconnect = jest.fn()
  global.ResizeObserver = jest.fn(callback => {
    resize = callback
    return { observe: jest.fn(), disconnect }
  }) as unknown as typeof ResizeObserver
  const root = document.createElement('div')
  root.innerHTML = '<div><div data-home-route-slot="weekends"></div><div data-home-route-slot="feed"></div></div>'
  const heights = [1762, 540]
  let width = 1280
  root.scrollTop = 3200
  Object.defineProperties(root, {
    clientWidth: { get: () => width },
    clientHeight: { value: 800 },
    scrollHeight: { get: () => heights[0] + heights[1] + 4000 },
  })
  root.querySelectorAll('[data-home-route-slot]').forEach((slot, index) => {
    slot.getBoundingClientRect = () => ({
      height: heights[index],
      bottom: 500 + heights[0] + (index ? heights[1] : 0) - root.scrollTop,
    }) as DOMRect
  })
  const cleanup = observeHomeRailScroll(root)
  const scroll = (offset: number) => {
    root.scrollTop = offset
    root.dispatchEvent(new Event('scroll'))
  }
  return { root, heights, scroll, resize, cleanup, disconnect, rotate: () => { width = 390 } }
}

it.each([0, -180, -429])('handles simultaneous short grid and feed changes after browser correction %i', correction => {
  const { root, heights, scroll, resize, cleanup, disconnect } = setup()
  heights[0] = 1064
  heights[1] = 809
  scroll(3200 + correction)
  resize()
  expect(root.scrollTop).toBe(2771)
  resize()
  expect(root.scrollTop).toBe(2771)
  cleanup?.()
  expect(disconnect).toHaveBeenCalledTimes(1)
})

it.each([308, 390])('keeps the anchor when cards and games settle separately, first reduction %i', first => {
  const { root, heights, resize, cleanup } = setup()
  heights[0] -= first
  resize()
  expect(root.scrollTop).toBe(3200 - first)
  heights[0] = 1064
  resize()
  expect(root.scrollTop).toBe(2502)
  cleanup?.()
})

it('leaves a visible rail, normal scrolling and rotation alone', () => {
  const { root, heights, scroll, resize, rotate, cleanup } = setup()
  scroll(2000)
  heights[0] = 1064
  resize()
  expect(root.scrollTop).toBe(2000)
  scroll(3200)
  rotate()
  heights[1] = 809
  resize()
  expect(root.scrollTop).toBe(3200)
  cleanup?.()
})

it.each([
  { change: -400, movement: 180, input: 'wheel' },
  { change: 300, movement: -180, input: 'wheel' },
  { change: -400, movement: -120, input: 'wheel' },
  { change: 300, movement: 120, input: 'keydown' },
])('retains user position through a delayed layout $change and movement $movement ($input)', ({ change, movement, input }) => {
  const { root, heights, scroll, resize, cleanup } = setup()
  const event = input === 'keydown'
    ? new KeyboardEvent('keydown', { key: 'PageDown' })
    : new Event(input)
  root.dispatchEvent(event)
  // Initial/no-change observer delivery must not retire the input while the
  // deferred rail is still pending.
  resize()
  heights[0] += change
  scroll(3200 + movement)
  resize()
  expect(root.scrollTop).toBe(3200 + movement)
  resize()
  expect(root.scrollTop).toBe(3200 + movement)
  // New input-free layout is measured relative to the retained baseline.
  heights[0] -= 40
  resize()
  expect(root.scrollTop).toBe(3200 + movement - 40)
  cleanup?.()
})

it.each([ -400, 300 ])('does not correct unexplained opposite movement during layout %i', change => {
  const { root, heights, scroll, resize, cleanup } = setup()
  heights[0] += change
  const actual = 3200 - Math.sign(change) * 100
  scroll(actual)
  resize()
  expect(root.scrollTop).toBe(actual)
  heights[0] -= 40
  resize()
  expect(root.scrollTop).toBe(actual - 40)
  cleanup?.()
})

it('preserves the position during several layout deliveries in one held gesture and after cleanup', () => {
  const { root, heights, scroll, resize, cleanup, disconnect } = setup()
  const pointer = (kind: string) => {
    const event = new Event(kind)
    Object.defineProperty(event, 'pointerId', { value: 7 })
    return event
  }
  const removeRoot = jest.spyOn(root, 'removeEventListener')
  const removeDocument = jest.spyOn(root.ownerDocument, 'removeEventListener')
  root.dispatchEvent(pointer('pointerdown'))
  heights[0] -= 200
  scroll(3300)
  resize()
  expect(root.scrollTop).toBe(3300)
  heights[0] -= 200
  scroll(3400)
  resize()
  expect(root.scrollTop).toBe(3400)
  root.ownerDocument.dispatchEvent(pointer('pointerup'))
  heights[0] -= 50
  resize()
  expect(root.scrollTop).toBe(3400)
  heights[0] -= 40
  resize()
  expect(root.scrollTop).toBe(3360)
  cleanup?.()
  expect(disconnect).toHaveBeenCalledTimes(1)
  expect(removeRoot.mock.calls.map(([name]) => name)).toEqual([
    'scroll', 'wheel', 'touchstart', 'touchmove', 'pointerdown', 'pointermove', 'keydown',
  ])
  expect(removeDocument.mock.calls.map(([name]) => name)).toEqual([
    'pointerup', 'pointercancel', 'touchend', 'touchcancel',
  ])
  heights[0] -= 80
  resize()
  expect(root.scrollTop).toBe(3360)
  removeRoot.mockRestore()
  removeDocument.mockRestore()
})
