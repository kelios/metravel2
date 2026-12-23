/** @jest-environment jsdom */
import { captureWebChatAnchor, restoreWebChatAnchor, settleWebChatAnchor } from '@/components/trips/chat/webScrollAnchor'

function rect(top: number, height: number): DOMRect {
  return { top, bottom: top + height, height, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) } as DOMRect
}

function setup(inner = false) {
  const outer = document.createElement('div')
  const list = document.createElement('div')
  outer.append(list)
  document.body.append(outer)
  outer.style.overflowY = 'auto'
  list.style.overflowY = 'auto'
  const viewport = inner ? list : outer
  for (const [node, height, scrollHeight] of [[outer, 600, 8000], [list, inner ? 400 : 5000, 5000]] as const) {
    Object.defineProperties(node, { clientHeight: { value: height }, scrollHeight: { value: scrollHeight, configurable: true } })
  }
  outer.getBoundingClientRect = () => rect(100, 600)
  list.getBoundingClientRect = () => rect(120, inner ? 400 : 5000)
  viewport.scrollTop = 1000
  // Match actual RNW host augmentation: scrollTo accepts { y, animated },
  // not native { top, behavior }. Native scroll remains unchanged.
  viewport.scrollTo = jest.fn(() => { throw new Error('RNW scrollTo is not DOM scrollTo') }) as typeof viewport.scrollTo
  viewport.scroll = jest.fn(({ top }: ScrollToOptions) => { viewport.scrollTop = top ?? 0 }) as typeof viewport.scroll
  let inserted = 0
  const addRow = (id: number, start: number, height: number) => {
    const row = document.createElement('div')
    row.setAttribute('data-testid', 'trip-chat-row-' + id)
    row.getBoundingClientRect = () => rect(start + inserted - viewport.scrollTop, height)
    list.append(row)
    return row
  }
  const clipped = addRow(115, 1060, 100)
  const visible = addRow(116, 1170, 80)
  addRow(117, 1260, 110)
  return { outer, list, viewport, clipped, visible, prepend: (height: number) => { inserted += height } }
}

afterEach(() => { document.body.replaceChildren() })

describe('#4709 web chat scroll anchoring with actual DOM ancestry', () => {
  it.each([false, true])('keeps the same complete message in the real scroll viewport (inner=%s)', inner => {
    const fixture = setup(inner)
    const anchor = captureWebChatAnchor(fixture.list)
    expect(anchor?.viewport).toBe(fixture.viewport)
    expect(anchor?.rowId).toBe('trip-chat-row-116')
    const before = fixture.visible.getBoundingClientRect().top
    fixture.prepend(5371)
    expect(restoreWebChatAnchor(anchor!)).toBe(true)
    expect(fixture.viewport.scrollTop).toBe(6371)
    expect(fixture.visible.getBoundingClientRect().top).toBe(before)
    expect(fixture.viewport.scroll).toHaveBeenCalledTimes(1)
    expect(fixture.viewport.scrollTo).not.toHaveBeenCalled()
    // Browser auto anchoring or a second layout notification needs no adjustment.
    expect(restoreWebChatAnchor(anchor!)).toBe(true)
    expect(fixture.viewport.scroll).toHaveBeenCalledTimes(1)
    expect(fixture.viewport.scrollTo).not.toHaveBeenCalled()
  })

  it('preserves the message offset when older same-day messages remove its old day separator', () => {
    const fixture = setup()
    const oldSeparator = document.createElement('div')
    oldSeparator.setAttribute('data-testid', 'trip-chat-day-115')
    oldSeparator.getBoundingClientRect = () => rect(110, 24)
    fixture.list.prepend(oldSeparator)
    const anchor = captureWebChatAnchor(fixture.list)!
    expect(anchor.rowId).toBe('trip-chat-row-116')
    const before = fixture.visible.getBoundingClientRect().top
    // New rows consume 480px; the original single same-day divider moves
    // above their first row, removing 24px before the existing messages.
    oldSeparator.remove()
    fixture.prepend(480 - 24)
    expect(restoreWebChatAnchor(anchor)).toBe(true)
    expect(fixture.visible.getBoundingClientRect().top).toBe(before)
    expect(fixture.viewport.scrollTop).toBe(1456)
  })

  it('uses the newly visible row if user moves while an older request is pending', () => {
    const fixture = setup()
    const previous = captureWebChatAnchor(fixture.list)
    fixture.viewport.scrollTop += 100
    const next = captureWebChatAnchor(fixture.list)
    expect(next?.rowId).not.toBe(previous?.rowId)
    fixture.prepend(800)
    expect(restoreWebChatAnchor(next!)).toBe(true)
    expect(fixture.viewport.scrollTop).toBe(1900)
  })

  it('does not scroll the new thread or detached list', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    fixture.list.remove()
    expect(restoreWebChatAnchor(anchor)).toBe(false)
    expect(fixture.viewport.scroll).not.toHaveBeenCalled()
  })

  it('waits for the exact anchored row rather than scrolling a different message', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    fixture.visible.remove()
    fixture.prepend(500)
    expect(restoreWebChatAnchor(anchor)).toBe(false)
    expect(fixture.viewport.scroll).not.toHaveBeenCalled()
    fixture.list.append(fixture.visible)
    expect(restoreWebChatAnchor(anchor)).toBe(true)
    expect(fixture.viewport.scrollTop).toBe(1500)
  })
})

describe('#4709 RNW batch remount after prepend', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('restores a row that is absent for six frames and then settles once', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    fixture.visible.remove()
    fixture.prepend(5550)
    const done = jest.fn()
    settleWebChatAnchor(anchor, done)
    jest.advanceTimersByTime(96)
    expect(done).not.toHaveBeenCalled()
    expect(fixture.viewport.scroll).not.toHaveBeenCalled()
    fixture.list.append(fixture.visible)
    jest.advanceTimersByTime(48)
    expect(fixture.viewport.scrollTop).toBe(6550)
    expect(fixture.viewport.scroll).toHaveBeenCalledTimes(1)
    expect(fixture.viewport.scrollTo).not.toHaveBeenCalled()
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('continues past a clamped scroll until trailing cell layout permits the exact offset', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    let maxScroll = 3000
    fixture.viewport.scroll = jest.fn(({ top }: ScrollToOptions) => {
      fixture.viewport.scrollTop = Math.min(maxScroll, top ?? 0)
    }) as typeof fixture.viewport.scroll
    fixture.prepend(5550)
    const done = jest.fn()
    settleWebChatAnchor(anchor, done)
    jest.advanceTimersByTime(96)
    expect(fixture.viewport.scrollTop).toBe(3000)
    expect(done).not.toHaveBeenCalled()
    maxScroll = 8000
    jest.advanceTimersByTime(48)
    expect(fixture.viewport.scrollTop).toBe(6550)
    expect(fixture.visible.getBoundingClientRect().top).toBe(anchor.offset + 100)
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('cancels the remount wait on user interaction, without jumping to an old row', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    fixture.visible.remove()
    fixture.prepend(5550)
    const done = jest.fn()
    settleWebChatAnchor(anchor, done)
    jest.advanceTimersByTime(48)
    document.dispatchEvent(new Event('wheel', { bubbles: true }))
    fixture.list.append(fixture.visible)
    jest.advanceTimersByTime(800)
    expect(fixture.viewport.scroll).not.toHaveBeenCalled()
    expect(done).toHaveBeenCalledTimes(1)
  })

  it('stops at the bounded deadline if the old cell never returns', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    fixture.visible.remove()
    const done = jest.fn()
    settleWebChatAnchor(anchor, done)
    jest.advanceTimersByTime(800)
    expect(done).toHaveBeenCalledTimes(1)
    fixture.list.append(fixture.visible)
    fixture.prepend(5550)
    jest.advanceTimersByTime(100)
    expect(fixture.viewport.scroll).not.toHaveBeenCalled()
  })

  it('unsubscribes on scope departure even if the old DOM is still attached', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    fixture.visible.remove()
    const done = jest.fn()
    const stop = settleWebChatAnchor(anchor, done)
    stop()
    fixture.list.append(fixture.visible)
    fixture.prepend(5550)
    jest.advanceTimersByTime(800)
    expect(fixture.viewport.scroll).not.toHaveBeenCalled()
    expect(done).not.toHaveBeenCalled()
  })
})
