import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform, type ViewInstance } from 'react-native'
import type { MapOnboardingTargetRegistry } from '@/components/MapPage/MapOnboarding'
import { cancelMapOnboardingRestart } from '@/components/MapPage/mapOnboardingCommands'
import { translate as i18nT } from '@/i18n'

import InstantSEO from '@/components/seo/LazyInstantSEO'
import { jsonLdScript } from '@/components/seo/jsonLdScript'
import { useCatalogMarkerViewer } from '@/hooks/map/useCatalogMarkerViewer'
import { useMapScreenController } from '@/hooks/useMapScreenController'
import { useMapViewportHeightVar } from '@/hooks/useMapViewportHeightVar'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useAuthStore } from '@/stores/authStore'
import { useMapPanelStore } from '@/stores/mapPanelStore'
import { useRouteStore } from '@/stores/routeStore'
import { useMapRouteDraft } from '@/hooks/map/useMapRouteDraft'
import { MapRouteDraftControls } from '@/components/MapPage/MapRouteDraftControls'
import { MapCanvas } from '@/components/MapPage/MapCanvas'
import { DEFAULT_RADIUS_KM } from '@/constants/mapConfig'
import { getMapSeoDescription, getMapSeoTitle } from '@/constants/mapSeo'
import { buildOgImageUrl, MAP_OG_IMAGE_PATH } from '@/utils/seo'
import { createMapStructuredData } from '@/utils/discoverySeo'
import { toCanonicalTravelPath } from '@/utils/relatedTravel'
import {
  buildQuickFiltersData,
  buildActiveFilterItems,
} from '@/screens/tabs/mapScreenHelpers'
import { getDesktopBranchInsets } from '@/screens/tabs/mapDesktopInsets'
import { MapScreenMobile } from '@/components/MapPage/MapScreenParts/MapScreenMobile'
import { MapScreenError } from '@/components/MapPage/MapScreenParts/MapScreenError'
import {
  MapScreenDesktopChrome,
  MapScreenDesktopOverlays,
} from '@/components/MapPage/MapScreenParts/MapScreenDesktop'
import { MapScreenShell } from '@/components/MapPage/MapScreenParts/MapScreenShell'
import { formatMapRadiusSummary } from '@/components/MapPage/MapRadiusSummary'
import { MapPageHeading } from '@/components/MapPage/MapPageHeading'
import { isMapFilterChipsRowVisible } from '@/components/MapPage/mapFilterChips'
import { getMapTopStackOffsets } from '@/components/MapPage/MapMobile/MapMobileTopOverlay.styles'
import { useSafeAreaInsetsSafe } from '@/hooks/useSafeAreaInsetsSafe'

const MAP_STRUCTURED_DATA_ENTRY_LIMIT = 12
const RADIUS_EXPAND_MAX_KM = 500
const RADIUS_EXPAND_DEFAULT = 30
const ONBOARDING_DEFER_MS = 600
const ONBOARDING_IDLE_TIMEOUT = 1000

export default function MapScreen() {
  const viewer = useCatalogMarkerViewer()
  const authReady = useAuthStore((state) => state.authReady)
  // The first auth resolution of a cold start is not a session change: a
  // signed-in visit must not tear the already painted map down (#4119).
  const [restoredViewer, setRestoredViewer] = useState<string | null>(null)
  if (authReady && restoredViewer === null) setRestoredViewer(viewer)
  // The controller owns an imperative popup as well as coordinates and the
  // selected marker state. Drop that presentation before a new viewer paints.
  return <MapScreenContent key={!authReady || viewer === restoredViewer ? 'restored' : viewer} />
}

function MapScreenContent() {
  const filtersTarget = useRef<ViewInstance>(null)
  const placesTarget = useRef<ViewInstance>(null)
  const routeTarget = useRef<ViewInstance>(null)
  const filtersTabTarget = useRef<ViewInstance>(null)
  const placesTabTarget = useRef<ViewInstance>(null)
  const routeTabTarget = useRef<ViewInstance>(null)
  const targetRegistry = useMemo<MapOnboardingTargetRegistry>(() => ({
    'map-mobile-filters-button': filtersTarget,
    'map-mobile-open-list': placesTarget,
    'map-mobile-route-button': routeTarget,
    'map-panel-tab-filters': filtersTabTarget,
    'map-panel-tab-travels': placesTabTarget,
    'map-panel-tab-route': routeTabTarget,
  }), [])
  const isWeb = Platform.OS === 'web'
  // Web-only: keep --metravel-map-vh in sync with the real visible viewport so
  // the map container has a reliable height in in-app WebViews where `dvh` is
  // broken (Instagram/Threads grey-map bug). No-op on native.
  useMapViewportHeightVar()
  const {
    canonical,
    isFocused,
    isMobile,
    themedColors,
    styles,
    mapReady,
    hasTargetedPlaceLink,
    mapPanelProps,
    placeRequests,
    rightPanelTab,
    isDesktopCollapsed,
    desktopPanelWidth,
    selectFiltersTab,
    selectTravelsTab,
    openRightPanel,
    toggleDesktopCollapse,
    onResizePanelWidth,
    panelStyle,
    filtersPanelProps,
    filtersValuesSlice,
    overlaySlice,
    routingSlice,
    travelsData,
    loading,
    isFetching,
    isDebouncingFilters,
    isPlaceholderData,
    hasMore,
    onLoadMore,
    mapError,
    mapErrorDetails,
    refetchMapData,
    invalidateTravelsQuery,
    buildRouteTo,
    focusPlace,
    travelsCount,
    centerOnUser,
    refreshLocation,
    openLocationSettings,
    startManualRouteFromLocationState,
    showAllPlaces,
    canSearchThisArea,
    handleSearchThisArea,
    panelRef,
    locationState,
    coordinates,
    coordinatesSource,
    radiusQuery,
    transportMode,
    selectedPlace,
    clearSelectedPlace,
    selectedPlaceUserLocation,
  } = useMapScreenController()

  // Navigation retains tab screens: leaving the map ends the tour visit even
  // when MapScreen itself stays mounted. A deferred restart cannot cross visits.
  useEffect(() => {
    if (!isFocused) cancelMapOnboardingRestart()
    return () => cancelMapOnboardingRestart()
  }, [isFocused])

  const [geoBannerDismissed, setGeoBannerDismissed] = useState(false)
  const [shouldLoadOnboarding, setShouldLoadOnboarding] = useState(false)
  const onboardingActive = isFocused && shouldLoadOnboarding
  // Первый вход показывает оверлеи ПО ОДНОМУ, а не стопкой поверх карты. Онбординг
  // и cookie-баннер публикуют своё состояние в DOM (`data-map-onboarding-open` /
  // `data-consent-banner-open`); пока открыт любой из них, гео-баннер не
  // показываем. Приоритет: cookie (юридически важнее) → онбординг → гео-баннер.
  const [blockingOverlayOpen, setBlockingOverlayOpen] = useState(false)
  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return
    const body = document.body
    if (!body) return
    const read = () =>
      setBlockingOverlayOpen(
        body.getAttribute('data-map-onboarding-open') === 'true' ||
          body.getAttribute('data-consent-banner-open') === 'true',
      )
    read()
    const observer = new MutationObserver(read)
    observer.observe(body, {
      attributes: true,
      attributeFilter: ['data-map-onboarding-open', 'data-consent-banner-open'],
    })
    return () => observer.disconnect()
  }, [isWeb])
  const dismissGeoBanner = useCallback(() => setGeoBannerDismissed(true), [])
  const isMobileRouteMode = isMobile && routingSlice.mode === 'route'
  const showGeoBanner = Boolean(
    !geoBannerDismissed &&
      !isMobileRouteMode &&
      !blockingOverlayOpen &&
      ['cached', 'denied', 'unavailable', 'error'].includes(locationState.status),
  )

  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return
    if (!isMobile) return
    const previousOverflowY = document.body.style.overflowY
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.body.style.overflowY = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
      document.body.style.overflowY = previousOverflowY
    }
  }, [isMobile, isWeb])

  // Возрождать закрытый баннер разрешено ТОЛЬКО когда геолокация реально
  // получена (`current`): тогда, если она позже деградирует до denied/error,
  // пользователь снова увидит свежий статус. Раньше сюда входил и транзиентный
  // `loading`, который случается при каждом ретрае гео (в т.ч. при переоткрытии
  // данных карты) → однажды закрытый баннер воскресал сам собой. `loading`
  // убран: закрытие держится, пока состояние не станет по-настоящему валидным.
  useEffect(() => {
    if (locationState.status === 'current' && geoBannerDismissed) {
      setGeoBannerDismissed(false)
    }
  }, [geoBannerDismissed, locationState.status])

  useEffect(() => {
    if (!isFocused || shouldLoadOnboarding) return
    if (!isWeb) {
      setShouldLoadOnboarding(true)
      return
    }
    const win = typeof window !== 'undefined' ? window : undefined
    const requestIdle = win?.requestIdleCallback
    if (typeof requestIdle === 'function') {
      const idleId = requestIdle(() => setShouldLoadOnboarding(true), { timeout: ONBOARDING_IDLE_TIMEOUT })
      return () => win?.cancelIdleCallback?.(idleId)
    }
    const timer = setTimeout(() => setShouldLoadOnboarding(true), ONBOARDING_DEFER_MS)
    return () => clearTimeout(timer)
  }, [isFocused, isWeb, shouldLoadOnboarding])

  const { isConnected } = useNetworkStatus()
  const wasDisconnectedRef = useRef(!isConnected)
  useEffect(() => {
    if (!mapError) {
      wasDisconnectedRef.current = !isConnected
      return
    }
    if (isConnected && wasDisconnectedRef.current) {
      wasDisconnectedRef.current = false
      invalidateTravelsQuery()
      refetchMapData()
      return
    }
    wasDisconnectedRef.current = !isConnected
  }, [isConnected, mapError, invalidateTravelsQuery, refetchMapData])

  const mapTitle = getMapSeoTitle(radiusQuery?.source === 'origin' ? radiusQuery.originName : null)
  const mapStructuredData = useMemo(() => {
    if (!isWeb || !isFocused) return null
    return createMapStructuredData({
      canonical,
      title: mapTitle,
      description: getMapSeoDescription(),
      entries: travelsData.slice(0, MAP_STRUCTURED_DATA_ENTRY_LIMIT).map((item: any) => ({
        name: item?.address || i18nT('map:screens.tabs.MapScreen.marshrut_na_karte_62253936'),
        // Канонический `/travels/<slug>` (#1960): `?id=` из `urlTravel` плодил
        // дубли адресов статей в индексе, хост API в разметку не попадает.
        url: toCanonicalTravelPath(item?.urlTravel) ?? undefined,
        lat: item?.lat ?? String(item?.coord || '').split(',')[0],
        lng: item?.lng ?? String(item?.coord || '').split(',')[1],
        categoryName: item?.categoryName,
      })),
    })
  }, [canonical, isFocused, isWeb, mapTitle, travelsData])

  const mapSeoTags = useMemo(() => {
    if (!isWeb || !mapStructuredData) return undefined
    return jsonLdScript(mapStructuredData, { key: 'map-structured-data' })
  }, [isWeb, mapStructuredData])

  const seoBlock = useMemo(() => {
    if (!isWeb || !isFocused) return null
    return (
      <InstantSEO
        headKey={mapError ? 'map-error' : 'map'}
        title={mapTitle}
        description={getMapSeoDescription()}
        canonical={canonical}
        image={buildOgImageUrl(MAP_OG_IMAGE_PATH)}
        imageWidth={1200}
        imageHeight={630}
        additionalTags={mapSeoTags}
      />
    )
  }, [canonical, isFocused, isWeb, mapError, mapSeoTags, mapTitle])

  const activeResizeHandlersRef = useRef<{
    onMove: (ev: MouseEvent) => void
    onUp: () => void
  } | null>(null)

  const handleResizeMouseDown = useCallback(
    (e: any) => {
      if (!isWeb || isMobile) return
      e.preventDefault()
      const startX = e.clientX
      const startW = desktopPanelWidth
      const onMove = (ev: MouseEvent) => onResizePanelWidth(startW + ev.clientX - startX)
      const onUp = () => {
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        activeResizeHandlersRef.current = null
      }
      activeResizeHandlersRef.current = { onMove, onUp }
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
    },
    [desktopPanelWidth, isMobile, isWeb, onResizePanelWidth],
  )

  useEffect(
    () => () => {
      if (Platform.OS !== 'web' || typeof document === 'undefined') return
      if (activeResizeHandlersRef.current) {
        document.removeEventListener('mousemove', activeResizeHandlersRef.current.onMove)
        document.removeEventListener('mouseup', activeResizeHandlersRef.current.onUp)
        activeResizeHandlersRef.current = null
      }
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    },
    [],
  )

  const commandNonce = useMapPanelStore((s) => s.commandNonce)
  const command = useMapPanelStore((s) => s.command)

  const openRightPanelRef = useRef(openRightPanel)
  useEffect(() => {
    openRightPanelRef.current = openRightPanel
  }, [openRightPanel])

  // Desktop panel only reacts to `open` commands (toggle/collapse are mobile-sheet only).
  useEffect(() => {
    if (!commandNonce) return
    if (command.kind !== 'open') return
    if (command.tab === 'list') selectTravelsTab()
    else selectFiltersTab()
    openRightPanelRef.current()
  }, [commandNonce, command, selectFiltersTab, selectTravelsTab])

  const currentRadius = filtersValuesSlice?.filterValue?.radius ?? ''
  // Depend on the stable slices buildQuickFiltersData reads (each keeps its own
  // identity), not the whole filtersPanelProps object which is rebuilt on every
  // routing-state change.
  const quickFilters = useMemo(
    () => buildQuickFiltersData(filtersPanelProps, currentRadius),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtersValuesSlice, overlaySlice, currentRadius],
  )

  const currentTransport = transportMode ?? 'car'
  const currentMode = routingSlice?.mode
  const radiusSummary = isWeb && currentMode !== 'route' && radiusQuery
    ? formatMapRadiusSummary(radiusQuery.radius, radiusQuery.source, radiusQuery.originName)
    : undefined
  const activeFilterItems = useMemo(
    () => buildActiveFilterItems(
      quickFilters.selected, currentRadius, currentMode, currentTransport, quickFilters.categoryLabel,
    ),
    [quickFilters.selected, quickFilters.categoryLabel, currentRadius, currentMode, currentTransport],
  )

  // Ряд чипов активных фильтров (overlay-слой, zIndex 1500) и плашка
  // «Геолокация недоступна» (слой карты, zIndex 1010) живут в РАЗНЫХ поддеревьях
  // и не складываются в один вертикальный поток — оба целятся под тулбар и
  // накладывались друг на друга. Считаем видимость ряда тем же общим предикатом,
  // что и сам ряд, и опускаем баннер ровно на его высоту.
  const mobileFilterChipsVisible = useMemo(
    () =>
      isMobile &&
      isMapFilterChipsRowVisible({
        mode: currentMode,
        items: activeFilterItems,
        canRemove: true,
      }),
    [isMobile, currentMode, activeFilterItems],
  )
  // #1812 — ярусы под тулбаром считает один модуль: кроме ряда чипов, свой ярус
  // держат ряд маршрута и плашка «нет сети». Без ряда маршрута плашка уходила бы
  // из-под кнопок прямо на «Старт»/сводку, а без собственного яруса плашки она с
  // гео-баннером целилась в одну точку.
  const insets = useSafeAreaInsetsSafe()
  const { offlineIndicatorTop, geoBannerStackOffset, locationQualityStackOffset } = useMemo(
    () =>
      getMapTopStackOffsets({
        topInset: insets.top,
        filterChipsVisible: mobileFilterChipsVisible,
        offlineIndicatorVisible: isMobile && !isConnected,
        routeRowVisible: isMobileRouteMode,
      }),
    [insets.top, mobileFilterChipsVisible, isMobile, isConnected, isMobileRouteMode],
  )

  // Radius всегда имеет непустое дефолтное значение, поэтому активность считаем
  // ТОЛЬКО по категориям + текстовому поиску (как ActiveFiltersBar исключает
  // radius-чип). Иначе быстрая кнопка сброса висела бы постоянно.
  const hasActiveMapFilters = useMemo(
    () =>
      quickFilters.selected.length > 0 ||
      Boolean(String(filtersValuesSlice?.filterValue?.searchQuery ?? '').trim()),
    [quickFilters.selected, filtersValuesSlice],
  )

  const handleRemoveActiveFilter = useCallback(
    (key: string) => {
      const onChange = filtersValuesSlice?.onFilterChange
      if (!onChange) return
      if (key.startsWith('cat:')) {
        const catName = key.slice(4)
        const current: string[] = filtersValuesSlice?.filterValue?.categoryTravelAddress ?? []
        onChange('categoryTravelAddress', current.filter((c: string) => c !== catName))
      } else if (key === 'radius') {
        onChange('radius', String(DEFAULT_RADIUS_KM))
      } else if (key === 'transport') {
        routingSlice?.setTransportMode?.('car')
      }
    },
    [filtersValuesSlice, routingSlice],
  )

  const handleClearAllFilters = useCallback(() => {
    filtersValuesSlice?.resetFilters?.()
  }, [filtersValuesSlice])

  const requestOpenBottomSheet = useMapPanelStore((s) => s.requestOpen)

  const handleExpandRadius = useCallback(() => {
    const onChange = filtersValuesSlice?.onFilterChange
    if (!onChange) return
    const current = Number(filtersValuesSlice?.filterValue?.radius) || RADIUS_EXPAND_DEFAULT
    onChange('radius', String(Math.min(current * 2, RADIUS_EXPAND_MAX_KM)))
  }, [filtersValuesSlice])

  // Desktop radius FAB (every platform, #2172) reuses the same controlled source as the filters
  // panel — onFilterChange('radius', id). No duplicated radius logic.
  const handleDesktopRadiusSelect = useCallback(
    (id: string) => {
      filtersValuesSlice?.onFilterChange?.('radius', id)
    },
    [filtersValuesSlice],
  )

  const setPanelMode = routingSlice?.setMode

  // #2252 — «Фильтры» (вкладка, полоса 56, значок на телефоне) только меняют
  // режим, как вкладка «Места» (#211): построенный маршрут не стирается. Стереть
  // его — явное действие «Очистить маршрут» или переключатель «Радиус/Маршрут».
  const handleSelectSearchTab = useCallback(() => {
    useRouteStore.getState().setMode('radius')
    selectFiltersTab()
  }, [selectFiltersTab])

  const handleSelectRouteTab = useCallback(() => {
    setPanelMode?.('route')
    selectFiltersTab()
  }, [setPanelMode, selectFiltersTab])

  const routeDraft = useMapRouteDraft(isFocused, handleSelectRouteTab)

  // #211 — «Список точек» показывает места ВОКРУГ (radius-концепция). Если в эту
  // вкладку попали из route-режима (например, кликнув список после «Маршрут»),
  // запрос точек остаётся route-режимным и без построенного маршрута возвращает 0
  // → пользователь видит пустой «Ничего не нашлось». Переводим в radius, чтобы
  // список отражал ближайшие места. Маршрут сохраняется (setMode не очищает точки).
  useEffect(() => {
    if (rightPanelTab === 'travels' && currentMode === 'route') {
      setPanelMode?.('radius')
    }
  }, [rightPanelTab, currentMode, setPanelMode])

  const activePanelTab: 'search' | 'route' | 'travels' =
    rightPanelTab === 'travels' ? 'travels' : currentMode === 'route' ? 'route' : 'search'

  const showMapProgress =
    isDebouncingFilters ||
    (loading && !travelsData.length) ||
    (isFetching && !isPlaceholderData && !travelsData.length)

  const enabledOverlays = quickFilters.enabledOverlays

  const mapComponent = useMemo(
    () => (
      <MapCanvas
        styles={styles}
        themedColors={themedColors}
        isWeb={isWeb}
        isMobile={isMobile}
        showProgress={showMapProgress}
        mapReady={mapReady}
        mapPanelProps={mapPanelProps}
        placeRequests={placeRequests}
        enabledOverlays={enabledOverlays}
        showGeoBanner={showGeoBanner}
        geoBannerStackOffset={geoBannerStackOffset}
        locationQualityStackOffset={locationQualityStackOffset}
        locationState={locationState}
        coordinatesSource={coordinatesSource}
        dismissGeoBanner={dismissGeoBanner}
        retryLocation={() => {
          void refreshLocation()
        }}
        openLocationSettings={() => {
          void openLocationSettings()
        }}
        startManualRoute={startManualRouteFromLocationState}
        canSearchThisArea={canSearchThisArea}
        onSearchThisArea={handleSearchThisArea}
        onCenterUser={centerOnUser}
      />
    ),
    [
      isMobile,
      isWeb,
      mapPanelProps,
      placeRequests,
      mapReady,
      showMapProgress,
      enabledOverlays,
      styles,
      showGeoBanner,
      geoBannerStackOffset,
      locationQualityStackOffset,
      locationState,
      coordinatesSource,
      dismissGeoBanner,
      refreshLocation,
      openLocationSettings,
      startManualRouteFromLocationState,
      themedColors,
      canSearchThisArea,
      handleSearchThisArea,
      centerOnUser,
    ],
  )

  // #1640 — single source of truth for where the page <h1> is mounted. The
  // panel header only exists on desktop web with the panel expanded; every
  // other state falls back to the visually hidden map-corner heading. Exactly one anchor is
  // rendered, so the swap happens inside one React commit and the document is
  // never observably left with two headings or none.
  const headingAnchor: 'panel-head' | 'map-corner' =
    isWeb && !isMobile && !isDesktopCollapsed ? 'panel-head' : 'map-corner'
  const pageHeading = <MapPageHeading anchor={headingAnchor} styles={styles} title={mapTitle} />
  // #2776: «Места рядом» считают расстояние от центра радиус-запроса («искать
  // здесь» → URL → якорь), который карта получает в mapPanelProps, а не от якоря.
  const listSearchCenter = mapPanelProps?.coordinates ?? coordinates
  const routeStart = useMemo(() => {
    const geometry = mapPanelProps?.fullRouteCoords
    if (currentMode !== 'route' || !geometry || geometry.length < 2) return null
    const [longitude, latitude] = geometry[0]
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null
  }, [currentMode, mapPanelProps?.fullRouteCoords])

  // Desktop data-fetch error replaces the whole screen (separate from the
  // breakpoint-flip path — it is not part of the remount oscillation). A
  // failed first web radius load is not an authoritative empty map, even at
  // a narrow web viewport. Preserve existing native and route behavior.
  if (mapError && (!isMobile || (isWeb && currentMode === 'radius' && travelsData.length === 0))) {
    return (
      <MapScreenError
        styles={styles}
        seoBlock={seoBlock}
        pageHeading={<MapPageHeading anchor="map-corner" styles={styles} title={mapTitle} />}
        mapError={mapError}
        mapErrorDetails={mapErrorDetails}
        isConnected={isConnected}
        invalidateTravelsQuery={invalidateTravelsQuery}
        refetchMapData={refetchMapData}
      />
    )
  }

  const chrome = isMobile ? (
    <MapScreenMobile
      travelsData={travelsData}
      hasMore={hasMore}
      onLoadMore={onLoadMore}
      refetchMapData={refetchMapData}
      loading={loading}
      isFetching={isFetching}
      isPlaceholderData={isPlaceholderData}
      coordinates={listSearchCenter}
      routeStart={routeStart}
      radiusSummary={radiusSummary}
      transportMode={transportMode}
      buildRouteTo={buildRouteTo}
      focusPlace={focusPlace}
      travelsCount={travelsCount}
      centerOnUser={centerOnUser}
      onShowAllPlaces={showAllPlaces}
      canSearchThisArea={canSearchThisArea}
      onSearchThisArea={handleSearchThisArea}
      handleSelectSearchTab={handleSelectSearchTab}
      requestOpenBottomSheet={requestOpenBottomSheet}
      filtersPanelProps={filtersPanelProps}
      handleClearAllFilters={handleClearAllFilters}
      hasActiveFilters={hasActiveMapFilters}
      activeFilterItems={activeFilterItems}
      handleRemoveActiveFilter={handleRemoveActiveFilter}
      handleExpandRadius={handleExpandRadius}
      isConnected={isConnected}
      offlineIndicatorTop={offlineIndicatorTop}
      targetRegistry={targetRegistry}
      shouldLoadOnboarding={onboardingActive}
      skipAutomaticTour={hasTargetedPlaceLink}
      isWeb={isWeb}
      isMobile={isMobile}
      selectedPlace={selectedPlace}
      clearSelectedPlace={clearSelectedPlace}
      selectedPlaceUserLocation={selectedPlaceUserLocation}
    />
  ) : (
    <MapScreenDesktopChrome
      styles={styles}
      themedColors={themedColors}
      isWeb={isWeb}
      isMobile={isMobile}
      isDesktopCollapsed={isDesktopCollapsed}
      desktopPanelWidth={desktopPanelWidth}
      rightPanelTab={rightPanelTab}
      activePanelTab={activePanelTab}
      panelRef={panelRef}
      panelStyle={panelStyle}
      toggleDesktopCollapse={toggleDesktopCollapse}
      handleSelectSearchTab={handleSelectSearchTab}
      handleSelectRouteTab={handleSelectRouteTab}
      selectTravelsTab={selectTravelsTab}
      handleResizeMouseDown={handleResizeMouseDown}
      filtersPanelProps={filtersPanelProps}
      activeFilterItems={activeFilterItems}
      handleRemoveActiveFilter={handleRemoveActiveFilter}
      handleClearAllFilters={handleClearAllFilters}
      handleExpandRadius={handleExpandRadius}
      travelsData={travelsData}
      loading={loading}
      isFetching={isFetching}
      isPlaceholderData={isPlaceholderData}
      hasMore={hasMore}
      onLoadMore={onLoadMore}
      refetchMapData={refetchMapData}
      buildRouteTo={buildRouteTo}
      focusPlace={focusPlace}
      travelsCount={travelsCount}
      currentRadius={currentRadius}
      coordinates={listSearchCenter}
      routeStart={routeStart}
      userLocation={selectedPlaceUserLocation}
      transportMode={transportMode}
      isConnected={isConnected}
      mapReady={mapReady}
      targetRegistry={targetRegistry}
      shouldLoadOnboarding={onboardingActive}
      panelHeading={headingAnchor === 'panel-head' ? pageHeading : undefined}
    />
  )

  const overlays = isMobile ? null : (
    <MapScreenDesktopOverlays
      styles={styles}
      themedColors={themedColors}
      isMobile={isMobile}
      insets={getDesktopBranchInsets(insets)}
      isConnected={isConnected}
      mapReady={mapReady}
      targetRegistry={targetRegistry}
      shouldLoadOnboarding={onboardingActive}
      skipAutomaticTour={hasTargetedPlaceLink}
      mapUiApi={filtersPanelProps?.contextValue?.mapUiApi ?? null}
      overlayOptions={quickFilters.overlayOptions}
      enabledOverlays={enabledOverlays}
      onOverlayToggle={filtersPanelProps?.contextValue?.onOverlayToggle}
      onResetOverlays={filtersPanelProps?.contextValue?.onResetOverlays}
      radiusOptions={quickFilters.radiusOptions}
      radiusValue={currentRadius}
      radiusSummary={radiusSummary}
      onRadiusSelect={handleDesktopRadiusSelect}
      isDesktopCollapsed={isDesktopCollapsed}
      toggleDesktopCollapse={toggleDesktopCollapse}
    />
  )

  return (
    <MapScreenShell
      styles={styles}
      seoBlock={seoBlock}
      header={isWeb ? <MapRouteDraftControls controls={routeDraft} /> : undefined}
      statusBarBackdrop={!isWeb ? { height: insets.top, backgroundColor: themedColors.surface } : undefined}
      mapComponent={mapComponent}
      chrome={chrome}
      overlays={overlays}
      cornerHeading={headingAnchor === 'map-corner' ? pageHeading : undefined}
      isMobile={isMobile}
    />
  )
}
