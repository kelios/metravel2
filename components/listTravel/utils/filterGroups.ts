import { catalogRadiusOptions } from '@/utils/catalogCityRadiusLabels'
import type { DepartureOrigin } from '@/utils/departureOrigin'
import { VERIFIED_TRACK_STATES } from '@/utils/catalogVerifiedTrack'
import { verifiedTrackOptions } from '@/utils/catalogVerifiedTrackLabels'
import { DURATION_RANGE_CODES } from '@/utils/catalogDurationRange'
import { durationRangeOptions } from '@/utils/catalogDurationRangeLabels'
import type { FilterOptions, FilterState } from './listTravelTypes';
import { buildSortingOptions, withCatalogProximitySortings, withCatalogContentSort } from './sortings';
import { CONTENT_UPDATED_SORT_ID } from './catalogSort';
import { translate as i18nT } from '@/i18n'
import { contentLocaleFilterOptions } from '@/utils/contentLocaleFilter'
import { SUPPORTED_LOCALES, isSupportedLocale } from '@/i18n/config'


type FilterOption = {
  id: string;
  name: string;
  count?: number;
  countIsCurrent?: boolean;
};

export type TravelFilterGroup = {
  key: string;
  title: string;
  options: FilterOption[];
  multiSelect?: boolean;
  icon?: string;
  searchable?: boolean;
  startsCollapsed?: boolean;
};

export type FacetCounts = Record<string, Map<string, number>>;

type BuildTravelFilterGroupsParams = {
  options?: FilterOptions;
  facetCounts?: FacetCounts;
  selectedFilters?: FilterState | Record<string, unknown>;
  includeSort?: boolean;
  /** #2903: «Ближе ко мне» / «По релевантности» — только публичный каталог. */
  includeProximitySort?: boolean;
  hideCountries?: boolean;
  showContentLocaleFilter?: boolean;
  showDurationRangeFilter?: boolean;
  showVerifiedTrackFilter?: boolean;
  radiusCity?: DepartureOrigin | null;
  searchableCountries?: boolean;
  /**
   * #3639: справочник приходит раньше счётчиков. Полный список, из которого
   * потом пропадают пустые строки, сдвигает первую категорию на одну строку.
   * Пока счётчиков нет, такие группы остаются пустыми и сайдбар держит каркас.
   */
  facetCountsPending?: boolean;
  facetCountsCurrent?: boolean;
  /**
   * Optional label for a country row. Roulette passes a locale-aware name
   * built from `country_code`. The option id stays the country id.
   */
  countryLabel?: (country: NonNullable<FilterOptions['countries']>[number]) => string;
};

export function catalogFacetVisibility({ isPublicCatalog, isSiteSearch, isTravelBy }: {
  isPublicCatalog: boolean
  isSiteSearch: boolean
  isTravelBy: boolean
}) {
  return {
    showContentLocaleFilter: isSiteSearch && isPublicCatalog,
    showDurationRangeFilter: isPublicCatalog && (isSiteSearch || isTravelBy),
    showVerifiedTrackFilter: isSiteSearch && isPublicCatalog,
  }
}

const getSelectedValue = (
  selectedFilters: BuildTravelFilterGroupsParams['selectedFilters'],
  filterKey: string
) => (selectedFilters && typeof selectedFilters === 'object' ? (selectedFilters as Record<string, unknown>)[filterKey] : undefined);

export const buildFacetCounts = (rawFacets: Record<string, unknown> | undefined): FacetCounts => {
  if (!rawFacets || typeof rawFacets !== 'object') {
    return {};
  }

  return Object.entries(rawFacets).reduce<FacetCounts>((acc, [facetKey, items]) => {
    const map = new Map<string, number>();
    if (facetKey === 'has_verified_track') {
      if (!Array.isArray(items) || items.length !== VERIFIED_TRACK_STATES.length) return acc
      for (const item of items) {
        const row = item as { id?:unknown; count?:unknown } | null
        if (!row || !VERIFIED_TRACK_STATES.some(code => code === row.id) || typeof row.id !== 'string' ||
            typeof row.count !== 'number' || !Number.isSafeInteger(row.count) || row.count < 0 || map.has(row.id)) return acc
        map.set(row.id, row.count)
      }
      acc[facetKey] = map
      return acc
    }
    if (facetKey === 'duration_range') {
      if (!Array.isArray(items) || items.length !== DURATION_RANGE_CODES.length) return acc
      for (const item of items) {
        const row = item as { id?:unknown; count?:unknown } | null
        if (!row || !DURATION_RANGE_CODES.some(code => code === row.id) || typeof row.id !== 'string' ||
            typeof row.count !== 'number' || !Number.isSafeInteger(row.count) || row.count < 0 || map.has(row.id)) return acc
        map.set(row.id, row.count)
      }
      acc[facetKey] = map
      return acc
    }
    if (facetKey === 'content_locale') {
      if (!Array.isArray(items) || items.length !== SUPPORTED_LOCALES.length) return acc;
      for (const item of items) {
        const row = item as { id?: unknown; count?: unknown } | null;
        if (!row || !isSupportedLocale(row.id) || typeof row.count !== 'number' || !Number.isSafeInteger(row.count) || row.count < 0 || map.has(row.id)) return acc;
        map.set(row.id, row.count);
      }
      acc[facetKey] = map;
      return acc;
    }
    if (Array.isArray(items)) {
      items.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const value = item as { id?: unknown; count?: unknown };
        map.set(String(value.id), Number(value.count) || 0);
      });
    }
    acc[facetKey] = map;
    return acc;
  }, {});
};

export const getFacetCount = (
  facetCounts: FacetCounts,
  facetKey: string,
  id: string | number
): number | undefined => {
  const facetMap = facetCounts[facetKey];
  if (!facetMap) {
    return undefined;
  }
  const value = facetMap.get(String(id));
  return typeof value === 'number' ? value : undefined;
};

export const isOptionSelected = (
  selectedFilters: BuildTravelFilterGroupsParams['selectedFilters'],
  filterKey: string,
  id: string | number
): boolean => {
  const currentValue = getSelectedValue(selectedFilters, filterKey);
  if (Array.isArray(currentValue)) {
    return currentValue.some((value) => String(value) === String(id));
  }
  return currentValue !== undefined && currentValue !== null && String(currentValue) === String(id);
};

export const shouldIncludeFacetOption = (
  facetCounts: FacetCounts,
  selectedFilters: BuildTravelFilterGroupsParams['selectedFilters'],
  facetKey: string,
  filterKey: string,
  id: string | number
): boolean => {
  const count = getFacetCount(facetCounts, facetKey, id);
  if (count === undefined || count > 0) {
    return true;
  }
  return isOptionSelected(selectedFilters, filterKey, id);
};

const facetBackedOptions = <T,>(
  pending: boolean,
  items: T[] | undefined,
  include: (item: T) => boolean,
  mapItem: (item: T) => FilterOption,
): FilterOption[] => (pending ? [] : (items || []).filter(include).map(mapItem));

export const buildTravelFilterGroups = ({
  options,
  facetCounts = {},
  selectedFilters,
  includeSort = false,
  includeProximitySort = false,
  hideCountries = false,
  showContentLocaleFilter = false,
  showDurationRangeFilter = false,
  showVerifiedTrackFilter = false,
  radiusCity,
  searchableCountries = false,
  facetCountsPending = false,
  facetCountsCurrent,
  countryLabel,
}: BuildTravelFilterGroupsParams): TravelFilterGroup[] => {
  const groups: TravelFilterGroup[] = [];

  if (!hideCountries) {
    groups.push({
      key: 'countries',
      title: i18nT('travel:components.listTravel.utils.filterGroups.strany_a1b4317d'),
      options: facetBackedOptions(
        facetCountsPending,
        options?.countries,
        (country) => {
          const countryKey = country.country_id ?? country.id;
          return countryKey !== undefined && shouldIncludeFacetOption(facetCounts, selectedFilters, 'countries', 'countries', countryKey);
        },
        (country) => ({
          id: String(country.country_id ?? country.id),
          name: countryLabel?.(country) || country.title_ru || (country as { name?: string }).name || '',
          count: getFacetCount(facetCounts, 'countries', (country.country_id ?? country.id) as string | number),
          ...(facetCountsCurrent !== undefined ? { countIsCurrent: facetCountsCurrent } : {}),
        }),
      ),
      multiSelect: true,
      icon: 'globe',
      ...(searchableCountries ? { searchable: true } : {}),
    });
  }

  // Группа есть, только когда ответ принёс все её значения. Пока ответа нет, держим
  // свёрнутый заголовок на месте: вставка трёх групп после ответа сдвигала колонку
  // фильтров `/search` на 156 px (#4304).
  const hasFacet = (counts: Map<string, number> | undefined, size: number) => facetCountsPending || counts?.size === size;
  const localeCounts = facetCounts.content_locale;
  const localeOptions = contentLocaleFilterOptions();
  const localeCountsKnown = localeCounts?.size === SUPPORTED_LOCALES.length
    && localeOptions.every(option => {
      const count = localeCounts.get(option.id);
      return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0;
    });
  const localeCountsVerified = localeCountsKnown && facetCountsCurrent !== false;
  const isSelectedLocale = (id: string) => isOptionSelected(selectedFilters, 'content_locale', id);
  if (showContentLocaleFilter && (facetCountsPending || localeCountsKnown || localeOptions.some(option => isSelectedLocale(option.id)))) {
    const selected = getSelectedValue(selectedFilters, 'content_locale');
    groups.push({
      key: 'content_locale', icon: 'globe', multiSelect: true, startsCollapsed: true,
      title: Array.isArray(selected) && selected.length
        ? i18nT('travel:components.listTravel.utils.filterGroups.contentLanguage')
        : i18nT('travel:components.listTravel.utils.filterGroups.contentLanguageAny'),
      // #5452: New choices require positive evidence for the current subset. Keep an
      // already selected zero/unknown language removable; never invent a
      // Russian fallback or present previous-query counts as current options.
      options: facetBackedOptions(facetCountsPending, localeOptions,
        option => isSelectedLocale(option.id) || (localeCountsVerified && (localeCounts?.get(option.id) ?? 0) > 0),
        option => ({ ...option, count: localeCountsVerified ? localeCounts?.get(option.id) : undefined,
          ...(facetCountsCurrent !== undefined ? { countIsCurrent: localeCountsVerified } : {}) })),
    });
  }
  const rangeCounts = facetCounts.duration_range
  if (showDurationRangeFilter && hasFacet(rangeCounts, DURATION_RANGE_CODES.length)) {
    groups.push({
      key:'duration_range', icon:'calendar', multiSelect:true, startsCollapsed:true,
      title:i18nT('travel:components.listTravel.utils.filterGroups.durationRange'),
      options:facetBackedOptions(facetCountsPending, durationRangeOptions(), () => true, option => ({...option,count:rangeCounts?.get(option.id),
        ...(facetCountsCurrent !== undefined ? {countIsCurrent:facetCountsCurrent} : {})})),
    })
  }
  const trackCounts = facetCounts.has_verified_track
  if (showVerifiedTrackFilter && hasFacet(trackCounts, VERIFIED_TRACK_STATES.length)) {
    groups.push({
      key:'has_verified_track', icon:'map', multiSelect:false, startsCollapsed:true,
      title:i18nT('travel:components.listTravel.utils.filterGroups.verifiedTrack'),
      options:facetBackedOptions(facetCountsPending, verifiedTrackOptions(), () => true, option => ({...option,count:trackCounts?.get(option.id),
        ...(facetCountsCurrent !== undefined ? {countIsCurrent:facetCountsCurrent} : {})})),
    })
  }
  if (radiusCity) {
    groups.push({ key: 'max_distance_km', icon: 'navigation', multiSelect: false,
      title: i18nT('travel:components.listTravel.catalogRadius.title', { city: radiusCity.name }),
      options: catalogRadiusOptions(typeof selectedFilters?.max_distance_km === 'string' ? selectedFilters.max_distance_km : undefined) })
  }
  if (includeSort) {
    groups.push({
      key: 'sort',
      title: i18nT('travel:components.listTravel.utils.filterGroups.sortirovka_0d5f977f'),
      options: buildSortingOptions(
        includeProximitySort ? withCatalogProximitySortings(withCatalogContentSort(options?.sortings || []))
          : (options?.sortings || []).filter(option => option.id !== CONTENT_UPDATED_SORT_ID),
      ),
      multiSelect: false,
      icon: 'sliders',
    });
  }

  const facetGroup = (
    key: string,
    title: string,
    icon: string,
    items: { id: string | number; name: string }[] | undefined,
  ): TravelFilterGroup => ({
    key,
    title,
    options: facetBackedOptions(
      facetCountsPending,
      items,
      (item) => shouldIncludeFacetOption(facetCounts, selectedFilters, key, key, item.id),
      (item) => ({
        id: String(item.id),
        name: item.name,
        count: getFacetCount(facetCounts, key, item.id),
        ...(facetCountsCurrent !== undefined ? { countIsCurrent: facetCountsCurrent } : {}),
      }),
    ),
    multiSelect: true,
    icon,
  });

  groups.push(
    facetGroup('categories', i18nT('travel:components.listTravel.utils.filterGroups.kategorii_26af8102'), 'tag', options?.categories),
    facetGroup('categoryTravelAddress', i18nT('travel:components.listTravel.utils.filterGroups.chto_posmotret_7a5d05a8'), 'map-pin', options?.categoryTravelAddress),
    facetGroup('transports', i18nT('travel:components.listTravel.utils.filterGroups.transport_0e010c84'), 'truck', options?.transports),
    facetGroup('companions', i18nT('travel:components.listTravel.utils.filterGroups.sputniki_a5028edd'), 'users', options?.companions),
    facetGroup('complexity', i18nT('travel:components.listTravel.utils.filterGroups.slozhnost_ff6026b9'), 'activity', options?.complexity),
    facetGroup('month', i18nT('travel:components.listTravel.utils.filterGroups.mesyats_8a9d8ac3'), 'calendar', options?.month),
    facetGroup('over_nights_stay', i18nT('travel:components.listTravel.utils.filterGroups.nochleg_67366da4'), 'moon', options?.over_nights_stay),
  );

  return groups;
};
