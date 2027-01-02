import { useCallback, useEffect, useRef, useState } from 'react'
import {
  TextInput,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native'

import { subscribeKeyboardFrame } from './nativeKeyboardFrame'

/** Space between the revealed group and the edge of the visible area. */
const REVEAL_GAP = 16
/** Below this a scroll is measurement noise. */
const REVEAL_EPSILON = 1
/** One line of text around the caret. */
const CARET_LINE = 32

type Rect = { top: number; height: number }

type Measurable = {
  measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void
  measureLayout: (
    relativeTo: ViewInstance,
    onSuccess: (left: number, top: number, width: number, height: number) => void,
  ) => void
}

export type KeyboardRevealOptions = {
  /** `start` puts the group at the top, leaving room for a list that opens below it. */
  align?: 'start'
  /** Only this part of the group is the target: the caret line inside a WebView editor. */
  slice?: Rect
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** The offset at which the end of the rect touches the bottom of the visible area. */
const endOffset = (rect: Rect, visibleHeight: number) => rect.top + rect.height + REVEAL_GAP - visibleHeight

/**
 * The nearest offset that shows the group; the field wins when the group is taller than the screen.
 *
 * Text taller than the screen has no native caret position here, so two facts stand for it:
 * `caret` is where the person tapped, and `previousEnd` is the end offset before the text grew:
 * whoever was writing at the end stays at the end.
 */
export function resolveRevealOffset({ offset, visibleHeight, group, field, align, caret, previousEnd }: {
  offset: number
  visibleHeight: number
  group: Rect
  field?: Rect | null
  align?: 'start'
  caret?: number | null
  previousEnd?: number | null
}): number {
  const first = (rect: Rect) => Math.max(0, rect.top - REVEAL_GAP)
  const last = (rect: Rect) => endOffset(rect, visibleHeight)
  const fits = (rect: Rect) => last(rect) <= first(rect)
  if (align === 'start') return first(group)
  if (fits(group)) return clamp(offset, last(group), first(group))
  if (!field) return first(group)
  if (fits(field)) return clamp(first(group), last(field), first(field))
  if (typeof previousEnd === 'number' && offset >= previousEnd - CARET_LINE) return last(field)
  const tapped = typeof caret === 'number' && caret >= field.top && caret <= field.top + field.height
  const line = { top: (caret ?? 0) - CARET_LINE / 2, height: CARET_LINE }
  return clamp(tapped ? clamp(offset, last(line), first(line)) : offset, first(field), last(field))
}

/**
 * Keeps the focused group of a form above the keyboard.
 *
 * The window does not resize under the keyboard on either platform, and the keyboard may grow
 * while it is open (iOS replaces it with the strong password sheet). The hook is the only owner
 * of the scroll, and of the reserve that a surrounding `KeyboardAvoidingContainer` has not made:
 * `KeyboardAvoidingView` or `automaticallyAdjustKeyboardInsets` next to it would count the same
 * keyboard twice and push the field above the screen (#5398, #5517).
 */
export function useKeyboardFieldReveal() {
  const scrollRef = useRef<ScrollViewInstance>(null)
  const contentRef = useRef<ViewInstance>(null)
  const focused = useRef<({ node: ViewInstance } & KeyboardRevealOptions) | null>(null)
  const keyboardTop = useRef<number | null>(null)
  const viewportTop = useRef(0)
  const viewportHeight = useRef(0)
  const contentHeight = useRef<number | null>(null)
  const offset = useRef(0)
  const overlap = useRef(0)
  const caret = useRef<number | null>(null)
  const fieldEnd = useRef<number | null>(null)
  const fieldHeight = useRef<number | null>(null)
  const request = useRef(0)
  const [keyboardOverlap, setKeyboardOverlap] = useState(0)

  const reveal = useCallback(() => {
    const id = ++request.current
    const target = focused.current
    const content = contentRef.current ?? scrollRef.current?.getInnerViewRef?.()
    if (!target || !content || keyboardTop.current === null) return
    const { node, align, slice } = target
    const scrollToShow = (group: Rect, field: Rect | null) => {
      if (id !== request.current) return
      const visibleHeight = viewportHeight.current - overlap.current
      // Text typed at the tapped line pushes the caret down by the growth of the field.
      if (field && caret.current !== null && fieldHeight.current !== null) caret.current += field.height - fieldHeight.current
      fieldHeight.current = field && field.height
      const y = resolveRevealOffset({
        offset: offset.current, visibleHeight, group, field, align,
        caret: caret.current, previousEnd: fieldEnd.current,
      })
      fieldEnd.current = field && endOffset(field, visibleHeight)
      if (Math.abs(y - offset.current) > REVEAL_EPSILON) scrollRef.current?.scrollTo({ y, animated: true })
    }
    const measure = (view: unknown, done: (rect: Rect) => void) =>
      (view as Measurable).measureLayout(content as ViewInstance, (_left, top, _width, height) => done({ top, height }))
    measure(node, (rect) => {
      if (slice) return scrollToShow({ top: rect.top + slice.top, height: slice.height }, null)
      const input = TextInput.State.currentlyFocusedInput()
      if (!input) return scrollToShow(rect, null)
      measure(input, (field) => scrollToShow(rect, field))
    })
  }, [])

  const settle = useCallback(() => {
    if (keyboardTop.current !== null) return reveal()
    if (contentHeight.current === null) return
    // iOS keeps an offset past the end when the reserve goes away or the viewport grows back.
    const end = Math.max(0, contentHeight.current - viewportHeight.current)
    if (offset.current > end + REVEAL_EPSILON) scrollRef.current?.scrollTo({ y: end, animated: true })
  }, [reveal])

  const measureOverlap = useCallback(() => {
    const scroll = scrollRef.current as unknown as Measurable | null
    scroll?.measureInWindow((_x, y, _width, height) => {
      viewportTop.current = y
      viewportHeight.current = height
      overlap.current = keyboardTop.current === null ? 0 : Math.max(0, y + height - keyboardTop.current)
      setKeyboardOverlap(overlap.current)
      settle()
    })
  }, [settle])

  useEffect(() => {
    const unsubscribe = subscribeKeyboardFrame((frame) => {
      const top = frame?.top ?? null
      if (top === null && keyboardTop.current === null) return
      keyboardTop.current = top
      measureOverlap()
    }, { early: true })
    return () => {
      request.current += 1
      unsubscribe()
    }
  }, [measureOverlap])

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y
  }, [])

  const onTouchStart = useCallback((event: GestureResponderEvent) => {
    caret.current = event.nativeEvent.pageY - viewportTop.current + offset.current
  }, [])

  // The person moves the text themselves: the tapped line is no longer the target.
  const onScrollBeginDrag = useCallback(() => {
    caret.current = null
  }, [])

  const onLayout = useCallback((_event: LayoutChangeEvent) => measureOverlap(), [measureOverlap])

  // The reserve and a strength meter both change the content height, and only then is the target reachable.
  const onContentSizeChange = useCallback((_width: number, height: number) => {
    contentHeight.current = height
    settle()
  }, [settle])

  const focusGroup = useCallback((node: ViewInstance | null, options?: KeyboardRevealOptions) => {
    if (focused.current?.node !== node) fieldEnd.current = fieldHeight.current = null
    focused.current = node ? { node, ...options } : null
    reveal()
  }, [reveal])

  /** A late blur must not clear the group that has taken the focus since. */
  const releaseGroup = useCallback((node: ViewInstance | null) => {
    if (focused.current?.node === node) focusGroup(null)
  }, [focusGroup])

  return {
    contentRef,
    keyboardOverlap,
    scrollProps: {
      ref: scrollRef, onScroll, onLayout, onContentSizeChange, onTouchStart, onScrollBeginDrag, scrollEventThrottle: 16,
    },
    focusGroup,
    releaseGroup,
  }
}
