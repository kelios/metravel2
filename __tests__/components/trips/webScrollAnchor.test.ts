/** @jest-environment jsdom */
import { captureWebChatAnchor, restoreWebChatAnchor } from '@/components/trips/chat/webScrollAnchor'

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
  viewport.scrollTo = jest.fn(({ top }: ScrollToOptions) => { viewport.scrollTop = top ?? 0 }) as typeof viewport.scrollTo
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
    expect(fixture.viewport.scrollTo).toHaveBeenCalledTimes(1)
    // Browser auto anchoring or a second layout notification needs no adjustment.
    expect(restoreWebChatAnchor(anchor!)).toBe(true)
    expect(fixture.viewport.scrollTo).toHaveBeenCalledTimes(1)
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
    expect(fixture.viewport.scrollTo).not.toHaveBeenCalled()
  })

  it('waits for the exact anchored row rather than scrolling a different message', () => {
    const fixture = setup()
    const anchor = captureWebChatAnchor(fixture.list)!
    fixture.visible.remove()
    fixture.prepend(500)
    expect(restoreWebChatAnchor(anchor)).toBe(false)
    expect(fixture.viewport.scrollTo).not.toHaveBeenCalled()
    fixture.list.append(fixture.visible)
    expect(restoreWebChatAnchor(anchor)).toBe(true)
    expect(fixture.viewport.scrollTop).toBe(1500)
  })
})
