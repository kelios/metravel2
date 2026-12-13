import Feather from '@expo/vector-icons/Feather'
import { createElement, useMemo, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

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

  const renderThemeLink = (item: BelarusTravelHubLink) => {
    const title = t(item.titleKey)
    const description = item.descriptionKey ? t(item.descriptionKey) : null

    return (
      <LinkPressable key={item.href} href={item.href} style={styles.themeCard} accessibilityLabel={title}>
        <View style={styles.linkTitleRow}>
          <Text style={styles.themeCardTitle}>{title}</Text>
          <Feather name="arrow-right" size={18} color={colors.primaryText} />
        </View>
        {description ? <Text style={styles.themeCardDescription}>{description}</Text> : null}
      </LinkPressable>
    )
  }

  const renderCityLink = (item: BelarusTravelHubLink) => {
    const title = t(item.titleKey)

    return (
      <LinkPressable key={item.href} href={item.href} style={styles.cityLink} accessibilityLabel={title}>
        <Text style={styles.cityLinkText}>{title}</Text>
        <Feather name="chevron-right" size={16} color={colors.primaryText} />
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

      <View style={styles.section}>
        <Heading level={2} style={styles.sectionTitle as Record<string, unknown>}>
          {t('sharedStatic:travelsByHub.themesHeading')}
        </Heading>
        <View style={styles.themeGrid}>{BELARUS_TRAVEL_THEME_LINKS.map(renderThemeLink)}</View>
      </View>

      <View style={styles.section}>
        <Heading level={2} style={styles.sectionTitle as Record<string, unknown>}>
          {t('sharedStatic:travelsByHub.citiesHeading')}
        </Heading>
        <View style={styles.cityLinks}>{BELARUS_TRAVEL_CITY_LINKS.map(renderCityLink)}</View>
      </View>

      <View style={styles.catalogIntro}>
        <Heading level={2} style={styles.catalogTitle as Record<string, unknown>}>
          {t('sharedStatic:travelsByHub.catalogHeading')}
        </Heading>
        <Text style={styles.catalogDescription}>
          {t('sharedStatic:travelsByHub.catalogDescription')}
        </Text>
      </View>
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
      paddingBottom: DESIGN_TOKENS.spacing.lg,
      gap: DESIGN_TOKENS.spacing.lg,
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
    section: {
      gap: DESIGN_TOKENS.spacing.sm,
    },
    sectionTitle: {
      ...DESIGN_TOKENS.typography.scale.h2,
      color: colors.text,
      margin: 0,
    },
    themeGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.sm,
    },
    themeCard: {
      minWidth: 240,
      flexBasis: 260,
      flexGrow: 1,
      padding: DESIGN_TOKENS.spacing.md,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: DESIGN_TOKENS.radii.lg,
      backgroundColor: colors.backgroundSecondary,
      gap: DESIGN_TOKENS.spacing.xs,
      cursor: 'pointer',
    },
    linkTitleRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: DESIGN_TOKENS.spacing.sm,
    },
    themeCardTitle: {
      ...DESIGN_TOKENS.typography.scale.h3,
      color: colors.text,
      flex: 1,
    },
    themeCardDescription: {
      ...DESIGN_TOKENS.typography.scale.bodySmall,
      color: colors.textMuted,
    },
    cityLinks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    cityLink: {
      flexDirection: 'row',
      alignItems: 'center',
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
    cityLinkText: {
      ...DESIGN_TOKENS.typography.scale.bodySmall,
      color: colors.primaryText,
    },
    catalogIntro: {
      paddingTop: DESIGN_TOKENS.spacing.xs,
      gap: DESIGN_TOKENS.spacing.xxs,
    },
    catalogTitle: {
      ...DESIGN_TOKENS.typography.scale.h2,
      color: colors.text,
      margin: 0,
    },
    catalogDescription: {
      ...DESIGN_TOKENS.typography.scale.bodySmall,
      color: colors.textMuted,
    },
  })
