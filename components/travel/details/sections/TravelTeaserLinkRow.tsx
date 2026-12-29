import { memo, useMemo, type ComponentProps } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import type { Href } from 'expo-router'
import Feather from '@expo/vector-icons/Feather'

import LinkPressable, { type LinkPressEvent } from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'

const ROW_MIN_HEIGHT = 44
const ROW_MARGIN_BOTTOM = DESIGN_TOKENS.spacing.sm

type Props = {
  href: Href
  label: string
  icon: ComponentProps<typeof Feather>['name']
  onPress: (event: LinkPressEvent) => void
  testID: string
  rowTestID?: string
}

/**
 * Строка-вход в начале статьи (#3221 квесты, #3563 адвент): иконка, подпись в две
 * строки максимум и стрелка. Один вид на все такие входы — подряд они читаются
 * одним рядом подсказок, а не разными баннерами.
 */
function TravelTeaserLinkRow({ href, label, icon, onPress, testID, rowTestID }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])

  return (
    <LinkPressable
      href={href}
      onPress={onPress}
      style={styles.link}
      accessibilityLabel={label}
      testID={testID}
    >
      {({ pressed }) => (
        <View style={[styles.row, pressed && styles.rowPressed]} testID={rowTestID}>
          <Feather name={icon} size={18} color={colors.primaryDark} aria-hidden />
          <Text style={styles.label} numberOfLines={2}>{label}</Text>
          <Feather name="arrow-right" size={16} color={colors.primaryDark} aria-hidden />
        </View>
      )}
    </LinkPressable>
  )
}

const createStyles = (colors: ThemedColors) => StyleSheet.create({
  link: {
    alignSelf: 'stretch',
    marginBottom: ROW_MARGIN_BOTTOM,
    // Web: два входа делят один ряд поровну, пока каждому хватает 280 px.
    ...Platform.select({ web: { flexGrow: 1, flexShrink: 1, flexBasis: 280, minWidth: 0 }, default: {} }),
  },
  // Рамка и отклик нажатия живут на внутренней строке: стиль ссылки-ребёнка
  // `Link asChild` не может зависеть от состояния нажатия.
  row: {
    ...Platform.select({ web: { flexGrow: 1 }, default: {} }),
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
    minHeight: ROW_MIN_HEIGHT,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    borderRadius: DESIGN_TOKENS.radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundSecondary,
  },
  rowPressed: {
    opacity: 0.75,
  },
  label: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.text,
  },
})

export default memo(TravelTeaserLinkRow)
