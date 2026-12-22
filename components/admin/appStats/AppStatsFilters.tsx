import { StyleSheet, Text, View } from 'react-native'

import {
  APP_STATS_PERIODS,
  type AppStatsPeriod,
  type AppTelemetryBuildRow,
  type AppTelemetryStatsPlatform,
} from '@/api/appTelemetryStats'
import Button from '@/components/ui/Button'
import Chip from '@/components/ui/Chip'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as i18nT } from '@/i18n'

import { appStatsPlatformLabel } from './appStatsLabels'

const PERIOD_LABEL = {
  7: 'appStatsStatic:filters.period7',
  30: 'appStatsStatic:filters.period30',
  90: 'appStatsStatic:filters.period90',
} as const

const PLATFORMS = [
  ['', 'all', 'appStatsStatic:filters.platformAll'],
  ['android', 'android', 'appStatsStatic:filters.platformAndroid'],
  ['ios', 'ios', 'appStatsStatic:filters.platformIos'],
  ['web', 'web', 'appStatsStatic:filters.platformWeb'],
] as const

/** Больше чипов сборок в колонке не помещается без прокрутки фильтров. */
const APP_STATS_BUILD_OPTIONS_MAX = 8

export type AppStatsBuildOption = {
  value: string
  label: string
}

export type AppStatsFilterState = {
  period: AppStatsPeriod
  platform: AppTelemetryStatsPlatform
  appVersion: string
  buildNumber: string
  includeTest: boolean
}

export const APP_STATS_DEFAULT_FILTERS: AppStatsFilterState = {
  period: 30,
  platform: '',
  appVersion: '',
  buildNumber: '',
  includeTest: false,
}

const isDefaultAppStatsFilters = (state: AppStatsFilterState): boolean =>
  state.period === APP_STATS_DEFAULT_FILTERS.period &&
  state.platform === '' &&
  state.appVersion === '' &&
  state.buildNumber === '' &&
  !state.includeTest

/**
 * Сборки выбранной версии: номера — новые сверху, хеши сборок сайта порядка не
 * имеют и идут по числу сессий. Выбранная сборка остаётся в списке и пока
 * каталог нового периода грузится. Одна сборка на двух платформах — один
 * чип: сервер фильтрует по номеру, платформу сужает свой фильтр. Без выбранной
 * платформы подпись называет её, иначе «28» у Android и iPhone не различить.
 */
export function appStatsBuildOptions(
  builds: readonly AppTelemetryBuildRow[] | null | undefined,
  appVersion: string,
  platform: AppTelemetryStatsPlatform,
  selected: string,
): AppStatsBuildOption[] {
  if (!appVersion) return []
  const platformsByBuild = new Map<string, Set<string>>()
  const sessionsByBuild = new Map<string, number>()
  for (const row of builds ?? []) {
    if (row.app_version !== appVersion) continue
    const platforms = platformsByBuild.get(row.build_number) ?? new Set<string>()
    platforms.add(row.platform)
    platformsByBuild.set(row.build_number, platforms)
    sessionsByBuild.set(row.build_number, (sessionsByBuild.get(row.build_number) ?? 0) + row.sessions)
  }
  const values = [...platformsByBuild.keys()]
    .sort((left, right) => {
      const leftNumeric = /^\d+$/.test(left)
      const rightNumeric = /^\d+$/.test(right)
      if (leftNumeric && rightNumeric) return Number(right) - Number(left)
      if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1
      return (sessionsByBuild.get(right) ?? 0) - (sessionsByBuild.get(left) ?? 0)
    })
    .slice(0, APP_STATS_BUILD_OPTIONS_MAX)
  if (selected && !values.includes(selected)) values.push(selected)
  return values.map((value) => {
    const platforms = [...(platformsByBuild.get(value) ?? [])].sort().map(appStatsPlatformLabel)
    return {
      value,
      label: platform === '' && platforms.length > 0 ? `${value} · ${platforms.join(', ')}` : value,
    }
  })
}

/** Строка выбранных фильтров для свёрнутой панели на узком экране. */
export function appStatsFilterSummary(state: AppStatsFilterState): string {
  const parts: string[] = [i18nT(PERIOD_LABEL[state.period])]
  if (state.platform) parts.push(appStatsPlatformLabel(state.platform))
  if (state.appVersion) parts.push(state.appVersion)
  if (state.buildNumber) parts.push(`${i18nT('appStatsStatic:filters.build')} ${state.buildNumber}`)
  if (state.includeTest) parts.push(i18nT('appStatsStatic:filters.sourceWithTest'))
  return parts.join(' · ')
}

type Props = AppStatsFilterState & {
  versions: readonly string[]
  /** Пустой список — группа сборок скрыта: версия не выбрана или сервер их не отдаёт. */
  builds: readonly AppStatsBuildOption[]
  onPeriod: (period: AppStatsPeriod) => void
  onPlatform: (platform: AppTelemetryStatsPlatform) => void
  onVersion: (appVersion: string) => void
  onBuild: (buildNumber: string) => void
  onIncludeTest: (includeTest: boolean) => void
  onReset: () => void
}

export default function AppStatsFilters({
  period,
  platform,
  appVersion,
  buildNumber,
  includeTest,
  versions,
  builds,
  onPeriod,
  onPlatform,
  onVersion,
  onBuild,
  onIncludeTest,
  onReset,
}: Props) {
  const colors = useThemedColors()
  const labelStyle = [styles.label, { color: colors.textMuted }]
  const canReset = !isDefaultAppStatsFilters({ period, platform, appVersion, buildNumber, includeTest })
  return (
    <View testID="app-stats-filters" style={styles.filters}>
      <View accessibilityRole="radiogroup" accessibilityLabel={i18nT('appStatsStatic:filters.period')} style={styles.group}>
        <Text style={labelStyle}>{i18nT('appStatsStatic:filters.period')}</Text>
        <View style={styles.row}>
          {APP_STATS_PERIODS.map((item) => (
            <Chip
              key={item}
              testID={`app-stats-period-${item}`}
              label={i18nT(PERIOD_LABEL[item])}
              selected={period === item}
              onPress={() => onPeriod(item)}
            />
          ))}
        </View>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={i18nT('appStatsStatic:filters.platform')} style={styles.group}>
        <Text style={labelStyle}>{i18nT('appStatsStatic:filters.platform')}</Text>
        <View style={styles.row}>
          {PLATFORMS.map(([value, id, labelKey]) => (
            <Chip
              key={id}
              testID={`app-stats-platform-${id}`}
              label={i18nT(labelKey)}
              selected={platform === value}
              onPress={() => onPlatform(value)}
            />
          ))}
        </View>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={i18nT('appStatsStatic:filters.version')} style={styles.group}>
        <Text style={labelStyle}>{i18nT('appStatsStatic:filters.version')}</Text>
        <View style={styles.row}>
          <Chip
            testID="app-stats-version-all"
            label={i18nT('appStatsStatic:filters.versionAll')}
            selected={appVersion === ''}
            onPress={() => onVersion('')}
          />
          {versions.map((version) => (
            <Chip
              key={version}
              testID={`app-stats-version-${version}`}
              label={version}
              selected={appVersion === version}
              onPress={() => onVersion(version)}
            />
          ))}
        </View>
      </View>
      {builds.length > 0 ? (
        <View accessibilityRole="radiogroup" accessibilityLabel={i18nT('appStatsStatic:filters.build')} style={styles.group}>
          <Text style={labelStyle}>{i18nT('appStatsStatic:filters.build')}</Text>
          <View style={styles.row}>
            <Chip
              testID="app-stats-build-all"
              label={i18nT('appStatsStatic:filters.buildAll')}
              selected={buildNumber === ''}
              onPress={() => onBuild('')}
            />
            {builds.map((build) => (
              <Chip
                key={build.value}
                testID={`app-stats-build-${build.value}`}
                label={build.label}
                selected={buildNumber === build.value}
                onPress={() => onBuild(build.value)}
              />
            ))}
          </View>
        </View>
      ) : null}
      <View accessibilityRole="radiogroup" accessibilityLabel={i18nT('appStatsStatic:filters.source')} style={styles.group}>
        <Text style={labelStyle}>{i18nT('appStatsStatic:filters.source')}</Text>
        <View style={styles.row}>
          <Chip
            testID="app-stats-source-real"
            label={i18nT('appStatsStatic:filters.sourceReal')}
            selected={!includeTest}
            onPress={() => onIncludeTest(false)}
          />
          <Chip
            testID="app-stats-source-all"
            label={i18nT('appStatsStatic:filters.sourceWithTest')}
            selected={includeTest}
            onPress={() => onIncludeTest(true)}
          />
        </View>
      </View>
      {canReset ? (
        <Button
          testID="app-stats-filters-reset"
          variant="ghost"
          size="sm"
          label={i18nT('appStatsStatic:filters.reset')}
          onPress={onReset}
          style={styles.reset}
        />
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  filters: {
    gap: DESIGN_TOKENS.spacing.md,
    width: '100%',
  },
  group: {
    gap: DESIGN_TOKENS.spacing.xs,
    width: '100%',
  },
  label: {
    fontSize: DESIGN_TOKENS.typography.sizes.sm,
    fontWeight: '600',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.xs,
  },
  reset: {
    alignSelf: 'flex-start',
  },
})
