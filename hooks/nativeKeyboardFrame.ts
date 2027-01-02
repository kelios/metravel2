import type * as Native from './nativeKeyboardFrame.native'

export type KeyboardFrame = Native.KeyboardFrame

/** On web the overlap comes from `visualViewport` (`useWebKeyboardInset`). */
export const readKeyboardFrame: typeof Native.readKeyboardFrame = () => null
export const subscribeKeyboardFrame: typeof Native.subscribeKeyboardFrame = () => () => {}
export const currentKeyboardFrame: typeof Native.currentKeyboardFrame = () => null
