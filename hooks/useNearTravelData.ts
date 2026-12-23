// hooks/useNearTravelData.ts
// E9: Data fetching + map points logic extracted from NearTravelList.tsx

import { useEffect, useMemo, useRef } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchNearbyTravelMapPoints, fetchTravelsNear } from '@/api/map';
import { NEAR_TRAVELS_LIMIT } from '@/api/map/nearbyMapPoints';
import { MAX_NEAR_TRAVEL_MAP_POINTS, selectNearTravelData, type DirectTravelMapPoint, type NearTravelSelection, type TravelMapSource } from '@/api/map/nearTravelMapSource';
import { queryConfigs } from '@/utils/reactQueryConfig';
import { queryKeys } from '@/api/queryKeys';
import type { Travel } from '@/types/types';

const EMPTY_SELECTION: NearTravelSelection = { travels: [], mapSources: [] };
const EMPTY_MAP_SOURCES: TravelMapSource[] = [];

export function useNearTravelData(
  travelId: number | null,
  onTravelsLoaded?: (travels: Travel[]) => void,
  enabled: boolean = true,
  mapOptions?: {
    enabled: boolean;
    origin: { lat: number; lng: number } | null;
  },
) {
  const onTravelsLoadedRef = useRef(onTravelsLoaded);
  useEffect(() => {
    onTravelsLoadedRef.current = onTravelsLoaded;
  }, [onTravelsLoaded]);

  const {
    data: nearSelection = EMPTY_SELECTION,
    isLoading,
    isSuccess,
    fetchStatus,
    isError,
    isPlaceholderData,
    error,
    refetch: refetchTravelsNear,
  } = useQuery<Travel[], Error, NearTravelSelection>({
    queryKey: queryKeys.travelsNear(travelId as number),
    enabled: enabled && travelId != null,
    queryFn: ({ signal }) =>
      fetchTravelsNear(travelId as number, signal, NEAR_TRAVELS_LIMIT),
    // Backend caps at NEAR_TRAVELS_LIMIT; the slice keeps the UI contract local too.
    select: selectNearTravelData,
    placeholderData: keepPreviousData,
    ...queryConfigs.paginated,
    refetchOnMount: false,
  });

  const travelsNear = nearSelection.travels;

  useEffect(() => {
    if (isPlaceholderData || !travelsNear.length) return;
    onTravelsLoadedRef.current?.(travelsNear);
  }, [isPlaceholderData, travelsNear]);

  // keepPreviousData is useful for the visible list, but map queries must never
  // cache the previous travel's nearby cards under the next travel id/origin.
  const mapSources = isPlaceholderData ? EMPTY_MAP_SOURCES : nearSelection.mapSources;

  const directMapData = useMemo(() => {
    const points: DirectTravelMapPoint[] = [];
    const travelIds = new Set<number>();
    for (const source of mapSources) {
      if (source.kind === 'missing') continue;
      points.push(...source.points.slice(0, MAX_NEAR_TRAVEL_MAP_POINTS - points.length));
      if (source.travelId !== null) travelIds.add(source.travelId);
      if (points.length >= MAX_NEAR_TRAVEL_MAP_POINTS) break;
    }
    return { points, travelIds };
  }, [mapSources]);

  const fallbackTravelIds = useMemo(() => directMapData.points.length >= MAX_NEAR_TRAVEL_MAP_POINTS
    ? [] : [...new Set(mapSources.flatMap(source => source.travelId !== null && !directMapData.travelIds.has(source.travelId) ? [source.travelId] : []))],
    [directMapData, mapSources]);
  // Detach from the active query on close so React Query aborts unused work.
  const mapOrigin = enabled && travelId != null && mapOptions?.enabled
    ? mapOptions.origin
    : null;
  const fallbackMapEnabled = mapOrigin != null && fallbackTravelIds.length > 0;
  const {
    data: fallbackMapPoints = [],
    isLoading: isFallbackMapLoading,
    isError: isFallbackMapError,
    refetch: refetchMapPoints,
  } = useQuery({
    queryKey: queryKeys.travelsNearMap(travelId, mapOrigin, fallbackTravelIds),
    enabled: fallbackMapEnabled,
    queryFn: ({ signal }) => mapOrigin
      ? fetchNearbyTravelMapPoints(mapOrigin, fallbackTravelIds, signal)
      : Promise.resolve([]),
    ...queryConfigs.paginated,
    retry: false,
    refetchOnMount: false,
  });

  const mapPoints = useMemo(
    () => [...directMapData.points, ...fallbackMapPoints].slice(0, MAX_NEAR_TRAVEL_MAP_POINTS),
    [directMapData.points, fallbackMapPoints],
  );

  const displayedTravels = travelsNear;

  return {
    travelsNear, displayedTravels, mapPoints,
    isLoading,
    // Observed by exactly the same Near query as the displayed cards. An idle,
    // disabled initial query, a paused request or placeholder data isn't final.
    settledWithoutNeighbors: fetchStatus === 'idle' && !isPlaceholderData &&
      travelsNear.length === 0 && (isSuccess || isError),
    isMapLoading: Boolean(
      mapOptions?.enabled && mapOptions.origin && isPlaceholderData,
    ) || (fallbackMapEnabled && isFallbackMapLoading),
    isMapError: fallbackMapEnabled && isFallbackMapError,
    isError,
    error,
    refetchTravelsNear,
    refetchMapPoints,
  };
}
