import { Platform, StyleSheet, Text, View } from 'react-native'

import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useBreakpoints } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout'
import { webAccessibilityProps } from '@/utils/webProps'
import { CATALOG_ENTRY_LINKS_LAYOUT } from './catalogEntryLinksLayout'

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
   * `adaptive` — чипы на телефоне и текстовые ссылки с 768 px (шапка хаба
   * `/travelsby`). Статический HTML несёт телефонную сторону, поэтому экран с
   * этим режимом сам выводит `CATALOG_ENTRY_LINKS_FIRST_FRAME_CSS`
   * (`catalogEntryLinksLayout.ts`) — иначе на широком экране первый кадр с чипами.
   */
  variant?: 'pills' | 'inline' | 'adaptive'
}

export default function CatalogEntryLinks({ current, variant = 'pills' }: CatalogEntryLinksProps) {
  if (Platform.OS !== 'web') return null
  // Ширину читает только адаптивный режим: остальным поверхностям подписка не нужна.
  return variant === 'adaptive'
    ? <AdaptiveEntryLinks current={current} />
    : <EntryLinks current={current} inline={variant === 'inline'} />
}

function AdaptiveEntryLinks({ current }: Pick<CatalogEntryLinksProps, 'current'>) {
  const { isMobile } = useBreakpoints()
  return <EntryLinks current={current} inline={false} adaptiveWide={!isMobile} />
}

type EntryLinksProps = Pick<CatalogEntryLinksProps, 'current'> & {
  inline: boolean
  /** Задан только в адаптивном режиме: стили и метки первого кадра идут из реестра. */
  adaptiveWide?: boolean
}

function EntryLinks({ current, inline, adaptiveWide }: EntryLinksProps) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const adaptive = adaptiveWide !== undefined
  const layoutStyle = (key: keyof typeof CATALOG_ENTRY_LINKS_LAYOUT.blocks) =>
    adaptive ? breakpointStyle(CATALOG_ENTRY_LINKS_LAYOUT, key, adaptiveWide) : null
  const layoutProps = (key: keyof typeof CATALOG_ENTRY_LINKS_LAYOUT.blocks) =>
    adaptive ? breakpointLayoutProps(CATALOG_ENTRY_LINKS_LAYOUT, key) : null
  const pillColors = { backgroundColor: colors.surface, borderColor: colors.border }

  return (
    <View
      testID="catalog-entry-links"
      style={[styles.group, inline && styles.groupInline, layoutStyle('group')]}
      {...layoutProps('group')}
      {...webAccessibilityProps({ role: 'navigation', 'aria-label': t('navigationStatic:bottomDock.moreSection.catalogs') })}
    >
      {entries.filter(({ id }) => id !== current).map(({ id, href, label }) => (
        <LinkPressable
          key={id}
          href={href}
          style={inline ? styles.linkInline : [styles.link, pillColors, layoutStyle('link')]}
          testID={`catalog-entry-${id}`}
          {...layoutProps('link')}
        >
          <Text
            style={[inline && styles.linkInlineText, { color: colors.primaryText }, layoutStyle('linkText')]}
            {...layoutProps('linkText')}
          >
            {t(label)}
          </Text>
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
