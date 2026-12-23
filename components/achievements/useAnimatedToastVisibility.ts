import { useCallback, useEffect, useRef } from 'react'
import { Animated } from 'react-native'
import { ANIMATION_NATIVE_DRIVER, useReduceMotion } from '@/hooks/useReduceMotion'

type Options<T> = {
  onDismiss: (shown: T) => void
  onElapsed?: (shown: T) => void
  inlineQueue?: unknown
  seen?: unknown
}
const VISIBLE_MS = 4500

/** Shared animation lifetime; the caller owns what is queued/announced. */
export function useAnimatedToastVisibility<T>(current: T | null, options: Options<T>) {
  const reduce = useReduceMotion()
  const opacity = useRef(new Animated.Value(0)).current
  const translateY = useRef(new Animated.Value(-16)).current
  const callbacks = useRef(options)
  callbacks.current = options
  const controller = useRef<((manual: boolean) => void) | null>(null)
  const { inlineQueue, seen } = options
  useEffect(() => {
    if (current === null) return
    let alive = true
    let closing = false
    let exit: Animated.CompositeAnimation | undefined
    const entrance = reduce ? undefined : Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: ANIMATION_NATIVE_DRIVER }),
      Animated.spring(translateY, { toValue: 0, useNativeDriver: ANIMATION_NATIVE_DRIVER, damping: 14 }),
    ])
    if (entrance) entrance.start()
    else { opacity.setValue(1); translateY.setValue(0) }
    const finish = () => {
      if (!alive) return
      alive = false
      callbacks.current.onDismiss(current)
    }
    const close = (manual: boolean) => {
      if (!alive || closing) return
      closing = true
      entrance?.stop()
      if (reduce) { opacity.setValue(0); finish(); return }
      exit = manual
        ? Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: ANIMATION_NATIVE_DRIVER })
        : Animated.parallel([
          Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: ANIMATION_NATIVE_DRIVER }),
          Animated.timing(translateY, { toValue: -16, duration: 220, useNativeDriver: ANIMATION_NATIVE_DRIVER }),
        ])
      exit.start(finish)
    }
    controller.current = close
    const timer = setTimeout(() => {
      if (!alive) return
      if (callbacks.current.onElapsed) callbacks.current.onElapsed(current)
      else close(false)
    }, VISIBLE_MS)
    return () => {
      alive = false // stop() may synchronously invoke the completion callback.
      controller.current = null
      clearTimeout(timer)
      entrance?.stop()
      exit?.stop()
    }
  }, [current, inlineQueue, seen, opacity, translateY, reduce])
  const dismiss = useCallback(() => controller.current?.(true), [])
  return { opacity, translateY, dismiss }
}
