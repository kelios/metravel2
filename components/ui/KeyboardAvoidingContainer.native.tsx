import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { LayoutAnimation, View, type KeyboardEvent, type LayoutChangeEvent, type ViewInstance, type ViewProps } from 'react-native'

import { subscribeKeyboardFrame } from '@/hooks/nativeKeyboardFrame'
import { KeyboardFormContext } from './keyboardFormContext'

/** Under this height a header, a pinned footer and one field no longer fit together. */
const COMPACT_HEIGHT = 320

const KeyboardCompactContext = createContext(false)

/** True while the keyboard leaves so little room that pinned actions must give it to the field. */
export const useKeyboardCompact = () => useContext(KeyboardCompactContext)

/**
 * The only bottom reserve under the keyboard, on both platforms (#5517).
 *
 * It measures its own frame in the window, so a header above it, a safe area below it and a
 * window that did resize are all accounted for. `KeyboardAvoidingView` compares a frame relative
 * to the parent with a keyboard position on the screen and under-compensates below a header.
 *
 * The container fills its parent and sits inside the safe area. Not for `pageSheet`/`formSheet`
 * modals: their window starts below the top of the screen (`guard:keyboard-avoidance`).
 */
export default function KeyboardAvoidingContainer({ style, onLayout, onFocus, children, ...props }: ViewProps) {
  const outerForm = useContext(KeyboardFormContext)
  const container = useRef<ViewInstance>(null)
  const keyboard = useRef<{ top: number | null; event?: KeyboardEvent }>({ top: null })
  const request = useRef(0)
  const applied = useRef(0)
  const [state, setState] = useState({ overlap: 0, compact: false })

  const apply = useCallback((overlap: number, compact: boolean) => {
    if (applied.current !== overlap) {
      const { duration = 0, easing } = keyboard.current.event ?? {}
      if (duration && easing) {
        LayoutAnimation.configureNext({
          duration: Math.max(10, duration),
          update: { duration: Math.max(10, duration), type: LayoutAnimation.Types[easing] ?? 'keyboard' },
        })
      }
    }
    applied.current = overlap
    setState((prev) => (prev.overlap === overlap && prev.compact === compact ? prev : { overlap, compact }))
  }, [])

  const measure = useCallback(() => {
    const id = ++request.current
    if (keyboard.current.top === null) return apply(0, false)
    container.current?.measureInWindow((_x, y, _width, height) => {
      const { top } = keyboard.current
      if (id !== request.current || top === null) return
      const overlap = Math.max(0, y + height - top)
      apply(overlap, overlap > 0 && height - overlap < COMPACT_HEIGHT)
    })
  }, [apply])

  useEffect(() => {
    const unsubscribe = subscribeKeyboardFrame((frame, event) => {
      // The hiding event too: the form comes down with the keyboard, not ahead of it.
      keyboard.current = { top: frame?.top ?? null, event }
      measure()
    }, { early: true })
    return () => {
      request.current += 1
      unsubscribe()
    }
  }, [measure])

  return (
    <View
      {...props}
      ref={container}
      collapsable={false}
      onLayout={(event: LayoutChangeEvent) => {
        measure()
        onLayout?.(event)
      }}
      // A container inside a form belongs to a window above it. React delivers the focus to that
      // form as well, and it must not scroll under the window.
      onFocus={(event) => {
        outerForm?.claim(null)
        onFocus?.(event)
      }}
      style={[style, state.overlap > 0 && { paddingBottom: state.overlap }]}
    >
      <KeyboardFormContext.Provider value={null}>
        <KeyboardCompactContext.Provider value={state.compact}>{children}</KeyboardCompactContext.Provider>
      </KeyboardFormContext.Provider>
    </View>
  )
}
