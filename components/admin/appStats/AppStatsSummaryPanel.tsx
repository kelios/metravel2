import { StyleSheet, Text, View } from 'react-native'

import type { AppTelemetryStats } from '@/api/appTelemetryStats'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

import { appStatsCount, appStatsPercent } from './appStatsLabels'

type Props = {
  stats: AppTelemetryStats
}

/**
 * Главные числа периода одной строкой. Сессии и падения — сумма строк
 * `crash_free`: там сервер считает различные сессии, а сумма по дням посчитала
 * бы сессию через полночь дважды. В доле без падений сайта нет: он присылает
 * только сессии с ошибками, и все они не фатальные — доля вышла бы завышенной.
 */
function appStatsSummary(stats: AppTelemetryStats) {
  const sessions = stats.crash_free.reduce((total, row) => total + row.sessions, 0)
  const crashedSessions = stats.crash_free.reduce((total, row) => total + row.crashed_sessions, 0)
  const appSessions = stats.crash_free.reduce((total, row) => total + (row.platform === 'web' ? 0 : row.sessions), 0)
  const appCrashed = stats.crash_free.reduce((total, row) => total + (row.platform === 'web' ? 0 : row.crashed_sessions), 0)
  const newInstalls = stats.days.reduce((total, day) => total + day.new_installs, 0)
  return {
    sessions,
    crashedSessions,
    crashFreePercent: appSessions > 0 ? (100 * (appSessions - appCrashed)) / appSessions : null,
    newInstalls,
  }
}

export default function AppStatsSummaryPanel({ stats }: Props) {
  const colors = useThemedColors()
  const summary = appStatsSummary(stats)
  const tiles = [
    ['sessions', i18nT('appStatsStatic:summary.sessions'), appStatsCount(summary.sessions), colors.text],
    [
      'crashed',
      i18nT('appStatsStatic:summary.crashedSessions'),
      appStatsCount(summary.crashedSessions),
      summary.crashedSessions > 0 ? colors.danger : colors.text,
    ],
    [
      'crash-free',
      i18nT('appStatsStatic:summary.crashFree'),
      summary.crashFreePercent == null ? '—' : appStatsPercent(summary.crashFreePercent),
      colors.text,
    ],
    ['installs', i18nT('appStatsStatic:summary.newInstalls'), appStatsCount(summary.newInstalls), colors.text],
  ] as const
  return (
    <View testID="app-stats-summary" style={styles.row}>
      {tiles.map(([id, label, value, valueColor]) => (
        <View
          key={id}
          testID={`app-stats-summary-${id}`}
          accessible
          accessibilityLabel={`${label}: ${value}`}
          style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Text style={[styles.label, { color: colors.textMuted }]}>{label}</Text>
          <Text style={[styles.value, { color: valueColor }]}>{value}</Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.sm,
    width: '100%',
  },
  tile: {
    flexGrow: 1,
    flexBasis: 140,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: DESIGN_TOKENS.radii.md,
    padding: DESIGN_TOKENS.spacing.sm,
    gap: DESIGN_TOKENS.spacing.xxs,
  },
  label: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
  },
  value: {
    fontSize: DESIGN_TOKENS.typography.sizes.xl,
    fontWeight: '700',
  },
})
