import type { MapOnboardingTargetRegistry } from '../MapOnboarding'
/**
 * MapMobileTopOverlay — compact icon toolbar floating on top of the map.
 *
 * Renders a left location button plus right-side rows of round icon buttons:
 *  - left: ⌖ Локация (crosshair) — tap → recenters the map on the user.
 *  - right/top: ≡ Фильтры, ◎ Радиус, ⧉ Слои, ≣ Список.
 *  - right/bottom: route-building controls grouped together.
 *
 * The radius/layers popovers are mobile-only inline actions, so those quick
 * controls no longer need to open the 70% sheet. The sheet now hosts only
 * place-name search + categories.
 *
 * No persistent panel — this overlay floats above a full-screen map.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, Text as RNText, useWindowDimensions, View, type ViewInstance } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import type { ThemedColors } from '@/hooks/useTheme'
import type { MapUiApi } from '@/types/mapUi'
import { ActiveFiltersBar } from '../ActiveFiltersBar'
import {
  getVisibleMapFilterChips,
  isMapFilterChipsRowVisible,
  MAP_FILTER_CHIPS_STACK_OFFSET,
} from '../mapFilterChips'
import MapIcon from '../MapIcon'
import { MAP_ACTION_ICON } from '../mapActionIcons'
import { ROUTING_DIRECT_LINE } from '../RoutingStatus'
import { restartMapOnboarding } from '../MapOnboarding'
import {
  TRANSPORT_ICON,
  getTransportLabel,
  type TransportMode,
} from '../transportModes'
import {
  getMapMobileTopOverlayStyles,
  getMapToolbarBottom,
  getMapToolbarPaddingTop,
  MAP_ROUTE_ROW_MAX_WIDTH,
  MAP_ROUTE_ROW_MIN_WIDTH,
  MAP_ROUTE_ROW_RESERVED,
  MAP_ROUTE_ROW_STACK_OFFSET,
  MAP_TOOLBAR_TOUCH_TARGET_SIZE,
} from './MapMobileTopOverlay.styles'
import { MapMobileRadiusPopover } from './MapMobileRadiusPopover'
import { MapMobileLayersPopover } from './MapMobileLayersPopover'
import { MapMobileTransportPopover } from './MapMobileTransportPopover'
import { MapToolbarLabeledButton } from './MapToolbarLabeledButton'
import { translate as i18nT } from '@/i18n'
import { buildRouteSummaryLabel, resolveRouteMetrics } from './routeSummaryFormat'


type ActivePopover = 'radius' | 'layers' | 'transport' | null

const ICON_SIZE = 18
const TOOLBAR_EDGE_OFFSET = 10
/**
 * Шаг между центрами кнопок = ширина тач-таргета: собственного gap у ряда нет,
 * промежуток между видимыми кругами дают прозрачные поля соседних таргетов.
 */
const BUTTON_STEP = MAP_TOOLBAR_TOUCH_TARGET_SIZE
const RADIUS_POPOVER_RIGHT = TOOLBAR_EDGE_OFFSET + BUTTON_STEP * 2
const LAYERS_POPOVER_RIGHT = TOOLBAR_EDGE_OFFSET + BUTTON_STEP
const TRANSPORT_POPOVER_RIGHT = TOOLBAR_EDGE_OFFSET + BUTTON_STEP
const LAYERS_POPOVER_MIN_WIDTH = 272
const TRANSPORT_POPOVER_WIDTH = 204
/** Совпадает с `minWidth` карточки радиуса (см. MapMobileRadiusPopover). */
const RADIUS_POPOVER_WIDTH = 176
/**
 * Карточка радиуса со сводкой «200 км · окрестности Минска ⌄» сверху: сводка
 * живёт здесь, а не отдельным ярусом под рядом (ряд карты — одна строка), и
 * в 176dp она бы усекалась. Ширина фиксированная, чтобы clamp знал её точно.
 */
const RADIUS_POPOVER_SUMMARY_WIDTH = 360

/**
 * Поповер висит под своей иконкой (`anchorRight`), но карточка фиксированной
 * ширины при дальнем якоре вылезает за ЛЕВЫЙ край экрана. Сдвигаем правый край
 * вправо ровно настолько, чтобы карточка поместилась целиком.
 */
function clampPopoverRight(anchorRight: number, width: number, viewportWidth: number) {
  if (!(viewportWidth > 0)) return anchorRight
  const maxRight = viewportWidth - width - TOOLBAR_EDGE_OFFSET
  if (!Number.isFinite(maxRight)) return anchorRight
  return Math.max(TOOLBAR_EDGE_OFFSET, Math.min(anchorRight, maxRight))
}

/** How long the «tap to build» hint stays visible after entering route mode. */
const ROUTE_HINT_TIMEOUT_MS = 6000

interface MapMobileTopOverlayProps {
  targetRegistry?: MapOnboardingTargetRegistry
  colors: ThemedColors
  topInset: number
  /** Short radius value shown as a badge on the radius button (e.g. "50"). */
  radiusBadge: string
  radiusSummary?: string
  /** Which inline popover is currently open (radius/layers/transport) — or null. */
  activePopover: ActivePopover
  onToggleRadius: () => void
  onToggleLayers: () => void
  onClosePopover: () => void
  onOpenFilters: () => void
  onOpenPlaceSearch?: () => void
  /** True when category/search filters are active — highlights the «Показать всё» button. */
  hasActiveFilters?: boolean
  /** Recenter the map on the user's location. */
  onCenterOnUser: () => void
  /**
   * Always-visible «Показать всё»: reset filters + fit the map to ALL loaded
   * markers. Also the escape-hatch when the map is stuck on the Minsk fallback
   * (geolocation denied/timeout).
   */
  onShowAllPlaces?: () => void
  /** Open the «Места рядом» list sheet. */
  onOpenList: () => void
  /** Count of nearby places shown as a badge on the list button (e.g. "12"). */
  listBadge: string
  // Route building (mode toggle + transport profile + clear) — same store
  // actions as the desktop filters sheet (routeStore via routingSlice).
  /** Current map mode; 'route' reveals the contextual transport/clear icons. */
  mode?: 'radius' | 'route'
  transportMode?: TransportMode
  hasUserLocation?: boolean
  routeManualStartActive?: boolean
  onRequestLocation?: () => void
  onUseUserLocationStart?: () => void
  onStartManualRoute?: () => void
  onToggleTransport?: () => void
  onTransportSelect?: (mode: TransportMode) => void
  /** Clear the route and return to radius mode. */
  onClearRoute?: () => void
  /**
   * Вход в режим маршрута. Раньше это был extended FAB справа снизу: он держал
   * всю нижнюю зону карты, из-за чего «Искать в этой области» и подпись Leaflet
   * не могли встать к низу. Теперь это иконка этого же ряда, а в route-режиме
   * её слот занимает индикатор маршрута.
   */
  onEnterRoute?: () => void
  /** Number of route points dropped so far — hint hides once 2 are set. */
  routePointCount?: number
  /** Built route distance in meters. */
  routeDistance?: number | null
  /** Built route duration in seconds. */
  routeDuration?: number | null
  routeAddressDraftVisible?: boolean
  routingLoading?: boolean
  routingError?: string | boolean | null
  // Radius popover data (same source as FiltersPanelRadiusSection).
  radiusOptions: ReadonlyArray<{ id: string; name: string }>
  radiusValue: string
  onRadiusSelect: (id: string) => void
  // Layers popover data (same controlled overlay state as the filters sheet).
  mapUiApi?: MapUiApi | null
  overlayOptions?: ReadonlyArray<{ id: string; title: string; category?: string }>
  enabledOverlays?: Record<string, boolean>
  onOverlayToggle?: (id: string, enabled: boolean) => void
  onResetOverlays?: () => void
  /**
   * Чипы активных фильтров (категории) поверх карты при ЗАКРЫТОЙ панели: до
   * этого единственным следом фильтра был безымянный круглый FAB, который
   * пользователь не находил. Тот же общий компонент, что и в панели.
   */
  activeFilters?: ReadonlyArray<{ key: string; label: string }>
  onRemoveActiveFilter?: (key: string) => void
  onClearActiveFilters?: () => void
}

const MapMobileTopOverlayInner: React.FC<MapMobileTopOverlayProps> = ({
  targetRegistry,
  colors,
  topInset,
  radiusBadge,
  radiusSummary,
  activePopover,
  onToggleRadius,
  onToggleLayers,
  onClosePopover,
  onOpenFilters,
  onOpenPlaceSearch,
  hasActiveFilters,
  onShowAllPlaces,
  onCenterOnUser,
  onOpenList,
  listBadge,
  radiusOptions,
  radiusValue,
  onRadiusSelect,
  mapUiApi,
  overlayOptions,
  enabledOverlays,
  onOverlayToggle,
  onResetOverlays,
  mode = 'radius',
  transportMode = 'car',
  hasUserLocation = false,
  routeManualStartActive = false,
  onRequestLocation,
  onUseUserLocationStart,
  onStartManualRoute,
  onToggleTransport,
  onTransportSelect,
  onClearRoute,
  onEnterRoute,
  routePointCount = 0,
  routeDistance,
  routeDuration,
  routeAddressDraftVisible = false,
  routingLoading,
  routingError,
  activeFilters,
  onRemoveActiveFilter,
  onClearActiveFilters,
}) => {
  const styles = getMapMobileTopOverlayStyles(colors)
  const { width: viewportWidth } = useWindowDimensions()
  const isRouteMode = mode === 'route'
  const showRouteStartLabel = viewportWidth > 340
  // Выбор старта — контрол ФАЗЫ ПОСТРОЕНИЯ: обе его пилюли начинают маршрут
  // заново (`clearRouteAndSetMode` в MapMobileLayout), поэтому рядом с готовым
  // маршрутом это не нужный контрол, а «уничтожить маршрут» в один тап. Как
  // только оба конца заданы, ярус отдаётся сводке; выбор старта возвращается на
  // следующем входе в режим маршрута — «Очистить маршрут» в тулбаре сбрасывает
  // точки и возвращает карту в режим мест (#1699).
  const showRouteStartSelector = isRouteMode && routePointCount < 2
  const routeRowWidth = Math.max(
    MAP_ROUTE_ROW_MIN_WIDTH,
    Math.min(MAP_ROUTE_ROW_MAX_WIDTH, viewportWidth - MAP_ROUTE_ROW_RESERVED),
  )
  const visibleActiveFilters = useMemo(
    () => getVisibleMapFilterChips(activeFilters),
    [activeFilters],
  )
  const showActiveFiltersRow = isMapFilterChipsRowVisible({
    mode,
    items: activeFilters,
    canRemove: !!onRemoveActiveFilter,
  })
  const routeProgressLabel = isRouteMode ? `${Math.min(routePointCount, 2)}/2` : ''
  const needsRouteStartChoice =
    isRouteMode && routePointCount === 0 && !hasUserLocation && !routeManualStartActive
  const routeAccessibilityLabel = isRouteMode
    ? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.postroit_marshrut_vybrano_value1_iz_2_tochek_926447de', { value1: Math.min(routePointCount, 2) })
    : i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.postroit_marshrut_da7efcc5')
  const routeHintText = routeManualStartActive && routePointCount === 0
    ? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.kosnites_karty_chtoby_vybrat_novyy_start_mar_1cc95c5d')
    : routePointCount === 1
    ? routeManualStartActive
      ? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.start_zadan_vyberite_mesto_naznacheniya_na__592e64c1')
      : i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.start_zadan_moe_mestopolozhenie_vyberite_mes_0022783b')
    : needsRouteStartChoice
      // Короткая версия: ряд «Старт · Моё местоположение · На карте» уже стоит
      // прямо над подсказкой, поэтому дублировать в ней кнопку «Указать старт
      // вручную» и объяснять оба варианта текстом не нужно.
      ? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.start_ne_opredelen_vyberite_ego_vyshe_a1f4c2d7')
      : i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.kosnites_karty_1_ya_tochka_start_2_ya_finish_462b6762')

  // Inline hint shown when entering route mode; auto-hides after a couple of
  // taps (2 points dropped) or a short timeout so it never blocks the map.
  const [hintVisible, setHintVisible] = useState(false)
  useEffect(() => {
    if (!isRouteMode) {
      setHintVisible(false)
      return
    }
    setHintVisible(true)
    if (needsRouteStartChoice) return
    const timer = setTimeout(() => setHintVisible(false), ROUTE_HINT_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [isRouteMode, needsRouteStartChoice, routeManualStartActive, routePointCount])
  useEffect(() => {
    if (routePointCount >= 2) setHintVisible(false)
  }, [routePointCount])
  // Правило «подсказка уходит на двух точках» держит РЕНДЕР, а не только эффект
  // выше: у того в зависимостях один `routePointCount`, поэтому вход в режим с
  // уже готовыми двумя точками не сбрасывает `hintVisible`. Ярус теперь ОДИН, и
  // залипшая подсказка легла бы прямо на сводку — она на том же `popoverTop`.
  const showRouteHint = isRouteMode && hintVisible && routePointCount < 2

  const {
    distanceMeters,
    durationSeconds,
    distanceText: routeDistanceText,
    durationText: routeDurationText,
  } = resolveRouteMetrics(routeDistance, routeDuration, transportMode)
  const hasRouteDistance = isRouteMode && distanceMeters > 0
  // Ярус не пустеет между второй точкой и ответом роутинга. Признак ожидания —
  // ТОЛЬКО отсутствие дистанции: ни `routingLoading` (включается после дебаунса,
  // useRouting.ts), ни `route === null` (адаптер кладёт в стор `distance: 0`,
  // useRouteStoreAdapter.ts:158) окно не закрывают — проверено пробой (#1699).
  const routeAwaitingGeometry = isRouteMode && routePointCount >= 2 && !hasRouteDistance
  const routeSummaryKey = hasRouteDistance
    ? `${transportMode}:${Math.round(distanceMeters)}:${Math.round(durationSeconds)}`
    : ''
  const [dismissedRouteSummaryKey, setDismissedRouteSummaryKey] = useState('')
  // Крестик есть только у готовой сводки: dismiss транзитного яруса ожидания
  // пришлось бы хранить ключом, который гасил бы его и у следующих маршрутов.
  const showRouteSummary =
    routeAwaitingGeometry || (hasRouteDistance && dismissedRouteSummaryKey !== routeSummaryKey)
  // Подпись — только у НЕнормальных состояний: «Маршрут готов» рядом с
  // «3,6 км · 11 мин» ничего не добавляет, зато на 375dp усекается до
  // бессмысленного «Маршрут …» (браузерная проба #1699).
  const routeSummaryStatus = routeAwaitingGeometry
    ? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.marshrut_obnovlyaetsya_eab45ca3')
    : routingError === ROUTING_DIRECT_LINE
      ? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.pryamaya_liniya_79c7e056')
      : routingLoading
        ? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.marshrut_obnovlyaetsya_eab45ca3')
        : null
  const routeSummaryLabel = buildRouteSummaryLabel(
    routeSummaryStatus ?? i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.marshrut_gotov_e4454e9a'),
    routeDistanceText,
    routeDurationText,
  )

  // R-1 — глобальной шапки на табе карты больше нет, поэтому overlay сам отвечает
  // за отступ под статус-бар/нотч. Геометрия ряда объявлена в его styles-модуле:
  // на неё же опирается гео-баннер из другого поддерева (см. getMapToolbarBottom).
  const toolbarPaddingTop = getMapToolbarPaddingTop(topInset)
  // Ряд иконок не должен уезжать за правый край: слева от него стоит кнопка
  // локации, по краям — padding root. Что не помещается — ужимается к видимому
  // кругу (см. iconButtonTouch), а не обрезается.
  const toolbarMaxWidth =
    viewportWidth > 0
      ? Math.max(
          MAP_TOOLBAR_TOUCH_TARGET_SIZE,
          viewportWidth - MAP_TOOLBAR_TOUCH_TARGET_SIZE - TOOLBAR_EDGE_OFFSET,
        )
      : undefined
  // Поповеры открываются прямо под своим рядом иконок.
  // Ряд чипов стоит сразу под тулбаром, поэтому ВСЕ поповеры (включая радиус)
  // открываются ниже него — иначе поповер лёг бы прямо на чипы.
  const activeFiltersOffset = showActiveFiltersRow ? MAP_FILTER_CHIPS_STACK_OFFSET : 0
  // Сводка радиуса не занимает ярус под рядом: значение — бейдж кнопки ◎, а
  // город и выбор старта открываются в её поповере (ряд карты — одна строка).
  const visibleRadiusSummary = !isRouteMode ? radiusSummary : undefined
  const basePopoverTop = getMapToolbarBottom(topInset) + 6 + activeFiltersOffset
  // Селектор старта и сводка взаимоисключают друг друга и занимают один и тот
  // же ярус, поэтому смещение считается один раз, а не складывается (#1699).
  const routeRowOffset = showRouteStartSelector || showRouteSummary ? MAP_ROUTE_ROW_STACK_OFFSET : 0
  const popoverTop = basePopoverTop + routeRowOffset
  const routePopoverTop = popoverTop
  // В route-режиме иконка «Слои» уезжает на 4 шага влево (появляется ряд
  // маршрута), поэтому якорь у неё далеко от правого края — карточка шириной
  // 272+ вылезала за ЛЕВЫЙ край экрана и обрезалась. Ширину считаем от якоря, но
  // сам якорь прижимаем так, чтобы карточка целиком помещалась в экран.
  const layersPopoverAnchorRight = isRouteMode
    ? TOOLBAR_EDGE_OFFSET + BUTTON_STEP * 4
    : LAYERS_POPOVER_RIGHT
  const layersPopoverWidth = Math.min(
    360,
    // viewportWidth === 0 (SSR/первый кадр) не должен схлопывать карточку в 0.
    viewportWidth > 0 ? viewportWidth - TOOLBAR_EDGE_OFFSET * 2 : Number.POSITIVE_INFINITY,
    Math.max(
      LAYERS_POPOVER_MIN_WIDTH,
      viewportWidth - layersPopoverAnchorRight - TOOLBAR_EDGE_OFFSET,
    ),
  )
  const layersPopoverRight = clampPopoverRight(
    layersPopoverAnchorRight,
    layersPopoverWidth,
    viewportWidth,
  )
  const radiusPopoverWidth = visibleRadiusSummary
    ? Math.min(
        RADIUS_POPOVER_SUMMARY_WIDTH,
        viewportWidth > 0 ? viewportWidth - TOOLBAR_EDGE_OFFSET * 2 : RADIUS_POPOVER_SUMMARY_WIDTH,
      )
    : RADIUS_POPOVER_WIDTH
  const radiusPopoverRight = clampPopoverRight(
    RADIUS_POPOVER_RIGHT,
    radiusPopoverWidth,
    viewportWidth,
  )
  // #2251 — the phone's entry to the map tour, in «Слои и настройки карты»: the
  // card closes first, so the tour is the only overlay (#607, #1008).
  const layersButtonRef = useRef<ViewInstance>(null)
  const showMapHelp = useCallback(() => {
    onClosePopover()
    restartMapOnboarding(layersButtonRef.current)
  }, [onClosePopover])
  const transportPopoverRight = clampPopoverRight(
    TRANSPORT_POPOVER_RIGHT,
    TRANSPORT_POPOVER_WIDTH,
    viewportWidth,
  )

  return (
    <View
      pointerEvents="box-none"
      style={[styles.root, { paddingTop: toolbarPaddingTop }]}
      testID="map-mobile-top-overlay"
    >
      <Pressable
        testID="map-center-user-quick"
        onPress={onCenterOnUser}
        accessibilityRole="button"
        accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.pokazat_moe_mestopolozhenie_e7418fde')}
        // Таргет — собственная рамка 48dp, без hitSlop (#2236): родитель —
        // полноэкранный box-none root, поэтому на Android кольцо hitSlop отдало
        // бы касание кнопке в JS, а нативное касание — WebView карты под ней.
        style={({ pressed }) => [styles.iconButtonTouch, pressed && styles.iconButtonPressed]}
      >
        <View style={styles.iconButton} pointerEvents="none">
          <Feather name={MAP_ACTION_ICON.locate} size={ICON_SIZE} color={colors.primaryDark} />
        </View>
      </Pressable>

      <View style={styles.toolbarStack} pointerEvents="box-none">
        {/* Кнопки ряда идут вплотную своими 48dp-таргетами. hitSlop над картой
            запрещён (#2236, guard-touch-targets): он перекрывал бы соседа, а
            кольцо за краем ряда отдавало бы нативное касание карте. */}
        <View
          style={[styles.toolbar, toolbarMaxWidth ? { maxWidth: toolbarMaxWidth } : null]}
          pointerEvents="auto"
        >
          {onOpenPlaceSearch && !isRouteMode ? (
            <MapToolbarLabeledButton
              testID="map-mobile-filters-button"
              targetRef={targetRegistry?.['map-mobile-filters-button']}
              onPress={onOpenPlaceSearch}
              icon="search"
              compact
              label={i18nT('map:placeSearch.short')}
              accessibilityLabel={i18nT('map:placeSearch.open')}
              colors={colors}
              styles={styles}
            />
          ) : (
            <Pressable
              testID="map-mobile-filters-button"
              ref={targetRegistry?.['map-mobile-filters-button']}
              onPress={onOpenFilters}
              accessibilityRole="button"
              accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.otkryt_filtry_2e8bb063')}
              style={({ pressed }) => [styles.iconButtonTouch, pressed && styles.iconButtonPressed]}
            >
              <View style={styles.iconButton} pointerEvents="none">
                <Feather name={MAP_ACTION_ICON.filters} size={ICON_SIZE} color={colors.text} />
              </View>
            </Pressable>
          )}

          {!isRouteMode && (
            <Pressable
              testID="map-mobile-radius-button"
              onPress={onToggleRadius}
              accessibilityRole="button"
              accessibilityState={{ expanded: activePopover === 'radius' }}
              accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.radius_value1_760a1afd', {
                value1: visibleRadiusSummary ? ` ${visibleRadiusSummary}` : radiusBadge ? ` ${radiusBadge}` : '',
              })}
              style={({ pressed }) => [styles.iconButtonTouch, pressed && styles.iconButtonPressed]}
            >
              <View
                style={[
                  styles.iconButton,
                  activePopover === 'radius' && styles.iconButtonActive,
                ]}
                pointerEvents="none"
              >
                <Feather name={MAP_ACTION_ICON.radius} size={ICON_SIZE} color={colors.text} />
                {!!radiusBadge && (
                  <View style={styles.badge} pointerEvents="none">
                    <RNText style={styles.badgeText} numberOfLines={1}>
                      {radiusBadge}
                    </RNText>
                  </View>
                )}
              </View>
            </Pressable>
          )}

          <Pressable
            ref={layersButtonRef}
            testID="map-mobile-layers-button"
            onPress={onToggleLayers}
            accessibilityRole="button"
            accessibilityState={{ expanded: activePopover === 'layers' }}
            accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.sloi_i_nastroyki_karty_603c618f')}
            style={({ pressed }) => [styles.iconButtonTouch, pressed && styles.iconButtonPressed]}
          >
            <View
              style={[
                styles.iconButton,
                activePopover === 'layers' && styles.iconButtonActive,
              ]}
              pointerEvents="none"
            >
              <Feather name={MAP_ACTION_ICON.layers} size={ICON_SIZE} color={colors.text} />
            </View>
          </Pressable>

          <Pressable
            testID="map-mobile-open-list"
            ref={targetRegistry?.['map-mobile-open-list']}
            onPress={onOpenList}
            accessibilityRole="button"
            accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.pokazat_spisok_ryadom_value1_1dee15c6', { value1: listBadge ? ` — ${listBadge}` : '' })}
            style={({ pressed }) => [styles.iconButtonTouch, pressed && styles.iconButtonPressed]}
          >
            <View style={styles.iconButton} pointerEvents="none">
              <Feather name={MAP_ACTION_ICON.list} size={ICON_SIZE} color={colors.text} />
              {!!listBadge && (
                <View style={styles.badge} pointerEvents="none">
                  <RNText style={styles.badgeText} numberOfLines={1}>
                    {listBadge}
                  </RNText>
                </View>
              )}
            </View>
          </Pressable>

          {/* Сброс фильтров и радиуса + fit к точкам — подписанная плитка, только
              когда сбрасывать есть что (#2777, useMapMobilePointSummary). Вход в
              маршрут — тоже с подписью; в route-режиме его слот (и testID)
              занимает индикатор маршрута. */}
          {!isRouteMode && onShowAllPlaces && (
            <MapToolbarLabeledButton
              testID="map-mobile-show-all"
              onPress={onShowAllPlaces}
              icon={MAP_ACTION_ICON.reset}
              label={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.resetShort')}
              accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.resetA11y')}
              active={hasActiveFilters}
              colors={colors}
              styles={styles}
            />
          )}
          {!isRouteMode && onEnterRoute && (
            <MapToolbarLabeledButton
              testID="map-mobile-route-button"
              targetRef={targetRegistry?.['map-mobile-route-button']}
              onPress={onEnterRoute}
              icon={MAP_ACTION_ICON.route}
              label={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.routeShort')}
              accessibilityLabel={routeAccessibilityLabel}
              colors={colors}
              styles={styles}
            />
          )}

          {isRouteMode && (
            <View
              style={styles.routeToolbar}
              pointerEvents="auto"
              testID="map-mobile-route-toolbar"
            >
              <View
                testID="map-mobile-route-button"
            ref={targetRegistry?.['map-mobile-route-button']}
                accessibilityRole="text"
                accessibilityLabel={routeAccessibilityLabel}
                style={styles.iconButtonTouch}
              >
                <View style={[styles.iconButton, styles.iconButtonActive]} pointerEvents="none">
                  <Feather name={MAP_ACTION_ICON.route} size={ICON_SIZE} color={colors.primary} />
                  {!!routeProgressLabel && (
                    <View style={styles.routeProgressBadge} pointerEvents="none">
                      <RNText style={styles.badgeText} numberOfLines={1}>
                        {routeProgressLabel}
                      </RNText>
                    </View>
                  )}
                </View>
              </View>

              <Pressable
                testID="map-mobile-transport-button"
                onPress={onToggleTransport}
                accessibilityRole="button"
                disabled={routeAddressDraftVisible}
                accessibilityState={{ expanded: activePopover === 'transport', disabled: routeAddressDraftVisible }}
                accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.tip_peredvizheniya_value1_d6bdfd68', { value1: getTransportLabel(transportMode) })}
                style={({ pressed }) => [styles.iconButtonTouch, pressed && styles.iconButtonPressed]}
              >
                <View
                  style={[
                    styles.iconButton,
                    activePopover === 'transport' && styles.iconButtonActive,
                  ]}
                  pointerEvents="none"
                >
                  <MapIcon name={TRANSPORT_ICON[transportMode]} size={ICON_SIZE} color={routeAddressDraftVisible ? colors.textMuted : colors.text} />
                </View>
              </Pressable>

              <Pressable
                testID="map-mobile-route-clear-button"
                onPress={onClearRoute}
                accessibilityRole="button"
                accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.ochistit_marshrut_3265b685')}
                style={({ pressed }) => [styles.iconButtonTouch, pressed && styles.iconButtonPressed]}
              >
                <View style={styles.iconButton} pointerEvents="none">
                  <Feather name="x" size={ICON_SIZE} color={colors.text} />
                </View>
              </Pressable>
            </View>
          )}
        </View>

        {/* Вход в режим маршрута — FAB справа снизу (MapMobileLayout), а не
            пилюля в шапке: она была третьим ярусом поверх карты и уводила
            основное действие под большой палец только на широких экранах. */}

        {/* Чипы активных фильтров: снять поштучно (✕) или «Сбросить всё».
            Один ряд, горизонтальный скролл при большом количестве фильтров. */}
        {showActiveFiltersRow && (
          <View
            style={[styles.activeFiltersRow, { maxWidth: routeRowWidth }]}
            pointerEvents="auto"
          >
            <ActiveFiltersBar
              testID="map-mobile-active-filters"
              variant="floating"
              alwaysShowClearAll
              filters={visibleActiveFilters as { key: string; label: string }[]}
              onRemoveFilter={onRemoveActiveFilter!}
              onClearAll={onClearActiveFilters}
            />
          </View>
        )}

        {showRouteStartSelector && (
          <View
            style={[styles.routeStartSelector, { width: routeRowWidth }]}
            testID="map-mobile-route-start-selector"
          >
            {showRouteStartLabel && (
              <RNText style={styles.routeStartSelectorLabel} numberOfLines={1}>
                {i18nT('map:components.MapPage.RouteBuilder.start_73c944ad')}
              </RNText>
            )}
            <Pressable
              testID="map-mobile-route-start-user"
              onPress={onUseUserLocationStart}
              disabled={!onUseUserLocationStart}
              accessibilityRole="button"
              accessibilityState={{ selected: !routeManualStartActive }}
              aria-pressed={!routeManualStartActive}
              accessibilityLabel={i18nT('map:components.MapPage.MapMobileLayout.moe_mestopolozhenie_3ab044c9')}
              style={({ pressed }) => [
                styles.routeStartOption,
                !routeManualStartActive && styles.routeStartOptionActive,
                pressed && styles.iconButtonPressed,
              ]}
            >
              <Feather
                name="crosshair"
                size={14}
                color={!routeManualStartActive ? colors.primaryDark : colors.textMuted}
              />
              <RNText
                style={[
                  styles.routeStartOptionText,
                  !routeManualStartActive && styles.routeStartOptionTextActive,
                ]}
                numberOfLines={1}
              >
                {i18nT('map:components.MapPage.MapMobileLayout.moe_mestopolozhenie_3ab044c9')}
              </RNText>
            </Pressable>
            <Pressable
              testID="map-mobile-route-start-map"
              onPress={onStartManualRoute}
              disabled={!onStartManualRoute}
              accessibilityRole="button"
              accessibilityState={{ selected: routeManualStartActive }}
              aria-pressed={routeManualStartActive}
              accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.ukazat_start_marshruta_vruchnuyu_d0723436')}
              style={({ pressed }) => [
                styles.routeStartOption,
                routeManualStartActive && styles.routeStartOptionActive,
                pressed && styles.iconButtonPressed,
              ]}
            >
              <Feather
                name="map-pin"
                size={14}
                color={routeManualStartActive ? colors.primaryDark : colors.textMuted}
              />
              <RNText
                style={[
                  styles.routeStartOptionText,
                  routeManualStartActive && styles.routeStartOptionTextActive,
                ]}
                numberOfLines={1}
              >
                {i18nT('map:screens.tabs.PlacesScreen_parts.na_karte_d98b1d80')}
              </RNText>
            </Pressable>
          </View>
        )}

        {/* Одна строка вместо карточки в два яруса; контракт яруса —
            docs/features/map.md → «Route mobile chrome contract» (#1699). */}
        {showRouteSummary && !routeAddressDraftVisible && (
          <View
            style={[styles.routeSummaryCard, { maxWidth: routeRowWidth }]}
            pointerEvents="auto"
            testID="map-mobile-route-summary"
            accessibilityLiveRegion="polite"
            accessibilityLabel={routeSummaryLabel}
          >
            {/* Содержимое собрано в один ужимаемый выход, крестик — вне его:
                иначе на узком экране (длинная локаль времени, крупный системный
                шрифт) неужимаемые метрики вытолкнули бы крестик за край пилюли
                и экрана, и сводку стало бы нечем закрыть. */}
            <View style={styles.routeSummaryContent}>
              <Feather name={MAP_ACTION_ICON.route} size={13} color={colors.primaryDark} />
              {!!routeSummaryStatus && (
                <RNText style={styles.routeSummaryTitle} numberOfLines={1}>
                  {routeSummaryStatus}
                </RNText>
              )}
              <View style={styles.routeSummaryMetrics}>
                {!!routeDistanceText && (
                  <View style={styles.routeSummaryMetric}>
                    <Feather name="map" size={12} color={colors.primary} />
                    <RNText style={styles.routeSummaryMetricText} numberOfLines={1}>
                      {routeDistanceText}
                    </RNText>
                  </View>
                )}
                {!!routeDurationText && (
                  <View style={styles.routeSummaryMetric}>
                    <Feather name="clock" size={12} color={colors.primary} />
                    <RNText style={styles.routeSummaryMetricText} numberOfLines={1}>
                      {routeDurationText}
                    </RNText>
                  </View>
                )}
              </View>
            </View>
            {!routeAwaitingGeometry && (
              <Pressable
                testID="map-mobile-route-summary-close"
                onPress={() => setDismissedRouteSummaryKey(routeSummaryKey)}
                accessibilityRole="button"
                accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.skryt_svodku_marshruta_9d781c25')}
                style={styles.routeSummaryCloseTouch}
              >
                {({ pressed }) => (
                  <View style={[styles.routeSummaryClose, pressed && styles.routeSummaryClosePressed]}>
                    <Feather name="x" size={15} color={colors.textMuted} />
                  </View>
                )}
              </Pressable>
            )}
          </View>
        )}
      </View>

      {activePopover === 'radius' && (
        <MapMobileRadiusPopover
          colors={colors}
          top={basePopoverTop}
          right={radiusPopoverRight}
          minWidth={visibleRadiusSummary ? radiusPopoverWidth : RADIUS_POPOVER_WIDTH}
          maxWidth={visibleRadiusSummary ? radiusPopoverWidth : undefined}
          options={radiusOptions}
          currentValue={radiusValue}
          summary={visibleRadiusSummary}
          onSelect={onRadiusSelect}
          onRequestClose={onClosePopover}
        />
      )}

      {activePopover === 'layers' && (
        <MapMobileLayersPopover
          colors={colors}
          top={popoverTop}
          right={layersPopoverRight}
          minWidth={layersPopoverWidth}
          maxWidth={layersPopoverWidth}
          mapUiApi={mapUiApi}
          overlayOptions={overlayOptions}
          enabledOverlays={enabledOverlays}
          onOverlayToggle={onOverlayToggle}
          onResetOverlays={onResetOverlays}
          onShowHelp={showMapHelp}
          onRequestClose={onClosePopover}
        />
      )}

      {isRouteMode && activePopover === 'transport' && onTransportSelect && !routeAddressDraftVisible && (
        <MapMobileTransportPopover
          colors={colors}
          top={routePopoverTop}
          right={transportPopoverRight}
          minWidth={TRANSPORT_POPOVER_WIDTH}
          maxWidth={TRANSPORT_POPOVER_WIDTH}
          currentValue={transportMode}
          onSelect={onTransportSelect}
          onRequestClose={onClosePopover}
        />
      )}

      {showRouteHint && !activePopover && (
        <View
          style={[styles.routeHint, { top: routePopoverTop }]}
          pointerEvents={needsRouteStartChoice ? 'box-none' : 'none'}
          testID="map-mobile-route-hint"
        >
          <Feather name="map-pin" size={13} color={colors.primaryDark} />
          <RNText style={styles.routeHintText} numberOfLines={2}>
            {routeHintText}
          </RNText>
          {/* Только «Разрешить»: кнопка «Указать старт вручную» удалена как дубль
              опции «На карте» в ряду «Старт» прямо над подсказкой. Действие
              инлайн в той же строке — плашка больше не занимает два яруса. */}
          {needsRouteStartChoice && !!onRequestLocation && (
            <Pressable
              testID="map-mobile-route-request-location"
              onPress={onRequestLocation}
              accessibilityRole="button"
              accessibilityLabel={i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.razreshit_geolokatsiyu_dlya_marshruta_027a0102')}
              style={({ pressed }) => [
                styles.routeHintActionPrimary,
                pressed && styles.routeHintActionPressed,
              ]}
            >
              <RNText style={styles.routeHintActionPrimaryText} numberOfLines={1}>
                {i18nT('map:components.MapPage.MapMobile.MapMobileTopOverlay.razreshit_b419aad0')}</RNText>
            </Pressable>
          )}
        </View>
      )}
    </View>
  )
}

export const MapMobileTopOverlay = React.memo(MapMobileTopOverlayInner)

export const IS_TOP_OVERLAY_WEB = Platform.OS === 'web'
