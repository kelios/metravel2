import { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'

import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { globalFocusStyles } from '@/styles/globalFocus'

type Props = {
  href: string | null
}

/**
 * #3625: явный возврат в выдачу, из которой открыли статью.
 * Адрес уже в `href`, поэтому новая вкладка статьи не теряет страну, спутника,
 * город, текст и сортировку. Прямой вход передаёт `href=null` и ничего не рисует.
 */
export function TravelCatalogResultsLink({ href }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  if (!href) return null
  const label = i18nT('travel:components.travel.details.TravelCatalogResultsLink.label')

  return (
    <LinkPressable
      href={href as Href}
      accessibilityLabel={label}
      testID="catalog-results-link"
      style={[styles.link, globalFocusStyles.focusable]}
    >
      <View style={styles.row}>
        <Feather name="arrow-left" size={16} color={colors.primary} />
        <Text style={styles.label}>{label}</Text>
      </View>
    </LinkPressable>
  )
}

const createStyles = (colors: ThemedColors) => StyleSheet.create({
  link: {
    alignSelf: 'flex-start',
    marginBottom: DESIGN_TOKENS.spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs,
    minHeight: 44,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
  },
  label: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.primary,
  },
})
