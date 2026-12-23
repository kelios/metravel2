import { useEffect, useMemo } from 'react'
import { useLocalSearchParams, usePathname } from 'expo-router'
import { Platform } from 'react-native'
import {
  buildListTravelInitialFilter,
  normalizeListTravelParam,
} from '../listTravelBaseModel'
import { RELEVANCE_SORT_ID } from '../utils/catalogSort'

export function useListTravelInitialFilter() {
  const params = useLocalSearchParams<{
    user_id?: string;
    max_distance_km?: string | string[];
    max__distance__km?: string | string[];
    from?: string | string[];
    from_lat?: string | string[];
    from_lng?: string | string[];
    from__lat?: string | string[];
    from__lng?: string | string[];
    categories?: string | string[];
    over_nights_stay?: string | string[];
    // NOTE: expo-router sometimes escapes "_" in query keys to "__" on web.
    // We accept both variants to keep deep links stable.
    over__nights__stay?: string | string[];
    categoryTravelAddress?: string | string[];
    category_travel_address?: string | string[];
    category__travel__address?: string | string[];
    companions?: string | string[];
    complexity?: string | string[];
    month?: string | string[];
    countries?: string | string[];
    transports?: string | string[];
    year?: string | string[];
    duration?: string | string[];
    duration_range?: string | string[];
    has_verified_track?: string | string[];
    content_locale?: string | string[];
    content__locale?: string | string[];
    without_car?: string | string[];
    sort?: string | string[];
    search?: string | string[];
    q?: string | string[];
  }>();
  const pathname = usePathname();

  // Extract individual param values for stable useMemo dependencies
  // (params object is a new reference every render from useLocalSearchParams)
  const user_id = params.user_id;
  const pSearch = params.search;
  const pSearchAlias = params.q;
  const pCategories = params.categories;
  const pOverNightsStay = params.over_nights_stay;
  const pOverNightsStayAlt = params.over__nights__stay;
  const pCategoryTravelAddress = params.categoryTravelAddress;
  const pCategoryTravelAddressSnake = params.category_travel_address;
  const pCategoryTravelAddressAlt = params.category__travel__address;
  const pCompanions = params.companions;
  const pComplexity = params.complexity;
  const pMonth = params.month;
  const pCountries = params.countries;
  const pTransports = params.transports;
  const pYear = params.year;
  const pDuration = params.duration;
  const pDurationRange = params.duration_range;
  const pVerifiedTrack = params.has_verified_track;
  const pContentLocale = params.content_locale;
  const pContentLocaleAlt = params.content__locale;
  const pWithoutCar = params.without_car;
  const pSort = params.sort;
  const pRadius = /(^|\/)search\/?$/.test(pathname ?? '') ? params.max_distance_km ?? params.max__distance__km : undefined;
  const pFrom = params.from;
  const pFromLat = params.from_lat ?? params.from__lat;
  const pFromLng = params.from_lng ?? params.from__lng;

  const normalizedSearchParam = useMemo(
    () => normalizeListTravelParam(pSearch !== undefined ? pSearch : pSearchAlias)?.trim() ?? '',
    [pSearch, pSearchAlias]
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || pathname !== '/search' || typeof window === 'undefined') return;

    const url = new URL(window.location.href);
    if (!url.searchParams.has('q')) return;

    if (normalizedSearchParam) {
      url.searchParams.set('search', normalizedSearchParam);
    } else {
      url.searchParams.delete('search');
    }
    url.searchParams.delete('q');

    const nextPath = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, '', nextPath);
  }, [normalizedSearchParam, pathname]);

  const initialFilter = useMemo(() => {
    return buildListTravelInitialFilter({
      categories: pCategories,
      over_nights_stay: pOverNightsStay,
      over__nights__stay: pOverNightsStayAlt,
      categoryTravelAddress: pCategoryTravelAddress,
      category_travel_address: pCategoryTravelAddressSnake,
      category__travel__address: pCategoryTravelAddressAlt,
      companions: pCompanions,
      complexity: pComplexity,
      month: pMonth,
      countries: pCountries,
      transports: pTransports,
      year: pYear,
      duration: pDuration,
      duration_range: pDurationRange,
      has_verified_track: pVerifiedTrack,
      content_locale: pContentLocale,
      content__locale: pContentLocaleAlt,
      without_car: pWithoutCar,
      sort: pSort,
      max_distance_km: pRadius, from: pFrom, from_lat: pFromLat, from_lng: pFromLng,
    });
  }, [
    pCategories,
    pOverNightsStay,
    pOverNightsStayAlt,
    pCategoryTravelAddress,
    pCategoryTravelAddressSnake,
    pCategoryTravelAddressAlt,
    pCompanions,
    pComplexity,
    pMonth,
    pCountries,
    pTransports,
    pYear,
    pDuration,
    pDurationRange,
    pVerifiedTrack,
    pContentLocale,
    pContentLocaleAlt,
    pWithoutCar,
    pSort, pRadius, pFrom, pFromLat, pFromLng,
  ]);

  // Retain explicit URL provenance for the remembered-sort policy, even when
  // the invalid value is normalized to an empty (relevance) filter.
  const urlSortParam = pSort === undefined ? '' : normalizeListTravelParam(pSort)?.trim() || RELEVANCE_SORT_ID;
  return { user_id, normalizedSearchParam, initialFilter, urlSortParam };
}
