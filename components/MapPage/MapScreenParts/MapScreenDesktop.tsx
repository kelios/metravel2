import type { MapOnboardingTargetRegistry } from '@/components/MapPage/MapOnboarding';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ViewInstance, AccessibilityInfo, ActivityIndicator, BackHandler, Platform, Pressable, Text, View, useWindowDimensions } from 'react-native'
import Animated from 'react-native-reanimated'
import Feather from '@expo/vector-icons/Feather'

import { MAP_OFFLINE_INDICATOR_TOP, MapOfflineIndicator } from '@/components/MapPage/MapOfflineIndicator'
import { restartMapOnboarding } from '@/components/MapPage/MapOnboarding'
import MapPanelHeader from '@/components/MapPage/MapPanelHeader'
import { MapMobileLayersPopover } from '@/components/MapPage/MapMobile/MapMobileLayersPopover'
import { MapRadiusSummary } from '@/components/MapPage/MapRadiusSummary'
import { MapMobileRadiusPopover } from '@/components/MapPage/MapMobile/MapMobileRadiusPopover'
import { useDockReservePx } from '@/components/layout/bottomChromeInset'
import type { ThemedColors } from '@/hooks/useTheme'
import type { MapUiApi } from '@/types/mapUi'
import { applyWebTitle, webTitleRef } from '@/utils/webProps'
import { qualifyMapPointCount } from '@/utils/mapPointCount'
import { HIDDEN_FROM_SCREEN_READERS, screenReaderActivateProps } from '@/components/MapPage/screenReaderTwin'
import { DESKTOP_LAYERS_FAB_RIGHT, DESKTOP_RADIUS_FAB_RIGHT } from '@/screens/tabs/map.styles'
import { NO_DESKTOP_INSETS, getDesktopPopoverMaxHeight, type DesktopBranchInsets } from '@/screens/tabs/mapDesktopInsets'
import {
  ActiveFiltersBar,
  MapOnboarding,
  TravelListPanel,
} from '@/screens/tabs/mapDeferred'

import {
  CollapsedIconButton,
  POINTER_EVENTS_NONE,
  PRESSED_OPACITY_07,
  PRESSED_OPACITY_085,
} from './shared'
import { translate as i18nT } from '@/i18n'
import { MAP_ACTION_ICON } from '@/components/MapPage/mapActionIcons'


type MapScreenDesktopProps = {
  targetRegistry?: MapOnboardingTargetRegistry
  styles: any
  themedColors: any
  isWeb: boolean
  isMobile: boolean
  isDesktopCollapsed: boolean
  desktopPanelWidth: number
  rightPanelTab: string
  activePanelTab: 'search' | 'route' | 'travels'
  panelRef: any
  panelStyle: any
  toggleDesktopCollapse: () => void
  handleSelectSearchTab: () => void
  handleSelectRouteTab: () => void
  selectTravelsTab: () => void
  handleResizeMouseDown: (e: any) => void
  filtersPanelProps: any
  activeFilterItems: any[]
  handleRemoveActiveFilter: (key: string) => void
  handleClearAllFilters: () => void
  handleExpandRadius: () => void
  travelsData: any[]
  loading: boolean
  isFetching: boolean
  isPlaceholderData: boolean
  hasMore: boolean
  onLoadMore?: () => void
  refetchMapData: () => void
  buildRouteTo: (item: any) => void
  focusPlace?: (item: any) => void
  travelsCount: number
  currentRadius: string | number
  /** Центр радиус-запроса — точка отсчёта расстояний списка без GPS (#2776). */
  coordinates: any
  routeStart?: { latitude: number; longitude: number } | null
  userLocation?: { latitude: number; longitude: number } | null
  transportMode: any
  isConnected: boolean
  mapReady: boolean
  shouldLoadOnboarding: boolean
  /**
   * The page `<h1>` when the expanded panel header is its active anchor
   * (#1640). Undefined means it is mounted in the map-corner anchor instead.
   */
  panelHeading?: React.ReactNode
}

/**
 * Desktop chrome: the left panel or its collapsed strip. Rendered as a flex
 * sibling BEFORE the stable map host (see MapScreenShell) so the map node is
 * never re-parented on a breakpoint flip. #217.
 *
 * #2172 — one panel model for every platform at width ≥ 768 (desktop web,
 * iPad, Android tablets): the panel is either expanded or collapsed into the
 * 56-wide strip, and there is no "hidden" state — an invisible panel left
 * in the row was an empty, dead (iOS) or still tappable (Android) column. Only
 * the mouse-driven resize handle and the persisted width stay web-only.
 */
export function MapScreenDesktopChrome({
  targetRegistry,
  styles,
  themedColors,
  isWeb,
  isMobile,
  isDesktopCollapsed,
  desktopPanelWidth,
  rightPanelTab,
  activePanelTab,
  panelRef,
  panelStyle,
  toggleDesktopCollapse,
  handleSelectSearchTab,
  handleSelectRouteTab,
  selectTravelsTab,
  handleResizeMouseDown,
  filtersPanelProps,
  activeFilterItems,
  handleRemoveActiveFilter,
  handleClearAllFilters,
  handleExpandRadius,
  travelsData,
  loading,
  isFetching,
  isPlaceholderData,
  hasMore,
  onLoadMore,
  refetchMapData,
  buildRouteTo,
  focusPlace,
  travelsCount,
  currentRadius,
  coordinates,
  routeStart,
  userLocation,
  transportMode,
  panelHeading,
}: MapScreenDesktopProps) {
  const showDesktopCollapsedStrip = !isMobile && isDesktopCollapsed
  const showDesktopExpandedPanel = !showDesktopCollapsedStrip

  // #2243 — screen-reader focus follows the chevron on native (ios-designer,
  // #2172 «Дизайн-решение п. 5»): after «Свернуть панель» it lands on
  // «Развернуть панель», after «Развернуть панель» back on «Свернуть панель».
  // The pressed button unmounts with the toggle, so without this VoiceOver and
  // TalkBack fall back to the top of the screen. The target exists only after
  // the state flip, so the event goes out from the commit effect, not from the
  // press handler. Web keeps its DOM focus model (unchanged).
  const collapseButtonRef = useRef<ViewInstance>(null)
  const expandButtonRef = useRef<ViewInstance>(null)
  const pendingFocusRef = useRef<'collapse' | 'expand' | null>(null)
  const handleChevronPress = useCallback(
    (next: 'collapse' | 'expand') => {
      if (!isWeb) pendingFocusRef.current = next
      toggleDesktopCollapse()
    },
    [isWeb, toggleDesktopCollapse],
  )
  useEffect(() => {
    const target = pendingFocusRef.current
    if (!target) return
    const node = (target === 'expand' ? expandButtonRef : collapseButtonRef).current
    if (!node) return
    pendingFocusRef.current = null
    AccessibilityInfo.sendAccessibilityEvent(node, 'focus')
  }, [isDesktopCollapsed])

  // #2172 — one collapse control (same node, label and look) on every
  // platform; only its parent differs. Web: a child of the panel past its right
  // edge — DOM hit-testing reaches it. Native: a sibling of the panel in the
  // row at the same spot (`collapseToggleInPanel` positions it), inside the
  // row's bounds and above the map: Android dispatches the native touch by
  // parent bounds, so a child past the panel edge also leaked the tap into the
  // map WebView under it (#2113 device QA: in «Маршрут» it set a route point).
  // Desktop-branch controls carry no hitSlop: on Android the JS target grows by
  // it while the native touch outside the view still lands on the map.
  // #2243 — on native the visible chevron is hidden from screen readers; its
  // twin `map-panel-collapse-a11y` (below) is the node they read and focus.
  const collapseLabel = i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.svernut_panel_2b99d933')
  const collapseButton = (
    <Pressable
      ref={isWeb ? collapseButtonRef : undefined}
      testID="map-panel-collapse-button"
      style={({ pressed }) => [styles.collapseToggleInPanel, pressed && PRESSED_OPACITY_07]}
      onPress={() => handleChevronPress('expand')}
      accessibilityRole="button"
      accessibilityLabel={collapseLabel}
      {...(isWeb ? null : HIDDEN_FROM_SCREEN_READERS)}
    >
      <Feather name="chevron-left" size={16} color={themedColors.textMuted} />
    </Pressable>
  )

  return (
    <>
      {showDesktopCollapsedStrip && (
        <View testID="map-panel-collapsed" style={styles.collapsedPanel}>
          <Pressable
            // Web: the hover title; native: the #2243 focus target.
            ref={webTitleRef(i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.razvernut_panel_4e58160a')) ?? expandButtonRef}
            testID="map-panel-expand-button"
            style={({ pressed }) => [styles.collapseToggle, pressed && PRESSED_OPACITY_07]}
            onPress={() => handleChevronPress('collapse')}
            accessibilityRole="button"
            accessibilityLabel={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.razvernut_panel_4e58160a')}
          >
            <Feather name="chevron-right" size={18} color={themedColors.text} />
          </Pressable>
          <CollapsedIconButton
            icon="list"
            label={qualifyMapPointCount(i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.spisok_tochek_value1_3daae6f8', { value1: travelsCount }), filtersPanelProps?.contextValue?.resultsTotalScope)}
            title={qualifyMapPointCount(i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.spisok_tochek_value1_3daae6f8', { value1: travelsCount }), filtersPanelProps?.contextValue?.resultsTotalScope)}
            onPress={() => {
              toggleDesktopCollapse()
              selectTravelsTab()
            }}
            styles={styles}
            iconColor={themedColors.textMuted}
            badge={travelsCount}
            badgeStyles={{ container: styles.collapsedBadge, text: styles.collapsedBadgeText }}
          />
          <CollapsedIconButton
            icon={MAP_ACTION_ICON.route}
            label={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.postroenie_marshruta_c3fdf7cc')}
            title={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.postroit_marshrut_20dc07d3')}
            onPress={() => {
              toggleDesktopCollapse()
              handleSelectRouteTab()
            }}
            styles={styles}
            iconColor={themedColors.textMuted}
          />
          <CollapsedIconButton
            icon="sliders"
            label={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.filtry_e60de25e')}
            title={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.filtry_e60de25e')}
            onPress={() => {
              toggleDesktopCollapse()
              handleSelectSearchTab()
            }}
            styles={styles}
            iconColor={themedColors.textMuted}
          />
        </View>
      )}

      {/* #2243 — native: the chevron's screen-reader twin, first in the row
          with no zIndex (iOS reads in mount order) inside a slot from the row's
          top-left corner (Android sorts siblings by geometry) — see
          `collapseToggleLead`. The visible chevron (zIndex, over the map's
          edge) follows the panel and is hidden from screen readers. */}
      {showDesktopExpandedPanel && !isWeb && (
        <View
          testID="map-panel-collapse-lead"
          style={styles.collapseToggleLead}
          pointerEvents="none"
          collapsable={false}
        >
          <View
            ref={collapseButtonRef}
            testID="map-panel-collapse-a11y"
            style={styles.collapseToggleA11y}
            accessible
            accessibilityRole="button"
            accessibilityLabel={collapseLabel}
            {...screenReaderActivateProps(() => handleChevronPress('expand'))}
          />
        </View>
      )}
      {showDesktopExpandedPanel && (
        <Animated.View
          ref={panelRef}
          testID={isWeb ? 'map-panel-expanded' : undefined}
          style={[
            styles.rightPanel,
            // On web the collapse state owns this branch. The separate mobile
            // panel transition must not leave the mounted desktop chrome invisible.
            isWeb ? null : panelStyle,
            !isMobile && isWeb ? { width: desktopPanelWidth } : null,
          ]}
        >
          {!isMobile && isWeb && (
            <View
              testID="map-panel-resize-handle"
              style={styles.resizeHandle}
              onStartShouldSetResponder={() => true}
              {...({ onMouseDown: handleResizeMouseDown } as any)}
            />
          )}
          {isWeb && collapseButton}
          <MapPanelHeader
            targetRegistry={targetRegistry}
            heading={panelHeading}
            activeTab={activePanelTab}
            travelsCount={travelsCount}
            totalScope={filtersPanelProps?.contextValue?.resultsTotalScope}
            themedColors={themedColors}
            styles={styles}
            selectSearchTab={handleSelectSearchTab}
            selectRouteTab={handleSelectRouteTab}
            selectTravelsTab={selectTravelsTab}
          />
          {!isMobile && activePanelTab === 'search' && activeFilterItems.length > 0 && (
            <Suspense fallback={null}>
              <ActiveFiltersBar
                filters={activeFilterItems}
                onRemoveFilter={handleRemoveActiveFilter}
                onClearAll={handleClearAllFilters}
              />
            </Suspense>
          )}
          <View style={styles.panelContent}>
            {rightPanelTab === 'filters' ? (
              filtersPanelProps?.Component ? (
                <Suspense
                  fallback={
                    <View style={styles.panelPlaceholder}>
                      <Text style={styles.panelPlaceholderText}>{i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.zagruzka_filtrov_611549f2')}</Text>
                    </View>
                  }
                >
                  <filtersPanelProps.Component {...filtersPanelProps.contextValue}>
                    {/* #2217 — «Сбросить» lives in the filters footer on every
                        branch (the same FiltersPanelFooter as the phone sheet);
                        the panel header has no reset action any more. */}
                    <filtersPanelProps.Panel hideTopControls />
                  </filtersPanelProps.Component>
                </Suspense>
              ) : (
                <View style={styles.panelPlaceholder}>
                  <Text style={styles.panelPlaceholderText}>{i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.zagruzka_filtrov_611549f2')}</Text>
                </View>
              )
            ) : (
              <View
                testID="map-travels-tab"
                style={{ flex: 1 }}
              >
                <Suspense fallback={<ActivityIndicator style={{ paddingVertical: 32 }} color={themedColors.primary} />}>
                  <TravelListPanel
                    categoryOptions={filtersPanelProps?.contextValue?.filters?.categoryTravelAddress}
                    travelsData={travelsData}
                    totalCount={travelsCount}
                    totalScope={filtersPanelProps?.contextValue?.resultsTotalScope}
                    buildRouteTo={buildRouteTo}
                    onSelectPlace={focusPlace}
                    isMobile={isMobile}
                    isLoading={loading || isFetching}
                    hasMore={hasMore}
                    onLoadMore={onLoadMore}
                    isRefreshing={isFetching && isPlaceholderData}
                    onRefresh={refetchMapData}
                     currentRadiusKm={currentRadius}
                    userLocation={userLocation ?? null}
                    searchCenter={coordinates}
                    routeStart={routeStart}
                    routeSearchRetry={filtersPanelProps?.contextValue?.routeSearch?.retry}
                    categoryDictionaryRetry={filtersPanelProps?.contextValue?.filters?.retryCategoryDictionary}
                    transportMode={transportMode}
                    onResetFilters={handleClearAllFilters}
                    onExpandRadius={handleExpandRadius}
                  />
                </Suspense>
              </View>
            )}
          </View>
        </Animated.View>
      )}
      {showDesktopExpandedPanel && !isWeb && collapseButton}
    </>
  )
}

interface DesktopOverlayOption {
  id: string
  title: string
  category?: string
}

type MapScreenDesktopOverlaysProps = {
  targetRegistry?: MapOnboardingTargetRegistry
  styles: any
  themedColors: any
  /** Desktop branch only (width ≥ 768, any platform): always false in practice. */
  isMobile: boolean
  /**
   * #2172/#2233 — the branch's own safe-area insets (`getDesktopBranchInsets`):
   * zeros on web; on native the status bar on top (no app header on /map) and
   * the camera cutout on the sides (Android phone in landscape).
   */
  insets?: DesktopBranchInsets
  isConnected: boolean
  mapReady: boolean
  shouldLoadOnboarding: boolean
  skipAutomaticTour?: boolean
  // Layers floating-control state — same controlled overlay source the filters
  // panel/mobile toolbar use (filtersPanelProps.contextValue). No duplicated logic.
  mapUiApi?: MapUiApi | null
  overlayOptions?: ReadonlyArray<DesktopOverlayOption>
  enabledOverlays?: Record<string, boolean>
  onOverlayToggle?: (id: string, enabled: boolean) => void
  onResetOverlays?: () => void
  // Radius floating-control state — same controlled source as the filters panel
  // (filterValue.radius + onFilterChange('radius', id)). No duplicated logic.
  radiusOptions?: ReadonlyArray<{ id: string; name: string }>
  radiusValue?: string | number
  radiusSummary?: string
  onRadiusSelect?: (id: string) => void
  /**
   * #2263 — «Подсказки» live on the map, outside the panel, so they are
   * reachable with the panel collapsed into the 56 strip. Steps 2–4 of the tour
   * point at the panel tabs, which the strip does not render: the button expands
   * the panel first, then starts the tour (same state as the chrome's chevron).
   */
  isDesktopCollapsed?: boolean
  toggleDesktopCollapse?: () => void
}

/**
 * Desktop overlays that live OUTSIDE the map container (help/radius/layers controls,
 * offline indicator, loading overlay, onboarding). Rendered by the shell as
 * breakpoint shared chrome so they do not affect the map host position.
 */
export function MapScreenDesktopOverlays({
  targetRegistry,
  styles,
  themedColors,
  isMobile,
  insets = NO_DESKTOP_INSETS,
  isConnected,
  mapReady,
  shouldLoadOnboarding,
  skipAutomaticTour,
  mapUiApi,
  overlayOptions,
  enabledOverlays,
  onOverlayToggle,
  onResetOverlays,
  radiusOptions,
  radiusValue,
  radiusSummary,
  onRadiusSelect,
  isDesktopCollapsed = false,
  toggleDesktopCollapse,
}: MapScreenDesktopOverlaysProps) {
  const helpButtonRef = useRef<ViewInstance>(null)
  const helpLabel = i18nT('map:components.MapPage.MapPanelHeader.pokazat_podskazki_po_karte_5d9bc7dd')
  const setHelpButtonRef = useCallback((node: ViewInstance | null) => {
    helpButtonRef.current = node
    if (Platform.OS === 'web') applyWebTitle(node, helpLabel)
  }, [helpLabel])
  const openMapHelp = useCallback(() => {
    if (isDesktopCollapsed) toggleDesktopCollapse?.()
    restartMapOnboarding(helpButtonRef.current)
  }, [isDesktopCollapsed, toggleDesktopCollapse])
  // Desktop «Слои» floating control: layers live on the map (Google-Maps
  // style), no longer inside the left filters panel. Mobile keeps its own icon
  // toolbar + popover. #2172 — the desktop branch is the same on every
  // platform: the popovers and `mapUiApi.setOverlayEnabled` already work on
  // native phones, so iPad and Android tablets get the same controls.
  const showDesktopLayersControl = !isMobile
  // #2243-III — on native the popovers end above the floating dock (its single
  // owner `useDockReservePx`); web keeps its own page layout.
  const { height: windowHeight } = useWindowDimensions()
  const dockReserve = useDockReservePx()
  const popoverTop = insets.top + 16 + 44 + 8
  const popoverMaxHeight =
    Platform.OS === 'web' ? undefined : getDesktopPopoverMaxHeight(windowHeight, popoverTop, dockReserve)
  const [layersOpen, setLayersOpen] = useState(false)
  const toggleLayers = useCallback(() => {
    setLayersOpen((v) => !v)
    setRadiusOpen(false)
  }, [])
  const closeLayers = useCallback(() => setLayersOpen(false), [])

  // Desktop «Радиус» floating control: same on-map cluster as «Слои» (sits
  // immediately to its left). Reuses the controlled radius source from the
  // filters panel; no duplicated radius logic.
  const [radiusOpen, setRadiusOpen] = useState(false)
  const toggleRadius = useCallback(() => {
    setRadiusOpen((v) => !v)
    setLayersOpen(false)
  }, [])
  const closeRadius = useCallback(() => setRadiusOpen(false), [])
  const resolvedRadiusValue = String(radiusValue ?? '')
  const radiusBadge = useMemo(() => {
    const n = Number(resolvedRadiusValue)
    return Number.isFinite(n) && n > 0 ? String(n) : ''
  }, [resolvedRadiusValue])

  // #2172 — Android Back closes an open popover before navigating away
  // (BUG-CLASS-5), like the phone layout does in MapMobileLayout. Registered
  // only while a popover is open, so Back keeps its default otherwise.
  const popoverOpen = layersOpen || radiusOpen
  useEffect(() => {
    if (Platform.OS !== 'android' || !popoverOpen) return
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setLayersOpen(false)
      setRadiusOpen(false)
      return true
    })
    return () => subscription.remove()
  }, [popoverOpen])

  return (
    <>
      {showDesktopLayersControl && (
        <>
          <Pressable
            testID="map-desktop-radius-button"
            onPress={toggleRadius}
            accessibilityRole="button"
            accessibilityState={{ expanded: radiusOpen }}
            accessibilityLabel={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.radius_value1_934e2db6', {
              value1: radiusSummary ? ` ${radiusSummary}` : radiusBadge ? ` ${radiusBadge}` : '',
            })}
            style={({ pressed }) => [
              styles.desktopRadiusFab,
              radiusOpen && styles.desktopRadiusFabActive,
              pressed && PRESSED_OPACITY_085,
            ]}
          >
            <Feather name="target" size={20} color={themedColors.text} />
            {!!radiusBadge && !radiusSummary && (
              <View style={styles.desktopRadiusFabBadge} pointerEvents="none">
                <Text style={styles.desktopRadiusFabBadgeText} numberOfLines={1}>
                  {radiusBadge}
                </Text>
              </View>
            )}
          </Pressable>

          {radiusSummary && !popoverOpen && (
            <MapRadiusSummary label={radiusSummary} colors={themedColors} style={styles.desktopRadiusSummary} />
          )}

          {radiusOpen && (
            <MapMobileRadiusPopover
              colors={themedColors as ThemedColors}
              top={popoverTop}
              maxHeight={popoverMaxHeight}
              right={DESKTOP_RADIUS_FAB_RIGHT + insets.right}
              // Сводка «N км · область» в карточке — вход в выбор старта; в 150
              // она резалась до «60 км · окр…», а пилюля снаружи на это время скрыта.
              minWidth={radiusSummary ? 260 : 150}
              maxWidth={radiusSummary ? 260 : 200}
              options={radiusOptions ?? []}
              currentValue={resolvedRadiusValue}
              summary={radiusSummary}
              onSelect={(id) => onRadiusSelect?.(id)}
              onRequestClose={closeRadius}
            />
          )}

          <Pressable
            testID="map-desktop-layers-button"
            onPress={toggleLayers}
            accessibilityRole="button"
            accessibilityState={{ expanded: layersOpen }}
            accessibilityLabel={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.sloi_i_nastroyki_karty_ed15c793')}
            style={({ pressed }) => [
              styles.desktopLayersFab,
              layersOpen && styles.desktopLayersFabActive,
              pressed && PRESSED_OPACITY_085,
            ]}
          >
            <Feather name="layers" size={20} color={themedColors.text} />
          </Pressable>

          {/* #2217 — «Подсказки» moved out of the panel header into this cluster,
              under «Слои» at the map edge: the top row stays «Радиус», «Слои»,
              because a third slot there reaches into the centred «Искать в этой
              области» pill on a 768–925 px window. Reading order follows the
              picture: «Радиус», «Слои», «Подсказки». While «Слои» is open the
              button is not rendered: the layers card opens on its spot, and the
              button (zIndex 1001, the popover root has none) would sit on the
              card's «×» and start the tour instead of closing the card. Like its
              neighbours: own 44 box inside the root, no hitSlop (#2172 — on
              Android a slop ring over the map WebView leaks the tap into the
              map). */}
          {!layersOpen && (
            <Pressable
              ref={setHelpButtonRef}
              testID="map-desktop-help-button"
              onPress={openMapHelp}
              accessibilityRole="button"
              accessibilityLabel={helpLabel}
              style={({ pressed }) => [styles.desktopHelpFab, pressed && PRESSED_OPACITY_085]}
            >
              <Feather name="help-circle" size={20} color={themedColors.text} />
            </Pressable>
          )}

          {layersOpen && (
            <MapMobileLayersPopover
              colors={themedColors as ThemedColors}
              top={popoverTop}
              maxHeight={popoverMaxHeight}
              right={DESKTOP_LAYERS_FAB_RIGHT + insets.right}
              // MapMobilePopover фиксирует ширину карточки по `minWidth` (width:
              // minWidth), поэтому без него карточка садилась на дефолтные 200px и
              // «Топографическая»/«Показать всё на карте» рвались посреди слова.
              // 280px хватает строке-тумблеру (лейбл + Switch) на одну строку.
              minWidth={280}
              maxWidth={320}
              mapUiApi={mapUiApi}
              overlayOptions={overlayOptions}
              enabledOverlays={enabledOverlays}
              onOverlayToggle={onOverlayToggle}
              onResetOverlays={onResetOverlays}
              onRequestClose={closeLayers}
            />
          )}
        </>
      )}

      <MapOfflineIndicator visible={!isConnected} top={MAP_OFFLINE_INDICATOR_TOP + insets.top} />

      {!mapReady && (
        <View style={[styles.loadingOverlay, POINTER_EVENTS_NONE]} testID="map-loading-overlay">
          <ActivityIndicator color={themedColors.primary} accessibilityLabel={i18nT('map:components.MapPage.MapScreenParts.MapScreenDesktop.zagruzka_karty_8db9bcd2')} />
        </View>
      )}

      {shouldLoadOnboarding && (
        <Suspense fallback={null}>
          {/* Desktop branch: coachmark is mobile-web only, so always false here. */}
          <MapOnboarding targetRegistry={targetRegistry} layout="desktop" mobileWebCoachmark={false} skipAutomaticTour={skipAutomaticTour} />
        </Suspense>
      )}
    </>
  )
}
