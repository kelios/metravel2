import type { ComponentType } from 'react'
import { View } from 'react-native'

import type { KeyboardFieldGroupProps, KeyboardFormScroll } from './keyboardFormContext'

/** The browser scrolls a focused field into view itself: on web these are the plain primitives. */
export { ScrollView as default } from 'react-native'
export const KeyboardFieldGroup = View as unknown as ComponentType<KeyboardFieldGroupProps>
export const useKeyboardFormScroll = (): KeyboardFormScroll | null => null
