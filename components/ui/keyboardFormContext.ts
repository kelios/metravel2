import { createContext, type Ref } from 'react'
import type { ViewInstance, ViewProps } from 'react-native'

import type { KeyboardRevealOptions } from '@/hooks/useKeyboardFieldReveal.native'

export type KeyboardFieldGroupProps = ViewProps & {
  ref?: Ref<ViewInstance>
  /** `start`: a list opens under the field and needs the room below it. */
  align?: 'start'
}

export type KeyboardFormScroll = {
  focusGroup: (node: ViewInstance | null, options?: KeyboardRevealOptions) => void
  releaseGroup: (node: ViewInstance | null) => void
}

export type KeyboardFormContextValue = KeyboardFormScroll & {
  /** The innermost group takes the focus event; `null` keeps it from the form altogether. */
  claim: (node: ViewInstance | null, options?: KeyboardRevealOptions) => void
}

/** The nearest `KeyboardFormScrollView` (native only). */
export const KeyboardFormContext = createContext<KeyboardFormContextValue | null>(null)
