import React, { useCallback } from 'react'
import { Platform, Pressable, StyleSheet, Text, View, type TextProps } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTrackedImpression } from '@/hooks/useTrackedImpression'
import { useTranslation } from '@/i18n/LocaleProvider'
import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable'
import { openExternalUrl } from '@/utils/externalLinks'
import { trackArticleAnswerImpression } from '@/utils/growthFunnelAnalytics'
import { queueAnalyticsEvent } from '@/utils/analytics'

import { CITY_NAV_IDS, CITY_NAV_TRAVEL_ID, type TravelArticleAnswer as Answer, type TravelArticleAnswerField } from './travelArticleAnswerMarkup'
import type { TravelArticlePracticalDetails } from './travelArticlePracticalDetails'

// The parser admits only web pages and phone numbers into a facts cell.
const FACT_LINK_PROTOCOLS = ['http:', 'https:', 'tel:']
const NEW_TAB_HREF_ATTRS = { target: '_blank', rel: 'noopener noreferrer' }
// RN Web renders a Text with `href` as an inline <a>; native opens it on press.
const LinkText = Text as React.ComponentType<TextProps & {
  href?: string
  hrefAttrs?: { target: string; rel: string }
}>

export function TravelArticleAnswer({
  travelId,
  answer,
  onChoice,
}: {
  travelId: number
  answer: Answer | ({ kind: 'practical' } & TravelArticlePracticalDetails)
  onChoice: (id: string, link?: HTMLAnchorElement) => void
}) {
  const { t } = useTranslation()
  const city = answer.kind === 'city-navigation'
  const isWeb = Platform.OS === 'web'
  // #4223: показ — один раз на статью и только на web. Без onLayout хук на
  // native ничего не шлёт: у приложения нет страницы-входа визита.
  const impression = useTrackedImpression(
    city ? 'article-city-navigation:816' : `article_answer:${travelId}`,
    useCallback(() => {
      if (!city) void trackArticleAnswerImpression({ travelId })
      else if (isWeb && travelId === CITY_NAV_TRAVEL_ID) queueAnalyticsEvent('article_city_nav_impression', { travel_id: travelId })
    }, [city, isWeb, travelId]),
  )
  const colors = useThemedColors()
  const factLabels = {
    time: t('travel:articleAnswer.walkTime'),
    distance: t('travel:articleAnswer.distance'),
    start: t('travel:articleAnswer.start'),
    dog: t('travel:articleAnswer.dog'),
  } satisfies Record<TravelArticleAnswerField, string>
  const linkStyle = { color: colors.primaryText }
  const webLinkStyle: React.CSSProperties = {
    ...linkStyle,
    display: city ? 'inline-flex' : 'flex',
    alignItems: 'center',
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    overflowWrap: 'anywhere',
    textDecoration: 'underline',
    paddingInline: city ? 4 : undefined,
  }
  const heading = city ? answer.heading : answer.kind === 'walk'
    ? t('travel:articleAnswer.walkSummary')
    : answer.kind === 'collection'
      ? t('travel:articleAnswer.threeChoices')
      : t('travel:articlePractical.heading')

  const select = (id: string, link?: HTMLAnchorElement) => {
    if (city) {
      if (travelId !== CITY_NAV_TRAVEL_ID || !CITY_NAV_IDS.some((cityId) => cityId === id)) return
      if (isWeb) queueAnalyticsEvent('article_city_nav_click', { travel_id: travelId, city: id })
    }
    if (link) onChoice(id, link)
    else onChoice(id)
  }
  const links = city || answer.kind === 'collection' ? answer.choices.map(({ id, text }) => isWeb ? (
    <a key={id} href={`#${id}`} style={webLinkStyle} onClick={(event) => {
      if (shouldHandleLinkClick(event as unknown as LinkPressEvent)) select(id, event.currentTarget)
    }}>{text}</a>
  ) : (
    <Pressable key={id} accessibilityRole="button" style={[styles.choice, city && styles.cityChoice]} onPress={() => select(id)}>
      <Text style={[!city && styles.value, styles.link, linkStyle]}>{text}</Text>
    </Pressable>
  )) : null

  return (
    <View
      ref={impression.ref}
      testID={city ? 'travel-article-city-navigation' : answer.kind === 'practical' ? 'travel-article-practical' : 'travel-article-answer'}
      style={[styles.card, city && styles.cityCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text accessibilityRole="header" aria-level={2} style={[styles.heading, city && styles.cityHeading, { color: colors.text }]}>{heading}</Text>
      {city ? (
        <>
          <Text style={{ color: colors.textMuted, fontSize: DESIGN_TOKENS.typography.sizes.xs }}>{answer.note}</Text>
          <View style={styles.cityChoices}>{links}</View>
        </>
      ) : answer.kind === 'walk' ? (
        <View style={styles.facts}>
          {answer.facts.map(({ field, text }) => (
            <View style={styles.fact} key={field}>
              <Text style={[styles.label, { color: colors.textMuted }]}>{factLabels[field]}</Text>
              <Text style={[styles.value, { color: colors.text }]}>{text}</Text>
            </View>
          ))}
        </View>
      ) : answer.kind === 'facts' ? (
        <View style={styles.rows}>
          {answer.rows.map(({ label, value }, rowIndex) => (
            <View style={styles.row} key={`${rowIndex}-${label}`}>
              <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
              <Text style={[styles.value, { color: colors.text }]}>
                {value.map(({ text, href }, segmentIndex) => !href ? text : (
                  <LinkText
                    key={segmentIndex}
                    accessibilityRole="link"
                    href={isWeb ? href : undefined}
                    hrefAttrs={isWeb && /^https?:/i.test(href) ? NEW_TAB_HREF_ATTRS : undefined}
                    onPress={isWeb ? undefined : () => { void openExternalUrl(href, { allowedProtocols: FACT_LINK_PROTOCOLS }) }}
                    style={[styles.link, linkStyle]}
                  >
                    {text}
                  </LinkText>
                ))}
              </Text>
            </View>
          ))}
        </View>
      ) : answer.kind === 'collection' ? (
        <>
          {links}
          {answer.note ? <Text style={[styles.note, { color: colors.text }]}>{answer.note}</Text> : null}
        </>
      ) : (
        <>
          {answer.byCar ? (
            <Text style={[styles.value, { color: colors.text }]}>
              {t('travel:articlePractical.transportUsed', { mode: t('tripsStatic:plan.transport.car') })}
            </Text>
          ) : null}
          {answer.sourceUrl ? (
            <a href={answer.sourceUrl} style={webLinkStyle}>{t('travel:articlePractical.source')}</a>
          ) : null}
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderWidth: 1,
    borderRadius: DESIGN_TOKENS.radii.md,
    padding: DESIGN_TOKENS.spacing.sm,
    marginBottom: DESIGN_TOKENS.spacing.sm,
  },
  cityCard: { padding: DESIGN_TOKENS.spacing.xs },
  cityHeading: { marginBottom: 0 },
  cityChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.xxs },
  cityChoice: { paddingHorizontal: 4 },
  heading: {
    fontSize: DESIGN_TOKENS.typography.sizes.md,
    fontWeight: '700',
    marginBottom: DESIGN_TOKENS.spacing.xs,
  },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.xs,
  },
  fact: {
    flexBasis: 148,
    flexGrow: 1,
    flexShrink: 1,
  },
  label: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    fontWeight: '600',
    marginBottom: DESIGN_TOKENS.spacing.xxs,
  },
  value: {
    fontSize: DESIGN_TOKENS.typography.sizes.md,
  },
  rows: { gap: DESIGN_TOKENS.spacing.xs },
  row: { minWidth: 0 },
  choice: { minHeight: 44, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
  note: { fontSize: DESIGN_TOKENS.typography.sizes.sm, marginTop: DESIGN_TOKENS.spacing.xs },
})
