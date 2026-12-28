import type { MapRadiusCategoryFacets } from '@/utils/mapRadiusCategoryFacets';
import { useCallback, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { catalogMarkerViewerKey, PENDING_MARKER_VIEWER, useCatalogMarkerViewer } from './useCatalogMarkerViewer';
import { fetchTravelsForMap, fetchTravelsNearRoute } from '@/api/map';
import { buildTravelQueryParams } from '@/utils/filterQuery';
import { filterMapPointsByCategory, hasUnresolvedCategoryId, resolveMapCategorySelection } from '@/utils/mapCategorySelection';
import type { MapPointCountScope } from '@/utils/mapPointCount';
import type { MapPlaceSearchStatus } from '@/types/mapUi';
import type { TravelCoords } from '@/types/types';
import { logError } from '@/utils/logger';
import { resolveMapRadiusKm } from '@/constants/mapConfig';
import { MAP_TRAVELS_PER_PAGE, normalizeRouteCorridorMeters } from '@/constants/mapDefaults';
import { roundMapRadiusAnchorCoordinate } from '@/utils/mapRadiusQuery';
import { queryKeys } from '@/api/queryKeys';
import type { Coordinates } from './useMapCoordinates';
import type { FiltersData } from './useMapFilters';
import type { MapFilterValues } from '@/utils/mapFiltersStorage';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useRouteStore } from '@/stores/routeStore';
import { useOfflineMapIndex } from './useOfflineMapIndex';

interface UseMapTravelsParams {
  coordinates: Coordinates | null;
  filterValues: MapFilterValues;
  filters: FiltersData;
  mode: 'radius' | 'route';
  fullRouteCoords: [number, number][];
  isFocused: boolean;
}

// Минимальная структурная форма, которую читают identity/key-функции.
// Намеренно НЕ завязана на TravelCoords целиком: разные потребители (точки
// карты в MapMarkers/MarkerClusterGroup) имеют свой Point-тип с другим categoryName,
// а ключ-функции эти поля не трогают — нужны только идентификаторы и координата.
type MapTravelIdentityCandidate = {
  id?: string | number;
  _id?: string | number;
  uid?: string | number;
  slug?: string;
  url?: string;
  articleUrl?: string;
  urlTravel?: string;
  coord?: string | null;
  lat?: unknown;
  lng?: unknown;
};

function normalizeIdentityValue(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value === 'string') {
    const normalized = value.trim();
    return normalized ? normalized : null;
  }
  return null;
}

export function getPointCoordKey(travel: MapTravelIdentityCandidate): string | null {
  const coord = normalizeIdentityValue(travel?.coord);
  if (coord) return coord;

  const lat = normalizeIdentityValue((travel as { lat?: unknown })?.lat);
  const lng = normalizeIdentityValue((travel as { lng?: unknown })?.lng);
  if (lat && lng) return `${lat},${lng}`;

  return null;
}

export function getMapTravelIdentity(travel: MapTravelIdentityCandidate): string | null {
  // Сильные идентификаторы записи путешествия — если они есть, дедупим по ним.
  const strongCandidates: Array<[string, unknown]> = [
    ['id', travel?.id],
    ['_id', travel?._id],
    ['uid', travel?.uid],
    ['slug', travel?.slug],
  ];

  for (const [source, value] of strongCandidates) {
    const normalized = normalizeIdentityValue(value);
    if (normalized) {
      return `${source}:${normalized}`;
    }
  }

  // Point-payload карты: у точек нет своего id, идентичность путешествия —
  // urlTravel/url. Чтобы РАЗНЫЕ точки одного путешествия не схлопывались,
  // добавляем координату в композит (urlTravel|coord). Точный дубль точки
  // (тот же urlTravel + те же координаты) по-прежнему убирается.
  const urlCandidates: Array<[string, unknown]> = [
    ['urlTravel', travel?.urlTravel],
    ['url', travel?.url],
    ['articleUrl', travel?.articleUrl],
  ];

  for (const [source, value] of urlCandidates) {
    const normalized = normalizeIdentityValue(value);
    if (normalized) {
      const coordKey = getPointCoordKey(travel);
      return coordKey ? `${source}:${normalized}@${coordKey}` : `${source}:${normalized}`;
    }
  }

  return null;
}

/**
 * КАНОНИЧЕСКИЙ стабильный ключ/идентичность точки карты для React-рендера.
 * Единственная функция-источник ключей для ВСЕХ потребителей (маркеры,
 * кластеры, список мест, рекомендации) — раньше каждый собирал ключ вручную
 * (`travel-${id}-${coord}-${index}` и т.п.), что давало 4 несовместимых
 * формата.
 *
 * Консистентна с getMapTravelIdentity. После перехода дедупа на (urlTravel@coord)
 * одно путешествие может давать несколько точек с разными координатами — ключ
 * по travel-уровню (id/urlTravel) приводил к дублям React-ключей. Берём identity
 * (она уже coord-уникальна для point-payload), а в хвост всегда добавляем index —
 * это гарантирует уникальность даже для двух точек строго в одной координате
 * одного путешествия и для записей без какой-либо идентичности.
 */
export function getMapPointKey(
  travel: MapTravelIdentityCandidate,
  index: number
): string {
  const identity = getMapTravelIdentity(travel);
  if (identity) return `${identity}#${index}`;

  const coordKey = getPointCoordKey(travel);
  if (coordKey) return `coord:${coordKey}#${index}`;

  return `idx:${index}`;
}

export function dedupeMapTravels(travels: TravelCoords[]): TravelCoords[] {
  if (!Array.isArray(travels) || travels.length <= 1) {
    return Array.isArray(travels) ? travels : [];
  }

  const seen = new Set<string>();
  return travels.filter((travel) => {
    const identity = getMapTravelIdentity(travel);
    if (!identity) return true;
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

function parseBackendFilters(filtersKey: string): {
  categoryTravelAddress?: Array<number | string>;
} {
  try {
    const parsed: unknown = filtersKey ? JSON.parse(filtersKey) : {};

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }

    const categoryTravelAddress = (parsed as { categoryTravelAddress?: unknown }).categoryTravelAddress;
    const normalizedCategoryTravelAddress = Array.isArray(categoryTravelAddress)
      ? categoryTravelAddress
          .filter((c): c is number | string => typeof c === 'number' || typeof c === 'string')
          .slice(0, 50)
      : [];

    if (normalizedCategoryTravelAddress.length) {
      return {
        categoryTravelAddress: normalizedCategoryTravelAddress,
      };
    }
  } catch (err) {
    logError(err, { scope: 'map', step: 'parseFilters' });
  }

  return {};
}

/**
 * Хук для загрузки путешествий на карте.
 * Поддерживает режимы radius и route.
 */
export function useMapTravels({
  coordinates,
  filterValues,
  filters,
  mode,
  fullRouteCoords,
  isFocused,
}: UseMapTravelsParams) {
  const { isConnected } = useNetworkStatus();
  const facetViewer = useCatalogMarkerViewer();
  const corridorMeters = useRouteStore(state => normalizeRouteCorridorMeters(state.routeCorridorMeters));
  const offlineMapPoints = useOfflineMapIndex(isConnected);

  /**
   * Пока маршрут НЕ построен (меньше 2 точек), корридорный запрос
   * `travels/near-route` физически невозможен — раньше это означало пустой
   * датасет: в режиме маршрута с карты пропадали ВСЕ маркеры мест и счётчик
   * «Показать список рядом», то есть добавлять в маршрут было визуально нечего.
   *
   * Поэтому на время СБОРКИ маршрута работаем радиус-запросом вокруг текущего
   * якоря: места видны, тап по маркеру кормит маршрут (см. `handleMarkerSelect`
   * / `focusPlaceStable`, #FIX-2). Как только маршрут собран (>=2 точки) —
   * переключаемся на корридорный запрос вдоль маршрута, как и раньше.
   *
   * Это ТОЛЬКО про источник данных: `mode` наверху (линия маршрута, маркеры
   * старт/финиш, тап-семантика) остаётся нетронутым.
   */
  const isRouteBuilt = fullRouteCoords.length >= 2;
  const dataMode: 'radius' | 'route' = mode === 'route' && !isRouteBuilt ? 'radius' : mode;

  // Условие активации запроса. #2450 — фокус экрана отделён от «вход валиден»:
  // при уходе с вкладки запрос только приостанавливается, а данные остаются на
  // карте и в списке (раньше blur отдавал `[]`/total=0, сносил все маркеры, а
  // возврат перестраивал экран заново).
  const hasActiveInput = useMemo(() => {
    const hasValidCoordinates =
      typeof coordinates?.latitude === 'number' &&
      typeof coordinates?.longitude === 'number' &&
      !Number.isNaN(coordinates.latitude) &&
      !Number.isNaN(coordinates.longitude);

    if (!hasValidCoordinates) return false;

    if (dataMode === 'radius') return true;
    if (dataMode === 'route' && fullRouteCoords.length >= 2) return true;

    return false;
  }, [coordinates, dataMode, fullRouteCoords.length]);
  const isEnabled = hasActiveInput && isFocused;

  const categorySelection = useMemo(
    () => resolveMapCategorySelection(
      filterValues.categoryTravelAddress,
      filters.categoryTravelAddress,
      filters.categoryDictionaryState,
    ),
    [filterValues.categoryTravelAddress, filters.categoryTravelAddress, filters.categoryDictionaryState]
  );

  // Строим параметры запроса для бэкенда
  const backendFilters = useMemo(
    () =>
      buildTravelQueryParams({
        ...(categorySelection.hasCompleteCoverage && categorySelection.ids.length
          ? { categoryTravelAddress: categorySelection.ids }
          : {}),
      }),
    [categorySelection]
  );

  // Стабильный ключ для маршрута (для кэширования)
  const routeSignature = useMemo(
    () =>
      fullRouteCoords.length > 0
        ? fullRouteCoords.map((p) => `${p[0]},${p[1]}`).join('|')
        : '',
    [fullRouteCoords]
  );

  // Текстовый поиск теперь серверный (BE #695): нормализуем и кладём в queryParams,
  // чтобы он попал в queryKey (смена → рефетч) и в where.query. Дебаунс уже сделан
  // в useMapDataController (300ms) до передачи filterValues сюда — сервер не бьётся
  // на каждый символ.
  const searchQuery = useMemo(
    () => String(filterValues.searchQuery || '').trim(),
    [filterValues.searchQuery]
  );

  // Параметры запроса
  const queryParams = useMemo(
    () => {
      const params = {
        // #2450 — 4 знака (~11 м): дрожание GPS между возвратами на экран не
        // должно менять queryKey и перезапрашивать первую страницу.
        lat: roundMapRadiusAnchorCoordinate(coordinates?.latitude),
        lng: roundMapRadiusAnchorCoordinate(coordinates?.longitude),
        radius: String(resolveMapRadiusKm(filterValues.radius)),
        mode: dataMode,
        ...(dataMode === 'route' ? { routeKey: routeSignature, corridorMeters } : {}),
        filtersKey: JSON.stringify(backendFilters),
        query: searchQuery,
      };

      return params;
    },
    [
      coordinates?.latitude,
      coordinates?.longitude,
      filterValues.radius,
      dataMode,
      routeSignature,
      corridorMeters,
      backendFilters,
      searchQuery,
    ]
  );

  const parsedFilters = useMemo(
    () => parseBackendFilters(queryParams.filtersKey),
    [queryParams.filtersKey]
  );

  const enabledRadius = isEnabled && queryParams.mode === 'radius' && facetViewer !== PENDING_MARKER_VIEWER;
  const enabledRoute = isEnabled && queryParams.mode === 'route' && !!queryParams.routeKey;
  // Данные показываем по валидному входу, а не по фокусу: см. hasActiveInput.
  const showRadiusData = hasActiveInput && queryParams.mode === 'radius';
  const showRouteData = hasActiveInput && queryParams.mode === 'route' && !!queryParams.routeKey;
 
   // Страница — обычный объект {items,total}. Раньше total хранился как non-enumerable
   // свойство на массиве, но structural-sharing TanStack Query его не копирует →
   // в getNextPageParam total терялся и пагинация падала на длину-fallback.
   type TravelCoordsPage = { items: TravelCoords[]; total?: number; categoryFacets?: MapRadiusCategoryFacets; searchFailed?: true };
   const getTotalFromResult = (value: unknown): number | undefined => {
     if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
     const total = (value as { __total?: unknown }).__total;
     return typeof total === 'number' && Number.isFinite(total) ? total : undefined;
   };

  const radiusQuery = useInfiniteQuery<TravelCoordsPage>({
    queryKey: queryKeys.travelsForMap({ ...queryParams, facetViewer }, MAP_TRAVELS_PER_PAGE),
    enabled: enabledRadius,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const page = typeof pageParam === 'number' ? pageParam : 0;
      const isInitialWebRadiusPage = Platform.OS === 'web' && page === 0;
      const isPlaceSearch = isInitialWebRadiusPage && queryParams.query.length > 0;
      const result = await fetchTravelsForMap(
        page,
        MAP_TRAVELS_PER_PAGE,
        {
          lat: queryParams.lat!.toString(),
          lng: queryParams.lng!.toString(),
          radius: queryParams.radius,
          categoryTravelAddress: parsedFilters.categoryTravelAddress,
          query: queryParams.query,
        },
        isInitialWebRadiusPage ? { signal, throwOnError: true } : { signal },
      ).catch((error: unknown) => {
        if (!isPlaceSearch || signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
          throw error;
        }
        return null;
      });

      // Keep the existing UI fallback, but don't report an HTTP failure as a zero-result search.
      if (result === null) return { items: [], searchFailed: true };

      const total = getTotalFromResult(result);
      const values = Array.isArray(result)
        ? result
        : Object.values((typeof result === 'object' && result !== null ? result : {}) as Record<string, unknown>);
      const categoryFacets = page === 0 && result && !Array.isArray(result) && facetViewer === catalogMarkerViewerKey()
        ? (result as unknown as { __categoryFacets?: MapRadiusCategoryFacets }).__categoryFacets : undefined;
      return { items: values as TravelCoords[], total, categoryFacets };
    },
    getNextPageParam: (lastPage, allPages) => {
      const items = lastPage?.items;
      if (!Array.isArray(items)) return undefined;

      const total = lastPage.total;
      if (typeof total === 'number' && Number.isFinite(total)) {
        const loaded = allPages.reduce((acc, page) => acc + (page?.items?.length ?? 0), 0);
        if (loaded < total) return allPages.length;
        return undefined;
      }

      if (items.length < MAP_TRAVELS_PER_PAGE) return undefined;
      return allPages.length;
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: (previousData, previousQuery) => {
      // Preserve same-viewer radius transitions only. The new viewer-scoped key
      // must not show the previous account's loaded points/counts as placeholder.
      const prior = previousQuery?.queryKey[1] as { facetViewer?: unknown } | undefined;
      return prior?.facetViewer === facetViewer ? previousData : undefined;
    },
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  // Ошибка `travels/near-route` раньше гасилась в пустой массив: построенный маршрут
  // показывал пустую карту, как будто по пути ничего нет. Теперь сбой помечается
  // (`failed`), а панель маршрута предлагает повторить поиск. Как и `searchFailed`
  // радиуса, пометка не поднимает isError: экран ошибки целиком заменил бы карту
  // вместе с построенным маршрутом.
  type RouteTravelsResult = { items: TravelCoords[]; failed?: true };
  const routeQuery = useQuery<RouteTravelsResult>({
    queryKey: queryKeys.travelsForMapRoute(queryParams),
    enabled: enabledRoute,
    queryFn: async ({ signal }) => {
      // Восстанавливаем координаты из ключа
      const coords = queryParams.routeKey!.split('|')
        .map((p) => {
          const [lng, lat] = p.split(',').map(Number);
          return [lng, lat] as [number, number];
        })
        .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat));

      if (coords.length < 2) return { items: [] };

      let result: unknown;
      try {
        result = await fetchTravelsNearRoute(coords, normalizeRouteCorridorMeters(queryParams.corridorMeters) / 1000, { signal, throwOnError: true });
      } catch (error) {
        if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
        return { items: [], failed: true };
      }
      if (result && typeof result === 'object') {
        return { items: (Array.isArray(result) ? result : Object.values(result)) as TravelCoords[] };
      }
      return { items: [] };
    },
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    // A changed corridor or route is a new result set; do not relabel old markers/counts.
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
  });

  const rawTravelsData = useMemo(() => {
    if (queryParams.mode === 'radius') {
      // Симметрично route-ветке: при выключенном радиус-режиме не отдаём
      // stale-данные из кэша (placeholderData).
      if (!showRadiusData) return [];
      const pages = radiusQuery.data?.pages ?? [];
      return pages.flatMap((p) => p?.items ?? []);
    }

    // In route mode, only show data when route is actually built;
    // otherwise placeholderData keeps stale results from the previous query.
    if (!showRouteData) return [];

    return routeQuery.data?.items ?? [];
  }, [queryParams.mode, radiusQuery.data?.pages, routeQuery.data, showRouteData, showRadiusData]);

  const isLoading = queryParams.mode === 'radius' ? radiusQuery.isLoading : routeQuery.isLoading;
  // Пока словарь в пути, выбранный по ID фильтр честно «загружается», а не пуст (#4820).
  const categoryIdUnresolved = hasUnresolvedCategoryId(categorySelection);
  const categoryDictionaryPending = categoryIdUnresolved && filters.categoryDictionaryState === 'loading';
  const categoryDictionaryFailed = categoryIdUnresolved && filters.categoryDictionaryState === 'error';
  const isFetching = categoryDictionaryPending ||
    (queryParams.mode === 'radius' ? radiusQuery.isFetching : routeQuery.isFetching);
  const isPlaceholderData =
    queryParams.mode === 'radius'
      ? Boolean(radiusQuery.isPlaceholderData)
      : Boolean(routeQuery.isPlaceholderData);
  const isError = queryParams.mode === 'radius' ? radiusQuery.isError : routeQuery.isError;
  const error = queryParams.mode === 'radius' ? radiusQuery.error : routeQuery.error;
  const refetch = queryParams.mode === 'radius' ? radiusQuery.refetch : routeQuery.refetch;

  const hasMore = queryParams.mode === 'radius' ? Boolean(radiusQuery.hasNextPage) : false;
  const isFetchingNextPage =
    queryParams.mode === 'radius' ? Boolean(radiusQuery.isFetchingNextPage) : false;
  // #2450 — стабильная ссылка: раньше loadMore зависел от всего объекта запроса и
  // менял identity на каждый тик жизненного цикла (fetching → data → placeholder),
  // перерисовывая список и панели.
  const radiusQueryRef = useRef(radiusQuery);
  radiusQueryRef.current = radiusQuery;
  const dataModeRef = useRef(queryParams.mode);
  dataModeRef.current = queryParams.mode;
  const loadMore = useCallback(() => {
    if (dataModeRef.current !== 'radius') return;
    const query = radiusQueryRef.current;
    if (!query.hasNextPage) return;
    if (query.isFetchingNextPage) return;
    void query.fetchNextPage();
  }, []);

  // Нормализуем данные
  const allTravelsData = useMemo(() => {
    const source = !isConnected && offlineMapPoints != null ? offlineMapPoints : rawTravelsData;
    if (!Array.isArray(source)) return [];
    return dedupeMapTravels(source);
  }, [isConnected, offlineMapPoints, rawTravelsData]);

  const usesOfflineIndex = !isConnected && offlineMapPoints != null;
  // Категорию по ID фильтрует только радиус-выдача (`where.categoryTravelAddress`):
  // `travels/near-route` категорий не принимает, офлайн-индекс — локальный. Во всех
  // остальных случаях (маршрут, офлайн, имя чипа не нашлось в словаре
  // `/api/filterformap/`) чип фильтрует клиент по загруженным точкам.
  const serverAppliesCategoryFilter =
    !usesOfflineIndex && queryParams.mode === 'radius' &&
    categorySelection.hasCompleteCoverage && categorySelection.ids.length > 0;
  const isClientCategoryFilter =
    categorySelection.hasSelection && !serverAppliesCategoryFilter;

  // Текстовый поиск теперь серверный (where.query, BE #695) — выдача и total уже
  // отфильтрованы бэкендом. Клиентского text-фильтра в render-path НЕТ: он резал бы
  // валидные FTS-совпадения (сервер матчит по полному тексту, а не по видимому
  // address) и искажал бы счётчик «На карте подходит».
  const filteredTravelsData = useMemo(() => {
    if (usesOfflineIndex) {
      const query = searchQuery.toLocaleLowerCase();
      const searched = !query
        ? allTravelsData
        : allTravelsData.filter((travel) => [
            travel.address,
            (travel as TravelCoords & { name?: string }).name,
            (travel as TravelCoords & { fullAddress?: string }).fullAddress,
            travel.categoryName,
          ].some((value) => String(value ?? '').toLocaleLowerCase().includes(query)));
      return filterMapPointsByCategory(searched, categorySelection);
    }
    // Категории уже отфильтрованы бэкендом по ID (queryKey включает их) —
    // повторный клиентский фильтр по точному имени резал бы валидные точки при
    // расхождении формулировок. Клиентский фильтр — только когда бэкенд фильтр
    // не получил (маршрут или имя без ID).
    return serverAppliesCategoryFilter
      ? allTravelsData
      : filterMapPointsByCategory(allTravelsData, categorySelection);
  }, [
    allTravelsData,
    serverAppliesCategoryFilter,
    categorySelection,
    usesOfflineIndex,
    searchQuery,
  ]);

  // Единственный источник счётчика мест. Бэкенд отдаёт total по всей выдаче радиуса
  // (с учётом where.query и where.categoryTravelAddress) — UI показывает его, иначе
  // число залипает на размере страницы (30). Длина набора — только когда фильтровал
  // клиент (офлайн-индекс или нерезолвленный чип), чтобы бейдж не расходился с картой.
  const total = useMemo(() => {
    if (usesOfflineIndex || isClientCategoryFilter) return filteredTravelsData.length;
    if (queryParams.mode === 'radius') {
      if (!showRadiusData) return 0;
      const t = radiusQuery.data?.pages?.[0]?.total;
      return typeof t === 'number' ? t : allTravelsData.length;
    }
    if (!showRouteData) return 0;
    return allTravelsData.length;
  }, [
    usesOfflineIndex,
    isClientCategoryFilter,
    filteredTravelsData.length,
    queryParams.mode,
    showRadiusData,
    showRouteData,
    radiusQuery.data?.pages,
    allTravelsData.length,
  ]);

  const totalScope: MapPointCountScope = usesOfflineIndex || isClientCategoryFilter || queryParams.mode !== 'radius' ||
    typeof radiusQuery.data?.pages?.[0]?.total !== 'number' ? 'loaded' : 'radius';

  // First page alone carries the complete self-excluding facet snapshot.
  // Never label placeholder/old, route, offline or client-only filters as complete.
  const categoryFacets = facetViewer !== PENDING_MARKER_VIEWER && mode === 'radius' && isConnected && showRadiusData && !usesOfflineIndex && !isClientCategoryFilter &&
    !radiusQuery.isPlaceholderData && (radiusQuery.isSuccess || radiusQuery.isFetchingNextPage) &&
    (!radiusQuery.isFetching || radiusQuery.isFetchingNextPage) && !radiusQuery.data?.pages?.[0]?.searchFailed
      ? radiusQuery.data?.pages?.[0]?.categoryFacets : undefined;

  // Пока идёт повторный запрос, прежний сбой не показываем: кнопка «Повторить» сменяется загрузкой.
  const routeSearchFailed = !usesOfflineIndex && queryParams.mode === 'route' && showRouteData &&
    routeQuery.fetchStatus === 'idle' && Boolean(routeQuery.data?.failed);

  // Only an authoritative completed response for the current route can support
  // an empty-result announcement; loading, stale placeholders and errors cannot.
  const routeResultsConfirmed = isConnected && showRouteData && routeQuery.isSuccess
    && !routeQuery.isPlaceholderData && routeQuery.fetchStatus === 'idle' && !routeQuery.data?.failed;

  let radiusSearchStatus: MapPlaceSearchStatus | null = null;
  if (Platform.OS === 'web' && mode === 'radius' && enabledRadius && searchQuery) {
    if (!isConnected) radiusSearchStatus = 'offline';
    else if (categoryDictionaryPending || radiusQuery.isPlaceholderData ||
      (radiusQuery.fetchStatus !== 'idle' && !radiusQuery.isFetchingNextPage)) radiusSearchStatus = 'pending';
    else if (categoryDictionaryFailed || radiusQuery.data?.pages[0]?.searchFailed ||
      (radiusQuery.isError && !radiusQuery.isFetchNextPageError)) radiusSearchStatus = 'error';
    else if (radiusQuery.isSuccess || radiusQuery.isFetchNextPageError) radiusSearchStatus = total > 0 ? 'found' : 'empty';
  }

  return useMemo(() => ({
    allTravelsData,
    filteredTravelsData,
    total,
    totalScope,
    categoryFacets,
    radiusSearchStatus,
    routeSearchFailed,
    routeResultsConfirmed,
    isLoading: usesOfflineIndex ? false : isLoading,
    isFetching: usesOfflineIndex ? false : isFetching,
    isPlaceholderData: usesOfflineIndex ? false : isPlaceholderData,
    isError: usesOfflineIndex ? false : isError,
    error: usesOfflineIndex ? null : error,
    refetch,
    hasMore: usesOfflineIndex ? false : hasMore,
    loadMore,
    isFetchingNextPage: usesOfflineIndex ? false : isFetchingNextPage,
  }), [
    allTravelsData,
    filteredTravelsData,
    total,
    totalScope,
    categoryFacets,
    radiusSearchStatus,
    routeSearchFailed,
    routeResultsConfirmed,
    isLoading,
    isFetching,
    isPlaceholderData,
    isError,
    error,
    refetch,
    hasMore,
    loadMore,
    isFetchingNextPage,
    usesOfflineIndex,
  ]);
}
