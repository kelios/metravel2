import React, { memo, useMemo } from 'react'
import { Platform, StyleSheet, Text, View, type TextProps } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import Button from '@/components/ui/Button'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { formatDate } from '@/i18n/format'
import { useTranslation } from '@/i18n/LocaleProvider'
import type { Travel } from '@/types/types'
import { openExternalUrl } from '@/utils/externalLinks'

import { resolveTravelAuthoredLocale } from '../travelAuthoredLocale'
import type { useTravelDetailsStyles } from '../TravelDetailsStyles'
import {
  readTravelAccessDecision,
  type AccessArrivalMode,
  type AccessEvidence,
  type AccessRule,
  type AccessStartPoint,
} from './travelAccessDecision'

const isWeb = Platform.OS === 'web'
const NEW_TAB_HREF_ATTRS = { target: '_blank', rel: 'noopener noreferrer' }

// UTC: дата проверки — календарный день без часового пояса.
const DAY: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
const MONTH: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric', timeZone: 'UTC' }
const formatDay = (date: string) => formatDate(`${date}T00:00:00Z`, DAY)

// RN Web рисует Text с `href` как <a>; native открывает адрес по нажатию.
const LinkText = Text as React.ComponentType<TextProps & {
  href?: string
  hrefAttrs?: { target: string; rel: string }
}>
// Текст записи написан на языке статьи, подписи — на языке интерфейса.
const AuthoredText = Text as React.ComponentType<TextProps & { lang?: string }>

const STATE_ICONS = {
  allowed: 'check-circle',
  restricted: 'alert-circle',
  closed: 'x-circle',
  not_applicable: 'minus-circle',
  unknown: 'help-circle',
} as const satisfies Record<AccessRule['state'], React.ComponentProps<typeof Feather>['name']>

type Props = {
  travel: Travel
  sectionStyles: Pick<
    ReturnType<typeof useTravelDetailsStyles>,
    'sectionContainer' | 'sectionHeaderText' | 'sectionSubtitle'
  >
  onShowStart: (point: AccessStartPoint) => void
}

/**
 * #4356: «Доступ и правила» — датированные сведения об одном участке маршрута.
 * Официальная проверка, наш опыт и «не подтверждено» подписаны по отдельности:
 * отсутствие сведений никогда не выглядит разрешением.
 */
function TravelAccessDecisionSection({ travel, sectionStyles, onShowStart }: Props) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const decision = useMemo(() => readTravelAccessDecision(travel), [travel])
  if (!decision) return null

  const { start, arrival, visit, rules } = decision
  const lang = resolveTravelAuthoredLocale(travel)
  const stateColors: Record<AccessRule['state'], string> = {
    allowed: colors.successDark,
    restricted: colors.warningDark,
    closed: colors.dangerDark,
    not_applicable: colors.textMuted,
    unknown: colors.textMuted,
  }
  // Ключи перевода — литералами: веб-сборка собирает каталог по исходнику.
  // Одно состояние читается по-разному: музей «открыт», с собакой «можно».
  const allowed = t('travel:accessDecision.state.allowed')
  const restricted = t('travel:accessDecision.state.restricted')
  const prohibited = t('travel:accessDecision.state.prohibited')
  const closed = t('travel:accessDecision.state.closed')
  const stateLabels = {
    allowed: { dog: allowed, access: allowed, season: t('travel:accessDecision.state.open'), ticket: allowed },
    restricted: { dog: restricted, access: restricted, season: restricted, ticket: t('travel:accessDecision.state.conditions') },
    closed: { dog: prohibited, access: prohibited, season: closed, ticket: closed },
  } satisfies Partial<Record<AccessRule['state'], Record<AccessRule['kind'], string>>>
  const stateLabel = ({ kind, state }: AccessRule) => {
    if (state === 'unknown') return t('travel:accessDecision.state.unknown')
    if (state === 'not_applicable') return t('travel:accessDecision.state.not_applicable')
    return stateLabels[state][kind]
  }
  const kindLabels = {
    dog: t('travel:accessDecision.kind.dog'),
    access: t('travel:accessDecision.kind.access'),
    season: t('travel:accessDecision.kind.season'),
    ticket: t('travel:accessDecision.kind.ticket'),
  } satisfies Record<AccessRule['kind'], string>
  const modeLabels = {
    walk: t('travel:accessDecision.mode.walk'),
    bike: t('travel:accessDecision.mode.bike'),
    bus: t('travel:accessDecision.mode.bus'),
    tram: t('travel:accessDecision.mode.tram'),
    rail: t('travel:accessDecision.mode.rail'),
    car: t('travel:accessDecision.mode.car'),
  } satisfies Record<AccessArrivalMode, string>

  const renderEvidence = (evidence: AccessEvidence) => {
    if (evidence.basis === 'personal') {
      return (
        <Text style={styles.evidence}>
          {t('travel:accessDecision.ownExperience')}
          {evidence.asOf ? `, ${formatDay(evidence.asOf)}` : ''}
        </Text>
      )
    }
    const { sourceLabel, sourceUrl, asOf } = evidence
    return (
      <LinkText
        accessibilityRole="link"
        href={isWeb ? sourceUrl : undefined}
        hrefAttrs={isWeb ? NEW_TAB_HREF_ATTRS : undefined}
        onPress={isWeb ? undefined : () => { void openExternalUrl(sourceUrl) }}
        style={styles.sourceLink}
      >
        {t('travel:accessDecision.checked', { date: formatDay(asOf) })}
        {' · '}
        <AuthoredText lang={lang} style={styles.sourceLabel}>{sourceLabel}</AuthoredText>
      </LinkText>
    )
  }

  return (
    <View
      style={[sectionStyles.sectionContainer, styles.card]}
      testID="travel-access-decision"
      collapsable={false}
    >
      <Text accessibilityRole="header" aria-level={2} style={sectionStyles.sectionHeaderText}>
        {t('travel:accessDecision.heading')}
      </Text>
      <AuthoredText lang={lang} style={sectionStyles.sectionSubtitle}>{decision.scope}</AuthoredText>

      <View style={styles.grid}>
        <View style={styles.cell}>
          <Text style={styles.label}>{t('travel:accessDecision.start')}</Text>
          <AuthoredText lang={lang} style={styles.value}>{start.name}</AuthoredText>
          {renderEvidence(start.evidence)}
          <Button
            label={t('travel:accessDecision.showStart')}
            variant="outline"
            size="sm"
            icon={<Feather name="map-pin" size={16} color={colors.primaryText} aria-hidden />}
            onPress={() => onShowStart(start.point)}
            style={styles.action}
            testID="travel-access-decision-show-start"
          />
        </View>
        <View style={styles.cell}>
          <Text style={styles.label}>
            {t('travel:accessDecision.arrival', { mode: modeLabels[arrival.mode] })}
          </Text>
          <AuthoredText lang={lang} style={styles.value}>{arrival.claim}</AuthoredText>
          {renderEvidence(arrival.evidence)}
        </View>
        {visit ? (
          <View style={styles.cell} testID="travel-access-decision-visit">
            <Text style={styles.label}>
              {t('travel:accessDecision.visit', {
                date: visit.precision === 'day'
                  ? formatDay(visit.date)
                  : formatDate(`${visit.date}-01T00:00:00Z`, MONTH),
              })}
            </Text>
            <AuthoredText lang={lang} style={styles.value}>{visit.note}</AuthoredText>
          </View>
        ) : null}
      </View>

      <View style={styles.grid} {...(isWeb ? { role: 'list' as const } : {})}>
        {rules.map((rule) => (
          <View
            key={`${rule.kind}:${rule.scope}`}
            {...(isWeb ? { role: 'listitem' as const } : {})}
            style={[styles.cell, styles.rule]}
            testID={`travel-access-rule-${rule.kind}-${rule.state}`}
          >
            <View style={styles.ruleHeader}>
              <Text style={styles.label}>{kindLabels[rule.kind]}</Text>
              <View style={styles.state}>
                <Feather name={STATE_ICONS[rule.state]} size={16} color={stateColors[rule.state]} aria-hidden />
                <Text style={[styles.stateText, { color: stateColors[rule.state] }]}>{stateLabel(rule)}</Text>
              </View>
            </View>
            <AuthoredText lang={lang} style={styles.ruleScope}>{rule.scope}</AuthoredText>
            <AuthoredText lang={lang} style={rule.state === 'unknown' ? styles.evidence : styles.value}>
              {rule.state === 'unknown' ? rule.note : rule.claim}
            </AuthoredText>
            {rule.state === 'unknown' ? null : renderEvidence(rule.evidence)}
          </View>
        ))}
      </View>
    </View>
  )
}

const createStyles = (colors: ThemedColors) => StyleSheet.create({
  card: {
    padding: DESIGN_TOKENS.spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: DESIGN_TOKENS.radii.md,
    backgroundColor: colors.surface,
  },
  // Две колонки на широком экране, одна на телефоне — без знания ширины окна.
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: DESIGN_TOKENS.spacing.lg,
    rowGap: DESIGN_TOKENS.spacing.md,
    marginTop: DESIGN_TOKENS.spacing.md,
  },
  cell: { flexBasis: 280, flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  rule: {
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    paddingTop: DESIGN_TOKENS.spacing.sm,
  },
  ruleHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: DESIGN_TOKENS.spacing.sm,
  },
  state: { flexDirection: 'row', alignItems: 'center', gap: DESIGN_TOKENS.spacing.xxs },
  stateText: { fontSize: DESIGN_TOKENS.typography.sizes.sm, fontWeight: '700' },
  label: { fontSize: DESIGN_TOKENS.typography.sizes.sm, fontWeight: '600', color: colors.textMuted },
  ruleScope: {
    fontSize: DESIGN_TOKENS.typography.sizes.md,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.text,
    marginTop: DESIGN_TOKENS.spacing.xxs,
  },
  value: {
    fontSize: DESIGN_TOKENS.typography.sizes.md,
    lineHeight: 22,
    color: colors.text,
    marginTop: DESIGN_TOKENS.spacing.xxs,
  },
  evidence: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    lineHeight: 20,
    color: colors.textMuted,
    marginTop: DESIGN_TOKENS.spacing.xxs,
  },
  // Строка источника целиком — цель нажатия: 44 px, на Android 48.
  sourceLink: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    lineHeight: 20,
    paddingVertical: Platform.OS === 'android' ? 14 : 12,
    color: colors.textMuted,
  },
  sourceLabel: { color: colors.primaryText, textDecorationLine: 'underline' },
  action: { alignSelf: 'flex-start', marginTop: DESIGN_TOKENS.spacing.xs },
})

export default memo(TravelAccessDecisionSection)
