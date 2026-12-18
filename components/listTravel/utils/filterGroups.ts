import type { FilterOptions, FilterState } from './listTravelTypes';
import { buildSortingOptions, withCatalogProximitySortings } from './sortings';
import { translate as i18nT } from '@/i18n'


type FilterOption = {
  id: string;
  name: string;
  count?: number;
};

export type TravelFilterGroup = {
  key: string;
  title: string;
  options: FilterOption[];
  multiSelect?: boolean;
  icon?: string;
  searchable?: boolean;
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
  searchableCountries?: boolean;
  /**
   * #3639: справочник приходит раньше счётчиков. Полный список, из которого
   * потом пропадают пустые строки, сдвигает первую категорию на одну строку.
   * Пока счётчиков нет, такие группы остаются пустыми и сайдбар держит каркас.
   */
  facetCountsPending?: boolean;
  /**
   * Optional label for a country row. Roulette passes a locale-aware name
   * built from `country_code`. The option id stays the country id.
   */
  countryLabel?: (country: NonNullable<FilterOptions['countries']>[number]) => string;
};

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
  searchableCountries = false,
  facetCountsPending = false,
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
        }),
      ),
      multiSelect: true,
      icon: 'globe',
      ...(searchableCountries ? { searchable: true } : {}),
    });
  }

  if (includeSort) {
    groups.push({
      key: 'sort',
      title: i18nT('travel:components.listTravel.utils.filterGroups.sortirovka_0d5f977f'),
      options: buildSortingOptions(
        includeProximitySort ? withCatalogProximitySortings(options?.sortings || []) : options?.sortings || [],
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
