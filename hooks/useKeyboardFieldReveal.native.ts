import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Keyboard,
  Platform,
  type KeyboardEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native'

/** Space between the revealed group and the edge of the visible area. */
const REVEAL_GAP = 16
/** Below this a scroll is measurement noise. */
const REVEAL_EPSILON = 1

type WindowMeasurable = {
  measureInWindow: (callback: (x: number, y: number, width: number, height: number) => void) => void
}

/**
 * Keeps the focused group of a full-screen form above the keyboard.
 *
 * The root window does not resize under the keyboard on either platform, and the
 * keyboard may grow while it is open (iOS replaces it with the strong password
 * sheet). The hook is the only owner of both the bottom reserve and the scroll:
 * `KeyboardAvoidingView` or `automaticallyAdjustKeyboardInsets` next to it would
 * reserve the same keyboard twice and push the field above the screen (#5398).
 *
 * `useSoftKeyboardInset` answers only how high the keyboard is, and
 * `useQuestKeyboardReveal` is tied to quest steps and answer feedback, on web too.
 * One shared primitive for all forms is #5517.
 */
export function useKeyboardFieldReveal() {
  const scrollRef = useRef<ScrollViewInstance>(null)
  const contentRef = useRef<ViewInstance>(null)
  const focusedGroup = useRef<ViewInstance | null>(null)
  const keyboardTop = useRef<number | null>(null)
  const viewportHeight = useRef(0)
  const offset = useRef(0)
  const overlap = useRef(0)
  const request = useRef(0)
  const [keyboardOverlap, setKeyboardOverlap] = useState(0)

  const reveal = useCallback(() => {
    const id = ++request.current
    const group = focusedGroup.current
    const content = contentRef.current
    if (!group || !content || overlap.current <= 0) return
    group.measureLayout(content, (_left, top, _width, height) => {
      if (id !== request.current) return
      const visibleHeight = viewportHeight.current - overlap.current
      // The bottom of the group (a strength meter, an error) is shown, but never at the cost of its field.
      const y = Math.min(
        Math.max(offset.current, top + height + REVEAL_GAP - visibleHeight),
        Math.max(0, top - REVEAL_GAP),
      )
      if (Math.abs(y - offset.current) > REVEAL_EPSILON) scrollRef.current?.scrollTo({ y, animated: true })
    })
  }, [])

  const measureOverlap = useCallback(() => {
    const scroll = scrollRef.current as unknown as WindowMeasurable | null
    scroll?.measureInWindow((_x, y, _width, height) => {
      viewportHeight.current = height
      overlap.current = keyboardTop.current === null ? 0 : Math.max(0, y + height - keyboardTop.current)
      setKeyboardOverlap(overlap.current)
      reveal()
    })
  }, [reveal])

  useEffect(() => {
    const show = ({ endCoordinates }: Pick<KeyboardEvent, 'endCoordinates'>) => {
      // With cross-fade transitions iOS reports the keyboard at the top of the screen.
      keyboardTop.current = endCoordinates.screenY > 0 ? endCoordinates.screenY : null
      measureOverlap()
    }
    const hide = () => {
      keyboardTop.current = null
      measureOverlap()
    }
    const metrics = Keyboard.metrics()
    if (metrics) show({ endCoordinates: metrics })
    const ios = Platform.OS === 'ios'
    const subscriptions = [
      // On focus UIKit scrolls the bare input into view after our own scroll, so iOS repeats
      // the reveal once the keyboard has settled.
      ...(ios ? [Keyboard.addListener('keyboardWillShow', show)] : []),
      Keyboard.addListener('keyboardDidShow', show),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', hide),
    ]
    return () => {
      request.current += 1
      subscriptions.forEach((subscription) => subscription.remove())
    }
  }, [measureOverlap])

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y
  }, [])

  const onLayout = useCallback((_event: LayoutChangeEvent) => measureOverlap(), [measureOverlap])

  // The reserve and a strength meter both change the content height, and only then is the target reachable.
  const onContentSizeChange = useCallback((_width: number, height: number) => {
    if (overlap.current > 0) return reveal()
    const end = Math.max(0, height - viewportHeight.current)
    if (offset.current > end + REVEAL_EPSILON) scrollRef.current?.scrollTo({ y: end, animated: true })
  }, [reveal])

  const focusGroup = useCallback((group: ViewInstance | null) => {
    focusedGroup.current = group
    reveal()
  }, [reveal])

  return {
    contentRef,
    keyboardOverlap,
    scrollProps: { ref: scrollRef, onScroll, onLayout, onContentSizeChange, scrollEventThrottle: 16 },
    focusGroup,
  }
}
