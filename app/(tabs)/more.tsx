import { useEffect, useState } from 'react'
import { Link, type Href } from 'expo-router'
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useLocalizedNavHref } from '@/hooks/useLocalizedNavHref'
import { translate as i18nT } from '@/i18n'
import { asBottomDimension, useScrollBottomPadding } from '@/components/layout/bottomChromeInset'
import { useScreenHeader } from '@/components/layout/ScreenHeaderContext'
import { BOTTOM_DOCK_ITEM_DEFS } from '@/components/layout/bottomDockItemDefs'
import { BOTTOM_DOCK_MORE_MENU_SECTIONS } from '@/components/layout/bottomDockModel'
import { webAccessibilityProps } from '@/utils/webProps'
import { routeMetadata } from '@/utils/seoRoutes/routeMetadata'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import { buildCanonicalUrl } from '@/utils/seo'
import { DEFAULT_OG_IMAGE_PATH, SOCIAL_IMAGE_WIDTH, SOCIAL_IMAGE_HEIGHT } from '@/utils/seoRoutes/staticRoutes'
import { ADVENT_ROUTE, isAdventEntryVisible } from '@/constants/advent'
import MoreMenuSearch, { MoreMenuNoResults } from '@/components/layout/MoreMenuSearch'
import { filterMoreMenuItems } from '@/components/layout/moreMenuSearchModel'

// Real prerendered destination for More before the optional sheet controller loads.
// Only ordinary existing public routes/labels; no role-specific actions/auth/menu model.
// #2779: набор — тот же, что у листа «Ещё» (`BOTTOM_DOCK_MORE_MENU_SECTIONS`):
// пункты дока, навигация и документы. Без JS остаются только переходы внутри
// сайта — пункты-действия (язык, тема) и внешние ссылки требуют приложения.
export default function MoreScreen() {
  const colors = useThemedColors()
  const localizeHref = useLocalizedNavHref()
  const title = BOTTOM_DOCK_ITEM_DEFS.find(item => item.isMore)!.label
  useScreenHeader({ title })
  const bottom = useScrollBottomPadding(DESIGN_TOKENS.spacing.lg)
  // #2866, #3481: «Адвент-календарь» — в анонсе и окне кампании; окно читается после
  // гидратации, чтобы статический HTML (один на весь год) совпал с первым рендером.
  const [adventVisible, setAdventVisible] = useState(false)
  const [query, setQuery] = useState('')
  useEffect(() => {
    setAdventVisible(isAdventEntryVisible())
  }, [])
  const links: { key: string; route: Href; label: string; accessibilityLabel?: string; hint?: string }[] = [
    ...BOTTOM_DOCK_ITEM_DEFS.filter(item => !item.isMore).map(item => ({ key: item.key, route: localizeHref(item.route), label: item.label, accessibilityLabel: item.accessibilityLabel })),
    ...BOTTOM_DOCK_MORE_MENU_SECTIONS.flatMap(section => section.items)
      .filter(item => item.route !== undefined && !item.external)
      .filter(item => item.route !== ADVENT_ROUTE || adventVisible)
      .map(item => ({ key: item.key, route: item.route as Href, label: item.label, accessibilityLabel: item.accessibilityLabel, hint: item.hint })),
  ]
  const visible = filterMoreMenuItems(links, query)
  return <>
    {Platform.OS === 'web' && <InstantSEO headKey="more" {...moreSeo()} />}
    <ScrollView keyboardShouldPersistTaps="handled" testID="more-navigation-page" contentContainerStyle={[styles.content, { paddingBottom: asBottomDimension(bottom) }]}>
    <MoreMenuSearch value={query} onChange={setQuery} testID="more-page-search" />
    <View {...(Platform.OS === 'web' ? webAccessibilityProps({ role: 'navigation' }) : null)} accessibilityLabel={title} style={styles.links}>
      {visible.map(item => <Link key={String(item.route)} href={item.route} style={[styles.link, { borderColor: colors.borderLight, color: colors.text }]}><Text>{item.label}</Text></Link>)}
    </View>
    {visible.length === 0 && <MoreMenuNoResults />}
    </ScrollView>
  </>
}
const styles = StyleSheet.create({
  content: { padding: DESIGN_TOKENS.spacing.lg }, links: { gap: DESIGN_TOKENS.spacing.sm },
  link: { padding: DESIGN_TOKENS.spacing.md, minHeight: DESIGN_TOKENS.touchTarget.minHeight, borderWidth: StyleSheet.hairlineWidth, borderRadius: DESIGN_TOKENS.radii.sm },
})

// #2740: head статического HTML объявляет маршрут (Expo SDK 58 пишет его из
// generateMetadata, helmet в экспорт больше не попадает); строки те же, что у экрана.
function moreSeo() {
  return {
    title: `${i18nT('navigationStatic:components.layout.bottomDockModel.esche_6ad6f662')} | MeTravel`,
    description: i18nT('seoStatic:root.default.description'),
    canonical: buildCanonicalUrl('/more'),
    robots: 'noindex, follow',
    ogType: 'website' as const,
    image: DEFAULT_OG_IMAGE_PATH,
    imageWidth: SOCIAL_IMAGE_WIDTH,
    imageHeight: SOCIAL_IMAGE_HEIGHT,
  }
}

export function generateMetadata() {
  return routeMetadata(moreSeo())
}
