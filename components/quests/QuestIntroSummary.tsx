import React, { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { formatDistanceMeters, ROUTE_DISTANCE_FORMAT } from '@/utils/distanceCalculator'
import { formatTravelTime } from '@/utils/travelTime'
import { getQuestAgeBadgeLabel, getQuestAgeCategory } from '@/utils/questAudience'
import type { QuestRouteGeometryState } from './useQuestRouteGeometry'

export type QuestIntroSummaryProps = {
  durationMin?: number
  difficulty?: 'easy' | 'medium' | 'hard'
  metaLoading?: boolean
  routeLoading?: boolean
  routeComplete: boolean
  route: QuestRouteGeometryState
  pointsCount: number
  tags?: string[]
  /** #3822: территория по билету — оффер не обещает «Бесплатно», сам квест остаётся бесплатным. */
  ticketRequired?: boolean
  checkHours?: boolean
  /**
   * #4188: a driving quest must not print the routed walking length.
   * `points` — markers only. `split` — the verified walking tail, not the drive.
   */
  distanceMode?: 'routed' | 'points' | 'split'
  walkMeters?: number | null
}

export default function QuestIntroSummary({ durationMin, difficulty, metaLoading, routeLoading, routeComplete, route, pointsCount, tags, ticketRequired, checkHours, distanceMode = 'routed', walkMeters = null }: QuestIntroSummaryProps) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const styles = useMemo(() => StyleSheet.create({
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: DESIGN_TOKENS.spacing.sm, marginBottom: DESIGN_TOKENS.spacing.md },
    item: { flexBasis: '45%', flexGrow: 1, minWidth: 0 },
    label: { color: colors.textMuted, fontSize: 12 },
    value: { color: colors.text, fontSize: 14, fontWeight: '600' },
    // Оффер и строка формата — одна колонка на всю ширину ряда (#3284).
    lead: { flexBasis: '100%', gap: DESIGN_TOKENS.spacing.xxs },
    offer: { color: colors.text, fontSize: 15, fontWeight: '700' },
    selfGuided: { color: colors.text, fontSize: 14, lineHeight: 20 },
  }), [colors])
  const unavailable = t('quests:components.quests.QuestIntroSummary.unavailable')
  const loading = t('quests:components.quests.QuestIntroSummary.loading')
  const difficultyText = difficulty === 'easy' ? t('quests:components.quests.QuestForCityCard.difficulty.easy')
    : difficulty === 'medium' ? t('quests:components.quests.QuestForCityCard.difficulty.medium')
      : difficulty === 'hard' ? t('quests:components.quests.QuestForCityCard.difficulty.hard') : null
  const pointsOnlyValue = t('quests:components.quests.QuestIntroSummary.pointsOnly')
  const walkTailDistance = typeof walkMeters === 'number' && Number.isFinite(walkMeters) && walkMeters > 0
    ? formatDistanceMeters(walkMeters, ROUTE_DISTANCE_FORMAT)
    : null
  const routedDistance = routeComplete && (routeLoading || route.status === 'idle' || route.status === 'loading') ? loading
    : routeComplete && route.status === 'ready' && route.source === 'routed' && route.track.length >= 2 && Number.isFinite(route.distanceM) && route.distanceM > 0
      ? formatDistanceMeters(route.distanceM, ROUTE_DISTANCE_FORMAT) : unavailable
  const distance = distanceMode === 'points'
    ? pointsOnlyValue
    : distanceMode === 'split'
      ? (walkTailDistance
        ? t('quests:components.quests.QuestIntroSummary.drivePointsWalkTail', { value1: walkTailDistance })
        : pointsOnlyValue)
      : routedDistance
  const distanceLabel = distanceMode === 'routed'
    ? t('quests:components.quests.QuestIntroSummary.distance')
    : t('quests:components.quests.QuestIntroSummary.mapMode')
  // #3219: one offer line carries the points count and the duration; the trust
  // bar below explains the same count (required / optional / start / finale).
  // An unknown duration is left out, never guessed.
  const points = t('quests:components.quests.QuestTrustBar.pointsCount', { count: pointsCount })
  const hasDuration = typeof durationMin === 'number' && Number.isFinite(durationMin) && durationMin > 0
  const offer = ticketRequired === undefined
    ? (hasDuration
      ? t('quests:components.quests.QuestIntroSummary.offerUnknown', { points, duration: formatTravelTime(durationMin) })
      : t('quests:components.quests.QuestIntroSummary.offerUnknownNoDuration', { points }))
    : hasDuration
      ? t(ticketRequired ? 'quests:components.quests.QuestIntroSummary.offerTicket' : 'quests:components.quests.QuestIntroSummary.offer', { points, duration: formatTravelTime(durationMin) })
      : t(ticketRequired ? 'quests:components.quests.QuestIntroSummary.offerTicketNoDuration' : 'quests:components.quests.QuestIntroSummary.offerNoDuration', { points })
  const format = checkHours
    ? t('quests:components.quests.QuestIntroSummary.selfGuidedHours')
    : t('quests:components.quests.QuestIntroSummary.selfGuided')
  const age = getQuestAgeBadgeLabel(getQuestAgeCategory(tags))
  const fields = [
    { label: t('quests:components.quests.QuestIntroSummary.difficulty'), value: difficultyText ?? (metaLoading ? loading : unavailable) },
    { label: distanceLabel, value: distance },
    ...(age ? [{ label: t('common:questMeta.recommendedAge'), value: age }] : []),
  ]
  return <View style={styles.row} testID="quest-intro-summary">
    <View style={styles.lead}>
      <Text style={styles.offer} testID="quest-intro-offer">{offer}</Text>
      {/* #3284: «без гида» читали как свойство мероприятия и спрашивали дату, запись и цену. */}
      <Text style={styles.selfGuided} testID="quest-intro-self-guided">{format}</Text>
    </View>
    {fields.map(({ label, value }) => <View key={label} style={styles.item}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text></View>)}
  </View>
}

/** Native's existing compact intro has no full web summary; retain age alone. */
export function QuestIntroAge({ tags }: { tags?: string[] }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const age = getQuestAgeBadgeLabel(getQuestAgeCategory(tags))
  if (!age) return null
  return <View testID="quest-intro-native-age" style={{ gap: DESIGN_TOKENS.spacing.xxs, marginBottom: DESIGN_TOKENS.spacing.sm }}>
    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t('common:questMeta.recommendedAge')}</Text>
    <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{age}</Text>
  </View>
}
