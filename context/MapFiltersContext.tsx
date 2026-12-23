import type { MapRadiusCategoryFacets } from '@/utils/mapRadiusCategoryFacets';
import { createContext, useContext, useMemo, ReactNode } from 'react';
import type { RoutePoint } from '@/types/route';
import type { LatLng } from '@/types/coordinates';
import type { MapCitySelection, MapPlaceSearchFeedback, MapRouteSearchFeedback, MapUiApi } from '@/types/mapUi';
import type { MapPointCountScope } from '@/utils/mapPointCount';

type CategoryOption = string | { id?: string | number; name?: string; value?: string };
type MapOverlayOption = { id: string; title: string };
export type MapRouteAddressSelect = (address: string, coords: LatLng, isStart: boolean) => boolean | void;

/**
 * Filters context value type
 */
export interface FiltersContextValue {
  // Filters
  filters: {
    categories: CategoryOption[];
    staleUrlCategoryIds?: string[];
    categoryTravelAddress: CategoryOption[];
    radius: { id: string; name: string }[];
    address: string;
  };
  filterValue: {
    categories: CategoryOption[];
    categoryTravelAddress: CategoryOption[];
    radius: string;
    address: string;
    searchQuery?: string;
  };
  onFilterChange: (field: string, value: any) => void;
  resetFilters: () => void;
  overlayOptions?: MapOverlayOption[];
  enabledOverlays?: Record<string, boolean>;
  onOverlayToggle?: (id: string, enabled: boolean) => void;
  onResetOverlays?: () => void;

  // Data
  travelsData: { categoryName?: string }[];
  filteredTravelsData?: { categoryName?: string }[];
  // Серверный счётчик результатов (учитывает where.query, BE #695) для бейджа
  // «На карте подходит»; фолбэк — длина filteredTravelsData.
  resultsTotal?: number;
  resultsTotalScope?: MapPointCountScope;
  categoryFacets?: MapRadiusCategoryFacets;
  placeSearch?: MapPlaceSearchFeedback;
  /** Сбой поиска мест вдоль маршрута; панель маршрута показывает ошибку и «Повторить». */
  routeSearch?: MapRouteSearchFeedback;
  /** #3567: выбор «Откуда едем» — центр радиуса, снять текст, перевести вид. */
  selectDepartureCity?: (city: MapCitySelection) => void;
  // #211 — карта/список грузятся или фильтры дебаунсятся (для гейта empty-state).
  isBusy?: boolean;

  // UI
  isMobile: boolean;
  closeMenu: () => void;

  // Mode
  mode: 'radius' | 'route';
  setMode: (m: 'radius' | 'route') => void;

  // Transport
  transportMode: 'car' | 'bike' | 'foot';
  setTransportMode: (m: 'car' | 'bike' | 'foot') => void;

  // Route
  startAddress: string;
  endAddress: string;
  routeDistance: number | null;
  routeDuration: number | null;
  routeElevationGain?: number | null;
  routeElevationLoss?: number | null;
  routePoints: RoutePoint[];
  onRemoveRoutePoint?: (id: string) => void;
  onClearRoute?: () => void;
  swapStartEnd?: () => void;

  // Route hints
  routeHintDismissed: boolean;
  onRouteHintDismiss?: () => void;

  // Address
  onAddressSelect?: MapRouteAddressSelect;
  onAddressClear?: (isStart: boolean) => void;
  onRouteAddressDraftChange?: (active: boolean) => void;

  // Routing state
  routingLoading: boolean;
  routingError?: string | boolean | null;
  onBuildRoute?: () => void;

  // Map API
  mapUiApi?: MapUiApi | null;
  userLocation?: { latitude: number; longitude: number } | null;

  // Actions
  onPlaceSelect?: (place: any) => void;
  onOpenList?: () => void;
}

/**
 * Filters context
 */
export const FiltersContext = createContext<FiltersContextValue | null>(null);

/**
 * Filters context provider props
 */
export interface FiltersProviderProps extends FiltersContextValue {
  children: ReactNode;
}

/**
 * Filters context provider
 *
 * Provides centralized state management for FiltersPanel and its children.
 * Eliminates prop drilling by making all filter-related state available via context.
 *
 * @example
 * ```typescript
 * <FiltersProvider
 *   filters={filters}
 *   filterValue={filterValue}
 *   onFilterChange={handleFilterChange}
 *   // ... other props
 * >
 *   <FiltersPanel />
 * </FiltersProvider>
 * ```
 */
/**
 * Every field of `FiltersContextValue`, in one place. The provider memoises the
 * context value over exactly these fields, and `FiltersContextKeysAreExhaustive`
 * below fails `tsc` when a field is added to the interface but not listed here.
 * The hand-written dependency list this replaces had silently dropped `isBusy`,
 * so the panel showed «Ничего не нашлось» while the map was still loading (ST-2).
 */
const FILTER_STATE_KEYS = [
  'filters', 'filterValue', 'travelsData', 'filteredTravelsData',
  'resultsTotal', 'resultsTotalScope', 'categoryFacets', 'placeSearch', 'isBusy', 'isMobile', 'mode',
] as const satisfies readonly (keyof FiltersContextValue)[];
const ACTION_KEYS = [
  'onFilterChange', 'resetFilters', 'selectDepartureCity', 'closeMenu', 'setMode', 'onOpenList',
] as const satisfies readonly (keyof FiltersContextValue)[];
const OVERLAY_KEYS = [
  'overlayOptions', 'enabledOverlays', 'onOverlayToggle', 'onResetOverlays', 'mapUiApi',
] as const satisfies readonly (keyof FiltersContextValue)[];
const ROUTE_KEYS = [
  'transportMode', 'setTransportMode', 'routeSearch', 'startAddress', 'endAddress',
  'routePoints',
  'onRemoveRoutePoint', 'onClearRoute', 'swapStartEnd', 'routeHintDismissed', 'onRouteHintDismiss',
  'onAddressSelect', 'onAddressClear', 'onRouteAddressDraftChange', 'routingLoading',
  'routingError', 'onBuildRoute',
] as const satisfies readonly (keyof FiltersContextValue)[];
const METRIC_KEYS = ['routeDistance', 'routeDuration', 'routeElevationGain', 'routeElevationLoss'] as const satisfies readonly (keyof FiltersContextValue)[];
const NEARBY_KEYS = ['userLocation', 'onPlaceSelect'] as const satisfies readonly (keyof FiltersContextValue)[];
type FiltersContextKey =
  | (typeof FILTER_STATE_KEYS)[number]
  | (typeof ACTION_KEYS)[number]
  | (typeof OVERLAY_KEYS)[number]
  | (typeof ROUTE_KEYS)[number]
  | (typeof METRIC_KEYS)[number]
  | (typeof NEARBY_KEYS)[number];

type Domain<K extends readonly (keyof FiltersContextValue)[]> = Pick<FiltersContextValue, K[number]>;
const FilterStateContext = createContext<Domain<typeof FILTER_STATE_KEYS> | null>(null);
const FilterActionsContext = createContext<Domain<typeof ACTION_KEYS> | null>(null);
const FilterOverlayContext = createContext<Domain<typeof OVERLAY_KEYS> | null>(null);
const FilterRouteContext = createContext<Domain<typeof ROUTE_KEYS> | null>(null);
const FilterMetricsContext = createContext<Domain<typeof METRIC_KEYS> | null>(null);
const FilterNearbyContext = createContext<Domain<typeof NEARBY_KEYS> | null>(null);

function useDomain<K extends readonly (keyof FiltersContextValue)[]>(
  keys: K, contextValue: FiltersContextValue,
): Domain<K> {
  // Each caller supplies a constant key tuple, checked for exhaustiveness below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => Object.fromEntries(keys.map((key) => [key, contextValue[key]])) as Domain<K>, keys.map((key) => contextValue[key]));
}

function requireDomain<T>(context: T | null): T {
  if (!context) throw new Error('useFiltersContext must be used within FiltersProvider');
  return context;
}

export const useFilterState = () => requireDomain(useContext(FilterStateContext));
export const useFilterActions = () => requireDomain(useContext(FilterActionsContext));
export const useFilterOverlays = () => requireDomain(useContext(FilterOverlayContext));
export const useFilterRoute = () => requireDomain(useContext(FilterRouteContext));
export const useFilterMetrics = () => requireDomain(useContext(FilterMetricsContext));
export const useFilterNearby = () => requireDomain(useContext(FilterNearbyContext));

type AssertExhaustive<T extends never> = T;
/** Compile-time guard: resolves to `never` only when no interface key is missing above. */
export type FiltersContextKeysAreExhaustive = AssertExhaustive<
  Exclude<keyof FiltersContextValue, FiltersContextKey>
>;

export function FiltersProvider({ children, ...contextValue }: FiltersProviderProps) {
  const filters = useDomain(FILTER_STATE_KEYS, contextValue);
  const actions = useDomain(ACTION_KEYS, contextValue);
  const overlays = useDomain(OVERLAY_KEYS, contextValue);
  const route = useDomain(ROUTE_KEYS, contextValue);
  const metrics = useDomain(METRIC_KEYS, contextValue);
  const nearby = useDomain(NEARBY_KEYS, contextValue);
  // Preserve the aggregate compatibility API for callers that explicitly need it.
  const value = useMemo(() => ({ ...filters, ...actions, ...overlays, ...route, ...metrics, ...nearby }),
    [filters, actions, overlays, route, metrics, nearby]);

  return (
    <FiltersContext.Provider value={value}>
      <FilterStateContext.Provider value={filters}>
        <FilterActionsContext.Provider value={actions}>
          <FilterOverlayContext.Provider value={overlays}>
            <FilterRouteContext.Provider value={route}>
              <FilterMetricsContext.Provider value={metrics}>
              <FilterNearbyContext.Provider value={nearby}>
                {children}
              </FilterNearbyContext.Provider>
              </FilterMetricsContext.Provider>
            </FilterRouteContext.Provider>
          </FilterOverlayContext.Provider>
        </FilterActionsContext.Provider>
      </FilterStateContext.Provider>
    </FiltersContext.Provider>
  );
}

/**
 * Hook to access filters context
 *
 * @throws Error if used outside FiltersProvider
 *
 * @example
 * ```typescript
 * function FilterComponent() {
 *   const { filters, filterValue, onFilterChange } = useFiltersContext();
 *   return <Select options={filters.categories} />;
 * }
 * ```
 */
export function useFiltersContext(): FiltersContextValue {
  const context = useContext(FiltersContext);

  if (!context) {
    throw new Error('useFiltersContext must be used within FiltersProvider');
  }

  return context;
}

/**
 * Optional hook - returns context if available, otherwise null
 *
 * Useful for components that can work both inside and outside FiltersProvider
 *
 * @example
 * ```typescript
 * function OptionalFilterComponent() {
 *   const context = useOptionalFiltersContext();
 *   if (!context) return null;
 *   return <FilterView filters={context.filters} />;
 * }
 * ```
 */
export function useOptionalFiltersContext(): FiltersContextValue | null {
  return useContext(FiltersContext);
}
