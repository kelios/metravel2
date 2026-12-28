import { Platform, StyleSheet, Text, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { webAccessibilityProps } from '@/utils/webProps'

const entries = [
  { id: 'routes', href: '/search', label: 'navigationStatic:catalogEntry.routes' },
  { id: 'places', href: '/places', label: 'navigationStatic:breadcrumb.places' },
  { id: 'map', href: '/map', label: 'navigationStatic:breadcrumb.map' },
  { id: 'poland', href: '/search?countries=25', label: 'navigationStatic:catalogEntry.polandRoutes' },
] as const

type CatalogSurface = Exclude<(typeof entries)[number]['id'], 'poland'> | 'belarus'

type CatalogEntryLinksProps = {
  current: CatalogSurface
  /**
   * `inline` — компактные текстовые ссылки в ряду управления каталогом
   * (#3918): по виду не путаются с чипами-фильтрами и не занимают свой ряд.
   */
  variant?: 'pills' | 'inline'
}

export default function CatalogEntryLinks(props: CatalogEntryLinksProps) {
  return Platform.OS === 'web' ? <EntryLinks {...props} /> : null
}

function EntryLinks({ current, variant = 'pills' }: CatalogEntryLinksProps) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const inline = variant === 'inline'
  const pillColors = { backgroundColor: colors.surface, borderColor: colors.border }

  return (
    <View
      testID="catalog-entry-links"
      style={[styles.group, inline && styles.groupInline]}
      {...webAccessibilityProps({ role: 'navigation', 'aria-label': t('navigationStatic:bottomDock.moreSection.catalogs') })}
    >
      {entries.filter(({ id }) => id !== current).map(({ id, href, label }) => (
        <LinkPressable
          key={id}
          href={href}
          style={inline ? styles.linkInline : [styles.link, pillColors]}
          testID={`catalog-entry-${id}`}
        >
          <Text style={[inline && styles.linkInlineText, { color: colors.primaryText }]}>{t(label)}</Text>
        </LinkPressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.xs,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
  },
  groupInline: {
    // На 320 три ссылки не входят в одну строку: «Маршруты по Польше» срезалась
    // краем (#5411). Перенос включает только ограниченный родитель; в широком
    // ряду /search слот по-прежнему сжимается по содержимому.
    flexWrap: 'wrap',
    flexShrink: 1,
    maxWidth: '100%',
    gap: 0,
    paddingHorizontal: 0,
  },
  link: {
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    paddingHorizontal: DESIGN_TOKENS.spacing.sm,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.pill,
  },
  linkInline: {
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    maxWidth: '100%',
    flexShrink: 0,
    paddingHorizontal: DESIGN_TOKENS.spacing.xs,
    justifyContent: 'center',
  },
  linkInlineText: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    textDecorationLine: 'underline',
  },
})
