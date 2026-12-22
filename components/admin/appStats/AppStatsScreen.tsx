import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'
import { useIsFocused, useRouter } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'

import {
  appStatsRange,
  isAppTelemetryStatsEmpty,
  type AppStatsPeriod,
  type AppTelemetryStats,
  type AppTelemetryStatsPlatform,
} from '@/api/appTelemetryStats'
import TravelPointAccessQueuePanel from '@/components/admin/TravelPointAccessQueuePanel'
import InstantSEO from '@/components/seo/LazyInstantSEO'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { METRICS } from '@/constants/layout'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { useAppTelemetryStats } from '@/hooks/useAppTelemetryStats'
import { translate as i18nT } from '@/i18n'
import { useAuthStore } from '@/stores/authStore'
import { webTouchScrollStyle } from '@/utils'
import { buildCanonicalUrl } from '@/utils/seo'

import AppStatsCrashFreePanel from './AppStatsCrashFreePanel'
import AppStatsCrashesPanel from './AppStatsCrashesPanel'
import AppStatsDaysPanel from './AppStatsDaysPanel'
import AppStatsFilters, {
  APP_STATS_DEFAULT_FILTERS,
  appStatsBuildOptions,
  appStatsFilterSummary,
} from './AppStatsFilters'
import AppStatsFunnelPanel from './AppStatsFunnelPanel'
import AppStatsRetentionPanel from './AppStatsRetentionPanel'
import AppStatsSummaryPanel from './AppStatsSummaryPanel'

/** С этой ширины фильтры стоят колонкой слева и не уезжают при прокрутке данных. */
const SIDEBAR_MIN_WIDTH = METRICS.breakpoints.largeTablet
const SIDEBAR_WIDTH = 320

const knownVersions = (stats: AppTelemetryStats | undefined, selected: string): string[] => {
  const versions = new Set<string>()
  for (const row of stats?.crash_free ?? []) {
    if (row.app_version) versions.add(row.app_version)
  }
  if (selected) versions.add(selected)
  return [...versions].sort((left, right) => left.localeCompare(right, undefined, { numeric: true }))
}

export default function AppStatsScreen() {
  const colors = useThemedColors()
  const router = useRouter()
  const isFocused = useIsFocused()
  const { width } = useResponsive()
  const authReady = useAuthStore((state) => state.authReady)
  const isSuperuser = useAuthStore((state) => state.isSuperuser)
  const [period, setPeriod] = useState<AppStatsPeriod>(APP_STATS_DEFAULT_FILTERS.period)
  const [platform, setPlatform] = useState<AppTelemetryStatsPlatform>(APP_STATS_DEFAULT_FILTERS.platform)
  const [appVersion, setAppVersion] = useState(APP_STATS_DEFAULT_FILTERS.appVersion)
  const [buildNumber, setBuildNumber] = useState(APP_STATS_DEFAULT_FILTERS.buildNumber)
  const [includeTest, setIncludeTest] = useState(APP_STATS_DEFAULT_FILTERS.includeTest)
  const [filtersOpen, setFiltersOpen] = useState(false)

  const canLoad = authReady && isSuperuser
  const range = appStatsRange(period)
  const catalogQuery = useMemo(
    () => ({ from: range.from, to: range.to, platform, appVersion: '', buildNumber: '', includeTest }),
    [includeTest, platform, range.from, range.to],
  )
  const selectedQuery = useMemo(
    () => ({ ...catalogQuery, appVersion, buildNumber }),
    [appVersion, buildNumber, catalogQuery],
  )
  const catalog = useAppTelemetryStats(catalogQuery, canLoad)
  const filtered = useAppTelemetryStats(selectedQuery, canLoad && appVersion !== '')
  const active = appVersion ? filtered : catalog

  useEffect(() => {
    if (!authReady || isSuperuser) return
    router.replace('/')
  }, [authReady, isSuperuser, router])

  if (!canLoad) {
    if (!authReady) {
      return (
        <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['left', 'right', 'bottom']}>
          <Loading colorsText={colors.textMuted} />
        </SafeAreaView>
      )
    }
    return null
  }

  const stats = active.data
  const versions = knownVersions(catalog.data, appVersion)
  const builds = appStatsBuildOptions(catalog.data?.builds, appVersion, platform, buildNumber)
  const filterState = { period, platform, appVersion, buildNumber, includeTest }
  const sidebar = width >= SIDEBAR_MIN_WIDTH

  // Сборка принадлежит версии и платформе: при их смене прежний номер дал бы пустой экран.
  const selectPlatform = (next: AppTelemetryStatsPlatform) => {
    setPlatform(next)
    setBuildNumber('')
  }
  const selectVersion = (next: string) => {
    setAppVersion(next)
    setBuildNumber('')
  }
  const resetFilters = () => {
    setPeriod(APP_STATS_DEFAULT_FILTERS.period)
    setPlatform(APP_STATS_DEFAULT_FILTERS.platform)
    setAppVersion(APP_STATS_DEFAULT_FILTERS.appVersion)
    setBuildNumber(APP_STATS_DEFAULT_FILTERS.buildNumber)
    setIncludeTest(APP_STATS_DEFAULT_FILTERS.includeTest)
  }

  const title = (
    <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
      {i18nT('appStatsStatic:screen.title')}
    </Text>
  )
  const filters = (
    <AppStatsFilters
      {...filterState}
      versions={versions}
      builds={builds}
      onPeriod={setPeriod}
      onPlatform={selectPlatform}
      onVersion={selectVersion}
      onBuild={setBuildNumber}
      onIncludeTest={setIncludeTest}
      onReset={resetFilters}
    />
  )
  const body = (
    <>
      {active.isPending ? <Loading colorsText={colors.textMuted} /> : null}
      {active.isError ? (
        <EmptyState
          testID="app-stats-error"
          density="compact"
          icon="alert-circle"
          title={i18nT('appStatsStatic:states.errorTitle')}
          action={{
            label: i18nT('appStatsStatic:states.retry'),
            onPress: () => {
              void active.refetch()
            },
            testID: 'app-stats-retry',
          }}
        />
      ) : null}
      {stats && isAppTelemetryStatsEmpty(stats) ? (
        <EmptyState
          testID="app-stats-empty"
          density="compact"
          icon="bar-chart-2"
          title={i18nT('appStatsStatic:states.emptyTitle')}
          description={i18nT('appStatsStatic:states.emptyDescription')}
        />
      ) : null}
      {stats && !isAppTelemetryStatsEmpty(stats) ? (
        <View testID="app-stats-content" style={styles.panels}>
          <AppStatsSummaryPanel stats={stats} />
          <AppStatsCrashesPanel crashes={stats.top_crashes} />
          <View style={styles.pair}>
            <View style={styles.pairItem}>
              <AppStatsCrashFreePanel rows={stats.crash_free} />
            </View>
            <View style={styles.pairItem}>
              <AppStatsRetentionPanel retention={stats.retention} />
            </View>
          </View>
          <AppStatsDaysPanel days={stats.days} />
          <AppStatsFunnelPanel steps={stats.funnel} />
        </View>
      ) : null}
      <TravelPointAccessQueuePanel />
    </>
  )

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['left', 'right', 'bottom']}>
      {isFocused ? (
        <InstantSEO
          headKey="app-stats"
          title={i18nT('appStatsStatic:screen.title')}
          description={i18nT('appStatsStatic:screen.seoDescription')}
          canonical={buildCanonicalUrl('/app-stats')}
          robots="noindex, nofollow"
        />
      ) : null}
      {sidebar ? (
        <View testID="app-stats-layout-wide" style={styles.wide}>
          <ScrollView
            testID="app-stats-sidebar"
            style={[styles.sidebar, { borderColor: colors.border }]}
            contentContainerStyle={styles.sidebarContent}
          >
            {title}
            {filters}
          </ScrollView>
          <ScrollView testID="app-stats-scroll" style={[webTouchScrollStyle, styles.main]} contentContainerStyle={styles.mainContent}>
            {body}
          </ScrollView>
        </View>
      ) : (
        <ScrollView testID="app-stats-scroll" style={webTouchScrollStyle} contentContainerStyle={styles.content}>
          {/* Заголовок уже стоит в шапке экрана: второй съедал бы высоту над данными. */}
          <Button
            testID="app-stats-filters-toggle"
            variant="outline"
            size="sm"
            fullWidth
            label={i18nT('appStatsStatic:filters.summary', { summary: appStatsFilterSummary(filterState) })}
            expanded={filtersOpen}
            icon={<Feather name="sliders" size={16} color={colors.text} />}
            trailingIcon={<Feather name={filtersOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text} />}
            labelNumberOfLines={1}
            onPress={() => setFiltersOpen((open) => !open)}
          />
          {filtersOpen ? filters : null}
          {body}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

function Loading({ colorsText }: { colorsText: string }) {
  return (
    <View testID="app-stats-loading" style={styles.loading}>
      <ActivityIndicator />
      <Text style={{ color: colorsText }}>{i18nT('appStatsStatic:states.loading')}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
    padding: DESIGN_TOKENS.spacing.md,
    gap: DESIGN_TOKENS.spacing.md,
  },
  wide: {
    flex: 1,
    flexDirection: 'row',
    width: '100%',
    maxWidth: 1440,
    alignSelf: 'center',
  },
  sidebar: {
    // Без webTouchScrollStyle: его `flex: 1` на web уходит в inline-стиль и
    // перебивает ширину колонки — она занимала половину экрана.
    width: SIDEBAR_WIDTH,
    flexBasis: SIDEBAR_WIDTH,
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  sidebarContent: {
    padding: DESIGN_TOKENS.spacing.md,
    gap: DESIGN_TOKENS.spacing.lg,
  },
  main: {
    flex: 1,
  },
  mainContent: {
    padding: DESIGN_TOKENS.spacing.md,
    gap: DESIGN_TOKENS.spacing.md,
  },
  title: {
    fontSize: DESIGN_TOKENS.typography.sizes.lg,
    fontWeight: '700',
  },
  panels: {
    gap: DESIGN_TOKENS.spacing.md,
    width: '100%',
  },
  // Два блока рядом, пока каждому хватает 320: уже — встают друг под другом.
  pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: DESIGN_TOKENS.spacing.md,
    width: '100%',
  },
  pairItem: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 320,
    minWidth: 0,
  },
  loading: {
    alignItems: 'center',
    gap: DESIGN_TOKENS.spacing.sm,
    paddingVertical: DESIGN_TOKENS.spacing.lg,
  },
})
