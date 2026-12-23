import type { MapRadiusCategoryFacets } from '@/utils/mapRadiusCategoryFacets';
/**
 * Map data controller - manages travel data fetching and filtering
 * @module hooks/map/useMapDataController
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { TravelCoords } from '@/types/types';
import { useDebouncedValueWithPending } from '@/hooks/useDebouncedValue';
import type { MapAnchorSource, MapQueryAnchor } from './mapQueryAnchor';
import type { FiltersData } from './useMapFilters';
import type { MapFilterValues } from '@/utils/mapFiltersStorage';
import { useMapTravels } from './useMapTravels';
import { queryKeys } from '@/api/queryKeys';
import type { MapPlaceSearchStatus } from '@/types/mapUi';
import type { MapPointCountScope } from '@/utils/mapPointCount';
import { resolveMapRadiusKm } from '@/constants/mapConfig';
import { trackMapPlaceSearch } from '@/utils/mapAnalytics';

const EMPTY_RADIUS_RESULTS: TravelCoords[] = [];

interface UseMapDataControllerOptions {
  /**
   * Current map coordinates
   */
  anchor: MapQueryAnchor;

  /**
   * Current filter values
   */
  filterValues: MapFilterValues;

  /**
   * Available filters
   */
  filters: FiltersData;

  /**
   * Map mode (radius or route)
   */
  mode: 'radius' | 'route';

  /**
   * Full route coordinates for route mode
   */
  fullRouteCoords: [number, number][];

  /**
   * Is screen focused
   */
  isFocused: boolean;

  /**
   * Is mobile device
   */
  isMobile: boolean;
}

interface UseMapDataControllerResult {
  /**
   * All travels data (unfiltered)
   */
  allTravelsData: TravelCoords[];

  /**
   * Filtered travels data
   */
  travelsData: TravelCoords[];

  /**
   * Total number of places reported by the backend (not the loaded page length)
   */
  total: number;
  totalScope: MapPointCountScope;
  categoryFacets?: MapRadiusCategoryFacets;

  /**
   * Is loading initial data
   */
  loading: boolean;

  /**
   * Is fetching (background refresh)
   */
  isFetching: boolean;

  /**
   * Is showing placeholder data
   */
  isPlaceholderData: boolean;

  /**
   * Error state
   */
  mapError: boolean;

  /**
   * Error details
   */
  mapErrorDetails: unknown;

  /**
   * Refetch data
   */
  refetchMapData: () => void;

  /**
   * Invalidate query
   */
  invalidateTravelsQuery: () => void;

  hasMore: boolean;
  onLoadMore: () => void;
  isFetchingNextPage: boolean;

  /**
   * True while coordinates or filters are debouncing before the next query.
   * Lets UI surface a pending-state indicator immediately on filter change,
   * before `isFetching` flips to true.
   */
  isDebouncingFilters: boolean;
  placeSearchStatus: MapPlaceSearchStatus | null;
  retryPlaceSearch: () => void;
  /** Поиск мест вдоль построенного маршрута упал; повтор — `refetchMapData`. */
  routeSearchFailed: boolean;
  routeResultsConfirmed: boolean;
  /** #3567: `originName` — подпись города отправления для `source === 'origin'`. */
  radiusQuery: { radius: MapFilterValues['radius']; source: MapAnchorSource; originName?: string };
}

/**
 * Manages travel data fetching, debouncing, and filtering
 *
 * Features:
 * - Debounced coordinates and filters for performance
 * - Automatic refetching on parameter changes
 * - Loading and error states
 * - Query invalidation
 *
 * @example
 * ```typescript
 * const {
 *   travelsData,
 *   loading,
 *   mapError,
 *   refetchMapData,
 * } = useMapDataController({
 *   anchor,
 *   filterValues,
 *   filters,
 *   mode: 'radius',
 *   fullRouteCoords: [],
 *   isFocused: true,
 *   isMobile: false,
 * });
 * ```
 */
export function useMapDataController(
  options: UseMapDataControllerOptions
): UseMapDataControllerResult {
  const {
    anchor,
    filterValues,
    filters,
    mode,
    fullRouteCoords,
    isFocused,
    isMobile,
  } = options;

  // Debounced values for stable queries
  const debounceTime = isMobile ? 300 : 500;
  const [debouncedAnchor, coordsPending] = useDebouncedValueWithPending(
    anchor,
    debounceTime,
  );
  const [debouncedFilterValues, filtersPending] = useDebouncedValueWithPending(
    filterValues,
    300,
  );
  const isDebouncingFilters = coordsPending || filtersPending;
  const unresolvedInvitation = mode === 'radius' && anchor.source === 'invitation' && !anchor.coordinates;

  // Travels data
  const {
    allTravelsData,
    filteredTravelsData: travelsData,
    total,
    totalScope,
    categoryFacets,
    radiusSearchStatus,
    routeSearchFailed,
    routeResultsConfirmed,
    isLoading: loading,
    isFetching,
    isPlaceholderData,
    isError: mapError,
    error: mapErrorDetails,
    refetch: refetchMapData,
    hasMore,
    loadMore,
    isFetchingNextPage,
  } = useMapTravels({
    coordinates: debouncedAnchor.coordinates,
    filterValues: debouncedFilterValues,
    filters,
    mode,
    fullRouteCoords,
    isFocused: isFocused && !unresolvedInvitation,
  });

  const lastSettledRadiusSource = useRef<MapAnchorSource>(debouncedAnchor.source);
  const invitationTransition = anchor.source === 'invitation' || debouncedAnchor.source === 'invitation' ||
    lastSettledRadiusSource.current === 'invitation';
  const hidePreviousRadius = mode === 'radius' && invitationTransition &&
    (coordsPending || isPlaceholderData || !anchor.coordinates);
  if (mode === 'radius' && !hidePreviousRadius && !isPlaceholderData && !loading) {
    lastSettledRadiusSource.current = debouncedAnchor.source;
  }
  const scopeAnchor = hidePreviousRadius ? anchor : debouncedAnchor;
  const searchTerm = String(filterValues.searchQuery ?? '').trim();
  const debouncedSearchTerm = String(debouncedFilterValues.searchQuery ?? '').trim();
  const searchRadius = resolveMapRadiusKm(debouncedFilterValues.radius);
  const searchIsCurrent = searchTerm === debouncedSearchTerm &&
    filterValues.radius === debouncedFilterValues.radius && !isDebouncingFilters;
  const placeSearchStatus = !searchTerm || mode !== 'radius' || unresolvedInvitation
    ? null
    : !hidePreviousRadius && searchIsCurrent && radiusSearchStatus ? radiusSearchStatus : 'pending';
  const lastReportedSearch = useRef<{ term: string; radius: number } | null>(null);
  const retryPlaceSearch = useCallback(() => {
    lastReportedSearch.current = null;
    void refetchMapData();
  }, [refetchMapData]);
  useEffect(() => {
    if (!searchTerm) {
      lastReportedSearch.current = null;
      return;
    }
    if (!placeSearchStatus || placeSearchStatus === 'pending' || placeSearchStatus === 'offline') return;
    const last = lastReportedSearch.current;
    if (last?.term === searchTerm && last.radius === searchRadius) return;

    lastReportedSearch.current = { term: searchTerm, radius: searchRadius };
    trackMapPlaceSearch(placeSearchStatus, isMobile, searchRadius);
  }, [isMobile, placeSearchStatus, searchRadius, searchTerm]);

  // Invalidate query cache and refetch
  const queryClient = useQueryClient();
  const invalidateTravelsQuery = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.travelsForMapAll() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.travelsForMapRouteAll() });
  }, [queryClient]);

  return useMemo(() => ({
    allTravelsData: hidePreviousRadius ? EMPTY_RADIUS_RESULTS : allTravelsData,
    travelsData: hidePreviousRadius ? EMPTY_RADIUS_RESULTS : travelsData,
    total: hidePreviousRadius ? 0 : total,
    totalScope,
    categoryFacets: hidePreviousRadius || unresolvedInvitation || isDebouncingFilters ? undefined : categoryFacets,
    // The invitation drawer owns its own loading, unavailable and retry states.
    loading: !unresolvedInvitation && (hidePreviousRadius || loading),
    isFetching: !unresolvedInvitation && isFetching,
    isPlaceholderData,
    mapError: !hidePreviousRadius && mapError,
    mapErrorDetails: hidePreviousRadius ? undefined : mapErrorDetails,
    refetchMapData,
    invalidateTravelsQuery,
    hasMore: !hidePreviousRadius && hasMore,
    onLoadMore: loadMore,
    isFetchingNextPage,
    isDebouncingFilters: !unresolvedInvitation && isDebouncingFilters,
    placeSearchStatus,
    retryPlaceSearch,
    routeSearchFailed,
    routeResultsConfirmed: routeResultsConfirmed && !isDebouncingFilters,
    radiusQuery: {
      radius: debouncedFilterValues.radius,
      source: scopeAnchor.source,
      ...(scopeAnchor.originName ? { originName: scopeAnchor.originName } : {}),
    },
  }), [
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
    loadMore,
    isFetchingNextPage,
    isDebouncingFilters,
    placeSearchStatus,
    retryPlaceSearch,
    routeSearchFailed,
    routeResultsConfirmed,
    debouncedFilterValues.radius,
    hidePreviousRadius,
    unresolvedInvitation,
    scopeAnchor.source,
    scopeAnchor.originName,
  ]);
}
