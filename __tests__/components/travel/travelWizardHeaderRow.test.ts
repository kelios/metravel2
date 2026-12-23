import { StyleSheet } from 'react-native'

import { createWizardHeaderStyles } from '@/components/travel/travelWizardHeaderStyles'
import { getThemedColors } from '@/hooks/useTheme'

describe('TravelWizardHeader action row', () => {
  it('gives back and primary the same height on the desktop row', () => {
    const styles = createWizardHeaderStyles(getThemedColors(false))
    const back = StyleSheet.flatten(styles.backButton)
    const primary = StyleSheet.flatten(styles.actionButton)
    expect(back.minHeight).toBe(48)
    expect(primary.minHeight).toBe(back.minHeight)
    expect(StyleSheet.flatten(styles.belowProgressRow).alignItems).toBe('stretch')
    expect(StyleSheet.flatten(styles.belowProgressRight).alignItems).toBe('stretch')
  })
})
