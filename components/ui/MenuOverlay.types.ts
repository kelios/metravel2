import type { ReactNode, RefObject } from 'react'
import type { ViewInstance } from 'react-native'

export type MenuOverlayProps = {
  visible: boolean
  onRequestClose: () => void
  /** Native: called after the transported menu content is removed from the Paper host. */
  onClosed?: () => void
  accessibilityLabel: string
  initialFocusRef: RefObject<ViewInstance | null>
  returnFocusRef: RefObject<ViewInstance | null>
  restoreFocusRef: RefObject<boolean>
  /** Position a web menu over the page while keeping the page's ordinary Tab order. */
  webNonModal?: boolean
  /** Menu surface only. The overlay renders the dismiss backdrop as its sibling; do not wrap items in a Pressable. */
  children: ReactNode
}
