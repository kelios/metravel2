import { StyleSheet } from 'react-native'

import { getAboutStyles } from '@/components/about/aboutStyles'
import { getThemedColors } from '@/constants/designSystem'

it('gives both contact web columns a readable starting width and lets them wrap on narrow screens', () => {
  const styles = getAboutStyles(getThemedColors(false))
  const column = StyleSheet.flatten(styles.contactWebColumn)

  expect(StyleSheet.flatten(styles.contactWebColumns)).toMatchObject({
    flexDirection: 'row',
    flexWrap: 'wrap',
  })
  expect(column).toMatchObject({ flexGrow: 1, flexShrink: 1, minWidth: 0 })
  expect(column.flexBasis).toBeGreaterThanOrEqual(380)
})
