import Feather from '@expo/vector-icons/Feather'
import { createElement, useContext, useMemo, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import Button from '@/components/ui/Button'
import LinkPressable from '@/components/ui/LinkPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useTranslation } from '@/i18n/LocaleProvider'
import { useBreakpoints } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { breakpointLayoutProps, breakpointStyle } from '@/utils/breakpointLayout'
import CatalogControlsRow from './CatalogControlsRow'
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
import { CatalogHubControlsContext, type BelarusTravelHubProps } from './catalogHubControlsContext'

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

// Заголовок каталога виден программам чтения и поиску, но не занимает строку.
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

/**
 * Шапка каталога `/travelsby` — заголовок и одна лента управления: «Идеи и города»,
 * город отправления и быстрые фильтры каталога. Описание, подборки, путеводители
 * и ссылки на соседние каталоги раскрываются под строкой. Панель всегда в разметке
 * (скрыта, а не размонтирована): статический HTML несёт все ссылки хаба.
 */
export default function BelarusTravelHub({ topicsOpen, onTopicsToggle }: BelarusTravelHubProps) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  // До гидратации ширина равна 0, и сервер отдаёт телефонную шапку; широкую
  // первому кадру даёт `BELARUS_HUB_FIRST_FRAME_CSS` из того же реестра.
  const { isMobile } = useBreakpoints()
  const isWide = !isMobile
  const controls = useContext(CatalogHubControlsContext)

  // Стрелка ведёт в тематическую подборку, шеврон — в путеводитель по городу.
  const renderHubLink = (item: BelarusTravelHubLink, icon: 'arrow-right' | 'chevron-right') => {
    const title = t(item.titleKey)

    return (
      <LinkPressable key={item.href} href={item.href} style={styles.hubLink} accessibilityLabel={title}>
        <Text style={styles.hubLinkText}>{title}</Text>
        <Feather name={icon} size={16} color={colors.primaryText} />
      </LinkPressable>
    )
  }

  return (
    <View testID="belarus-travel-seo-hub">
      <style>{BELARUS_HUB_FIRST_FRAME_CSS}</style>
      <View
        style={breakpointStyle(BELARUS_HUB_LAYOUT, 'row', isWide)}
        {...breakpointLayoutProps(BELARUS_HUB_LAYOUT, 'row')}
      >
        <Heading
          level={1}
          style={{ ...styles.title, ...breakpointStyle(BELARUS_HUB_LAYOUT, 'title', isWide) } as Record<string, unknown>}
          bpLayout={belarusHubLayoutMarker('title')}
        >
          {t('sharedStatic:travelsByHub.title')}
        </Heading>
        <View
          style={[styles.controls, breakpointStyle(BELARUS_HUB_LAYOUT, 'controls', isWide)]}
          {...breakpointLayoutProps(BELARUS_HUB_LAYOUT, 'controls')}
        >
          <CatalogControlsRow
            singleRail
            leading={
              <Button
                size="sm"
                variant="soft"
                label={t('sharedStatic:travelsByHub.topicsToggle')}
                expanded={topicsOpen}
                onPress={onTopicsToggle}
                trailingIcon={<Feather name={topicsOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primaryText} />}
                testID="belarus-hub-topics-toggle"
              />
            }
            origin={controls?.origin}
            filters={controls?.filters}
          />
        </View>
      </View>

      <View style={[styles.panel, !topicsOpen && styles.panelClosed]} testID="belarus-hub-topics">
        <Text style={styles.lead} testID="belarus-hub-lead">{t('sharedStatic:travelsByHub.description')}</Text>
        <Heading level={2} style={styles.groupTitle as Record<string, unknown>}>
          {t('sharedStatic:travelsByHub.themesHeading')}
        </Heading>
        <View style={styles.links}>{BELARUS_TRAVEL_THEME_LINKS.map((item) => renderHubLink(item, 'arrow-right'))}</View>
        <Heading level={2} style={styles.groupTitle as Record<string, unknown>}>
          {t('sharedStatic:travelsByHub.citiesHeading')}
        </Heading>
        <View style={styles.links}>{BELARUS_TRAVEL_CITY_LINKS.map((item) => renderHubLink(item, 'chevron-right'))}</View>
        <CatalogEntryLinks current="belarus" variant="inline" />
      </View>

      <Heading level={2} style={VISUALLY_HIDDEN}>
        {t('sharedStatic:travelsByHub.catalogHeading')}
      </Heading>
    </View>
  )
}

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    title: {
      ...DESIGN_TOKENS.typography.scale.h2,
      color: colors.text,
      margin: 0,
      flexShrink: 0,
    },
    controls: {
      minWidth: 0,
    },
    panel: {
      gap: DESIGN_TOKENS.spacing.xs,
      padding: DESIGN_TOKENS.spacing.md,
      marginBottom: DESIGN_TOKENS.spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: DESIGN_TOKENS.radii.lg,
      backgroundColor: colors.surface,
    },
    panelClosed: {
      display: 'none',
    },
    lead: {
      ...DESIGN_TOKENS.typography.scale.body,
      color: colors.textMuted,
      maxWidth: 820,
    },
    groupTitle: {
      ...DESIGN_TOKENS.typography.scale.bodyStrong,
      color: colors.text,
      margin: 0,
      marginTop: DESIGN_TOKENS.spacing.xs,
    },
    links: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    hubLink: {
      flexDirection: 'row',
      alignItems: 'center',
      maxWidth: '100%',
      gap: DESIGN_TOKENS.spacing.xxs,
      // Пилюля-ссылка сама является тач-таргетом, а её высота вытекала только из
      // паддингов и давала 36dp (#1297, замер на проде).
      minHeight: DESIGN_TOKENS.touchTarget.minHeight,
      paddingHorizontal: DESIGN_TOKENS.spacing.sm,
      paddingVertical: DESIGN_TOKENS.spacing.xs,
      borderRadius: DESIGN_TOKENS.radii.pill,
      borderWidth: 1,
      borderColor: colors.borderLight,
      backgroundColor: colors.background,
      cursor: 'pointer',
    },
    hubLinkText: {
      ...DESIGN_TOKENS.typography.scale.bodySmall,
      color: colors.primaryText,
      flexShrink: 1,
    },
  })
