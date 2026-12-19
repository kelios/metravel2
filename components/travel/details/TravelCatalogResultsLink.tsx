import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import type { Href } from 'expo-router'

import LinkPressable, { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable'
import { canTraverseToCatalog } from '@/utils/catalogReturnHistory'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'
import { globalFocusStyles } from '@/styles/globalFocus'
import { isSearchCatalogDocumentReturn } from '@/utils/catalogResultsHref'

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
  if (!href) return null
  const label = i18nT('travel:components.travel.details.TravelCatalogResultsLink.label')

  const ResultsLink = Platform.OS === 'web' && process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR === 'true'
    && isSearchCatalogDocumentReturn(href) ? Pressable : LinkPressable
  const hrefProps = { href: href as Href & string }
  return (
    <ResultsLink
      {...hrefProps}
      onPress={(event: LinkPressEvent) => {
        if (Platform.OS !== 'web' || !shouldHandleLinkClick(event) || !canTraverseToCatalog(href)) return
        event.preventDefault()
        window.history.back()
      }}
      accessibilityRole="link"
      accessibilityLabel={label}
      testID="catalog-results-link"
      style={[styles.link, globalFocusStyles.focusable]}
    >
      <View style={styles.row}>
        <Feather name="arrow-left" size={16} color={colors.primaryText} />
        <Text style={[styles.label, { color: colors.primaryText }]}>{label}</Text>
      </View>
    </ResultsLink>
  )
}

const styles = StyleSheet.create({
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
  },
})
