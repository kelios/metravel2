import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { usePathname } from 'expo-router';

import { useSafeAreaInsetsSafe as useSafeAreaInsets } from '@/hooks/useSafeAreaInsetsSafe';
import { useFitToResultsWhenSettled } from '@/hooks/map/useFitToResultsWhenSettled';
import { useDockReservePx } from '@/components/layout/bottomChromeInset';
import { useThemedColors } from '@/hooks/useTheme';
import { getStyles } from '@/screens/tabs/map.styles';
import { buildCanonicalUrl } from '@/utils/seo';
import { METRICS } from '@/constants/layout';
import { formatMapRadiusSummary } from '@/components/MapPage/MapRadiusSummary';

// Platform-agnostic поведенческое ядро карты (#991) — единый контракт web/native.
import { useMapController } from '@/components/map-core/useMapController';

// Модульные хуки для карты (screen-concerns)
import { useMapFilters } from '@/hooks/map/useMapFilters';
import { useMapPanelState, useMapResponsive } from '@/hooks/map/useMapPanelState';
import { useMapOverlays } from '@/hooks/map/useMapOverlays';
import { useMapPlaceRequests } from '@/hooks/map/useMapPlaceRequests';
import { useMapUrlAnchors } from '@/hooks/map/useMapUrlAnchors';
import { useMapFiltersPanelProps } from '@/hooks/map/useMapFiltersPanelProps';
import { useMapAnalytics } from '@/hooks/map/useMapAnalytics';
import { clearMapUrlPlaceAnchor, useMapUrlStateSync } from '@/hooks/map/useMapUrlStateSync';
import { useDepartureOriginUrlSync } from '@/hooks/useDepartureOrigin';
import type { MapCitySelection } from '@/types/mapUi';
import { reportMapScreenMarkerOpened } from '@/utils/mapAnalytics';

// Lazy-load filters panel components — only needed when the user opens the filters drawer
/**
 * Главный контроллер экрана карты (facade pattern).
 * Screen-concerns (панель/responsive/styles/SEO/фильтры/оверлеи UI) живут здесь;
 * поведенческое ядро (данные/режимы/роутинг/user-location/search-here) — в
 * platform-agnostic `useMapController` (components/map-core, #991).
 * Объединяет их и предоставляет единый API для компонента.
 */
export function useMapScreenController() {
  // URL anchors → initial filter values + deep-linked coordinates/place.
  // Остаётся на экране: initialCategories/initialRadius нужны useMapFilters,
  // а якоря координат/места уходят параметрами в поведенческое ядро.
  const {
    initialCategories,
    initialRadius,
    initialSearchQuery,
    urlCoordinates,
    urlSelectedPlace,
    shouldFocusUrlPlace,
    placeRequestId,
  } = useMapUrlAnchors();

  // Filters
  // UI: responsive + panel state + theming + SEO (inlined from former useMapUIController)
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  // Single owner of the floating dock's height (#2097): the desktop branch on
  // native ends above it.
  const dockReserve = useDockReservePx();
  const themedColors = useThemedColors();

  const { isMobile, width: viewportWidth } = useMapResponsive();
  const usesWebBottomDock =
    Platform.OS === 'web' &&
    viewportWidth >= METRICS.breakpoints.tablet &&
    viewportWidth < METRICS.breakpoints.desktop;

  const {
    isFocused,
    mapReady,
    rightPanelTab,
    isDesktopCollapsed,
    desktopPanelWidth,
    selectFiltersTab,
    selectTravelsTab,
    openRightPanel,
    closeRightPanel,
    toggleDesktopCollapse,
    onResizePanelWidth,
    panelStyle,
    panelRef,
  } = useMapPanelState({ isMobile });

  const urlSyncEnabled = Platform.OS === 'web' && isFocused && !placeRequestId;
  const {
    filters,
    filterValues,
    handleFilterChangeForPanel,
    resetFilters: resetFiltersBase,
  } = useMapFilters({ initialCategories, initialRadius, initialSearchQuery, syncIncomingUrl: urlSyncEnabled });

  const canonical = buildCanonicalUrl(pathname || '/map');
  const placeRequests = useMapPlaceRequests(isFocused, placeRequestId);
  const selectedInvitationId = placeRequests?.layer?.selectedId;
  const invitationPoint = placeRequests?.layer?.focus;
  const invitation = useMemo(() => {
    if (!selectedInvitationId) return undefined;
    return invitationPoint?.id === selectedInvitationId
      ? {
          coordinates: { latitude: invitationPoint.lat, longitude: invitationPoint.lng },
          name: invitationPoint.name,
        }
      : { coordinates: null };
  }, [invitationPoint, selectedInvitationId]);

  const styles = useMemo(
    () =>
      getStyles(isMobile, insets.top, themedColors, usesWebBottomDock, {
        left: insets.left,
        right: insets.right,
        dockReserve,
      }),
    [isMobile, insets.top, insets.left, insets.right, dockReserve, themedColors, usesWebBottomDock]
  );

  // Поведенческое ядро (#991): данные/режимы/роутинг/user-location/search-here
  // + собранный mapPanelProps — единый контракт обоих рендер-адаптеров.
  const {
    mapUiApi,
    coordinates,
    coordinatesSource,
    radiusQuery,
    placeSearchStatus,
    retryPlaceSearch,
    routeSearchFailed,
    searchAtCity,
    locationState,
    geoError,
    refreshLocation,
    openLocationSettings,
    userLocation,
    selectedPlace,
    clearSelectedPlace,
    mode,
    setMode,
    transportMode,
    setTransportMode,
    routeStorePoints,
    startAddress,
    endAddress,
    routeDistance,
    routeDuration,
    routeElevationGain,
    routeElevationLoss,
    onRemoveRoutePoint,
    swapStartEnd,
    handleClearRoute,
    handleAddressSelect,
    handleAddressClear,
    routingLoading,
    routingError,
    buildRouteToStable,
    focusPlaceStable,
    canSearchThisArea,
    handleSearchThisArea,
    allTravelsData,
    travelsData,
    total,
    totalScope,
    loading,
    isFetching,
    isPlaceholderData,
    isDebouncingFilters,
    mapError,
    mapErrorDetails,
    refetchMapData,
    invalidateTravelsQuery,
    hasMore,
    onLoadMore,
    isFetchingNextPage,
    resetCoreForFilters,
    fitToResults,
    centerOnUser,
    startManualRouteFromLocationState,
    zoomIn,
    zoomOut,
    mapPanelProps,
  } = useMapController({
    isMobile,
    isFocused,
    filters,
    filterValues,
    urlCoordinates,
    urlSelectedPlace,
    invitation,
    onReleaseUrlPlaceAnchor: clearMapUrlPlaceAnchor,
  });

  // Приход с /places по кнопке «На карте» (`focusPlace=1`): мало просто
  // отцентрировать область — пользователь должен ВИДЕТЬ, какая именно точка
  // открыта. Поэтому один раз после готовности карты и первой загрузки маркеров
  // открываем вкладку «Места» и фокусируем точку (зум 16 + попап на web,
  // нижняя карточка места на mobile — оба пути внутри focusPlaceStable).
  const urlPlaceFocusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!shouldFocusUrlPlace || !urlSelectedPlace) {
      urlPlaceFocusedRef.current = null;
      return;
    }
    const targetKey = JSON.stringify([urlSelectedPlace.urlPopupKey, urlSelectedPlace.coord, urlSelectedPlace.urlTravel]);
    if (urlPlaceFocusedRef.current === targetKey) return;
    if (!isFocused || !mapReady || !mapUiApi || invitation) return;
    if (loading) return;

    urlPlaceFocusedRef.current = targetKey;
    selectTravelsTab();
    if (urlSelectedPlace.urlPopupKey) {
      focusPlaceStable(urlSelectedPlace as never, urlSelectedPlace.urlPopupKey);
    } else {
      focusPlaceStable(urlSelectedPlace as never);
    }
  }, [
    focusPlaceStable,
    invitation,
    isFocused,
    loading,
    mapReady,
    mapUiApi,
    selectTravelsTab,
    shouldFocusUrlPlace,
    urlSelectedPlace,
  ]);

  // Счётчик мест в боковом меню — `total` из useMapTravels: серверный total по всей
  // выдаче радиуса (поиск и чип типа места уже учтены бэкендом), а при клиентском
  // фильтре (нерезолвленный чип, офлайн) — длина отфильтрованного набора (#335, #2374).
  const travelsCount = Math.max(total ?? 0, travelsData.length);

  const {
    enabledOverlays,
    handleOverlayToggle,
    overlayOptions,
    resetOverlays,
  } = useMapOverlays(mapUiApi, placeRequests?.overlay);

  // Reset filters, route and map overlays.
  // #213 — сброс должен возвращать карту к дефолтным слоям: гасим включённые
  // оверлеи (спутник/погода/природа), иначе Esri-слой остаётся поверх OSM.
  // Ядерная часть (search-area + route) — resetCoreForFilters из useMapController.
  const resetFilters = useCallback(() => {
    resetFiltersBase();
    resetOverlays();
    resetCoreForFilters();
  }, [resetFiltersBase, resetOverlays, resetCoreForFilters]);

  // «Показать всё»: сбросить фильтры/область поиска/маршрут и подогнать карту под
  // ВСЕ загруженные точки (fit ко всем маркерам). Служит и явной кнопкой сброса,
  // и escape-hatch на случай, когда геолокация отклонена/таймаут и карта «застряла»
  // на Минск-fallback — пользователь одним тапом видит все места.
  // #2218 — подгонка идёт по результатам ПОСЛЕ сброса: ждём, пока debounce,
  // запрос и placeholder предыдущего набора отработают (иначе карта подгонялась
  // под набор до сброса — одно место «Амбар» или пустой результат).
  const resultsSettled = !isDebouncingFilters && !isFetching && !isPlaceholderData;
  const requestFitToResults = useFitToResultsWhenSettled(resultsSettled, fitToResults);
  const showAllPlaces = useCallback(() => {
    resetFilters();
    requestFitToResults();
  }, [resetFilters, requestFitToResults]);

  // #2908: телеметрия /map — открытие, фильтры из панели, построенный маршрут.
  const { trackedFilterChange, trackedResetFilters } = useMapAnalytics({
    isFocused,
    isMobile,
    hasUrlPlace: Boolean(urlSelectedPlace),
    hasUrlCoordinates: Boolean(urlCoordinates),
    handleFilterChangeForPanel,
    resetFilters,
    transportMode,
    routePointsCount: Array.isArray(routeStorePoints) ? routeStorePoints.length : 0,
    routeDistance,
  });

  // #2908: тапы маркеров считаются только на этом экране — общий Map.web их не шлёт сам.
  const screenMapPanelProps = useMemo(
    () => (mapPanelProps ? { ...mapPanelProps, onMarkerOpened: reportMapScreenMarkerOpened } : mapPanelProps),
    [mapPanelProps],
  );

  // Filters panel props (FiltersProvider pattern) — assembled from independent
  // memoized slices in useMapFiltersPanelProps. The controller re-exposes the
  // stable slices for narrow subscriptions in the screen.
  const placeSearchScope = Platform.OS === 'web' && mode === 'radius' && radiusQuery
    ? formatMapRadiusSummary(radiusQuery.radius, radiusQuery.source, radiusQuery.originName)
    : undefined;
  // #3567: «Откуда» (город → центр радиуса) и «Что ищем» (текст по названию)
  // — разные условия. Город из подсказки становится точкой отсчёта, а его имя
  // не остаётся текстовым фильтром мест: иначе «Kraków» давал 3 точки вместо
  // всей выдачи радиуса. Оба изменения — в одном обработчике, один коммит.
  const selectCity = useCallback((city: MapCitySelection) => {
    handleFilterChangeForPanel('searchQuery', '');
    searchAtCity(city);
  }, [handleFilterChangeForPanel, searchAtCity]);
  const placeSearch = useMemo(
    () => placeSearchScope ? { scope: placeSearchScope, status: placeSearchStatus, retry: retryPlaceSearch, selectCity } : undefined,
    [placeSearchScope, placeSearchStatus, retryPlaceSearch, selectCity],
  );
  const routeSearch = useMemo(
    () => routeSearchFailed ? { retry: () => { void refetchMapData(); } } : undefined,
    [routeSearchFailed, refetchMapData],
  );

  // #3567: адрес /map ↔ условия. Город отправления — общий модуль каталога и
  // карты (`from*`); радиус, текст и типы мест — useMapUrlStateSync. Оба только
  // web и только пока экран в фокусе: таб карты переживает уход на другой адрес.
  useDepartureOriginUrlSync(urlSyncEnabled);
  useMapUrlStateSync({
    enabled: urlSyncEnabled,
    radius: filterValues.radius,
    searchQuery: filterValues.searchQuery,
    categoryTravelAddress: filterValues.categoryTravelAddress,
    dictionary: filters.categoryTravelAddress,
  });
  const {
    filtersValuesSlice,
    overlaySlice,
    routingSlice,
    filtersPanelProps,
  } = useMapFiltersPanelProps({
    filters,
    filterValues,
    handleFilterChangeForPanel: trackedFilterChange,
    resetFilters: trackedResetFilters,
    allTravelsData,
    overlayOptions,
    enabledOverlays,
    handleOverlayToggle,
    resetOverlays,
    mode,
    setMode,
    transportMode,
    setTransportMode,
    startAddress,
    endAddress,
    routeDistance,
    routeDuration,
    routeElevationGain,
    routeElevationLoss,
    routeStorePoints,
    onRemoveRoutePoint,
    handleClearRoute,
    swapStartEnd,
    handleAddressSelect,
    handleAddressClear,
    routingLoading,
    routingError,
    travelsData,
    travelsCount,
    resultsTotalScope: totalScope,
    placeSearch,
    routeSearch,
    selectDepartureCity: selectCity,
    isMobile,
    mapUiApi,
    closeRightPanel,
    userLocation,
    buildRouteToStable,
    focusPlaceStable,
    selectTravelsTab,
    loading,
    isFetching,
    isDebouncingFilters,
  });

  return useMemo(() => ({
    // SEO
    canonical,

    // State
    isFocused,
    isMobile,
    themedColors,
    styles,
    mapReady,

    // Map
    mapPanelProps: screenMapPanelProps,
    placeRequests,

    // Panel
    rightPanelTab,
    isDesktopCollapsed,
    desktopPanelWidth,
    selectFiltersTab,
    selectTravelsTab,
    openRightPanel,
    closeRightPanel,
    toggleDesktopCollapse,
    onResizePanelWidth,
    panelStyle,

    // Filters
    filtersPanelProps,
    // Stable slices for narrow subscriptions in the screen (avoid depending on
    // the rebuilt flat contextValue).
    filtersValuesSlice,
    overlaySlice,
    routingSlice,

    // Travels data
    travelsData,
    allTravelsData,
    travelsCount,
    loading,
    isFetching,
    isPlaceholderData,
    isDebouncingFilters,
    mapError,
    mapErrorDetails,
    refetchMapData,
    invalidateTravelsQuery,
    hasMore,
    onLoadMore,
    isFetchingNextPage,

    // Route actions
    buildRouteTo: buildRouteToStable,
    focusPlace: focusPlaceStable,
    centerOnUser,
    refreshLocation,
    openLocationSettings,
    startManualRouteFromLocationState,
    showAllPlaces,
    zoomIn,
    zoomOut,

    // F-49 — "Search this area"
    canSearchThisArea,
    handleSearchThisArea,

    // Refs
    panelRef,

    // Geolocation
    geoError,
    locationState,
    hasUserLocation: Boolean(userLocation),

    // Additional data for mobile layout
    coordinates,
    coordinatesSource,
    radiusQuery,
    transportMode,

    // #207 — selected single marker for the mobile bottom card.
    selectedPlace,
    clearSelectedPlace,
    selectedPlaceUserLocation: userLocation,
  }), [
    canonical,
    isFocused,
    isMobile,
    themedColors,
    styles,
    mapReady,
    screenMapPanelProps,
    placeRequests,
    rightPanelTab,
    isDesktopCollapsed,
    desktopPanelWidth,
    selectFiltersTab,
    selectTravelsTab,
    openRightPanel,
    closeRightPanel,
    toggleDesktopCollapse,
    onResizePanelWidth,
    panelStyle,
    filtersPanelProps,
    filtersValuesSlice,
    overlaySlice,
    routingSlice,
    travelsData,
    allTravelsData,
    travelsCount,
    loading,
    isFetching,
    isPlaceholderData,
    isDebouncingFilters,
    mapError,
    mapErrorDetails,
    refetchMapData,
    invalidateTravelsQuery,
    hasMore,
    onLoadMore,
    isFetchingNextPage,
    buildRouteToStable,
    focusPlaceStable,
    centerOnUser,
    refreshLocation,
    openLocationSettings,
    startManualRouteFromLocationState,
    showAllPlaces,
    zoomIn,
    zoomOut,
    canSearchThisArea,
    handleSearchThisArea,
    panelRef,
    geoError,
    locationState,
    userLocation,
    coordinates,
    coordinatesSource,
    radiusQuery,
    transportMode,
    selectedPlace,
    clearSelectedPlace,
  ]);
}
