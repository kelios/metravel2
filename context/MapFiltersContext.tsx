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
const FILTERS_CONTEXT_KEYS = [
  'filters',
  'filterValue',
  'onFilterChange',
  'resetFilters',
  'overlayOptions',
  'enabledOverlays',
  'onOverlayToggle',
  'onResetOverlays',
  'travelsData',
  'filteredTravelsData',
  'resultsTotal',
  'resultsTotalScope',
  'placeSearch',
  'routeSearch',
  'selectDepartureCity',
  'isBusy',
  'isMobile',
  'closeMenu',
  'mode',
  'setMode',
  'transportMode',
  'setTransportMode',
  'startAddress',
  'endAddress',
  'routeDistance',
  'routeDuration',
  'routeElevationGain',
  'routeElevationLoss',
  'routePoints',
  'onRemoveRoutePoint',
  'onClearRoute',
  'swapStartEnd',
  'routeHintDismissed',
  'onRouteHintDismiss',
  'onAddressSelect',
  'onAddressClear',
  'onRouteAddressDraftChange',
  'routingLoading',
  'routingError',
  'onBuildRoute',
  'mapUiApi',
  'userLocation',
  'onPlaceSelect',
  'onOpenList',
] as const satisfies ReadonlyArray<keyof FiltersContextValue>;

type AssertExhaustive<T extends never> = T;
/** Compile-time guard: resolves to `never` only when no interface key is missing above. */
export type FiltersContextKeysAreExhaustive = AssertExhaustive<
  Exclude<keyof FiltersContextValue, (typeof FILTERS_CONTEXT_KEYS)[number]>
>;

export function FiltersProvider({ children, ...contextValue }: FiltersProviderProps) {
  // The dependency list is derived from FILTERS_CONTEXT_KEYS (constant length), so
  // the lint rule cannot verify it statically; exhaustiveness is checked by `tsc`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => contextValue, FILTERS_CONTEXT_KEYS.map((key) => contextValue[key]));

  return (
    <FiltersContext.Provider value={value}>
      {children}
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
