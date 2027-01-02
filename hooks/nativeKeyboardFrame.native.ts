import { Keyboard, Platform, type KeyboardEvent, type KeyboardMetrics } from 'react-native'

export type KeyboardFrame = { top: number; height: number }

/** The one reading of a keyboard event for the whole app (#5517). */
export function readKeyboardFrame(metrics: KeyboardMetrics | null | undefined): KeyboardFrame | null {
  // During a cross-fade iOS can report the entire screen as the keyboard.
  if (!metrics || (Platform.OS === 'ios' && metrics.screenY <= 0)) return null
  return { top: metrics.screenY, height: metrics.height }
}

/** The keyboard that is already open, e.g. left by the previous screen. */
export const currentKeyboardFrame = (): KeyboardFrame | null => readKeyboardFrame(Keyboard.metrics())

type Listener = (frame: KeyboardFrame | null, event?: KeyboardEvent) => void

/**
 * Reports the open keyboard at once and every later change.
 *
 * `early` adds the iOS "will" events: the caller moves together with the keyboard and hears
 * about the settled frame too, because UIKit scrolls a focused input in between.
 */
export function subscribeKeyboardFrame(listener: Listener, { early = false } = {}): () => void {
  const will = early && Platform.OS === 'ios'
  const show = (event: KeyboardEvent) => listener(readKeyboardFrame(event.endCoordinates), event)
  const hide = (event?: KeyboardEvent) => listener(null, event)
  const subscriptions = [
    ...(will ? [Keyboard.addListener('keyboardWillShow', show)] : []),
    Keyboard.addListener('keyboardDidShow', show),
    ...(will ? [Keyboard.addListener('keyboardWillHide', hide)] : []),
    // Also with `early`: a caller that mounts between the two events has read the leaving
    // keyboard from `metrics()` and would keep its reserve for good.
    Keyboard.addListener('keyboardDidHide', hide),
  ]
  listener(currentKeyboardFrame())
  return () => subscriptions.forEach((subscription) => subscription.remove())
}
