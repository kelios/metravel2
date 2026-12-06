import { useLayoutEffect, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Modal, Pressable, StyleSheet } from 'react-native'
import type { MenuOverlayProps } from '@/components/ui/MenuOverlay.types'
import { translate as i18nT } from '@/i18n'
import { DESIGN_TOKENS } from '@/constants/designSystem'

const WEB_POPOVER_STYLE = {
  position: 'fixed',
  inset: 0,
  zIndex: DESIGN_TOKENS.zIndex.popover,
} as const

function NonModalMenu({
  onRequestClose, initialFocusRef, returnFocusRef, restoreFocusRef, children,
}: MenuOverlayProps) {
  useLayoutEffect(() => {
    restoreFocusRef.current = true
    initialFocusRef.current?.focus()
  }, [initialFocusRef, restoreFocusRef])

  const dismiss = () => {
    if (restoreFocusRef.current) returnFocusRef.current?.focus()
    onRequestClose()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      dismiss()
    } else if (event.key === 'Tab') {
      // Start the ordinary browser Tab transition at the trigger. Menu items
      // are in a portal at the end of the document rather than next to it.
      dismiss()
    }
  }

  return createPortal(
    <div style={WEB_POPOVER_STYLE} onKeyDown={onKeyDown}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={dismiss}
        aria-hidden
        tabIndex={-1}
        testID="menu-overlay-backdrop"
      />
      {children}
    </div>,
    document.body,
  )
}

export default function MenuOverlay(props: MenuOverlayProps) {
  const { visible, onRequestClose, children, webNonModal } = props
  if (webNonModal) {
    return visible && typeof document !== 'undefined' ? <NonModalMenu {...props} /> : null
  }
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onRequestClose}
        accessibilityRole="button"
        accessibilityLabel={i18nT('common:action.closeMenu')}
        testID="menu-overlay-backdrop"
      />
      {children}
    </Modal>
  )
}
