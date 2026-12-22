import { StyleSheet, Text, View } from 'react-native'

import type { AppTelemetryStatsDay } from '@/api/appTelemetryStats'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

import AppStatsMeter from './AppStatsMeter'
import AppStatsSection from './AppStatsSection'
import { appStatsCount, appStatsDayLabel, meterRatio } from './appStatsLabels'

type Props = {
  days: readonly AppTelemetryStatsDay[]
}

/**
 * График по дням: день — одна строка с двумя полосами, свежие сверху. Прежний
 * вид отдавал дню шесть строк, и месяц занимал несколько экранов.
 */
export default function AppStatsDaysPanel({ days }: Props) {
  const colors = useThemedColors()
  const maxNew = Math.max(0, ...days.map((day) => day.new_installs))
  const maxActive = Math.max(0, ...days.map((day) => day.active_installs))
  const newLabel = i18nT('appStatsStatic:days.newInstalls')
  const activeLabel = i18nT('appStatsStatic:days.active')
  const sessionsLabel = i18nT('appStatsStatic:days.sessions')
  const ordered = [...days].sort((left, right) => right.date.localeCompare(left.date))
  return (
    <AppStatsSection testID="app-stats-days" title={i18nT('appStatsStatic:sections.days')}>
      <View style={styles.legend}>
        <Legend color={colors.primary} label={newLabel} />
        <Legend color={colors.accent} label={activeLabel} />
      </View>
      {ordered.map((day) => (
        <View
          key={day.date}
          testID={`app-stats-day-${day.date}`}
          accessible
          // Роль нужна web: без неё aria-label у div не читается, а числа строки без подписей.
          accessibilityRole="image"
          accessibilityLabel={`${appStatsDayLabel(day.date)} — ${newLabel}: ${appStatsCount(day.new_installs)}, ${activeLabel}: ${appStatsCount(day.active_installs)}, ${sessionsLabel}: ${appStatsCount(day.sessions)}`}
          style={[styles.row, { borderColor: colors.border }]}
        >
          <Text style={[styles.date, { color: colors.text }]}>{appStatsDayLabel(day.date)}</Text>
          <View style={styles.bars}>
            <Bar value={day.new_installs} ratio={meterRatio(day.new_installs, maxNew)} color={colors.primary} label={newLabel} />
            <Bar value={day.active_installs} ratio={meterRatio(day.active_installs, maxActive)} color={colors.accent} label={activeLabel} />
          </View>
          <Text style={[styles.sessions, { color: colors.textMuted }]}>
            {sessionsLabel}: {appStatsCount(day.sessions)}
          </Text>
        </View>
      ))}
    </AppStatsSection>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  const colors = useThemedColors()
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={[styles.legendLabel, { color: colors.textMuted }]}>{label}</Text>
    </View>
  )
}

function Bar({ value, ratio, color, label }: { value: number; ratio: number; color: string; label: string }) {
  const colors = useThemedColors()
  return (
    <View style={styles.bar}>
      <View style={styles.barTrack}>
        <AppStatsMeter ratio={ratio} color={color} label={`${label}: ${appStatsCount(value)}`} />
      </View>
      <Text style={[styles.barValue, { color: colors.text }]}>{appStatsCount(value)}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xxs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    width: '100%',
  },
  date: {
    width: 64,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    fontWeight: '700',
  },
  bars: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    gap: DESIGN_TOKENS.spacing.xxs,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.xs,
  },
  barTrack: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
  },
  barValue: {
    width: 36,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    textAlign: 'right',
  },
  sessions: {
    width: 96,
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    textAlign: 'right',
  },
})
