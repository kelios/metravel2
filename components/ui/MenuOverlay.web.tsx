import { Modal, Pressable, StyleSheet } from 'react-native'
import type { MenuOverlayProps } from '@/components/ui/MenuOverlay.types'
import { translate as i18nT } from '@/i18n'

export default function MenuOverlay({ visible, onRequestClose, children }: MenuOverlayProps) {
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
