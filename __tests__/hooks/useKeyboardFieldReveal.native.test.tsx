import { act, renderHook } from '@testing-library/react-native'
import { Keyboard, Platform, TextInput, type ViewInstance } from 'react-native'
import { resolveRevealOffset, useKeyboardFieldReveal } from '@/hooks/useKeyboardFieldReveal.native'

type Listener = (event?: unknown) => void

/** A 667 pt window with a 72 pt header: the scroll view is not at the top of the window. */
async function setup() {
  const listeners: Record<string, Listener> = {}
  jest.spyOn(Keyboard, 'metrics').mockReturnValue(undefined)
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: Listener) => {
    listeners[name] = listener
    return { remove: () => { delete listeners[name] } }
  }) as unknown as typeof Keyboard.addListener)
  const viewport = { y: 72, height: 595 }
  const scrollTo = jest.fn()
  const view = await renderHook(() => useKeyboardFieldReveal())
  const api = () => view.result.current
  const assign = (ref: { current: unknown }, value: unknown) => { ref.current = value }
  assign(api().scrollProps.ref, {
    scrollTo,
    measureInWindow: (callback: (...args: number[]) => void) => callback(0, viewport.y, 375, viewport.height),
  })
  assign(api().contentRef, {})
  const group = (top: number, height: number, deferred?: Array<() => void>) => {
    const rect = { top, height }
    const node = {
      measureLayout: (_content: unknown, callback: (...args: number[]) => void) => {
        const answer = () => callback(0, rect.top, 300, rect.height)
        if (deferred) deferred.push(answer)
        else answer()
      },
    }
    return { rect, node: node as unknown as ViewInstance }
  }
  const ios = Platform.OS === 'ios'
  return {
    api, view, viewport, scrollTo, group, listeners,
    keyboard: (height: number) => act(async () => listeners[ios ? 'keyboardWillShow' : 'keyboardDidShow']({ endCoordinates: { screenY: 667 - height, height } })),
    hide: () => act(async () => listeners[ios ? 'keyboardWillHide' : 'keyboardDidHide']()),
    focus: (node: ViewInstance | null) => act(async () => api().focusGroup(node)),
    scrolled: (y: number) => act(async () => api().scrollProps.onScroll({ nativeEvent: { contentOffset: { y } } } as never)),
    content: (height: number) => act(async () => api().scrollProps.onContentSizeChange(375, height)),
    layout: () => act(async () => api().scrollProps.onLayout({} as never)),
  }
}

describe('useKeyboardFieldReveal', () => {
  const originalPlatform = Platform.OS
  afterEach(() => { (Platform as { OS: string }).OS = originalPlatform; jest.restoreAllMocks() })

  it.each(['ios', 'android'] as const)('reserves the real overlap and shows the group on %s', async (platform) => {
    (Platform as { OS: string }).OS = platform
    const t = await setup()
    await t.focus(t.group(500, 60).node)
    expect(t.scrollTo).not.toHaveBeenCalled()
    await t.keyboard(300)
    expect(t.api().keyboardOverlap).toBe(300)
    // The bottom of the group plus the gap meets the keyboard: 500 + 60 + 16 - (595 - 300).
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 281, animated: true })
  })

  it('adds only the difference when the keyboard grows, and nothing when it repeats', async () => {
    const t = await setup()
    await t.focus(t.group(500, 60).node)
    await t.keyboard(300)
    await t.scrolled(281)
    t.scrollTo.mockClear()
    await t.keyboard(300)
    await t.content(1200)
    expect(t.scrollTo).not.toHaveBeenCalled()
    await t.keyboard(340)
    expect(t.api().keyboardOverlap).toBe(340)
    expect(t.scrollTo.mock.calls).toEqual([[{ y: 321, animated: true }]])
  })

  it('follows a strength meter that appears under the field, but keeps the field in view', async () => {
    const t = await setup()
    const password = t.group(500, 60)
    await t.focus(password.node)
    await t.keyboard(300)
    await t.scrolled(281)
    password.rect.height = 110
    await t.content(1250)
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 331, animated: true })
    await t.scrolled(331)
    password.rect.height = 900
    await t.content(2050)
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 484, animated: true })
  })

  it('reserves nothing when the window itself resized', async () => {
    const t = await setup()
    await t.focus(t.group(100, 60).node)
    await t.keyboard(300)
    t.viewport.height = 295
    await t.layout()
    expect(t.api().keyboardOverlap).toBe(0)
  })

  it('reserves nothing when iOS reports a cross-fading keyboard at the top of the screen', async () => {
    const t = await setup()
    await t.focus(t.group(500, 60).node)
    await t.keyboard(667)
    expect(t.api().keyboardOverlap).toBe(0)
    expect(t.scrollTo).not.toHaveBeenCalled()
  })

  it('shows the label again when UIKit scrolled only the bare input into view', async () => {
    (Platform as { OS: string }).OS = 'ios'
    const t = await setup()
    await t.keyboard(300)
    await t.scrolled(300)
    await t.focus(t.group(290, 60).node)
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 274, animated: true })
    await t.scrolled(298)
    t.scrollTo.mockClear()
    await act(async () => t.listeners.keyboardDidShow({ endCoordinates: { screenY: 367, height: 300 } }))
    expect(t.scrollTo.mock.calls).toEqual([[{ y: 274, animated: true }]])
  })

  it('ignores a measurement that answers after blur', async () => {
    const t = await setup()
    const answers: Array<() => void> = []
    await t.focus(t.group(500, 60, answers).node)
    await t.keyboard(300)
    expect(answers).toHaveLength(1)
    await t.focus(null)
    await act(async () => answers.forEach((answer) => answer()))
    expect(t.scrollTo).not.toHaveBeenCalled()
  })

  it('returns from the reserve after the keyboard hides and unsubscribes on unmount', async () => {
    const t = await setup()
    await t.focus(t.group(500, 60).node)
    await t.keyboard(300)
    await t.scrolled(281)
    await t.hide()
    expect(t.api().keyboardOverlap).toBe(0)
    await t.content(700)
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 105, animated: true })
    await t.view.unmount()
    expect(Object.keys(t.listeners)).toHaveLength(0)
  })
})

describe('resolveRevealOffset', () => {
  const visibleHeight = 300
  const long = { top: 100, height: 1000 }
  const at = (offset: number, extra = {}) => resolveRevealOffset({ offset, visibleHeight, group: long, field: long, ...extra })

  it('does not move a group that is already visible', () => {
    expect(resolveRevealOffset({ offset: 50, visibleHeight, group: { top: 100, height: 60 } })).toBe(50)
  })

  it('shows the field when its group is taller than the screen', () => {
    const group = { top: 100, height: 500 }
    expect(resolveRevealOffset({ offset: 0, visibleHeight, group, field: { top: 520, height: 48 } })).toBe(284)
  })

  it('puts a field with a list under it at the top', () => {
    expect(resolveRevealOffset({ offset: 0, visibleHeight, group: { top: 200, height: 44 }, align: 'start' })).toBe(184)
  })

  it('leaves the reader where they are inside a long text', () => {
    expect(at(400)).toBe(400)
  })

  it('brings the tapped line of a long text above the keyboard', () => {
    // The line is 332 pt below the offset, and only 300 pt are left.
    expect(at(400, { caret: 732 })).toBe(464)
    expect(at(400, { caret: 500 })).toBe(400)
    // A tap outside the field says nothing about its caret.
    expect(at(400, { caret: 40 })).toBe(400)
  })

  it('follows a text that grows at its end, but not one edited in the middle', () => {
    expect(at(790, { previousEnd: 792 })).toBe(816)
    expect(at(400, { previousEnd: 792 })).toBe(400)
  })
})

describe('useKeyboardFieldReveal inside a container', () => {
  it('scrolls when a container has already made the whole reserve', async () => {
    const t = await setup()
    await t.focus(t.group(500, 60).node)
    t.viewport.height = 295
    await t.keyboard(300)
    expect(t.api().keyboardOverlap).toBe(0)
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 281, animated: true })
    jest.restoreAllMocks()
  })

  it('returns a form that the closing keyboard left scrolled past its end', async () => {
    const t = await setup()
    await t.focus(t.group(500, 60).node)
    t.viewport.height = 295
    await t.keyboard(300)
    await t.content(700)
    await t.scrolled(281)
    t.viewport.height = 595
    await t.hide()
    await t.layout()
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 105, animated: true })
    jest.restoreAllMocks()
  })

  it('follows the line being written in the middle of a long text', async () => {
    const t = await setup()
    const text = t.group(100, 1200)
    t.viewport.height = 295
    await t.keyboard(300)
    await act(async () => t.api().scrollProps.onTouchStart({ nativeEvent: { pageY: t.viewport.y + 200 } } as never))
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(text.node as never)
    await t.focus(text.node)
    text.rect.height += 400
    await t.content(1800)
    // The line moved from 200 to 600: 600 + 16 (half a line) + 16 (gap) - 295.
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 337, animated: true })
    jest.restoreAllMocks()
  })

  it('does not let a late blur clear the group focused since', async () => {
    const t = await setup()
    const [first, second] = [t.group(100, 60), t.group(500, 60)]
    await t.focus(first.node)
    await t.focus(second.node)
    await act(async () => t.api().releaseGroup(first.node))
    await t.keyboard(300)
    expect(t.scrollTo).toHaveBeenLastCalledWith({ y: 281, animated: true })
    jest.restoreAllMocks()
  })
})
