import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
  ActivityIndicator,
  Dimensions,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import CardActionPressable from '@/components/ui/CardActionPressable'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { translate as i18nT, translatePlural } from '@/i18n'
import { globalFocusStyles } from '@/styles/globalFocus'
import type { Travel } from '@/types/types'
import { sendAnalyticsEvent } from '@/utils/analytics'
import type { RouteWaypoint } from '@/utils/routeExport/types'
import { showToast } from '@/utils/toast'
import { getTravelGoogleRouteMode, getTravelRouteWaypoints, hasTravelRouteForNavigation, type GoogleTravelRouteMode } from '@/utils/travelNavigatorLinks'
import { isTravelPointCollection } from '@/utils/travelPointCollection'
import { isFallbackTravelPointName } from '@/utils/travelPointsExport'
import { webViewStyle } from '@/utils/webProps'

import type { TravelNavigatorMenuAnchor } from './TravelNavigatorMenu'

// #2902: меню навигаторов и генератор GPX нужны только после нажатия — ленивые
// чанки, как офлайн-адаптер (`loadTravelOfflineAdapter`) соседнего чипа.
const TravelNavigatorMenu = React.lazy(() => import('./TravelNavigatorMenu'))
const loadGpxModules = () =>
  Promise.all([import('@/utils/travelRouteGpx'), import('@/utils/routeExport/save')])

const ICON_SIZE = 16

/**
 * «Маршрут по N точкам: от «первая» до «последняя»» — те же концы, что получает
 * навигатор (`utils/routeExport/navigator`: origin — первая точка, destination —
 * последняя). Имена точек — контент статьи, не переводятся.
 */
const buildTravelRouteSummary = (waypoints: readonly RouteWaypoint[]): string | null => {
  if (!hasTravelRouteForNavigation(waypoints)) return null
  const lastIndex = waypoints.length - 1
  const start = waypoints[0]?.name?.trim()
  const end = waypoints[lastIndex]?.name?.trim()
  // Точку без названия экспорт подписывает «Point N» — в UI это не название места.
  if (!start || !end || isFallbackTravelPointName(start) || isFallbackTravelPointName(end)) {
    return null
  }
  return translatePlural('travel:components.travel.details.TravelRouteActions.routeSummary', waypoints.length, {
    value1: start,
    value2: end,
  })
}
const DROPDOWN_WIDTH = 236
const DROPDOWN_HEIGHT = 200
const DROPDOWN_LIMITED_ROUTE_HEIGHT = 160
// Строка цели маршрута в выпадающем меню: ≤4 строки по 18 + отступы 12 (#3578);
// число строк — numberOfLines строки маршрута в TravelNavigatorMenu.
const DROPDOWN_SUMMARY_HEIGHT = 84

type Props = {
  travel: Pick<Travel, 'id' | 'slug' | 'name' | 'travelAddress' | 'userName'> & {
    /** Article catalog IDs; older snapshots may omit them. */
    categories?: readonly number[]
  }
  isMobile: boolean
  onChoosePoint?: () => void
  style?: StyleProp<ViewStyle>
}

/**
 * «Открыть в навигаторе» + «Скачать GPX» в ряду действий статьи (#2902, макет
 * docs/features/ux-audit-2026-11-mocks.md §3). Без двух точек с координатами
 * ряд не рисуется; гостю доступен без входа. На mobile — иконочные чипы в
 * тач-таргет, как компактный офлайн-чип; на desktop web — чипы с подписью.
 */
function TravelRouteActions({ travel, isMobile, onChoosePoint, style }: Props) {
  const colors = useThemedColors()
  const styles = useMemo(() => createStyles(colors), [colors])
  const waypoints = useMemo(() => getTravelRouteWaypoints(travel.travelAddress), [travel.travelAddress])
  const [menuMounted, setMenuMounted] = useState(false)
  const modeRequestRef = useRef<AbortController | null>(null)
  const [pendingModeRequest, setPendingModeRequest] = useState<{ travelId: number; request: AbortController } | null>(null)
  const modePending = pendingModeRequest != null && pendingModeRequest.travelId === travel.id &&
    pendingModeRequest.request === modeRequestRef.current
  const [googleRouteMode, setGoogleRouteMode] = useState<GoogleTravelRouteMode>('driving')
  const currentTravel = useRef(travel)
  currentTravel.current = travel
  useEffect(() => () => {
    modeRequestRef.current?.abort()
    modeRequestRef.current = null
  }, [travel.id])
  const [menuVisible, setMenuVisible] = useState(false)
  const [anchor, setAnchor] = useState<TravelNavigatorMenuAnchor | null>(null)
  const [gpxBusy, setGpxBusy] = useState(false)
  const triggerRef = useRef<ViewInstance>(null)
  const navigatorMenuId = useId()
  const gpxModulesRef = useRef<ReturnType<typeof loadGpxModules> | null>(null)

  const isWeb = Platform.OS === 'web'
  const pointsOnly = isWeb && isTravelPointCollection(travel)
  const compact = !isWeb || isMobile
  const useDropdown = isWeb && !isMobile
  // Тач-таргет как у OfflineSaveControl: native ≥44 (48 Android), web-десктоп — 36.
  const controlHeight = compact ? (Platform.OS === 'android' ? 48 : 44) : 36

  const navigatorLabel = pointsOnly
    ? i18nT('travel:components.travel.details.TravelRouteActions.chooseCollectionPoint')
    : i18nT('travel:components.travel.details.TravelRouteActions.openInNavigator')
  const collectionHint = pointsOnly
    ? i18nT('travel:components.travel.details.TravelRouteActions.pointCollectionHint')
    : null
  // Куда ведёт навигатор (от первой точки статьи к последней) и что внутри GPX
  // (точки статьи, а не записанный трек) — видно до нажатия, а не после.
  const routeSummary = useMemo(() => buildTravelRouteSummary(waypoints), [waypoints])
  const gpxPointsLabel = translatePlural(
    'travel:components.travel.details.TravelRouteActions.gpxPointsLabel',
    waypoints.length,
  )
  const gpxLabel = i18nT('travel:components.travel.details.TravelRouteActions.downloadGpx', { value1: gpxPointsLabel })
  const gpxPointsHint = translatePlural(
    'travel:components.travel.details.TravelRouteActions.gpxPointsHint',
    waypoints.length,
  )

  const showMenu = useCallback(() => {
    setMenuMounted(true)
    setMenuVisible(true)
    if (!useDropdown) return
    const node = triggerRef.current
    if (!node || typeof node.measureInWindow !== 'function') return
    const menuHeight = DROPDOWN_HEIGHT + (routeSummary ? DROPDOWN_SUMMARY_HEIGHT : 0) + (waypoints.length > 2 ? DROPDOWN_LIMITED_ROUTE_HEIGHT : 0)
    node.measureInWindow((x, y, width, height) => {
      if (width === 0 && height === 0) return
      const { width: winWidth, height: winHeight } = Dimensions.get('window')
      const below = y + height + DESIGN_TOKENS.spacing.xs
      const top = below + menuHeight > winHeight
        ? Math.max(DESIGN_TOKENS.spacing.xs, y - menuHeight - DESIGN_TOKENS.spacing.xs)
        : below
      const left = Math.max(
        DESIGN_TOKENS.spacing.md,
        Math.min(x, winWidth - DROPDOWN_WIDTH - DESIGN_TOKENS.spacing.md),
      )
      setAnchor({ top, left })
    })
  }, [routeSummary, useDropdown, waypoints.length])

  const openMenu = useCallback(() => {
    if (pointsOnly) { onChoosePoint?.(); return }
    if (modeRequestRef.current) return
    if (!Array.isArray(travel.categories) || !travel.categories.length) {
      setGoogleRouteMode('driving')
      showMenu()
      return
    }
    const controller = new AbortController()
    modeRequestRef.current = controller
    setPendingModeRequest({ travelId: travel.id, request: controller })
    // The existing dictionary layer deduplicates with the article's other consumers.
    // Request only on intent; the canonical language is needed for cycling exclusions.
    // Promise.resolve: Metro may return a bare thenable (docs/NATIVE_COMPAT_RULES.md §3).
    void Promise.resolve(import('@/api/miscOptimized'))
      .then(({ fetchFiltersOptimized }) => fetchFiltersOptimized({ lang: 'ru', signal: controller.signal }))
      .then(filters => getTravelGoogleRouteMode(currentTravel.current.categories, filters))
      .catch((): GoogleTravelRouteMode => 'driving')
      .then(mode => {
        if (controller.signal.aborted || currentTravel.current.id !== travel.id) return
        setGoogleRouteMode(mode)
        showMenu()
      })
      .finally(() => {
        if (modeRequestRef.current !== controller) return
        modeRequestRef.current = null
        setPendingModeRequest(null)
      })
  }, [onChoosePoint, pointsOnly, showMenu, travel.categories, travel.id])

  const closeMenu = useCallback(() => setMenuVisible(false), [])

  // Разогрев чанка на pressIn: на web скачивание Blob идёт ближе к жесту.
  const warmGpxModules = useCallback(() => {
    if (!gpxModulesRef.current) gpxModulesRef.current = loadGpxModules()
    return gpxModulesRef.current
  }, [])

  const handleDownloadGpx = useCallback(async () => {
    if (gpxBusy) return
    setGpxBusy(true)
    try {
      const [{ buildTravelRouteGpx }, { saveRouteExportFile }] = await warmGpxModules()
      const saved = await saveRouteExportFile(
        buildTravelRouteGpx(travel),
        i18nT('travel:components.travel.details.TravelRouteActions.gpxShareTitle'),
      )
      if (!saved) throw new Error('save-unavailable')
      void sendAnalyticsEvent('travel_gpx_download', {
        ...(travel.id != null ? { travel_id: travel.id } : null),
        points: waypoints.length,
      })
      if (isWeb) {
        showToast({
          type: 'success',
          text1: i18nT('travel:components.travel.details.TravelRouteActions.gpxSaved'),
          visibilityTime: 2000,
        })
      }
    } catch {
      gpxModulesRef.current = null
      showToast({
        type: 'error',
        text1: i18nT('travel:components.travel.details.TravelRouteActions.gpxFailed'),
        visibilityTime: 3000,
      })
    } finally {
      setGpxBusy(false)
    }
  }, [gpxBusy, isWeb, travel, warmGpxModules, waypoints.length])

  if (!hasTravelRouteForNavigation(waypoints)) return null

  const createChipStyle = (iconOnly: boolean) => ({ pressed }: { pressed: boolean }) => [
    styles.chip,
    globalFocusStyles.focusable,
    { minHeight: controlHeight },
    iconOnly && { width: controlHeight, paddingHorizontal: 0 },
    pressed && styles.chipPressed,
  ]

  return (
    <View style={[styles.row, style]} testID="travel-route-actions">
      {(!pointsOnly || onChoosePoint) && <View collapsable={false}>
        <CardActionPressable
          ref={triggerRef}
          accessibilityLabel={navigatorLabel}
          accessibilityHint={collectionHint ?? routeSummary ?? undefined}
          accessibilityState={pointsOnly ? undefined : { expanded: menuVisible, busy: modePending, disabled: modePending }}
          disabled={modePending}
          aria-haspopup={useDropdown && !pointsOnly ? 'menu' : undefined}
          aria-controls={useDropdown && menuVisible ? navigatorMenuId : undefined}
          title={collectionHint ?? routeSummary ?? navigatorLabel}
          onPress={openMenu}
          enableWebClickFallback
          testID="travel-navigator-trigger"
          style={createChipStyle(compact && !pointsOnly)}
        >
          <View style={styles.chipContent}>
            {modePending ? (
              <ActivityIndicator size="small" color={colors.primaryText} />
            ) : <Feather name="navigation" size={ICON_SIZE} color={colors.primaryText} />}
            {compact && !pointsOnly ? null : (
              <>
                <Text style={styles.label} numberOfLines={1}>
                  {navigatorLabel}
                </Text>
                {!pointsOnly && <Feather name="chevron-down" size={14} color={colors.primaryText} />}
              </>
            )}
          </View>
        </CardActionPressable>
      </View>}

      <CardActionPressable
        accessibilityLabel={gpxLabel}
        accessibilityHint={gpxPointsHint}
        accessibilityState={{ disabled: gpxBusy, busy: gpxBusy }}
        title={gpxPointsHint}
        disabled={gpxBusy}
        onPressIn={() => void warmGpxModules().catch(() => undefined)}
        onPress={() => void handleDownloadGpx()}
        enableWebClickFallback
        testID="travel-gpx-download"
        style={createChipStyle(!isWeb)}
      >
        <View style={styles.chipContent}>
          {gpxBusy ? (
            <ActivityIndicator size="small" color={colors.primaryText} />
          ) : (
            <Feather name="download" size={ICON_SIZE} color={colors.primaryText} />
          )}
          {isWeb && (
            <Text style={styles.label} numberOfLines={1}>
              {gpxPointsLabel}
            </Text>
          )}
        </View>
      </CardActionPressable>

      {collectionHint && <Text style={styles.collectionHint}>{collectionHint}</Text>}

      {!pointsOnly && menuMounted ? (
        <Suspense fallback={null}>
          <TravelNavigatorMenu
            visible={menuVisible}
            onClose={closeMenu}
            variant={useDropdown ? 'dropdown' : 'sheet'}
            menuId={navigatorMenuId}
            anchor={anchor}
            waypoints={waypoints}
            googleRouteMode={googleRouteMode}
            summary={routeSummary}
            dropdownWidth={DROPDOWN_WIDTH}
            onDownloadFullGpx={gpxBusy ? undefined : () => void handleDownloadGpx()}
            travelId={travel.id}
            returnFocusRef={triggerRef}
          />
        </Suspense>
      ) : null}
    </View>
  )
}

const createStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    // Тон — как у idle-состояния офлайн-чипа: один ряд действий одного вида.
    chip: {
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: DESIGN_TOKENS.radii.pill,
      borderWidth: 1,
      borderColor: colors.primaryAlpha30,
      backgroundColor: colors.primaryLight,
      paddingHorizontal: DESIGN_TOKENS.spacing.md,
      ...Platform.select({
        web: webViewStyle({
          cursor: 'pointer',
          transition: 'background-color 0.2s ease, border-color 0.2s ease',
        }),
      }),
    },
    chipPressed: {
      opacity: 0.9,
      transform: [{ scale: 0.98 }],
    },
    chipContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: DESIGN_TOKENS.spacing.xs,
    },
    collectionHint: { width: '100%', color: colors.textMuted, fontSize: DESIGN_TOKENS.typography.sizes.xs },
    label: {
      color: colors.primaryText,
      fontSize: 13,
      fontWeight: '600',
    },
  })

export default React.memo(TravelRouteActions)
