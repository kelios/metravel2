// components/map-core/useMapController.ts
//
// #991 [FE-MAP][M2] — Platform-agnostic поведенческий контракт карты.
//
// Ядро поведения /map, вырезанное из hooks/useMapScreenController.ts БЕЗ
// изменения логики: данные точек (useMapDataController), режимы radius/route
// (useRouteController + routeStore), user-location (useMapCoordinates),
// «Искать в этой области» F-49 (useSearchThisArea), выбор места #207,
// маркер-тап→маршрут #FIX-2/#539, cluster-фильтры и mode-переходы #211.
//
// Потребители: hooks/useMapScreenController (web+native screen-фасад /map).
// Оба рендер-адаптера (Map.web и Map.ios) получают ОДИН И ТОТ ЖЕ
// `mapPanelProps`, собранный здесь, — это и есть единый поведенческий
// контракт web/native.
//
// Screen-concerns (panel/responsive/styles/SEO/filters-панель/overlays UI)
// сюда НЕ входят. Швы с экраном — параметрами:
//  - `isMobile` — responsive принадлежит экрану; ядру нужен только для
//    гейтов mobile-попапа (#207) и focusPlaceStable (#539);
//  - `isFocused` — жизненный цикл экрана (useMapPanelState);
//  - `filters`/`filterValues` — производятся useMapFilters на экране (панель),
//    ядро читает их для data-запроса, cluster-фильтров и радиуса search-here;
//  - `urlCoordinates`/`urlSelectedPlace` — якоря из useMapUrlAnchors; сам хук
//    остаётся на экране, т.к. его initialCategories/initialRadius нужны
//    useMapFilters (иначе цикл filters↔url между слоями).
// Обратно ядро отдаёт `mapUiApi` (для useMapOverlays на экране) и
// `resetCoreForFilters`/`fitToResults` — ядерные части композитных
// resetFilters/showAllPlaces экрана.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useRouteStore } from '@/stores/routeStore';
import type { Point as MapPoint } from '@/components/MapPage/Map/types';
import type { MapUiApi } from '@/types/mapUi';
import type { TravelCoords } from '@/types/types';
import { resolveMapCategorySelection } from '@/utils/mapCategorySelection';
import { DEFAULT_MAP_CENTER } from '@/constants/mapConfig';
import { parseWebViewJsonObject, toFiniteCoordinate } from '@/utils/webViewBridge';
import { isValidCoordinate } from '@/utils/coordinateValidator';
import type { MapFilterValues } from '@/utils/mapFiltersStorage';

import { getLiveUserPosition } from '@/hooks/map/liveUserPosition';
import type { MapFocusIntent } from '@/hooks/map/mapFocusIntent';
import { useMapCoordinates } from '@/hooks/map/useMapCoordinates';
import type { FiltersData } from '@/hooks/map/useMapFilters';
import { useMapDataController } from '@/hooks/map/useMapDataController';
import { useRouteController } from '@/hooks/map/useRouteController';
import { useSearchThisArea } from '@/hooks/map/useSearchThisArea';
import { resolveMapQueryAnchor, type MapQueryAnchor } from '@/hooks/map/mapQueryAnchor';
import { useDepartureOrigin } from '@/hooks/useDepartureOrigin';
import { useDepartureOriginStore } from '@/stores/departureOriginStore';
import { departureOriginNameFromLabel } from '@/utils/departureOrigin';

/**
 * Trusted user position → the {lat,lng} shape MapUiApi.centerOnUser expects.
 * Живые тики не идут в состояние (hooks/map/liveUserPosition), поэтому канал —
 * приоритетный источник: иначе после поездки центрирование прыгало бы на точку
 * последнего явного запроса.
 */
const toMapTarget = (
  location: { latitude: number; longitude: number } | null,
): { lat: number; lng: number } | null => {
  const live = getLiveUserPosition();
  if (live) return { lat: live.latitude, lng: live.longitude };
  return location ? { lat: location.latitude, lng: location.longitude } : null;
};

export interface UseMapControllerParams {
  /** Responsive-флаг экрана: гейты mobile-попапа (#207) и focusPlaceStable (#539). */
  isMobile: boolean;
  /** Фокус экрана (useMapPanelState) — гейтит data-запросы. */
  isFocused: boolean;
  /** Данные фильтров с экрана (useMapFilters). */
  filters: FiltersData;
  /** Значения фильтров с экрана (useMapFilters). */
  filterValues: MapFilterValues;
  /** Deep-link координаты из useMapUrlAnchors (экран). */
  urlCoordinates: { latitude: number; longitude: number } | null;
  /** Deep-link выбранное место из useMapUrlAnchors (экран). */
  urlSelectedPlace: MapPoint | null;
  invitation?: { coordinates: MapQueryAnchor['coordinates']; name?: string };
  /** Экран убирает deep-link места из URL при явной смене центра. */
  onReleaseUrlPlaceAnchor: () => void;
}

/**
 * Platform-agnostic поведенческий контроллер карты (#991). Web-рендер и
 * native-WebView — тонкие адаптеры над возвращаемым отсюда `mapPanelProps`.
 */
export function useMapController({
  isMobile,
  isFocused,
  filters,
  filterValues,
  urlCoordinates,
  urlSelectedPlace,
  invitation,
  onReleaseUrlPlaceAnchor,
}: UseMapControllerParams) {
  // Map API reference
  const [mapUiApi, setMapUiApi] = useState<MapUiApi | null>(null);
  // #2218 — the latest API, written synchronously when the map hands it over.
  // The map emits it from its own effect, which runs before the screen's
  // effects in the same commit; the state copy reaches the screen one render
  // later. Fitting «to the results» reads this ref so it never uses an API
  // snapshot built over the previous result set (web rebuilds it per data).
  const latestMapUiApiRef = useRef<MapUiApi | null>(null);
  const handleMapUiApiReady = useCallback((api: MapUiApi | null) => {
    latestMapUiApiRef.current = api;
    setMapUiApi(api);
  }, []);

  // Coordinates
  const {
    coordinates,
    coordinatesSource,
    coordinatesAreFallback,
    locationState,
    currentLocation,
    isLoading: isLocationLoading,
    error: geoError,
    refreshLocation,
    openLocationSettings,
  } = useMapCoordinates();
  // Trusted user position is owned by useMapCoordinates. Viewport/search/URL
  // anchors are intentionally separate and can never become a route origin.
  const userLocation = currentLocation;

  // Centering is owned by the controller. Pressing "locate me" is a ONE-SHOT
  // request: it arms this flag, the fix it produces re-centres the map once, and
  // later live watch ticks only move the marker. Continuous following turned every
  // GPS tick into setView + a viewport-driven cluster/tile refetch, so the map
  // redrew nonstop while the user was driving. The F-49 "search this area" viewport
  // state lives in useSearchThisArea (declared after route + filters so it can read
  // mode/radius); a user gesture cancels a pending centre via the onUserInitiatedMove
  // callback wired into that hook below.
  const pendingCenterOnUserRef = useRef(false);
  const locationBeforeRequestRef = useRef(userLocation);
  const cancelPendingCenterOnUser = useCallback(() => {
    pendingCenterOnUserRef.current = false;
  }, []);

  // #207 — mobile bottom card for a tapped single marker (maps.me-style).
  // On mobile-web the Leaflet popup over the marker is suppressed and the
  // selected point is surfaced as a bottom card rendered by MapMobileLayout.
  const [selectedPlace, setSelectedPlace] = useState<MapPoint | null>(() => urlSelectedPlace);
  const handlePlaceSelect = useCallback((point: MapPoint | null) => {
    setSelectedPlace(point ?? null);
  }, []);
  const clearSelectedPlace = useCallback(() => {
    setSelectedPlace(null);
  }, []);

  useEffect(() => {
    if (urlSelectedPlace) setSelectedPlace(urlSelectedPlace);
  }, [urlSelectedPlace]);

  // Route Controller
  const routeController = useRouteController({
    mapUiApi,
    originCoordinates: userLocation,
  });
  const {
    mode,
    setMode,
    transportMode,
    setTransportMode,
    routePoints,
    routeStorePoints,
    startAddress,
    endAddress,
    routeDistance,
    routeDuration,
    routeElevationGain,
    routeElevationLoss,
    fullRouteCoords,
    rebuildRevision,
    publishRouteResult,
    setRoutePoints,
    setRouteDistance,
    setRouteDuration,
    setFullRouteCoords,
    setRouteElevationStats,
    handleClearRoute,
    handleAddressSelect,
    handleAddressClear,
    onRemoveRoutePoint,
    swapStartEnd,
    routingLoading,
    routingError,
    setRoutingLoading,
    setRoutingError,
    handleMapClick,
    buildRouteTo,
    addRoutePointFromTravel,
    focusPlace,
  } = routeController;

  // buildRouteTo depends on mapUiApi; mapUiApi is typically attached after first render.
  // Keep an always-fresh reference to avoid stale closures for consumers of this hook.
  const buildRouteToRef = useRef(buildRouteTo);
  buildRouteToRef.current = buildRouteTo;

  const buildRouteToStable = useCallback((item: TravelCoords) => {
    return buildRouteToRef.current?.(item);
  }, []);

  const focusPlaceRef = useRef(focusPlace);
  focusPlaceRef.current = focusPlace;
  const addRoutePointFromTravelRef = useRef(addRoutePointFromTravel);
  addRoutePointFromTravelRef.current = addRoutePointFromTravel;
  const handleMarkerSelect = useCallback(
    (point: MapPoint | null) => {
      if (!point) {
        handlePlaceSelect(null);
        return;
      }
      // A marker tap is an explicit request to inspect that place. Cancel a pending
      // centre-on-user before the renderer flies to it, otherwise an in-flight fix
      // immediately pulls the map back to the user and hides the card/point.
      cancelPendingCenterOnUser();
      // Capture the tap into the route ONLY while the route is still being built
      // (fewer than 2 points). Once a 2-point route exists — e.g. one built from a
      // popup's «Маршрут» button — tapping another marker must OPEN its popup, not
      // keep extending the route. The route line/card stay visible because they are
      // gated on mode==='route', which we leave intact. (#FIX-2)
      const routeState = useRouteStore.getState();
      if (routeState.mode === 'route' && routeState.points.length < 2) {
        addRoutePointFromTravelRef.current?.(point as unknown as TravelCoords);
        return;
      }
      handlePlaceSelect(point);
    },
    [cancelPendingCenterOnUser, handlePlaceSelect],
  );
  // #539 — tapping a list/panel place card must focus the marker AND show the
  // place card on mobile. `focusPlace` only centers + tries to open the Leaflet
  // popup, but on mobile that popup is suppressed (we surface a bottom card via
  // `selectedPlace`). Without also setting `selectedPlace` here the mobile tap
  // appeared to do nothing (the map shifted but nothing opened). So on mobile we
  // reuse the SAME single model as a marker tap: surface the tapped item as the
  // selected place (→ MapPlaceBottomCard) in addition to centering the map.
  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;
  const focusPlaceStable = useCallback((item: TravelCoords, popupKey?: string) => {
    // List/card focus is the same explicit inspection intent as a marker tap.
    // Keep the selected point in view until the user asks for GPS again.
    cancelPendingCenterOnUser();
    if (isMobileRef.current && item?.coord) {
      // Mirror handleMarkerSelect (#FIX-2): only feed the route while it is still
      // incomplete; a fully-built 2-point route releases the tap so the place card opens.
      const routeState = useRouteStore.getState();
      if (routeState.mode === 'route' && routeState.points.length < 2) {
        addRoutePointFromTravelRef.current?.(item);
        return;
      }
      setSelectedPlace(item as unknown as MapPoint);
    }
    return popupKey ? focusPlaceRef.current?.(item, popupKey) : focusPlaceRef.current?.(item);
  }, [cancelPendingCenterOnUser]);

  const focusUrlPlace = useCallback((intent: MapFocusIntent, isCurrent: () => boolean): boolean => {
    if (!isCurrent()) return false;
    const { point, popupKey } = intent;
    const routeState = useRouteStore.getState();
    cancelPendingCenterOnUser();
    if (isMobileRef.current && routeState.mode === 'route' && routeState.points.length < 2) {
      return addRoutePointFromTravelRef.current?.(point) === true;
    }
    const dispatched = focusPlaceRef.current?.(point, popupKey, isCurrent) === true;
    if (dispatched && isMobileRef.current) setSelectedPlace(point);
    return dispatched;
  }, [cancelPendingCenterOnUser]);

  // F-49 — "Search this area" viewport state. Declared here (after route +
  // filters) so it can read the active mode/radius; a user gesture cancels the
  // controller-owned pending centre via onUserInitiatedMove.
  const onUserInitiatedMove = cancelPendingCenterOnUser;
  const {
    searchAreaCenter,
    setSearchAreaCenter,
    canSearchThisArea,
    handleMapMove,
    handleSearchThisArea,
  } = useSearchThisArea({
    mode,
    radius: filterValues.radius,
    onUserInitiatedMove,
  });

  // #3567: город отправления («Откуда») — общий для каталога и карты выбор.
  // `null` до монтирования (SSR/первый кадр), дальше — адрес или сохранённое.
  const departureOrigin = useDepartureOrigin();
  const setDepartureOrigin = useDepartureOriginStore((state) => state.setOrigin);
  // Выбор города в этой сессии важнее координат из ссылки (`lat`/`lng`): раньше
  // это обеспечивал ручной якорь, теперь город — отдельное условие ниже URL.
  // Снимается именно та ссылка, что была при выборе: новый переход «На карте»
  // в уже открытую карту (таб жив) снова задаёт центр своими координатами.
  const [releasedUrlCoordinates, setReleasedUrlCoordinates] = useState<typeof urlCoordinates>(null);
  const releaseUrlPlaceAnchor = useCallback(() => {
    if (!urlCoordinates) return;
    setReleasedUrlCoordinates(urlCoordinates);
    onReleaseUrlPlaceAnchor();
  }, [onReleaseUrlPlaceAnchor, urlCoordinates]);

  // #3567: выбор города задаёт «Откуда» — центр радиуса и точку отсчёта. Текст
  // «Что ищем» снимает экран (useMapScreenController): это другое условие, а
  // ядро не владеет значениями фильтров. Без подписи города (старый вызов)
  // остаётся прежнее поведение — ручной якорь области.
  const searchAtCity = useCallback(({ lat, lng, label }: { lat: number; lng: number; label?: string }) => {
    if (mode !== 'radius' || !isValidCoordinate(lat, lng)) return;
    cancelPendingCenterOnUser();
    clearSelectedPlace();
    const name = label ? departureOriginNameFromLabel(label) : '';
    if (name) {
      setDepartureOrigin({ name, lat, lng });
      setSearchAreaCenter(null);
      releaseUrlPlaceAnchor();
    } else {
      setSearchAreaCenter({ latitude: lat, longitude: lng });
    }
    latestMapUiApiRef.current?.focusOnCoord?.(`${lat},${lng}`, { zoom: 12 });
  }, [mode, cancelPendingCenterOnUser, clearSelectedPlace, releaseUrlPlaceAnchor, setDepartureOrigin, setSearchAreaCenter]);

  // Data Controller
  // F-49 — an explicit "Search this area" pick (searchAreaCenter) wins over every
  // implicit anchor, including the initial URL coordinates: tapping the button is a
  // deliberate "search HERE now" intent. Next comes the chosen departure city
  // (#3567), then the stable viewport anchor owned by useMapCoordinates. Live
  // watch ticks update only the trusted user marker; feeding them back into the
  // radius/search anchor would retrigger fitBounds and reset a manual zoom while
  // the user is moving.
  const queryAnchor = useMemo(
    () => resolveMapQueryAnchor({
      searchAreaCenter,
      urlCoordinates: urlCoordinates && urlCoordinates !== releasedUrlCoordinates ? urlCoordinates : null,
      departureOrigin,
      coordinates,
      coordinatesSource,
      invitation: mode === 'radius' ? invitation : undefined,
    }),
    [searchAreaCenter, releasedUrlCoordinates, urlCoordinates, departureOrigin, coordinates, coordinatesSource, invitation, mode],
  );
  const queryCoordinates = queryAnchor.coordinates;
  const viewingInvitation = queryAnchor.source === 'invitation';
  const wasViewingInvitation = useRef(false);
  useEffect(() => {
    if (!isFocused || mode !== 'radius' || viewingInvitation) {
      wasViewingInvitation.current = viewingInvitation && isFocused;
    } else if (wasViewingInvitation.current && mapUiApi && queryCoordinates) {
      wasViewingInvitation.current = false;
      const { latitude, longitude } = queryCoordinates;
      mapUiApi.focusOnCoord?.(`${latitude},${longitude}`, { zoom: 12 });
    }
  }, [isFocused, mapUiApi, mode, queryCoordinates, viewingInvitation]);

  const dataController = useMapDataController({
    anchor: queryAnchor,
    filterValues,
    filters,
    mode,
    fullRouteCoords,
    isFocused,
    isMobile,
  });
  const {
    allTravelsData,
    travelsData,
    total,
    totalScope,
    categoryFacets,
    loading,
    isFetching,
    isPlaceholderData,
    mapError,
    mapErrorDetails,
    refetchMapData,
    invalidateTravelsQuery,
    hasMore,
    onLoadMore,
    isFetchingNextPage,
    isDebouncingFilters,
    radiusQuery,
    placeSearchStatus,
    retryPlaceSearch,
    routeSearchFailed,
    routeResultsConfirmed,
  } = dataController;

  const categorySelection = useMemo(
    () => resolveMapCategorySelection(
      filterValues.categoryTravelAddress,
      filters.categoryTravelAddress,
      filters.categoryDictionaryState,
    ),
    [filterValues.categoryTravelAddress, filters.categoryTravelAddress, filters.categoryDictionaryState],
  );
  const mapClusterFilters = useMemo(() => {
    const category = categorySelection.hasCompleteCoverage ? categorySelection.ids : [];
    const query = String(filterValues.searchQuery || '').trim();
    const lat = Number(queryCoordinates?.latitude);
    const lng = Number(queryCoordinates?.longitude);
    const radius = Number(filterValues.radius);

    return {
      ...(query ? { query } : {}),
      ...(category.length ? { category } : {}),
      ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {}),
      ...(Number.isFinite(radius) && radius > 0 ? { radius } : {}),
    };
  }, [
    categorySelection,
    filterValues.radius,
    filterValues.searchQuery,
    queryCoordinates?.latitude,
    queryCoordinates?.longitude,
  ]);

  // A partially resolved OR selection cannot be narrowed by server clusters:
  // keep the same locally filtered loaded points as the radius/list path.
  const categoryFilterUnresolved = categorySelection.hasSelection && !categorySelection.hasCompleteCoverage;

  // Ядерная часть композитного resetFilters экрана (#213): сброс поверх-фильтровых
  // якорей поведения. Screen добавляет resetFiltersBase + resetOverlays.
  const resetCoreForFilters = useCallback(() => {
    // F-49 — a full reset drops the explicit "search this area" anchor too.
    setSearchAreaCenter(null);
    // Atomic: clear route + set mode in one store update to avoid intermediate
    // render where mode='route' but fullRouteCoords=[] (disables travel query).
    useRouteStore.getState().clearRouteAndSetMode('radius');
  }, [setSearchAreaCenter]);

  // Ядерная часть showAllPlaces экрана: подгонка карты под все загруженные точки.
  const fitToResults = useCallback(() => {
    try {
      latestMapUiApiRef.current?.fitToResults?.();
    } catch {
      // noop
    }
  }, []);

  const clearExplicitAreaForGps = useCallback(() => {
    // F-49 — returning to the GPS anchor clears the explicit "search this area"
    // pick so the nearby query revolves around the user again.
    setSearchAreaCenter(null);
    // #3567: «Моё местоположение» — тоже явный выбор «еду отсюда». Город
    // отправления стоит выше геопозиции, поэтому без снятия камера уехала бы
    // к человеку, а радиус и выдача остались бы у города. Выбор общий с
    // каталогом и честно снимается везде: строка «Откуда едем» не врёт.
    setDepartureOrigin(null);
    releaseUrlPlaceAnchor();
  }, [setSearchAreaCenter, setDepartureOrigin, releaseUrlPlaceAnchor]);

  // Keep the current web area visible while the browser is waiting for consent.
  const centerOnUser = useCallback(() => {
    // One press = one location request. The fix it produces centres the map once
    // (effect below); the flag stays armed only until then.
    pendingCenterOnUserRef.current = true;
    locationBeforeRequestRef.current = userLocation;
    if (Platform.OS === 'web') {
      void refreshLocation();
      return;
    }

    clearExplicitAreaForGps();
    void refreshLocation?.();
    if (!userLocation) return;
    // Instant feedback on the last trusted point while the fresh fix is in flight.
    try {
      mapUiApi?.centerOnUser?.(toMapTarget(userLocation));
    } catch {
      // noop
    }
  }, [clearExplicitAreaForGps, mapUiApi, refreshLocation, userLocation]);

  const startManualRouteFromLocationState = useCallback(() => {
    cancelPendingCenterOnUser();
    useRouteStore.getState().clearRouteAndSetMode('route');
  }, [cancelPendingCenterOnUser]);

  // Centre exactly once, on the fix the press asked for. Without the disarm, every
  // later watch tick re-centred the map (setView → new viewport → cluster/tile
  // refetch), which is the "map keeps redrawing while I drive" regression.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!pendingCenterOnUserRef.current) return;
    if (!userLocation) return;
    pendingCenterOnUserRef.current = false;
    try {
      mapUiApi?.centerOnUser?.(toMapTarget(userLocation));
    } catch {
      // noop
    }
  }, [mapUiApi, userLocation]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !pendingCenterOnUserRef.current) return;
    if (isFocused && isLocationLoading) return;
    cancelPendingCenterOnUser();
    if (!isFocused || !userLocation || userLocation === locationBeforeRequestRef.current) return;
    clearExplicitAreaForGps();
    try {
      latestMapUiApiRef.current?.centerOnUser?.(toMapTarget(userLocation));
    } catch {
      // noop
    }
  }, [cancelPendingCenterOnUser, clearExplicitAreaForGps, isFocused, isLocationLoading, userLocation]);

  // #211 — не терять контекст карты при возврате в режим «Места» (radius).
  // Режим «Маршрут» уводит вьюпорт к общереспубликанскому виду (fit по маршруту).
  // При возврате в radius рецентрируем карту на пользователя, чтобы запрос точек
  // шёл вокруг него, а не вокруг уехавшего вью — иначе пользователь падает в
  // пустое состояние «Ничего не нашлось». Фильтры (радиус/категории) при этом
  // не трогаем — они остаются на месте.
  const prevModeRef = useRef(mode);
  useEffect(() => {
    const prev = prevModeRef.current;
    prevModeRef.current = mode;
    if (prev === 'route' && mode === 'radius') {
      // Рецентрируем только если знаем реальное местоположение пользователя;
      // иначе оставляем текущий вид (URL-координаты / последний центр радиуса).
      if (userLocation) {
        try {
          mapUiApi?.centerOnUser?.(toMapTarget(userLocation));
        } catch {
          // noop
        }
      }
    }
  }, [mode, mapUiApi, userLocation]);

  const zoomIn = useCallback(() => {
    try {
      mapUiApi?.zoomIn?.();
    } catch {
      // noop
    }
  }, [mapUiApi]);

  const zoomOut = useCallback(() => {
    try {
      mapUiApi?.zoomOut?.();
    } catch {
      // noop
    }
  }, [mapUiApi]);

  // Map panel coordinates (with safe defaults)
  const mapPanelCoordinates = useMemo(() => {
    const source = queryCoordinates ?? coordinates;
    if (!source || !Number.isFinite(source.latitude) || !Number.isFinite(source.longitude)) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        try {
          const raw = window.localStorage.getItem('metravel:lastKnownCoords');
          if (raw) {
            const parsed = parseWebViewJsonObject(raw);
            const cached = parsed
              ? toFiniteCoordinate(parsed.latitude, parsed.longitude)
              : null;
            if (cached) return cached;
          }
        } catch {
          // noop
        }
      }
      // Fallback to the canonical default center when no cached or current
      // location is available (single source, see constants/mapConfig).
      return { latitude: DEFAULT_MAP_CENTER.latitude, longitude: DEFAULT_MAP_CENTER.longitude };
    }
    return { latitude: source.latitude, longitude: source.longitude };
  }, [coordinates, queryCoordinates]);

  // Viewport trust is explicit: search/URL anchors are never a user fix, and the
  // only trusted branch is currentLocation from useMapCoordinates. Numeric
  // equality with Minsk (or any other coordinate) is deliberately irrelevant.
  const mapPanelCoordinatesAreFallback = useMemo(() => {
    // Query precedence is search-area → URL → departure city → stable viewport
    // anchor. URL/search/city anchors remain viewport-only even when their numeric
    // values happen to match GPS; otherwise trust follows useMapCoordinates.
    if (queryAnchor.source === 'manual' || queryAnchor.source === 'origin' || viewingInvitation) return true;
    return coordinatesAreFallback;
  }, [queryAnchor.source, coordinatesAreFallback, viewingInvitation]);

  // Map panel props — единый поведенческий контракт для ОБОИХ рендер-адаптеров
  // (Map.web и Map.ios): web и native получают идентичный набор данных/колбеков.
  // #1291 — fail closed until the active query has produced its own settled
  // result. `!loading` alone is briefly true for an unfocused/disabled query
  // and while debounce/placeholder data still belongs to the previous anchor.
  // #2450 — the renderers latch the first `true` anyway, so the latch lives here:
  // fetch-lifecycle flags (loading/isFetching/placeholder/debounce) no longer sit
  // in `mapPanelProps` deps, otherwise every radius/filter change rebuilt the
  // renderer props ~5 times (pending → debounced → fetching → data → settled) and
  // re-rendered the whole map tree each time.
  const resultsSettledNow =
    isFocused && !loading && !isFetching &&
    !isPlaceholderData && !isDebouncingFilters;
  const [initialResultsSettled, setInitialResultsSettled] = useState(false);
  useEffect(() => {
    if (resultsSettledNow) setInitialResultsSettled(true);
  }, [resultsSettledNow]);
  // The latch keeps the startup gate open, but a radius/anchor change after it
  // still shows the PREVIOUS query's placeholder points and total. `null` tells
  // the radius auto-fit "not this query's settled set" so it fits the circle
  // instead of tightening to stale points (one boolean flip per change, not the
  // per-flag rebuilds the latch removed). A background refetch of the SAME key
  // (`isFetching` with real data, e.g. the next list page) keeps the total valid:
  // nulling it there skipped the first tighten-to-results fit entirely
  // (e2e map-place-sources: the map stayed on the circle at z11 and the marker
  // landed under the top overlay).
  const travelsTotalForFit =
    isFocused && !isPlaceholderData && !isDebouncingFilters ? total : null;

  const mapPanelProps = useMemo(
    () => ({
      travelsData,
      urlSelectedPlace: viewingInvitation ? null : urlSelectedPlace,
      // #2450 — total of the active radius query: the radius auto-fit may tighten
      // the view to the loaded points only when they are the whole result set.
      travelsTotal: travelsTotalForFit,
      initialResultsSettled,
      routeResultsConfirmed,
      coordinates: mapPanelCoordinates,
      coordinatesAreFallback: mapPanelCoordinatesAreFallback,
      userLocation,
      routePoints,
      fullRouteCoords,
      rebuildRevision,
      publishRouteResult,
      mode,
      transportMode,
      radius: filterValues.radius,
      mapClusterFilters,
      categoryFilterUnresolved,
      setRoutePoints,
      setRouteDistance,
      setRouteDuration,
      setFullRouteCoords,
      setRouteElevationStats,
      setRoutingLoading,
      setRoutingError,
      onMapClick: handleMapClick,
      onMapUiApiReady: handleMapUiApiReady,
      onRequestUserLocation: refreshLocation,
      // F-49 — report map center on pan/zoom so we can offer "Search this area".
      onMapMove: handleMapMove,
      // #207 — on mobile-web a marker tap surfaces a bottom card instead of the
      // Leaflet popup; desktop keeps the anchored popup behaviour.
      onMarkerSelect: isMobile ? handleMarkerSelect : undefined,
      onMapBackgroundTap: isMobile ? clearSelectedPlace : undefined,
      suppressLeafletPopupOnSelect: isMobile,
    }),
    [
      travelsData,
      urlSelectedPlace,
      viewingInvitation,
      travelsTotalForFit,
      initialResultsSettled,
      routeResultsConfirmed,
      mapPanelCoordinates,
      mapPanelCoordinatesAreFallback,
      routePoints,
      fullRouteCoords,
      rebuildRevision,
      publishRouteResult,
      mode,
      transportMode,
      filterValues.radius,
      mapClusterFilters,
      categoryFilterUnresolved,
      setRoutePoints,
      setRouteDistance,
      setRouteDuration,
      setFullRouteCoords,
      setRouteElevationStats,
      setRoutingLoading,
      setRoutingError,
      handleMapClick,
      handleMapUiApiReady,
      refreshLocation,
      userLocation,
      handleMapMove,
      isMobile,
      handleMarkerSelect,
      clearSelectedPlace,
    ]
  );

  return {
    // Imperative map API (screen: useMapOverlays; adapters attach via mapPanelProps)
    mapUiApi,

    // Geolocation
    coordinates,
    coordinatesSource,
    locationState,
    geoError,
    refreshLocation,
    openLocationSettings,
    userLocation,

    // #207 — selected single marker for the mobile bottom card.
    selectedPlace: viewingInvitation ? null : selectedPlace,
    clearSelectedPlace,

    // Route state + actions (useRouteController pass-through для панели фильтров)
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
    focusUrlPlace,

    // F-49 — "Search this area"
    canSearchThisArea,
    handleSearchThisArea,

    searchAtCity,

    // Travels data
    radiusQuery,
    placeSearchStatus,
    retryPlaceSearch,
    routeSearchFailed,
    allTravelsData,
    travelsData,
    total,
    totalScope,
    categoryFacets,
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

    // Derived filters
    categoryFilterUnresolved,

    // Core actions (screen composes resetFilters/showAllPlaces on top)
    resetCoreForFilters,
    fitToResults,
    centerOnUser,
    startManualRouteFromLocationState,
    zoomIn,
    zoomOut,

    // Единый контракт рендер-адаптеров web/native
    mapPanelProps,
  };
}
