import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Platform } from 'react-native';
import { useLocaleRevision } from '@/i18n/useLocaleRevision';
import { translate as i18nT } from '@/i18n';

import type { Point as MapPoint } from '@/components/MapPage/Map/types';
import { readMapPlaceId } from '@/api/mapPlaces';
import { normalizePlaceRequestId } from '@/utils/placeRequestCreateIntent';
import { isPlaceRequestsPilotEnabled } from '@/utils/placeRequestsConfig';
import { getMapLinkPopupKey } from '@/utils/mapPopupIdentity';
import { normalizeRelatedTravelId } from '@/utils/relatedTravel';
import { replaceWebUrlQuery } from '@/utils/webUrlQuery';
import { useAuthStore } from '@/stores/authStore';
import { catalogMarkerViewerKey, PENDING_MARKER_VIEWER, useCatalogMarkerViewer } from './useCatalogMarkerViewer';
import { readMapUrlState, type MapUrlState } from './useMapUrlStateSync';
import { parseRouteCoordinate } from '@/utils/routeCoordinate';
import { isCanonicalNumericId } from '@/utils/canonicalNumericId';

// Разбор anchor-координат и первичных значений фильтров из URL-параметров карты.
// Извлечено из useMapScreenController без изменения поведения.

const parseUrlCoordinate = (value: unknown): number | null => {
  if (typeof value !== 'string') return null;
  return parseRouteCoordinate(value.replace(',', '.'));
};

const getFirstParamText = (value: unknown): string => {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw.trim() : '';
};

export interface MapUrlAnchors {
  initialCategories: string[] | undefined;
  initialRadius: string | undefined;
  initialRadiusToken?: string;
  /** #3567: текст «Что ищем» из `search` — тот же ключ, что пишет useMapUrlStateSync. */
  initialSearchQuery: string | undefined;
  urlCoordinates: { latitude: number; longitude: number } | null;
  urlSelectedPlace: MapPoint | null;
  /** `focusPlace=1` — the caller (e.g. /places «На карте») wants the map to zoom
   *  onto the deep-linked point and surface it, not just center the area. */
  shouldFocusUrlPlace: boolean;
  /** Target place link, including the pending canonical marker lookup. */
  hasTargetedPlaceLink: boolean;
  placeRequestId: string | null;
}

export function useMapUrlAnchors(): MapUrlAnchors {
  // URL params → initial filter values
  const routeParams = useLocalSearchParams<{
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
  const locale = useLocaleRevision();
  const viewer = useCatalogMarkerViewer();
  const userId = useAuthStore((state) => state.isAuthenticated ? state.userId : null);
  const hasResolvedViewer = useAuthStore((state) => state.authReady && (!state.isAuthenticated || Boolean(state.userId)));
  const placeRequestId = isPlaceRequestsPilotEnabled() ? normalizePlaceRequestId(routeParams.place_request_id) : null;
  const pointId = getFirstParamText(routeParams.placeId);
  const hasLegacyCoordinates = routeParams.lat !== undefined || routeParams.lng !== undefined;
  const lookupId = !placeRequestId && !hasLegacyCoordinates && isCanonicalNumericId(pointId)
    ? pointId : null;
  const lookup = useMemo(() => lookupId && hasResolvedViewer && viewer !== PENDING_MARKER_VIEWER ? { id: lookupId, viewer, userId } : null,
    [hasResolvedViewer, lookupId, userId, viewer]);
  const [resolved, setResolved] = useState<{ lookup: NonNullable<typeof lookup>; locale: typeof locale; params: Record<string, string>; placeId: MapPoint['placeId'] | null } | null>(null);
  const [failedLookup, setFailedLookup] = useState<{ lookup: NonNullable<typeof lookup>; locale: typeof locale } | null>(null);
  const rewrittenAlias = useRef<{ from: string; to: string } | null>(null);

  useEffect(() => {
    if (!lookup) return;
    const controller = new AbortController();
    const isCurrent = () => {
      if (controller.signal.aborted || catalogMarkerViewerKey() !== lookup.viewer) return false;
      if (Platform.OS !== 'web' || typeof window === 'undefined') return true;
      const url = new URL(window.location.href);
      if (!/\/map\/?$/.test(url.pathname)) return false;
      const current = url.searchParams.get('placeId');
      return current === lookup.id || (rewrittenAlias.current?.from === lookup.id && current === rewrittenAlias.current.to);
    };
    void Promise.resolve(import('@/api/places'))
      .then(({ fetchPublicCatalogMarker }) => fetchPublicCatalogMarker(lookup.id, locale, controller.signal, lookup.userId ? { expectedId: lookup.userId, acceptHandOff: lookup.viewer } : 'guest'))
      .then(async (place) => {
        const { buildCatalogPlaceMapParams } = await import('@/utils/catalogPlaceNavigation');
        if (!isCurrent()) return;
        setFailedLookup(null);
        setResolved({ lookup, locale, params: buildCatalogPlaceMapParams(place), placeId: place.placeId ?? null });
        if (Platform.OS === 'web' && place.id !== lookup.id) {
          rewrittenAlias.current = { from: lookup.id, to: place.id };
          replaceWebUrlQuery({ placeId: place.id });
        }
      })
      .catch(async () => {
        if (!isCurrent()) return;
        setFailedLookup({ lookup, locale });
        const { showToast } = await import('@/utils/toast');
        if (isCurrent()) void showToast({ type: 'error', text1: i18nT('places:catalog.placeLinkUnavailable'), position: 'bottom' });
      });
    return () => controller.abort();
  }, [locale, lookup]);

  const hasCurrentResolution = resolved !== null && resolved.lookup === lookup && resolved.locale === locale;
  // A grouped place ID belongs to the validated marker response, not the numeric
  // URL point ID or any user-supplied query field (#4412).
  const resolvedPlaceId = readMapPlaceId(hasCurrentResolution ? resolved : null);
  const params: typeof routeParams = hasCurrentResolution
    ? { ...routeParams, ...resolved.params, radius: routeParams.radius ?? resolved.params.radius }
    : routeParams;

  // Expo passes new params even when its map tab is still mounted.
  const { categories, radius, search } = params;
  const initialUrlState = useMemo<MapUrlState>(
    () => (placeRequestId ? {} : readMapUrlState({ categories, radius, search })),
    [categories, radius, search, placeRequestId],
  );
  const initialCategories = initialUrlState.categories;
  const initialRadius = initialUrlState.radius;
  const radiusToken = Array.isArray(radius) ? radius[0] : radius;
  const initialRadiusToken = !placeRequestId && typeof radiusToken === 'string' ? radiusToken : undefined;
  const initialSearchQuery = initialUrlState.search;

  const urlCoordinates = useMemo(() => {
    if (placeRequestId) return null;
    const lat = parseUrlCoordinate(params.lat);
    const lng = parseUrlCoordinate(params.lng);
    if (lat == null || lng == null) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { latitude: lat, longitude: lng };
  }, [params.lat, params.lng, placeRequestId]);

  // An explicit but malformed coordinate link must not silently become 0,0.
  // Leave the normal fallback/search center in charge and explain once per link.
  const invalidCoordinateKey = !placeRequestId && hasLegacyCoordinates && !urlCoordinates
    ? JSON.stringify([routeParams.lat, routeParams.lng]) : null;
  const notifiedInvalidCoordinates = useRef<string | null>(null);
  useEffect(() => {
    if (!invalidCoordinateKey) {
      notifiedInvalidCoordinates.current = null;
      return;
    }
    if (notifiedInvalidCoordinates.current === invalidCoordinateKey) return;
    let active = true;
    void Promise.resolve(import('@/utils/toast')).then(({ showToast }) => {
      if (!active) return;
      notifiedInvalidCoordinates.current = invalidCoordinateKey;
      void showToast({ type: 'error', text1: i18nT('map:hooks.map.useMapUrlAnchors.invalidLinkCoordinates'), position: 'bottom' });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [invalidCoordinateKey]);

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
      ...(resolvedPlaceId != null ? { placeId: resolvedPlaceId } : {}),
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
    resolvedPlaceId,
    urlCoordinates,
  ]);

  const shouldFocusUrlPlace = getFirstParamText(params.focusPlace) === '1';
  const failedCurrentLookup = failedLookup?.lookup === lookup && failedLookup?.locale === locale;
  // Suppress first-run teaching while a syntactically valid canonical link
  // resolves, even before its coordinates arrive; malformed/failed links do
  // not permanently consume the ordinary first-visit tour.
  const hasTargetedPlaceLink = Boolean(urlSelectedPlace || (lookupId && !failedCurrentLookup));

  return {
    initialCategories,
    initialRadius,
    initialRadiusToken,
    initialSearchQuery,
    urlCoordinates,
    urlSelectedPlace,
    shouldFocusUrlPlace,
    hasTargetedPlaceLink,
    placeRequestId,
  };
}
