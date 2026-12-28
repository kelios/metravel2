import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, ActivityIndicator, Platform, DeviceEventEmitter } from 'react-native';
import { WebView } from 'react-native-webview';
import { useThemedColors } from '@/hooks/useTheme';
import { useMapClusters } from '@/hooks/map/useMapClusters';
import { getLiveUserPosition, subscribeLiveUserPosition } from '@/hooks/map/liveUserPosition';
import type { MapClustersFilters } from '@/api/map';
import {
  buildServerClusterRenderData,
  filterServerClusterRenderDataByRadius,
} from './Map/serverClusterRenderData';
import { getThemedNativeBaseTileUrl } from '@/config/mapWebLayers';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { resolveViewportPublication } from '@/hooks/map/mapViewportCoverage';
import type { MapMovePayload } from './Map/types';
import {
  groupMapPlaces,
  materializeMapPlaceRecord,
  type MapPlaceMarker,
} from '@/api/mapPlaces';
import { resolveSelectedNativePlace, toNativeClusterPayload, toNativeMarkerPayload } from './Map/nativeMarkerPayload';
import {
  normalizeRoutePoint,
  parseNativeMapBridgeMessage,
  type NativeViewportSnapshot,
} from './Map/nativeBridge';
import { useNativeTileBridge } from './Map/nativeTileBridgeController';
import { useNativeMapChannels, type NativeMapRoutePayload } from './Map/nativeMapChannelController';
import { normalizeRoutePointsWithMarkers, type NativeRoutePointMarkersPayload } from './Map/nativeRoutePointMarkersScript';
import { buildNativeMapHtml } from './Map/nativeMapHtml';
import { openNativeMapLink } from './Map/openNativeMapLink';
import { useNativeCenterCommand } from './Map/useNativeCenterCommand';
import { useNativeWeatherLabels } from './Map/useNativeWeatherLabels';
import {
  buildNativeMapUiApi,
  buildNativeSetOverlayCommand,
  buildNativeUserLocationCommand,
  collectNativeResultCoords,
} from './Map/nativeMapUiApi';
import { devLog } from '@/utils/logger';
import type { MapUiApi } from '@/types/mapUi';
import { useBottomSheetStore } from '@/stores/bottomSheetStore';
import { DEFAULT_MAP_CENTER } from '@/constants/mapConfig';

type Point = {
  id?: number | string;
  lat?: string;
  lng?: string;
  coord: string;
  address: string;
  travelImageThumbUrl?: string;
  categoryName?: string | { name?: string } | Array<string | { name?: string }>;
  articleUrl?: string;
  urlTravel?: string;
};

type PaginatedResponse = {
  current_page: number;
  data: Point[];
  next_page_url: string | null;
  path: string;
  per_page: number;
  prev_page_url: string | null;
  to: number;
  total: number;
};

type TravelPropsType = {
  travelAddress?: PaginatedResponse;
  /** Плоская форма, которую передают quests-экраны: { data: Point[] } */
  data?: Point[];
};

interface Coordinates {
  latitude: number;
  longitude: number;
}

interface TravelProps {
  travel: TravelPropsType;
  coordinates: Coordinates | null;
  /**
   * Реальная геолокация пользователя для маркера «вы здесь». null когда гео
   * недоступна или это fallback-Минск — тогда синяя точка НЕ рисуется.
   * Отделено от coordinates (которые могут быть дефолтным центром).
   */
  userLocation?: Coordinates | null;
  routePoints?: [number, number][];
  fullRouteCoords?: [number, number][];
  /** Suppress a waypoint-to-waypoint segment while real routing is pending. */
  routeLineVisible?: boolean;
  /** Explicit degraded route: native renderer uses warning colour + dash. */
  routeLineApproximate?: boolean;
  /**
   * Неупрощённая геометрия исходного GPX/KML-файла (#1496). Отдельный слой поверх
   * линии маршрута: `fullRouteCoords` и точки остаются как есть, оригинал их не
   * подменяет. Пусто для всех экранов, кроме планировщика поездки.
   * #1847 — список независимых линий, по одной на каждый трек файла: склейка в
   * одну ломаную рисовала между несмежными треками прямую, которой в файле нет.
   */
  originalTrackSegments?: [number, number][][];
  mode?: 'radius' | 'route';
  /**
   * #1781 — точки маршрута планировщика можно тянуть по карте и открывать по
   * ним действия. Включается только владельцем поездки: у гостя маркеры точек
   * остаются неинтерактивными, как и до появления правки с карты.
   */
  routePointsInteractive?: boolean;
  /**
   * #1820 — счётчик оптовых замен маршрута (шаблон, импорт трека). Его рост —
   * единственный признак «маршрут заменили целиком»: снимает защёлку кадра,
   * поставленную перетаскиванием маркера, и разрешает подгонку под маршрут.
   */
  routeReplacementToken?: number;
  /** #2059 — номера точек планировщика (как в списке) и отступы кадра под капли. */
  routePointMarkers?: NativeRoutePointMarkersPayload;
  /** #1781 — маркер точки маршрута отпущен в новом месте. */
  onRoutePointMove?: (index: number, lat: number, lng: number) => void;
  /** #1781 — тап по маркеру точки маршрута: запрос действий над точкой. */
  onRoutePointPress?: (index: number) => void;
  onMapClick?: (lng: number, lat: number) => void;
  /** Dismiss transient mobile chrome when the user taps empty map space. */
  onMapBackgroundTap?: () => void;
  /**
   * F-46 — фич-парити с mobile-web: тап по travel-маркеру отдаёт выбранную точку
   * в RN, чтобы экран показал нижнюю карточку (MapPlaceBottomCard) вместо/вместе
   * с Leaflet-попапом. Место резолвится по стабильному `placeKey` (#1573);
   * наружу отдаётся репрезентативная запись места.
   */
  onMarkerSelect?: (point: Point) => void;
  /**
   * F-49 — fired (debounced) on map pan/zoom end with the new center, so the
   * screen can offer a Google-Maps-style "Search this area" action.
   */
  onMapMove?: (center: MapMovePayload) => void;
  mapClusterFilters?: MapClustersFilters;
  /**
   * Категория выбрана, но её имя не смапилось в числовой backend-ID → серверные
   * кластеры не отфильтрованы по категории. Тогда рендерим клиентски
   * отфильтрованный по имени набор точек, чтобы снятие категории убирало маркеры.
   */
  categoryFilterUnresolved?: boolean;
  /**
   * Рендерить ТОЛЬКО переданные `travel.data`, не запрашивая серверный travel/places
   * кластер-эндпоинт. Для карты квестов (`/quests`), где показываем только квесты.
   */
  pointsOnly?: boolean;
  questCatalog?: boolean;
  /** Personal-points display-only world copy; canonical marker coordinates stay unchanged. */
  personalDisplayLongitudeReference?: number;
  /** #2218: полный `MapUiApi` — см. `Map/nativeMapUiApi.ts`. */
  onMapUiApiReady?: (api: MapUiApi | null) => void;
}

// D2: единственный источник центра по умолчанию — `constants/mapConfig.ts`.
const DEFAULT_LAT = DEFAULT_MAP_CENTER.latitude;
const DEFAULT_LNG = DEFAULT_MAP_CENTER.longitude;

// Стабильная ссылка вместо литерала в дефолте пропа: пустой массив на каждом
// рендере пересобирал бы memo сегментов и payload карты на всех экранах, где
// оригинального трека нет вовсе.
const EMPTY_TRACK_SEGMENTS: [number, number][][] = [];

/** #1773 — предел ожидания первого тайла, после которого индикатор снимаем. */
const FIRST_TILE_LOADER_TIMEOUT_MS = 3000;


const withAlpha = (color: string, alpha: number) => {
  if (!color || color.startsWith('rgba') || color.startsWith('rgb')) {
    return color;
  }

  if (color.startsWith('#')) {
    const raw = color.replace('#', '');
    const hex = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw;
    const alphaHex = Math.round(alpha * 255).toString(16).padStart(2, '0');
    return `#${hex}${alphaHex}`;
  }

  return color;
};

const Map: React.FC<TravelProps> = ({
  travel,
  coordinates: propCoordinates,
  userLocation = null,
  routePoints = [],
  fullRouteCoords = [],
  routeLineVisible = true,
  routeLineApproximate = false,
  originalTrackSegments = EMPTY_TRACK_SEGMENTS,
  mode = 'radius',
  routePointsInteractive = false,
  routeReplacementToken,
  routePointMarkers,
  onRoutePointMove,
  onRoutePointPress,
  onMapClick,
  onMapBackgroundTap,
  onMarkerSelect,
  onMapMove,
  mapClusterFilters,
  categoryFilterUnresolved = false,
  pointsOnly = false,
  personalDisplayLongitudeReference,
  questCatalog = false,
  onMapUiApiReady,
}) => {
  const webViewRef = useRef<WebView>(null);
  const isReadyRef = useRef(false);
  const didAutoCenterOnTrustedUserRef = useRef(false);
  // MapPanel передаёт { travelAddress: { data } }, quests-экраны — { data } напрямую (F-21).
  const travelAddress = useMemo(
    () => travel?.travelAddress?.data ?? travel?.data ?? [],
    [travel?.travelAddress?.data, travel?.data],
  );
  const [viewportSnapshot, setViewportSnapshot] = useState<NativeViewportSnapshot | null>(null);
  const viewportPublishedRef = useRef<NativeViewportSnapshot | null>(null);
  const [localCoordinates, setLocalCoordinates] = useState<Coordinates | null>(propCoordinates);
  const [isLoading, setIsLoading] = useState(true);
  const themeColors = useThemedColors();
  const { isConnected } = useNetworkStatus();

  useEffect(() => {
    if (!localCoordinates) {
      setLocalCoordinates({ latitude: DEFAULT_LAT, longitude: DEFAULT_LNG });
    }
  }, [localCoordinates]);

  useEffect(() => {
    if (!propCoordinates) return;
    if (!Number.isFinite(propCoordinates.latitude) || !Number.isFinite(propCoordinates.longitude)) return;
    setLocalCoordinates((current) =>
      current?.latitude === propCoordinates.latitude && current?.longitude === propCoordinates.longitude
        ? current
        : propCoordinates,
    );
  }, [propCoordinates]);

  const centerLat = localCoordinates?.latitude ?? DEFAULT_LAT;
  const centerLng = localCoordinates?.longitude ?? DEFAULT_LNG;
  const loaderOverlay = useMemo(
    () => withAlpha(themeColors.surface, 0.8),
    [themeColors.surface]
  );
  const markerShadowColor = withAlpha(themeColors.text, 0.24);
  const selectedRoute = useMemo(
    () => normalizeRoutePointsWithMarkers(routePoints, routePointMarkers),
    [routePointMarkers, routePoints],
  );
  const routeLineLatLngs = useMemo(
    () => (routeLineVisible
      ? (fullRouteCoords.length >= 2 ? fullRouteCoords : routePoints)
      : [])
      .map(normalizeRoutePoint)
      .filter((point): point is [number, number] => Boolean(point)),
    [fullRouteCoords, routeLineVisible, routePoints],
  );
  const originalTrackSegmentLatLngs = useMemo(
    () => originalTrackSegments
      .map((segment) => (Array.isArray(segment) ? segment : [])
        .map(normalizeRoutePoint)
        .filter((point): point is [number, number] => Boolean(point)))
      .filter((segment) => segment.length >= 2),
    [originalTrackSegments],
  );
  const serverClusterQuery = useMapClusters({
    bbox: viewportSnapshot?.bbox ?? null,
    zoom: viewportSnapshot?.zoom ?? 10,
    filters: mapClusterFilters,
    enabled: isConnected && mode === 'radius' && !pointsOnly,
    // The WebView does not re-fit on a radius change: no viewport to wait for.
    awaitRadiusRefit: false,
  });
  const serverClusterRenderData = useMemo(
    () => buildServerClusterRenderData(serverClusterQuery.data),
    [serverClusterQuery.data],
  );
  const radiusFilterCenter = useMemo(() => {
    const lat = Number(mapClusterFilters?.lat);
    const lng = Number(mapClusterFilters?.lng);
    if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
    return { lat: centerLat, lng: centerLng };
  }, [centerLat, centerLng, mapClusterFilters?.lat, mapClusterFilters?.lng]);
  const radiusMeters = useMemo(() => {
    const radiusKm = Number(mapClusterFilters?.radius);
    return Number.isFinite(radiusKm) && radiusKm > 0 ? radiusKm * 1000 : null;
  }, [mapClusterFilters?.radius]);
  const radiusFilteredServerClusterRenderData = useMemo(
    () => filterServerClusterRenderDataByRadius(
      serverClusterRenderData,
      radiusFilterCenter,
      radiusMeters,
    ),
    [radiusFilterCenter, radiusMeters, serverClusterRenderData],
  );
  // Категория выбрана, но не смапилась в числовой backend-ID → серверные кластеры
  // не отфильтрованы по категории (вернулись все) → откатываемся на клиентски
  // отфильтрованный по имени `travelAddress`, иначе снятие категории не убирает
  // маркеры.
  const shouldUseServerClusterData =
    isConnected &&
    mode === 'radius' &&
    !pointsOnly &&
    !serverClusterQuery.isError &&
    radiusFilteredServerClusterRenderData.hasServerData &&
    !categoryFilterUnresolved;
  // #2453 — при серверных данных рисуются ТОЛЬКО серверные одиночные маркеры,
  // даже пустые: раньше пустой список подменялся всем travelAddress, и карта
  // рисовала кластеры и под ними все точки списка (каждая догрузка страницы
  // списка — полная перерисовка).
  const renderedNativePoints = shouldUseServerClusterData
    ? radiusFilteredServerClusterRenderData.markers
    : travelAddress;
  const renderedNativeClusters = useMemo(
    () => (shouldUseServerClusterData ? radiusFilteredServerClusterRenderData.clusters : []),
    [radiusFilteredServerClusterRenderData.clusters, shouldUseServerClusterData],
  );
  /**
   * Один маркер на физическое место (#1573). Несколько статей об одном объекте
   * приходят отдельными записями; общая модель #1571 сливает их строго по
   * backend `place_id`, запись без него остаётся самостоятельным местом.
   * Группировка — один проход на обновление dataset, не на каждый рендер.
   */
  const renderedNativePlaces = useMemo(
    () =>
      groupMapPlaces<Point>(renderedNativePoints as Point[]).map((place) => ({
        ...place,
        // RN selection/card получает тот же grouped summary, что и web popup;
        // полный sources-массив через WebView по-прежнему не передаётся.
        record: materializeMapPlaceRecord(place),
      })),
    [renderedNativePoints],
  );
  const renderedNativePlacesRef = useRef<MapPlaceMarker<Point>[]>(renderedNativePlaces);
  renderedNativePlacesRef.current = renderedNativePlaces;

  /** Узкие проекции для WebView — контракт и обоснование в nativeMarkerPayload.ts. */
  const nativeMarkerPayload = useMemo(
    () => toNativeMarkerPayload(renderedNativePlaces, pointsOnly && !questCatalog && mode === 'radius' ? personalDisplayLongitudeReference : undefined),
    [mode, personalDisplayLongitudeReference, pointsOnly, questCatalog, renderedNativePlaces],
  );
  const nativeClusterPayload = useMemo(
    () => toNativeClusterPayload(renderedNativeClusters),
    [renderedNativeClusters],
  );

  const injectMapCommand = useCallback((script: string) => {
    try {
      webViewRef.current?.injectJavaScript?.(`${script}; true;`);
    } catch {
      // noop
    }
  }, []);

  const centerCommand = useNativeCenterCommand(injectMapCommand, isReadyRef);

  // #1773 — пока не приехал первый тайл, WebView показывает пустой холст Leaflet
  // (#ddd). На «Моих точках» это читалось как «карта не открылась». Держим
  // индикатор загрузки до первого тайла (или короткого таймаута ниже).
  const firstTileSettledRef = useRef(false);
  const firstTileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markFirstTileSettled = useCallback(() => {
    if (firstTileSettledRef.current) return;
    firstTileSettledRef.current = true;
    setIsLoading(false);
  }, []);

  // #2452 — подложку в онлайне грузит сам WebView; RN держит только мостовой
  // fallback (диск/ретраи), сетевой режим слоя и фоновое наполнение кэша.
  const nativeTileTemplate = useMemo(() => getThemedNativeBaseTileUrl(), []);
  const {
    handleTileRequest,
    handleTileCancel,
    handleTilesState,
    handleTileCapture,
    handleCaptureDisabled,
    handleReady: handleTileReady,
    resetPage: resetTilePage,
  } = useNativeTileBridge({
    injectMapCommand,
    isReadyRef,
    isConnected,
    tileTemplate: nativeTileTemplate,
    onTileDelivered: markFirstTileSettled,
  });

  // F-17 — RN-layout → Leaflet invalidateSize bridge. Когда контейнер карты
  // получает финальную высоту ПОСЛЕ инициализации WebView (карта смонтирована на
  // ещё-не-разложенной вкладке «Карта» в «Мои точки»: таб-бар сверху добирает
  // высоту после первого layout, и WebView успел закэшировать меньший размер →
  // серая полоса ~150px сверху), DOM-событие `resize` внутри WebView не стреляет.
  // Ловим изменение высоты контейнера в RN и дёргаем тот же __metravelScheduleInvalidate,
  // что вызывается на init/resize/ready (#2453: не на движение и не на данные).
  // #2172 — и ширину тоже: свёрнутая панель на iPad/Android-планшете, Split View,
  // Stage Manager и поворот меняют ширину карты при той же высоте, а DOM `resize`
  // внутри WebView при смене размера родительского View не гарантирован.
  const lastLayoutSizeRef = useRef({ width: 0, height: 0 });
  // При переключении вкладки «Список → Карта» карта РЕ-монтируется: onLayout с
  // финальной высотой прилетает ДО onLoadEnd WebView (isReadyRef ещё false), и
  // прежний ранний return его терял → Leaflet кэшировал меньший размер, оставляя
  // серую полосу сверху. Теперь запоминаем «нужно пересчитать» и досылаем
  // invalidateSize в handleReady, когда WebView готов.
  const pendingLayoutInvalidateRef = useRef(false);
  const handleContainerLayout = useCallback(
    (event: { nativeEvent: { layout: { width: number; height: number } } }) => {
      const width = event?.nativeEvent?.layout?.width ?? 0;
      const height = event?.nativeEvent?.layout?.height ?? 0;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
      const last = lastLayoutSizeRef.current;
      if (Math.abs(width - last.width) < 1 && Math.abs(height - last.height) < 1) return;
      lastLayoutSizeRef.current = { width, height };
      if (!isReadyRef.current) {
        pendingLayoutInvalidateRef.current = true;
        return;
      }
      injectMapCommand('window.__metravelScheduleInvalidate && window.__metravelScheduleInvalidate("rn-layout")');
    },
    [injectMapCommand],
  );

  // Состояние включённых оверлеев. Храним в ref, чтобы переприменить их после
  // reload WebView (handleReady) — иначе при пересборке HTML слой пропал бы.
  const enabledOverlaysRef = useRef<Record<string, boolean>>({});

  const weatherLabels = useNativeWeatherLabels({ injectMapCommand, containerSizeRef: lastLayoutSizeRef });

  const setOverlayEnabled = useCallback(
    (id: string, enabled: boolean) => {
      enabledOverlaysRef.current[id] = enabled;
      injectMapCommand(buildNativeSetOverlayCommand(id, enabled));
      weatherLabels.onOverlayToggle(id, enabled);
    },
    [injectMapCommand, weatherLabels],
  );

  // #2218: «Показать всё на карте» и подгонка после «Сбросить всё» — по текущим
  // местам. Координаты читаются из ref, API пересобирается только при смене
  // возможности (есть места / нет), а не на каждый новый список.
  const resultCoords = useMemo(() => collectNativeResultCoords(travelAddress), [travelAddress]);
  const resultCoordsRef = useRef(resultCoords);
  resultCoordsRef.current = resultCoords;
  const canFitToResults = resultCoords.length > 0;

  useEffect(() => {
    if (!onMapUiApiReady) return undefined;
    onMapUiApiReady(
      buildNativeMapUiApi({
        injectMapCommand,
        injectCenterCommand: centerCommand.send,
        setOverlayEnabled,
        weatherProvenance: weatherLabels.weatherProvenance,
        getResultCoords: () => resultCoordsRef.current,
        getFitPadding: () => ({
          topLeft: [50, 50],
          bottomRight: [50, Math.max(50, useBottomSheetStore.getState().heightPx)],
          maxShare: 1,
        }),
        canFitToResults,
      }),
    );
    return () => onMapUiApiReady(null);
  }, [canFitToResults, centerCommand, injectMapCommand, onMapUiApiReady, setOverlayEnabled, weatherLabels]);

  // F-17b — на чистой установке при первом открытии «Карты» сверху висят
  // онбординг-коачмарки + системный диалог геолокации, пока WebView инициализируется.
  // После их закрытия геометрия контейнера не меняется (оверлеи — absoluteFill поверх
  // стабильного хоста), поэтому onLayout/DOM-resize не стреляют, а Leaflet не дозапрашивает
  // тайлы под текущий вью → серый фон до первого ручного пана/зума. Ловим детерминированный
  // сигнал «оверлей закрылся» (эмитят MapOnboarding и useMapUserLocation) и дёргаем тот же
  // идемпотентный __metravelScheduleInvalidate — лишний invalidateSize безвреден.
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const sub = DeviceEventEmitter.addListener('metravel:map-layout-invalidate', () => {
      injectMapCommand(
        'window.__metravelScheduleInvalidate && window.__metravelScheduleInvalidate("rn-overlay-dismiss")',
      );
    });
    return () => sub.remove();
  }, [injectMapCommand]);

  // #2453 — данные уходят в WebView независимыми каналами с diff по ключу
  // (Map/nativeMapChannelController.ts): смена центра или токена маршрута не
  // пересериализует маркеры, новый ответ кластеров — точки. HTML при этом НЕ
  // пересобирается.
  const routePayload = useMemo<NativeMapRoutePayload>(
    () => ({
      mode,
      routePoints: selectedRoute.latLngs,
      routePointMarkers: selectedRoute.markers,
      routeLine: routeLineLatLngs,
      routeApproximate: routeLineApproximate,
      originalTrackSegments: originalTrackSegmentLatLngs,
      routePointsInteractive,
      routeReplacementToken,
    }),
    [
      mode,
      selectedRoute,
      routeLineLatLngs,
      routeLineApproximate,
      originalTrackSegmentLatLngs,
      routePointsInteractive,
      routeReplacementToken,
    ],
  );
  const { pushAll: pushMapChannels, resetSentState: resetMapChannels } = useNativeMapChannels({
    injectMapCommand,
    isReadyRef,
    markers: nativeMarkerPayload,
    clusters: nativeClusterPayload,
    pointsOnly,
    questCatalog: questCatalog && pointsOnly && mode === 'radius',
    usesServerClusters: shouldUseServerClusterData,
    route: routePayload,
    centerLat,
    centerLng,
  });

  // Реальная гео пользователя для маркера «вы здесь». null когда координаты
  // невалидны — синяя точка тогда не рисуется (fallback-Минск отсекается в
  // MapPanel до прокидывания пропа).
  const userLat = userLocation?.latitude;
  const userLng = userLocation?.longitude;
  const userLocationLatLng = useMemo(() => {
    if (userLat == null || userLng == null) return null;
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) return null;
    if (Math.abs(userLat) > 90 || Math.abs(userLng) > 180) return null;
    return { lat: userLat, lng: userLng };
  }, [userLat, userLng]);

  const shouldAutoCenterOnTrustedUser = useMemo(() => {
    if (!userLocationLatLng || mode !== 'radius' || pointsOnly) return false;
    return (
      Math.abs(centerLat - userLocationLatLng.lat) <= 0.000001 &&
      Math.abs(centerLng - userLocationLatLng.lng) <= 0.000001
    );
  }, [centerLat, centerLng, mode, pointsOnly, userLocationLatLng]);
  const shouldAutoCenterOnTrustedUserRef = useRef(shouldAutoCenterOnTrustedUser);
  shouldAutoCenterOnTrustedUserRef.current = shouldAutoCenterOnTrustedUser;

  const pushUserLocation = useCallback(() => {
    if (!isReadyRef.current) return;
    // Живые тики намеренно не проходят через React-состояние (иначе экран
    // перерисовывается на каждое обновление GPS), поэтому свежую точку берём из
    // канала, а проп остаётся запасным вариантом. См. hooks/map/liveUserPosition.
    const live = getLiveUserPosition();
    const target = live
      ? { lat: live.latitude, lng: live.longitude }
      : userLocationLatLng;
    injectMapCommand(buildNativeUserLocationCommand(target));
  }, [injectMapCommand, userLocationLatLng]);

  // Маркер «вы здесь» в WebView двигаем императивно — без ререндера RN-дерева.
  useEffect(() => {
    return subscribeLiveUserPosition((position) => {
      if (!isReadyRef.current) return;
      injectMapCommand(buildNativeUserLocationCommand(
        position ? { lat: position.latitude, lng: position.longitude } : null,
      ));
    });
  }, [injectMapCommand]);

  const autoCenterOnTrustedUserIfNeeded = useCallback(() => {
    if (!isReadyRef.current) return;
    if (didAutoCenterOnTrustedUserRef.current) return;
    if (!shouldAutoCenterOnTrustedUserRef.current) return;
    didAutoCenterOnTrustedUserRef.current = true;
    injectMapCommand(
      'window.__metravelMapCenterOnUser && window.__metravelMapCenterOnUser()',
    );
  }, [injectMapCommand]);

  // Ref на последние push-функции — чтобы обработчики onLoadEnd/onMessage слали
  // актуальные данные без устаревшего замыкания.
  const pushUserLocationRef = useRef(pushUserLocation);
  pushUserLocationRef.current = pushUserLocation;
  // F-49 — always-fresh onMapMove for the WebView message handler.
  const onMapMoveRef = useRef(onMapMove);
  onMapMoveRef.current = onMapMove;

  // Перерисовать/очистить маркер пользователя при изменении гео.
  useEffect(() => {
    pushUserLocation();
  }, [pushUserLocation]);

  // The WebView can finish its first layout on the Minsk fallback before the
  // Android location promise resolves. Recenter exactly once when the trusted
  // user fix becomes the active radius anchor; later watch ticks and unrelated
  // URL/search/route anchors must not keep yanking the user's viewport.
  useEffect(() => {
    autoCenterOnTrustedUserIfNeeded();
  }, [autoCenterOnTrustedUserIfNeeded, shouldAutoCenterOnTrustedUser]);

  const handleReady = useCallback(() => {
    isReadyRef.current = true;
    // F-17 — если контейнер уже разложился до готовности WebView, DOM-resize не
    // сработает; форсим пересчёт размера сразу после ready (без ожидания re-render).
    injectMapCommand('window.__metravelScheduleInvalidate && window.__metravelScheduleInvalidate("ready")');
    // F-17 (re-mount после «Список → Карта»): контейнер получил финальную высоту
    // ещё до готовности WebView. Досылаем ещё один отложенный пересчёт, чтобы
    // Leaflet точно перечитал полный размер и не оставил серую полосу сверху.
    if (pendingLayoutInvalidateRef.current) {
      pendingLayoutInvalidateRef.current = false;
      injectMapCommand(
        'window.__metravelScheduleInvalidate && window.__metravelScheduleInvalidate("rn-layout-pending")',
      );
    }
    handleTileReady();
    pushMapChannels();
    pushUserLocationRef.current();
    autoCenterOnTrustedUserIfNeeded();
    // Явное нажатие важнее автоцентра, поэтому последним.
    centerCommand.flush();
    // Переприменяем включённые оверлеи после (ре)загрузки WebView.
    const enabled = enabledOverlaysRef.current;
    Object.keys(enabled).forEach((id) => {
      if (!enabled[id]) return;
      injectMapCommand(
        buildNativeSetOverlayCommand(id, true),
      );
    });
    weatherLabels.onRendererReady();
  }, [autoCenterOnTrustedUserIfNeeded, centerCommand, handleTileReady, injectMapCommand, pushMapChannels, weatherLabels]);

  // Статичный HTML-каркас: карта + функция window.__metravelRenderPoints.
  // Мемоизирован по теме — стабилен между обновлениями данных, поэтому WebView
  // не перезагружается при каждом приходе точек.
  const htmlContent = useMemo(
    () => buildNativeMapHtml({ themeColors, markerShadowColor }),
    [themeColors, markerShadowColor],
  );

  // #2452 — объект source мемоизирован: литерал на каждый рендер со строкой
  // ~190 КБ заставлял WebView сравнивать HTML на каждом обновлении данных.
  const webViewSource = useMemo(
    () => ({ html: htmlContent, baseUrl: 'https://metravel.by/' }),
    [htmlContent],
  );

  // #1773 — пересборка HTML (смена темы) ПЕРЕЗАГРУЖАЕТ страницу WebView: она
  // теряет и маркеры, и тайлы. Сбрасываем кэш отправленного payload и защёлку
  // первого тайла, иначе дедупликация не даст переслать точки в свежую страницу
  // (там, где payload не зависит от вьюпорта — каталог квестов, режим маршрута,
  // офлайн — карта осталась бы пустой), а индикатор загрузки не вернулся бы.
  const resetRenderer = useCallback(() => {
    resetMapChannels();
    resetTilePage();
    firstTileSettledRef.current = false;
    // Свежая страница ещё не готова: инъекции до её onLoadEnd уходят в мёртвый
    // документ, но занимали бы кэш отправки.
    isReadyRef.current = false;
    centerCommand.reset();
    weatherLabels.onRendererReset();
    if (firstTileTimerRef.current) clearTimeout(firstTileTimerRef.current);
    firstTileTimerRef.current = null;
    setIsLoading(true);
  }, [centerCommand, resetMapChannels, resetTilePage, weatherLabels]);
  useEffect(() => {
    resetRenderer();
    return () => {
      if (firstTileTimerRef.current) clearTimeout(firstTileTimerRef.current);
      firstTileTimerRef.current = null;
    };
    // Колбэки сброса стабильны: эффект срабатывает на пересборку HTML.
  }, [htmlContent, resetRenderer]);

  return (
    <View
      style={[styles.container, { backgroundColor: themeColors.surface }]}
      onLayout={handleContainerLayout}
    >
      {isLoading && (
        <View style={[styles.loader, { backgroundColor: loaderOverlay }]}>
          <ActivityIndicator size="large" color={themeColors.primary} />
        </View>
      )}
      <WebView
        ref={webViewRef}
        // baseUrl даёт WebView реальный https-origin. Без него source={{html}}
        // грузится как about:blank c origin 'null', и браузерный CORS-слой режет
        // ВСЕ fetch к Overpass/WFS (ночёвки, POI, маршруты-сообщества, польские
        // палатки): Overpass отдаёт ACAO '*' и WFS отражает Origin — но только при
        // непустом Origin. Тайлы (Waymarked, OSM) грузятся как <img> и CORS не
        // затрагивает, поэтому маршруты-треки рисовались и без baseUrl.
        source={webViewSource}
        style={styles.map}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        startInLoadingState={true}
        onLoadStart={resetRenderer}
        onContentProcessDidTerminate={resetRenderer}
        onRenderProcessGone={resetRenderer}
        onLoadEnd={() => {
          // #1773 — индикатор снимаем по первому тайлу, а не по загрузке HTML;
          // страховка на случай, когда тайлов нет вовсе (офлайн, пустой ответ).
          // Таймер держим в ref: иначе страховка мёртвой страницы снимет
          // индикатор уже на перезагруженной, до её первого тайла.
          if (firstTileTimerRef.current) clearTimeout(firstTileTimerRef.current);
          firstTileTimerRef.current = setTimeout(markFirstTileSettled, FIRST_TILE_LOADER_TIMEOUT_MS);
          handleReady();
          centerCommand.settle();
        }}
        onMessage={async (event) => {
          const raw = String(event?.nativeEvent?.data ?? '');
          const message = parseNativeMapBridgeMessage(raw);
          if (!message) return;
          try {
            if (message.type === 'READY') {
              handleReady();
              return;
            }
            if (message.type === 'WEATHER_VIEWPORT_UNSTABLE') {
              weatherLabels.onViewport(null);
              return;
            }
            if (message.type === 'WEATHER_LABELS_PROVENANCE') {
              weatherLabels.onRendererProvenance(message.revision, message.provenance);
              return;
            }
            if (message.type === 'TILE_REQ') {
              handleTileRequest(message);
              return;
            }
            if (message.type === 'TILE_CANCEL') {
              handleTileCancel(message.keys);
              return;
            }
            if (message.type === 'MAP_TILES_STATE') {
              // Подложка догрузила вьюпорт: индикатор больше не нужен (#1773).
              markFirstTileSettled();
              devLog('[map-tiles]', message.state);
              handleTilesState(message.state);
              return;
            }
            if (message.type === 'TILE_CAPTURE') {
              handleTileCapture(message.gen, message.tiles);
              return;
            }
            if (message.type === 'TILE_CAPTURE_DISABLED') {
              handleCaptureDisabled(message.reason);
              return;
            }
            if (message.type === 'MAP_CLICK') {
              onMapBackgroundTap?.();
              onMapClick?.(message.longitude, message.latitude);
              return;
            }
            if (message.type === 'MAP_MOVED' || message.type === 'MAP_VIEWPORT') {
              // F-49 — новый центр карты после панорамирования/зума.
              if (message.move) onMapMoveRef.current?.(message.move);
              weatherLabels.onViewport(message.viewport);
              if (!message.viewport) return;
              // #2450/#2453 — общий контракт покрытия с web: state (и запрос
              // кластеров) меняется только при выходе за опубликованную область
              // или смене округлённого зума.
              const published = resolveViewportPublication(viewportPublishedRef.current, message.viewport);
              if (!published?.bbox) return;
              const snapshot: NativeViewportSnapshot = { bbox: published.bbox, zoom: published.zoom };
              viewportPublishedRef.current = snapshot;
              setViewportSnapshot(snapshot);
              return;
            }
            if (message.type === 'ROUTE_POINT_MOVED' || message.type === 'ROUTE_POINT_TAP') {
              // Маркер WebView → позиция в переданном `routePoints` (пары вне диапазона отсеяны).
              const index = selectedRoute.sourceIndices[message.index];
              if (index == null) return;
              if (message.type === 'ROUTE_POINT_MOVED') onRoutePointMove?.(index, message.latitude, message.longitude);
              else onRoutePointPress?.(index);
              return;
            }
            if (message.type === 'SELECT_PLACE') {
              // #1573 — выбор резолвится по стабильному placeKey места
              // (приоритеты и legacy-fallback — в nativeMarkerPayload.ts).
              const selectedPlace = resolveSelectedNativePlace(
                renderedNativePlacesRef.current,
                message,
              );
              if (selectedPlace?.record) onMarkerSelect?.(selectedPlace.record);
              return;
            }
            if (message.type !== 'OPEN_URL') return;
            // Один обработчик с TravelMap.native: статья по пути при любом хосте
            // API, ссылка на наш сайт — экраном приложения, внешняя — в браузер.
            await openNativeMapLink(message.url);
          } catch {
            // noop
          }
        }}
        scrollEnabled={true}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
    minHeight: 300,
  },
  loader: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
});

export default Map;
