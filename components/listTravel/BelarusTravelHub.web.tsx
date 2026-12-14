import Feather from '@expo/vector-icons/Feather'
import { createElement, useMemo, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import EdgeFadeScrollRow from '@/components/ui/EdgeFadeScrollRow'
import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useBreakpoints } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout'
import { webAccessibilityProps } from '@/utils/webProps'
import CatalogEntryLinks from './CatalogEntryLinks'
import {
  BELARUS_HUB_FIRST_FRAME_CSS,
  BELARUS_HUB_LAYOUT,
  belarusHubLayoutMarker,
} from './belarusTravelHubLayout'
import {
  BELARUS_TRAVEL_CITY_LINKS,
  BELARUS_TRAVEL_THEME_LINKS,
  type BelarusTravelHubLink,
} from './belarusTravelHubModel'

type HeadingProps = {
  children: ReactNode
  level: 1 | 2
  style: Record<string, unknown>
  /** Метка блока раскладки по ширине: заголовок — DOM-тег, `dataSet` ему не передать. */
  bpLayout?: string
}

function Heading({ children, level, style, bpLayout }: HeadingProps) {
  const htmlStyle =
    typeof style.lineHeight === 'number'
      ? { ...style, lineHeight: `${style.lineHeight}px` }
      : style

  return createElement(`h${level}`, { style: htmlStyle, 'data-bp-layout': bpLayout }, children)
}

// Заголовок групп виден программам чтения и поиску, но не занимает строку.
const VISUALLY_HIDDEN: Record<string, unknown> = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0,0,0,0)',
  whiteSpace: 'nowrap',
  border: 0,
}

export default function BelarusTravelHub() {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  // До гидратации ширина равна 0, и сервер отдаёт телефонную шапку; широкую
  // первому кадру даёт `BELARUS_HUB_FIRST_FRAME_CSS` из того же реестра.
  const { isMobile } = useBreakpoints()
  const isWide = !isMobile
  const [leadExpanded, setLeadExpanded] = useState(false)
  // Развернуть описание можно только в широкой шапке: на телефоне оно и так целиком.
  const showFullLead = isWide && leadExpanded

  // Подборки и города — пилюли одного ряда: стрелка ведёт в тематическую
  // подборку, шеврон — в путеводитель по городу.
  const renderHubLink = (item: BelarusTravelHubLink, icon: 'arrow-right' | 'chevron-right') => {
    const title = t(item.titleKey)

    return (
      <LinkPressable key={item.href} href={item.href} style={styles.hubLink} accessibilityLabel={title}>
        <Text style={styles.hubLinkText} numberOfLines={1}>{title}</Text>
        <Feather name={icon} size={16} color={colors.primaryText} />
      </LinkPressable>
    )
  }

  return (
    <View style={styles.wrapper} testID="belarus-travel-seo-hub">
      <style>{BELARUS_HUB_FIRST_FRAME_CSS}</style>
      <View
        style={[styles.hero, breakpointStyle(BELARUS_HUB_LAYOUT, 'hero', isWide)]}
        {...breakpointLayoutProps(BELARUS_HUB_LAYOUT, 'hero')}
      >
        <View
          style={breakpointStyle(BELARUS_HUB_LAYOUT, 'eyebrow', isWide)}
          {...breakpointLayoutProps(BELARUS_HUB_LAYOUT, 'eyebrow')}
        >
          <Text style={styles.eyebrow}>{t('sharedStatic:travelsByHub.eyebrow')}</Text>
        </View>
        <Heading
          level={1}
          style={{
            ...styles.heroTitle,
            ...breakpointStyle(BELARUS_HUB_LAYOUT, 'title', isWide),
            // Развёрнутое описание (до 820 px) с коротким заголовком влезло бы в
            // одну строку: заголовок забирает строку, и текст встаёт под ним.
            ...(showFullLead ? styles.fullRow : null),
          } as Record<string, unknown>}
          bpLayout={belarusHubLayoutMarker('title')}
        >
          {t('sharedStatic:travelsByHub.title')}
        </Heading>
        <Text
          style={[
            styles.heroDescription,
            showFullLead ? styles.fullRow : breakpointStyle(BELARUS_HUB_LAYOUT, 'lead', isWide),
          ]}
          testID="belarus-hub-lead"
          {...(showFullLead ? null : breakpointLayoutProps(BELARUS_HUB_LAYOUT, 'lead'))}
        >
          {t('sharedStatic:travelsByHub.description')}
        </Text>
        {/* Развёрнутый текст уже ряда (читаемая ширина), поэтому перенос перед
            «Свернуть» задаёт явный разрыв, а не ширина текста. */}
        {showFullLead ? <View style={styles.rowBreak} /> : null}
        <Pressable
          accessibilityRole="button"
          // `accessibilityState.expanded` RN-Web в разметку не выводит.
          {...webAccessibilityProps({ 'aria-expanded': showFullLead })}
          onPress={() => setLeadExpanded((value) => !value)}
          style={[styles.leadToggle, breakpointStyle(BELARUS_HUB_LAYOUT, 'leadToggle', isWide)]}
          testID="belarus-hub-lead-toggle"
          {...breakpointLayoutProps(BELARUS_HUB_LAYOUT, 'leadToggle')}
        >
          <Text style={styles.leadToggleText}>
            {t(showFullLead ? 'sharedStatic:travelsByHub.descriptionLess' : 'sharedStatic:travelsByHub.descriptionMore')}
          </Text>
        </Pressable>
        <CatalogEntryLinks current="belarus" variant="adaptive" />
      </View>

      {/* Подборки, города и каталог — один ряд пилюль с прокруткой вбок, чтобы
          шапка хаба с быстрыми фильтрами занимала не больше трёх строк.
          Заголовки групп остаются в разметке для структуры страницы. */}
      <View style={styles.linksRow} testID="belarus-hub-links">
        <EdgeFadeScrollRow
          contentContainerStyle={styles.linksScroll}
          fadeColor={colors.background}
          fadeWidth={DESIGN_TOKENS.spacing.xxl}
          showWebEdgeChevron
        >
          <Heading level={2} style={VISUALLY_HIDDEN}>
            {t('sharedStatic:travelsByHub.themesHeading')}
          </Heading>
          {BELARUS_TRAVEL_THEME_LINKS.map((item) => renderHubLink(item, 'arrow-right'))}
          <View style={styles.groupDivider} aria-hidden />
          <Heading level={2} style={VISUALLY_HIDDEN}>
            {t('sharedStatic:travelsByHub.citiesHeading')}
          </Heading>
          {BELARUS_TRAVEL_CITY_LINKS.map((item) => renderHubLink(item, 'chevron-right'))}
        </EdgeFadeScrollRow>
      </View>

      <Heading level={2} style={VISUALLY_HIDDEN}>
        {t('sharedStatic:travelsByHub.catalogHeading')}
      </Heading>
    </View>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
      maxWidth: 1180,
      alignSelf: 'center',
      paddingTop: DESIGN_TOKENS.spacing.md,
      paddingBottom: DESIGN_TOKENS.spacing.sm,
      gap: DESIGN_TOKENS.spacing.sm,
    },
    // Направление, отступы сверху и снизу и зазор — в `BELARUS_HUB_LAYOUT`.
    hero: {
      paddingHorizontal: DESIGN_TOKENS.spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: DESIGN_TOKENS.radii.xl,
      backgroundColor: colors.surface,
    },
    eyebrow: {
      ...DESIGN_TOKENS.typography.scale.label,
      color: colors.primaryText,
      textTransform: 'uppercase',
    },
    heroTitle: {
      ...DESIGN_TOKENS.typography.scale.display,
      color: colors.text,
      margin: 0,
    },
    heroDescription: {
      ...DESIGN_TOKENS.typography.scale.body,
      color: colors.textMuted,
      maxWidth: 820,
    },
    // Развёрнутая широкая шапка: заголовок и описание — каждый в своей строке.
    fullRow: { flexBasis: '100%' },
    rowBreak: { flexBasis: '100%', height: 0 },
    leadToggle: {
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      justifyContent: 'center',
      cursor: 'pointer',
    },
    leadToggleText: {
      ...DESIGN_TOKENS.typography.scale.bodySmall,
      fontWeight: '600',
      color: colors.primaryText,
    },
    linksRow: {
      minWidth: 0,
    },
    linksScroll: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    groupDivider: {
      width: 1,
      alignSelf: 'stretch',
      marginVertical: DESIGN_TOKENS.spacing.xs,
      marginHorizontal: DESIGN_TOKENS.spacing.xxs,
      backgroundColor: colors.borderLight,
    },
    hubLink: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      gap: DESIGN_TOKENS.spacing.xxs,
      // Пилюля-ссылка сама является тач-таргетом, а её высота вытекала только из
      // паддингов и давала 36dp (#1297, замер на проде).
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      borderRadius: DESIGN_TOKENS.radii.pill,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.surface,
      cursor: 'pointer',
    },
    hubLinkText: {
      ...DESIGN_TOKENS.typography.scale.bodySmall,
      color: colors.primaryText,
    },
  })
