import { Platform, StyleSheet } from 'react-native'

import { createWizardHeaderStyles } from '@/components/travel/travelWizardHeaderStyles'
import { getThemedColors } from '@/hooks/useTheme'

describe('TravelWizardHeader action row', () => {
  it('gives back and primary the same height on the desktop row', () => {
    const os = Platform.OS
    Platform.OS = 'web'
    try {
      const styles = createWizardHeaderStyles(getThemedColors(false))
      const back = StyleSheet.flatten(styles.backButton)
      const primary = StyleSheet.flatten(styles.actionButton)
      expect(back.minHeight).toBe(48)
      expect(primary.minHeight).toBe(back.minHeight)
      // «⋯» рядом с «Сохранить»: одна высота на десктопе, на телефоне обе иконки 44.
      expect(StyleSheet.flatten(styles.iconButton).height).toBe(primary.minHeight)
      expect(StyleSheet.flatten([styles.iconButton, styles.iconButtonMobile]).height).toBe(44)
      expect(StyleSheet.flatten(styles.belowProgressRow).alignItems).toBe('stretch')
      expect(StyleSheet.flatten(styles.belowProgressRight).alignItems).toBe('stretch')
    } finally { Platform.OS = os }
  })

  it('preserves the original native header geometry (#5348 is web-only)', () => {
    const os = Platform.OS
    Platform.OS = 'ios'
    try {
      const styles = createWizardHeaderStyles(getThemedColors(false))
      expect(StyleSheet.flatten(styles.backButton).minHeight).toBe(44)
      expect(StyleSheet.flatten(styles.iconButton).height).toBe(44)
      expect(StyleSheet.flatten(styles.backButton).alignSelf).toBeUndefined()
      expect(StyleSheet.flatten(styles.belowProgressRow).alignItems).toBe('center')
      expect(StyleSheet.flatten(styles.belowProgressRight).alignItems).toBe('center')
    } finally { Platform.OS = os }
  })
})
