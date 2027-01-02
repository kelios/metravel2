import { useRef } from 'react'
import type { ViewInstance } from 'react-native'

import type { useKeyboardFieldReveal as useNativeKeyboardFieldReveal } from './useKeyboardFieldReveal.native'

type KeyboardFieldReveal = Omit<ReturnType<typeof useNativeKeyboardFieldReveal>, 'scrollProps'> & {
  scrollProps: Partial<ReturnType<typeof useNativeKeyboardFieldReveal>['scrollProps']>
}

const SCROLL_PROPS = {}
const focusGroup = () => {}

/** The browser scrolls a focused field into view itself. */
export function useKeyboardFieldReveal(): KeyboardFieldReveal {
  const contentRef = useRef<ViewInstance>(null)
  return { contentRef, keyboardOverlap: 0, scrollProps: SCROLL_PROPS, focusGroup, releaseGroup: focusGroup }
}
