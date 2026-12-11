import React from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { shouldHandleLinkClick, type LinkPressEvent } from '@/components/ui/LinkPressable'

import type { TravelArticleAnswer as Answer, TravelArticleAnswerField } from './travelArticleAnswerMarkup'
import type { TravelArticlePracticalDetails } from './travelArticlePracticalDetails'

export function TravelArticleAnswer({
  answer,
  onChoice,
}: {
  answer: Answer | ({ kind: 'practical' } & TravelArticlePracticalDetails)
  onChoice: (id: string, link?: HTMLAnchorElement) => void
}) {
  const { t } = useTranslation()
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
    display: 'flex',
    alignItems: 'center',
    minHeight: DESIGN_TOKENS.touchTarget.minHeight,
    overflowWrap: 'anywhere',
    textDecoration: 'underline',
  }
  const heading = answer.kind === 'walk'
    ? t('travel:articleAnswer.walkSummary')
    : answer.kind === 'collection'
      ? t('travel:articleAnswer.threeChoices')
      : t('travel:articlePractical.heading')

  return (
    <View
      testID={answer.kind === 'practical' ? 'travel-article-practical' : 'travel-article-answer'}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text accessibilityRole="header" aria-level={2} style={[styles.heading, { color: colors.text }]}>{heading}</Text>
      {answer.kind === 'walk' ? (
        <View style={styles.facts}>
          {answer.facts.map(({ field, text }) => (
            <View style={styles.fact} key={field}>
              <Text style={[styles.label, { color: colors.textMuted }]}>{factLabels[field]}</Text>
              <Text style={[styles.value, { color: colors.text }]}>{text}</Text>
            </View>
          ))}
        </View>
      ) : answer.kind === 'collection' ? (
        <>
          {answer.choices.map(({ id, text }) => Platform.OS === 'web' ? (
            <a
              key={id}
              href={`#${id}`}
              style={webLinkStyle}
              onClick={(event) => {
                if (shouldHandleLinkClick(event as unknown as LinkPressEvent)) {
                  onChoice(id, event.currentTarget)
                }
              }}
            >
              {text}
            </a>
          ) : (
            <Pressable key={id} accessibilityRole="button" style={styles.choice} onPress={() => onChoice(id)}>
              <Text style={[styles.value, styles.link, linkStyle]}>{text}</Text>
            </Pressable>
          ))}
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
  choice: { minHeight: 44, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
  note: { fontSize: DESIGN_TOKENS.typography.sizes.sm, marginTop: DESIGN_TOKENS.spacing.xs },
})
