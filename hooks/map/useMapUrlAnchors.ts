import { useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';

import type { Point as MapPoint } from '@/components/MapPage/Map/types';
import { normalizePlaceRequestId } from '@/utils/placeRequestCreateIntent';
import { isPlaceRequestsPilotEnabled } from '@/utils/placeRequestsConfig';
import { getMapLinkPopupKey } from '@/utils/mapPopupIdentity';
import { normalizeRelatedTravelId } from '@/utils/relatedTravel';
import { readMapUrlState, type MapUrlState } from './useMapUrlStateSync';

// Разбор anchor-координат и первичных значений фильтров из URL-параметров карты.
// Извлечено из useMapScreenController без изменения поведения.

const parseUrlCoordinate = (value: unknown): number | null => {
  if (typeof value !== 'string') return null;
  const parsed = Number(value.replace(',', '.').trim());
  return Number.isFinite(parsed) ? parsed : null;
};

const getFirstParamText = (value: unknown): string => {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw.trim() : '';
};

export interface MapUrlAnchors {
  initialCategories: string[] | undefined;
  initialRadius: string | undefined;
  /** #3567: текст «Что ищем» из `search` — тот же ключ, что пишет useMapUrlStateSync. */
  initialSearchQuery: string | undefined;
  urlCoordinates: { latitude: number; longitude: number } | null;
  urlSelectedPlace: MapPoint | null;
  /** `focusPlace=1` — the caller (e.g. /places «На карте») wants the map to zoom
   *  onto the deep-linked point and surface it, not just center the area. */
  shouldFocusUrlPlace: boolean;
  placeRequestId: string | null;
}

export function useMapUrlAnchors(): MapUrlAnchors {
  // URL params → initial filter values
  const params = useLocalSearchParams<{
    categories?: string;
    radius?: string;
    search?: string;
    lat?: string;
    lng?: string;
    placeId?: string;
    placeTitle?: string;
    placeAddress?: string;
    placeCategory?: string;
    placeTravelUrl?: string;
    placeSourcePointId?: string;
    placeTravelId?: string;
    placeImageUrl?: string;
    focusPlace?: string;
    place_request_id?: string;
  }>();
  const placeRequestId = isPlaceRequestsPilotEnabled() ? normalizePlaceRequestId(params.place_request_id) : null;

  // Expo passes new params even when its map tab is still mounted.
  const { categories, radius, search } = params;
  const initialUrlState = useMemo<MapUrlState>(
    () => (placeRequestId ? {} : readMapUrlState({ categories, radius, search })),
    [categories, radius, search, placeRequestId],
  );
  const initialCategories = initialUrlState.categories;
  const initialRadius = initialUrlState.radius;
  const initialSearchQuery = initialUrlState.search;

  const urlCoordinates = useMemo(() => {
    if (placeRequestId) return null;
    const lat = parseUrlCoordinate(params.lat);
    const lng = parseUrlCoordinate(params.lng);
    if (lat == null || lng == null) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { latitude: lat, longitude: lng };
  }, [params.lat, params.lng, placeRequestId]);

  const urlSelectedPlace = useMemo<MapPoint | null>(() => {
    if (!urlCoordinates) return null;
    const title = getFirstParamText(params.placeTitle);
    const address = getFirstParamText(params.placeAddress);
    const urlCategoryName = getFirstParamText(params.placeCategory);
    const category = urlCategoryName || getFirstParamText(params.categories);
    const explicitId = getFirstParamText(params.placeId);
    const id = explicitId || `url-${urlCoordinates.latitude},${urlCoordinates.longitude}`;
    const coord = `${urlCoordinates.latitude},${urlCoordinates.longitude}`;
    const urlPopupKey = getMapLinkPopupKey(explicitId);
    const urlTravel = getFirstParamText(params.placeTravelUrl) || undefined;
    const anchorPointId = normalizeRelatedTravelId(explicitId);
    const sourcePointId = normalizeRelatedTravelId(getFirstParamText(params.placeSourcePointId));
    const travelId = normalizeRelatedTravelId(getFirstParamText(params.placeTravelId));
    const travelImageThumbUrl = getFirstParamText(params.placeImageUrl) || undefined;

    if (!title && !address && !category) return null;

    return {
      id,
      coord,
      address: address || title || category || coord,
      categoryName: category || undefined,
      ...(urlCategoryName ? { urlCategoryName } : {}),
      ...(urlPopupKey ? { urlPopupKey } : {}),
      ...(urlPopupKey && urlTravel ? { urlLinkedTravel: { url: urlTravel, id: travelId, imageUrl: travelImageThumbUrl, ...(sourcePointId && anchorPointId ? { sourcePointId, anchorPointId } : {}) } } : {}),
      urlTravel,
      // Id статьи `placeTravelUrl` (#1960): у deep-link точки нет `primarySource`.
      travelId: travelId ?? undefined,
      travelImageThumbUrl,
    };
  }, [
    params.categories,
    params.placeAddress,
    params.placeCategory,
    params.placeId,
    params.placeImageUrl,
    params.placeTitle,
    params.placeSourcePointId,
    params.placeTravelId,
    params.placeTravelUrl,
    urlCoordinates,
  ]);

  const shouldFocusUrlPlace = getFirstParamText(params.focusPlace) === '1';

  return {
    initialCategories,
    initialRadius,
    initialSearchQuery,
    urlCoordinates,
    urlSelectedPlace,
    shouldFocusUrlPlace,
    placeRequestId,
  };
}
