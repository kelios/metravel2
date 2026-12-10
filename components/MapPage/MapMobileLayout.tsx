import type { MapMobileLayoutProps } from './MapMobileLayout.types'
import { useMapMobilePointSummary } from '@/hooks/map/useMapMobilePointSummary'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackHandler, Platform, Pressable, Text as RNText, useWindowDimensions, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { useThemedColors } from '@/hooks/useTheme'
import { useSafeAreaInsetsSafe as useSafeAreaInsets } from '@/hooks/useSafeAreaInsetsSafe'
import CatalogFilterCloseButton from '@/components/layout/CatalogFilterCloseButton'
import { useDockReservePx } from '@/components/layout/bottomChromeInset'
import { useBottomSheetStore } from '@/stores/bottomSheetStore'
import { useMapPanelStore } from '@/stores/mapPanelStore'
import { useRouteStore } from '@/stores/routeStore'
import { getLiveUserPosition } from '@/hooks/map/liveUserPosition'
import { useMapMobileDerivations } from '@/hooks/map/useMapMobileDerivations'
import { FiltersSkeleton } from '@/components/ui/SkeletonLoader'
import MapBottomSheet, { type MapBottomSheetRef } from './MapBottomSheet'
import {
  getMapMobileLayoutStyles,
  getSearchAreaButtonBottom,
} from './MapMobileLayout.styles'
import { MapEmptyStateToast } from './MapMobile/MapEmptyStateToast'
import { MapMobileSheetBody } from './MapMobile/MapMobileSheetBody'
import { MapMobileSheetHeader } from './MapMobile/nativeFiltersPanelAdapter'
import { MapMobileTopOverlay } from './MapMobile/MapMobileTopOverlay'
import MapPlaceBottomCard from './MapPlaceBottomCard'
import type { TransportMode } from './transportModes'
import { translate as i18nT } from '@/i18n'


type SheetState = 'collapsed' | 'quarter' | 'half' | 'seventy' | 'full'
// Что показываем в шторке, когда она открыта (по запросу пользователя).
type SheetContentKind = 'list' | 'filters' | 'route'
type FiltersMode = 'radius' | 'route'


const IS_WEB = Platform.OS === 'web'
const PHONE_COMPACT_LAYOUT_MAX_WIDTH = 430
const PHONE_COMPACT_ACTIONS_MAX_WIDTH = 520
const PHONE_STACKED_TOOLBAR_MAX_WIDTH = 360
// Every mobile-web map surface ends flush at the real web dock. The previous
// 104px sheet inset left a visible strip of map between an open panel and the
// 56px dock, while selected-place cards already used the correct boundary.
const WEB_MOBILE_CONSENT_BANNER_INSET = 112
const NATIVE_DOCK_BREATHING_ROOM = 16

export const MapMobileLayout: React.FC<MapMobileLayoutProps> = ({
  targetRegistry,
  travelsData,
  hasMore,
  onLoadMore,
  onRefresh,
  isLoading,
  isRefreshing,
  coordinates,
  radiusSummary,
  transportMode,
  buildRouteTo,
  focusPlace,
  totalCount,
  onCenterOnUser,
  onShowAllPlaces,
  canSearchThisArea,
  onSearchThisArea,
  onOpenFilters,
  filtersPanelProps,
  onToggleFavorite,
  favorites,
  onResetFilters,
  hasActiveFilters,
  onExpandRadius,
  activeFilterItems,
  onRemoveActiveFilter,
  selectedPlace,
  clearSelectedPlace,
  selectedPlaceUserLocation,
  userLocation,
}) => {
  const colors = useThemedColors()
  const insets = useSafeAreaInsets()
  const dockPx = useDockReservePx()
  const { width: viewportWidth } = useWindowDimensions()
  const isNarrow = viewportWidth <= PHONE_COMPACT_LAYOUT_MAX_WIDTH
  const compactSheetActions = viewportWidth <= PHONE_COMPACT_ACTIONS_MAX_WIDTH
  const stackSheetToolbar = viewportWidth <= PHONE_STACKED_TOOLBAR_MAX_WIDTH

  const bottomSheetRef = useRef<MapBottomSheetRef>(null)
  const [consentBannerVisible, setConsentBannerVisible] = useState(false)

  // Контент шторки = list (по умолчанию) | filters (поиск/радиус/категории) | route.
  const [sheetContent, setSheetContent] = useState<SheetContentKind>('list')
  const [hasRouteAddressDraft, setHasRouteAddressDraft] = useState(false)
  // Какой компактный поповер верхнего тулбара открыт (радиус/слои/транспорт) — или ни один.
  const [activePopover, setActivePopover] = useState<
    'radius' | 'layers' | 'transport' | null
  >(null)
  const sheetStateRef = useRef<SheetState>('collapsed')
  const [sheetState, setSheetState] = useState<SheetState>('collapsed')

  const styles = useMemo(
    () =>
      getMapMobileLayoutStyles(colors, {
        isNarrow,
        compactSheetActions,
        stackSheetToolbar,
        isSheetPreview: false,
      }),
    [colors, isNarrow, compactSheetActions, stackSheetToolbar],
  )

  const commandNonce = useMapPanelStore((s) => s.commandNonce)
  const command = useMapPanelStore((s) => s.command)

  const setBottomSheetState = useBottomSheetStore((s) => s.setState)

  const filtersContextProps =
    filtersPanelProps?.props ?? filtersPanelProps?.contextValue
  // #597 — toolbar mode/transport read straight from the store so the floating
  // controls react to clearRouteAndSetMode/setMode without waiting on the
  // memoized filters slice to re-flow down through props.
  const storeMode = useRouteStore((s) => s.mode)
  const storeTransportMode = useRouteStore((s) => s.transportMode)
  const storeRouteDistance = useRouteStore((s) => s.route?.distance ?? null)
  const storeRouteDuration = useRouteStore((s) => s.route?.duration ?? null)
  const storeRoutingLoading = useRouteStore((s) => s.isBuilding)
  const storeRoutingError = useRouteStore((s) => s.error)
  const filtersMode: FiltersMode | undefined =
    (filtersContextProps?.mode as FiltersMode | undefined) ?? storeMode
  const setFiltersMode: ((m: FiltersMode) => void) | undefined =
    filtersContextProps?.setMode

  const handleSheetStateChange = useCallback(
    (state: SheetState) => {
      sheetStateRef.current = state
      setSheetState(state)
      setBottomSheetState(state)
    },
    [setBottomSheetState],
  )

  // Initial collapse on mount + reset shared store on unmount, чтобы залипшее
  // 'full' не заставляло глобальный back-handler (BottomDock) глотать Back на
  // других экранах.
  useEffect(() => {
    sheetStateRef.current = 'collapsed'
    setSheetState('collapsed')
    setBottomSheetState('collapsed')
    bottomSheetRef.current?.snapToCollapsed()
    return () => {
      setBottomSheetState('collapsed')
    }
  }, [setBottomSheetState])

  const openList = useCallback(() => {
    clearSelectedPlace?.()
    setSheetContent('list')
    // Состояние фиксируем синхронно, как в openFiltersSheet: native `onChange`
    // приходит только после анимации снапа, и всё это время FAB «Маршрут» и
    // «Искать в этой области» остаются на экране — то есть ложатся поверх
    // открывающейся шторки.
    handleSheetStateChange('seventy')
    bottomSheetRef.current?.snapToSeventy()
  }, [clearSelectedPlace, handleSheetStateChange])

  // Обычный вход в фильтры оставляет клавиатуру закрытой. Поиск запрашивает фокус отдельно.
  const openFiltersSheet = useCallback(() => {
    setActivePopover(null)
    clearSelectedPlace?.()
    setFiltersMode?.('radius')
    setSheetContent('filters')
    // Record the explicit open intent synchronously. Native bottom-sheet
    // `onChange` arrives after the snap animation, while a map click can finish
    // in the same frame and would otherwise see a stale `collapsed` ref.
    handleSheetStateChange('seventy')
    bottomSheetRef.current?.snapToSeventy()
    onOpenFilters()
  }, [clearSelectedPlace, handleSheetStateChange, onOpenFilters, setFiltersMode])

  const openPlaceSearch = useCallback(() => {
    openFiltersSheet()
    useMapPanelStore.getState().requestSearchFocus()
  }, [openFiltersSheet])

  const closePopover = useCallback(() => setActivePopover(null), [])
  const handleRouteAddressDraftChange = useCallback((active: boolean) => {
    setHasRouteAddressDraft(active)
    if (active) setActivePopover((popover) => popover === 'transport' ? null : popover)
  }, [])

  // Радиус/Слои теперь компактные поповеры под иконкой (не шит на 70%): тогглим
  // локальный state; повторный тап по той же иконке закрывает поповер.
  const toggleRadiusPopover = useCallback(() => {
    clearSelectedPlace?.()
    setActivePopover((prev) => (prev === 'radius' ? null : 'radius'))
  }, [clearSelectedPlace])

  const toggleLayersPopover = useCallback(() => {
    clearSelectedPlace?.()
    setActivePopover((prev) => (prev === 'layers' ? null : 'layers'))
  }, [clearSelectedPlace])

  const openRouteSheet = useCallback(() => {
    clearSelectedPlace?.()
    setFiltersMode?.('route')
    setSheetContent('route')
    handleSheetStateChange('half')
    bottomSheetRef.current?.snapToHalf()
  }, [setFiltersMode, clearSelectedPlace, handleSheetStateChange])

  const handleCloseSheet = useCallback(() => {
    bottomSheetRef.current?.snapToCollapsed()
  }, [])

  // Single command handler for the unified panel stream (open / toggle / collapse).
  // Гард по nonce: эффект зависит от нестабильных колбэков (open*Sheet → setMode из
  // filtersContextProps, новая ссылка каждый рендер), поэтому обрабатываем каждую
  // команду РОВНО один раз на новый commandNonce — иначе бесконечный setState-цикл.
  const lastHandledCommandNonceRef = useRef(0)
  useEffect(() => {
    if (!commandNonce) return
    if (commandNonce === lastHandledCommandNonceRef.current) return
    lastHandledCommandNonceRef.current = commandNonce
    const sheet = bottomSheetRef.current

    if (command.kind === 'collapse') {
      if (sheetStateRef.current === 'collapsed') return
      sheet?.snapToCollapsed()
      return
    }

    if (command.kind === 'toggle') {
      if (sheetStateRef.current === 'collapsed') {
        openList()
      } else {
        sheet?.snapToCollapsed()
      }
      return
    }

    // command.kind === 'open'
    if (command.tab === 'list') {
      openList()
      return
    }
    if (filtersMode === 'route') {
      openRouteSheet()
    } else {
      openFiltersSheet()
    }
  }, [
    commandNonce,
    command,
    filtersMode,
    openList,
    openFiltersSheet,
    openRouteSheet,
  ])

  useEffect(() => {
    if (!IS_WEB || typeof document === 'undefined') return
    const body = document.body
    if (!body) return

    const update = () => {
      setConsentBannerVisible(
        body.getAttribute('data-consent-banner-open') === 'true',
      )
    }
    update()

    const observer = new MutationObserver(update)
    observer.observe(body, {
      attributes: true,
      attributeFilter: ['data-consent-banner-open'],
    })

    return () => observer.disconnect()
  }, [])

  const derivations = useMapMobileDerivations(
    filtersContextProps,
    filtersMode,
    travelsData,
    isNarrow,
  )

  const { activeRadius, quickRadiusOptions, quickOverlayOptions, quickEnabledOverlays } =
    derivations

  const onOverlayToggle = filtersContextProps?.onOverlayToggle as
    | ((id: string, enabled: boolean) => void)
    | undefined
  const onResetOverlays = filtersContextProps?.onResetOverlays as (() => void) | undefined
  const mapUiApi = filtersContextProps?.mapUiApi ?? null

  // Route building (#597) — actions read straight from routeStore (same store the
  // desktop filters sheet drives): setMode/setTransportMode flip mode/profile,
  // clearRouteAndSetMode atomically clears points + returns to radius.
  const routeMode = storeMode
  const routeTransportMode = storeTransportMode as TransportMode
  const storeSetMode = useRouteStore((s) => s.setMode)
  const storeSetTransportMode = useRouteStore((s) => s.setTransportMode)
  const addRoutePoint = useRouteStore((s) => s.addPoint)
  const clearRouteAndSetMode = useRouteStore((s) => s.clearRouteAndSetMode)
  const routePointCount = useRouteStore((s) => s.points.length)
  const routeStartCoordinates = useRouteStore((s) => s.points[0]?.coordinates ?? null)
  const trustedUserLocation = useMemo(() => {
    const lat = Number(userLocation?.latitude)
    const lng = Number(userLocation?.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
    return { latitude: lat, longitude: lng }
  }, [userLocation?.latitude, userLocation?.longitude])
  const [routeAutoStartPending, setRouteAutoStartPending] = useState(false)
  const [routeManualStartActive, setRouteManualStartActive] = useState(false)
  const previousRouteModeRef = useRef(storeMode)
  const routeStartMatchesTrustedLocation = useMemo(() => {
    if (!routeStartCoordinates || !trustedUserLocation) return false
    return (
      Math.abs(routeStartCoordinates.lat - trustedUserLocation.latitude) < 0.000001 &&
      Math.abs(routeStartCoordinates.lng - trustedUserLocation.longitude) < 0.000001
    )
  }, [routeStartCoordinates, trustedUserLocation])

  useEffect(() => {
    const previousMode = previousRouteModeRef.current
    previousRouteModeRef.current = storeMode
    if (
      previousMode !== 'route' &&
      storeMode === 'route' &&
      routePointCount === 0 &&
      !trustedUserLocation &&
      !routeAutoStartPending
    ) {
      // External entry (for example the geolocation banner's «manual start»)
      // must enter the tap-a-start flow directly instead of asking for GPS again.
      setRouteManualStartActive(true)
    }
  }, [routeAutoStartPending, routePointCount, storeMode, trustedUserLocation])

  const seedRouteStartFromUser = useCallback(() => {
    if (!trustedUserLocation) return false
    const currentPoints = useRouteStore.getState().points
    if (currentPoints.length > 0) return false

    // Живая точка живёт вне React (hooks/map/liveUserPosition), проп обновляется
    // только на явный запрос — старт маршрута берём самый свежий из известных.
    const live = getLiveUserPosition()
    const start = live
      ? { latitude: live.latitude, longitude: live.longitude }
      : trustedUserLocation

    clearRouteAndSetMode('route')
    addRoutePoint(
      { lat: start.latitude, lng: start.longitude },
      i18nT('map:components.MapPage.MapMobileLayout.moe_mestopolozhenie_3ab044c9'),
    )
    setFiltersMode?.('route')
    setRouteAutoStartPending(false)
    setRouteManualStartActive(false)
    return true
  }, [addRoutePoint, clearRouteAndSetMode, setFiltersMode, trustedUserLocation])

  const enterRouteMode = useCallback(() => {
    clearSelectedPlace?.()
    setActivePopover(null)
    const currentPoints = useRouteStore.getState().points
    if (currentPoints.length === 0 && seedRouteStartFromUser()) {
      return
    }

    if (currentPoints.length === 0) {
      clearRouteAndSetMode('route')
      setRouteAutoStartPending(true)
      setRouteManualStartActive(false)
    } else {
      storeSetMode('route')
      setRouteAutoStartPending(false)
      setRouteManualStartActive(true)
    }
    setFiltersMode?.('route')
  }, [
    clearRouteAndSetMode,
    clearSelectedPlace,
    seedRouteStartFromUser,
    storeSetMode,
    setFiltersMode,
  ])

  const requestLocationForRoute = useCallback(() => {
    setRouteAutoStartPending(true)
    setRouteManualStartActive(false)
    onCenterOnUser()
  }, [onCenterOnUser])

  const startRouteFromUser = useCallback(() => {
    clearSelectedPlace?.()
    setActivePopover(null)
    clearRouteAndSetMode('route')
    setFiltersMode?.('route')
    setRouteManualStartActive(false)

    if (trustedUserLocation) {
      addRoutePoint(
        { lat: trustedUserLocation.latitude, lng: trustedUserLocation.longitude },
        i18nT('map:components.MapPage.MapMobileLayout.moe_mestopolozhenie_3ab044c9'),
      )
      setRouteAutoStartPending(false)
      return
    }

    setRouteAutoStartPending(true)
    onCenterOnUser()
  }, [
    addRoutePoint,
    clearRouteAndSetMode,
    clearSelectedPlace,
    onCenterOnUser,
    setFiltersMode,
    trustedUserLocation,
  ])

  const startManualRoute = useCallback(() => {
    clearSelectedPlace?.()
    setActivePopover(null)
    clearRouteAndSetMode('route')
    setFiltersMode?.('route')
    setRouteAutoStartPending(false)
    setRouteManualStartActive(true)
  }, [clearRouteAndSetMode, clearSelectedPlace, setFiltersMode])

  useEffect(() => {
    if (!routeAutoStartPending) return
    if (storeMode !== 'route') return
    if (!trustedUserLocation) return
    if (seedRouteStartFromUser()) return
    setRouteAutoStartPending(false)
  }, [routeAutoStartPending, seedRouteStartFromUser, storeMode, trustedUserLocation])

  useEffect(() => {
    if (routePointCount > 0) {
      setRouteAutoStartPending(false)
      setRouteManualStartActive(!routeStartMatchesTrustedLocation)
    }
    if (storeMode !== 'route') {
      setRouteAutoStartPending(false)
      setRouteManualStartActive(false)
    }
  }, [routePointCount, routeStartMatchesTrustedLocation, storeMode])

  const toggleTransportPopover = useCallback(() => {
    setActivePopover((prev) => (prev === 'transport' ? null : 'transport'))
  }, [])

  const handleTransportSelect = useCallback(
    (m: TransportMode) => {
      storeSetTransportMode(m)
    },
    [storeSetTransportMode],
  )

  const handleClearRoute = useCallback(() => {
    setActivePopover(null)
    clearRouteAndSetMode('radius')
    setFiltersMode?.('radius')
    // Close the route sheet too: while its body (RouteBuilder/route provider)
    // stays mounted it re-asserts mode='route', so leaving it open would flip the
    // toolbar straight back into route mode after the clear.
    setSheetContent('list')
    bottomSheetRef.current?.snapToCollapsed()
  }, [clearRouteAndSetMode, setFiltersMode])

  // #207 — when a marker is selected, collapse the on-demand sheet so the bottom
  // card is not covered. Opening any sheet (list/filters/route) clears the card.
  const hasSelectedPlace = !!selectedPlace
  useEffect(() => {
    if (!hasSelectedPlace) return

    // Filters/route are explicit modal-like intents. A late Leaflet click from the
    // same pointer sequence must not replace them with a place card and collapse
    // the sheet. This can happen on mobile web when the list action swaps the sheet
    // body while the underlying map is still finishing its click handler (#940).
    if (sheetContent !== 'list' && sheetStateRef.current !== 'collapsed') {
      clearSelectedPlace?.()
      return
    }

    bottomSheetRef.current?.snapToCollapsed()
    setActivePopover(null)
  }, [clearSelectedPlace, hasSelectedPlace, sheetContent])

  const handleClearSelectedPlace = useCallback(() => {
    clearSelectedPlace?.()
  }, [clearSelectedPlace])

  useEffect(() => {
    if (Platform.OS !== 'android') return

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (activePopover) {
        setActivePopover(null)
        return true
      }

      if (hasSelectedPlace) {
        handleClearSelectedPlace()
        return true
      }

      if (sheetStateRef.current !== 'collapsed') {
        bottomSheetRef.current?.snapToCollapsed()
        return true
      }

      return false
    })

    return () => subscription.remove()
  }, [activePopover, handleClearSelectedPlace, hasSelectedPlace])

  // F-49 — "Искать в этой области" видна только когда есть значимый сдвиг карты,
  // шторка закрыта и не открыта карточка места. В открытой шторке кнопка
  // оказывается поверх карточек списка на Android.
  const showSearchAreaButton =
    !!canSearchThisArea &&
    !!onSearchThisArea &&
    sheetState === 'collapsed' &&
    !hasSelectedPlace

  const bottomSheetInset = IS_WEB
    ? dockPx + (consentBannerVisible ? WEB_MOBILE_CONSENT_BANNER_INSET : 0)
    : dockPx + NATIVE_DOCK_BREATHING_ROOM
  const selectedPlaceBottomInset = IS_WEB
    ? dockPx + (consentBannerVisible ? WEB_MOBILE_CONSENT_BANNER_INSET : 0)
    : bottomSheetInset
  const searchAreaButtonBottom = getSearchAreaButtonBottom(IS_WEB, isNarrow)
  // Нижнюю зону карты занимает ровно одна кнопка — «Искать в этой области».
  // Плашка empty-state встаёт НАД ней (высота pill 44 + воздух), а когда pill
  // не видна — на её же место.
  const emptyStateToastBottom = useMemo(() => {
    if (!showSearchAreaButton) return searchAreaButtonBottom
    const lift = 52
    return typeof searchAreaButtonBottom === 'number'
      ? searchAreaButtonBottom + lift
      : `calc(${searchAreaButtonBottom} + ${lift}px)`
  }, [showSearchAreaButton, searchAreaButtonBottom])

  // Вход в маршрут — иконка верхнего тулбара (было: extended FAB справа снизу).
  // Условие прежнее: только в radius-режиме; сам тулбар и так скрыт при полной
  // шторке и открытой карточке места.

  const {
    radiusBadge, listBadge, listHeaderSummaryText, handleRadiusSelect,
    nextRadiusOption, showEmptyStateToast, handleExpandRadiusFromToast,
    showAllPlacesButton, routeSearchRetry,
  } = useMapMobilePointSummary({
    activeRadius, totalCount, loadedCount: travelsData.length, filtersContextProps,
    routeMode, sheetState, hasSelectedPlace, activePopover, activeFilterItems,
    onRemoveActiveFilter, onShowAllPlaces, hasActiveFilters,
  })
  const filtersLoadingFallback = useMemo(
    () => (
      <View
        style={styles.sheetFallback}
        testID="map-mobile-filters-loading"
        accessibilityRole="progressbar"
        accessibilityLabel={i18nT('map:components.MapPage.MapMobileLayout.zagruzhaem_filtry_6233db2b')}
      >
        <RNText style={styles.sheetFallbackTitle}>{i18nT('map:components.MapPage.MapMobileLayout.zagruzhaem_filtry_6233db2b')}</RNText>
        <FiltersSkeleton />
      </View>
    ),
    [styles.sheetFallback, styles.sheetFallbackTitle],
  )

  // uiTab для тела шторки: list → список; filters/route → провайдер фильтров.
  const bodyUiTab = sheetContent === 'list' ? 'list' : 'search'
  const routeAddressDraftVisible = IS_WEB && bodyUiTab === 'search' && sheetState !== 'collapsed' && hasRouteAddressDraft
  const showSheetHeader = sheetContent !== 'list'
  const showListHeaderSummary = sheetContent === 'list' && travelsData.length > 0

  const sheetContentNode = (
    <View style={styles.sheetRoot}>
      <MapMobileSheetHeader style={styles.sheetSheetHeader}>
        {showListHeaderSummary ? (
          <View
            style={styles.sheetListHeaderContent}
            testID="travel-list-mobile-summary"
          >
            {/* Заголовок и счётчик стоят в столбик, а не в один ряд: чип
                «553 места · 100 км» занимал до 148dp и на 411dp с fontScale
                1.15 обрезал сам заголовок до «Места ряд…». Вторая строка
                отдаёт заголовку всю ширину ряда при любом масштабе шрифта. */}
            <View style={styles.sheetListTitleBlock}>
              <RNText style={styles.sheetListTitle} numberOfLines={1}>
                {i18nT('map:components.MapPage.MapMobileLayout.mesta_ryadom_ef2216b7')}
              </RNText>
              <RNText style={styles.sheetListSummaryText} numberOfLines={1}>
                {listHeaderSummaryText}
              </RNText>
            </View>
            <Pressable
              testID="travel-list-open-filters"
              onPress={openFiltersSheet}
              accessibilityRole="button"
              accessibilityLabel={i18nT('map:components.MapPage.MapMobileLayout.otkryt_filtry_b6f552ba')}
              style={({ pressed }) => [
                styles.sheetListFiltersButton,
                pressed && styles.sheetListFiltersButtonPressed,
              ]}
            >
              <Feather name="sliders" size={18} color={colors.primaryDark} />
            </Pressable>
          </View>
        ) : showSheetHeader ? (
          <RNText style={styles.sheetSheetTitle} numberOfLines={1}>
            {sheetContent === 'route' ? i18nT('map:components.MapPage.MapMobileLayout.marshrut_bf0aedf2') : i18nT('map:components.MapPage.MapMobileLayout.filtry_i_poisk_e9eb803e')}
          </RNText>
        ) : (
          <View style={styles.sheetHeaderSpacer} />
        )}
        <CatalogFilterCloseButton
          testID="map-mobile-sheet-close"
          onPress={handleCloseSheet}
          style={styles.sheetCloseButton}
        />
      </MapMobileSheetHeader>

      <View style={styles.sheetBody}>
        <MapMobileSheetBody
          uiTab={bodyUiTab}
          sheetState={sheetState}
          travelsData={travelsData}
          buildRouteTo={buildRouteTo}
          onSelectPlace={focusPlace}
          totalCount={totalCount}
          hasMore={hasMore}
          onLoadMore={onLoadMore}
          onRefresh={onRefresh}
          isLoading={isLoading}
          isRefreshing={isRefreshing}
          coordinates={coordinates}
          userLocation={userLocation}
          transportMode={transportMode}
          onToggleFavorite={onToggleFavorite}
          favorites={favorites}
          onResetFilters={onResetFilters}
          onExpandRadius={onExpandRadius}
          onOpenList={openList}
          onBackToMap={handleCloseSheet}
          onOpenSearch={openFiltersSheet}
          filtersPanelProps={filtersPanelProps}
          filtersContextProps={filtersContextProps}
          filtersLoadingFallback={filtersLoadingFallback}
          onProviderOpenList={openList}
          onRouteAddressDraftChange={IS_WEB ? handleRouteAddressDraftChange : undefined}
        />
      </View>
    </View>
  )

  return (
    // #217 — the map node itself lives in the shared MapScreenShell (stable tree
    // position). This layout is an absolute overlay ON TOP of that map host: it
    // owns the maps.me-style chrome + bottom sheet, but never the map, so a
    // mobile↔desktop flip cannot unmount/remount Leaflet. `box-none` lets pan/
    // zoom reach the map underneath wherever there is no chrome.
    //
    // #217 (gesture layer) — this root is a PLAIN box-none View, NOT a
    // GestureHandlerRootView. The single RNGH root now lives in MapScreenShell as
    // an ancestor of BOTH this overlay and the map host, so empty-area touches
    // fall through this box-none overlay to the map sibling underneath (which is
    // inside the same gesture orchestrator). A GestureHandlerRootView here would
    // be an absoluteFill ReactViewGroup over the map and would swallow the
    // ACTION_DOWN before it reached the WebView sibling below.
    <View
      style={[
        styles.container,
        styles.overlayRoot,
        hasSelectedPlace && styles.selectedPlaceOverlayRoot,
      ]}
      testID="map-mobile-layout"
      {...({ pointerEvents: 'box-none' } as any)}
    >
      <View style={styles.mapContainer} {...({ pointerEvents: 'box-none' } as any)}>
        {/* maps.me-style верхний overlay: поиск + фильтры + чипы. Виден, пока
            шторка не открыта на full И не открыта карточка места (#497 — иначе
            иконки фильтров/слоёв/списка наезжают на hero-фото карточки места). */}
        {sheetState !== 'full' && !hasSelectedPlace && (
          <MapMobileTopOverlay
            targetRegistry={targetRegistry}
            colors={colors}
            topInset={insets.top}
            radiusBadge={radiusBadge}
            radiusSummary={radiusSummary}
            activePopover={activePopover}
            onToggleRadius={toggleRadiusPopover}
            onToggleLayers={toggleLayersPopover}
            onClosePopover={closePopover}
            onOpenFilters={openFiltersSheet}
            onOpenPlaceSearch={IS_WEB ? openPlaceSearch : undefined}
            hasActiveFilters={hasActiveFilters}
            onShowAllPlaces={showAllPlacesButton}
            activeFilters={activeFilterItems}
            onRemoveActiveFilter={onRemoveActiveFilter}
            onClearActiveFilters={onShowAllPlaces ?? onResetFilters}
            onCenterOnUser={onCenterOnUser}
            onOpenList={openList}
            onEnterRoute={enterRouteMode}
            listBadge={listBadge}
            radiusOptions={quickRadiusOptions}
            radiusValue={activeRadius}
            onRadiusSelect={handleRadiusSelect}
            mapUiApi={mapUiApi}
            overlayOptions={quickOverlayOptions}
            enabledOverlays={quickEnabledOverlays}
            onOverlayToggle={onOverlayToggle}
            onResetOverlays={onResetOverlays}
            mode={routeMode}
            transportMode={routeTransportMode}
            hasUserLocation={!!trustedUserLocation}
            routeManualStartActive={routeManualStartActive}
            onRequestLocation={requestLocationForRoute}
            onUseUserLocationStart={startRouteFromUser}
            onStartManualRoute={startManualRoute}
            onToggleTransport={toggleTransportPopover}
            onTransportSelect={handleTransportSelect}
            onClearRoute={handleClearRoute}
            routePointCount={routePointCount}
            routeDistance={storeRouteDistance}
            routeDuration={storeRouteDuration}
            routingLoading={storeRoutingLoading}
            routingError={storeRoutingError}
            routeAddressDraftVisible={routeAddressDraftVisible}
          />
        )}

        {/* F-49 — «Искать в этой области» по центру СНИЗУ, над кнопкой «Списком»
            и нижним доком (как в Google/Organic Maps). Появляется при значимом
            сдвиге карты от текущего якоря. */}
        {showSearchAreaButton && (
          <Pressable
            testID="map-search-this-area"
            onPress={onSearchThisArea}
            accessibilityRole="button"
            accessibilityLabel={i18nT('map:components.MapPage.MapMobileLayout.iskat_v_etoy_oblasti_1828db63')}
            style={({ pressed }) => [
              styles.searchAreaButton,
              IS_WEB ? ({ bottom: searchAreaButtonBottom } as any) : null,
              pressed && { opacity: 0.9 },
            ]}
          >
            <Feather name="refresh-cw" size={15} color={colors.textOnPrimary} />
            <RNText style={styles.searchAreaButtonText} numberOfLines={1}>
              {i18nT('map:components.MapPage.MapMobileLayout.iskat_v_etoy_oblasti_1828db63')}</RNText>
          </Pressable>
        )}

        {/* Плашка «В этой области ничего не нашлось» — над «Искать в этой
            области» / FAB «Маршрут», чтобы не перекрывать ни их, ни нижний док. */}
        {(routeSearchRetry || (showEmptyStateToast && (!filtersContextProps?.placeSearch?.status || filtersContextProps.placeSearch.status === 'empty'))) && (
          <MapEmptyStateToast
            colors={colors}
            nextRadiusOption={nextRadiusOption}
            onExpandRadius={handleExpandRadiusFromToast}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={onResetFilters}
            bottom={emptyStateToastBottom} onRetry={routeSearchRetry}
          />
        )}

        {/* Локация, «Список · N» и вход в маршрут живут в верхнем icon-toolbar
            (MapMobileTopOverlay). Внизу остаётся ровно одна кнопка — «Искать в
            этой области», прижатая к низу карты над подписью Leaflet. */}

        {/* #207 — maps.me-style bottom card for a tapped single marker. */}
        {hasSelectedPlace && (
          <MapPlaceBottomCard
            point={selectedPlace}
            userLocation={selectedPlaceUserLocation ?? null}
            onClose={handleClearSelectedPlace}
            topInset={insets?.top ?? 0}
            bottomInset={selectedPlaceBottomInset}
            offerRouteEndpoints
          />
        )}
      </View>

      <MapBottomSheet
        ref={bottomSheetRef}
        onStateChange={handleSheetStateChange}
        bottomInset={bottomSheetInset}
        scrollableContent={IS_WEB && sheetContent !== 'list'}
      >
        {sheetContentNode}
      </MapBottomSheet>
    </View>
  )
}
