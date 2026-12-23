import type { RouteWaypoint } from '@/utils/routeExport/types'
import { buildNavigatorUrl, type NavigatorProvider } from '@/utils/routeExport/navigator'
import type { FilterDictionaries } from '@/types/types'
import { normalizeQuickFilters } from '@/components/listTravel/utils/quickFilters'
import { getExportableTravelPointWaypoints } from '@/utils/travelPointsExport'

/**
 * #2902 — «Открыть в навигаторе» на странице маршрута. Порядок меню — макет
 * docs/features/ux-audit-2026-11-mocks.md §3. URL строит общий
 * `utils/routeExport/navigator` (тот же модуль, что у экспорта поездки), здесь —
 * только выбор провайдеров и порог видимости для статьи.
 */
export type TravelNavigatorProvider = Extract<NavigatorProvider, 'google' | 'yandex' | 'apple' | 'osmand'>

export const TRAVEL_NAVIGATOR_PROVIDERS: readonly TravelNavigatorProvider[] = [
  'google',
  'yandex',
  'apple',
  'osmand',
]

/** Кнопки маршрута показываются от двух точек с валидными координатами. */
export const TRAVEL_ROUTE_MIN_POINTS = 2

/** Точки статьи в порядке автора; парсер координат — общий с экспортом GPX/KML блока «Точки». */
export const getTravelRouteWaypoints = (travelAddress: unknown): RouteWaypoint[] =>
  getExportableTravelPointWaypoints(travelAddress)

export const hasTravelRouteForNavigation = (waypoints: readonly RouteWaypoint[]): boolean =>
  waypoints.length >= TRAVEL_ROUTE_MIN_POINTS

/** #3592 — the catalog's walking preset describes the route; transport can be access to it. */
export type GoogleTravelRouteMode = 'driving' | 'walking'

// Canonical Russian catalog names. Cycling cards do not yet have a quick-filter preset.
const CYCLING_CATEGORY_NAMES = new Set(['велопоход', 'веломаршрут'])

export const getTravelGoogleRouteMode = (
  travelCategoryIds: readonly number[] | undefined,
  filters: Pick<FilterDictionaries, 'categories' | 'quick_filters'> | null,
): GoogleTravelRouteMode => {
  if (!filters || !travelCategoryIds?.length) return 'driving'
  const selected = new Set(travelCategoryIds.filter(id => Number.isSafeInteger(id) && id > 0))
  const walking = normalizeQuickFilters(filters.quick_filters).find(preset => preset.id === 'walking')
  if (walking?.where.kind !== 'ids' || walking.where.key !== 'categories' ||
      !walking.where.ids.some(id => selected.has(id))) return 'driving'
  // On a mixed cycling / hiking article nothing says which mode the point list represents.
  // Read these classifications from a canonical-language dictionary, never from article prose.
  const mixed = filters.categories.some(({ id, name }) =>
    selected.has(id) && CYCLING_CATEGORY_NAMES.has(name.trim().toLowerCase()))
  return mixed ? 'driving' : 'walking'
}

export const buildTravelNavigatorUrl = (
  provider: TravelNavigatorProvider,
  waypoints: readonly RouteWaypoint[],
  routeMode: GoogleTravelRouteMode = 'driving',
): string | null => {
  if (!hasTravelRouteForNavigation(waypoints)) return null
  // The article's confirmed walking mode applies to every provider. Unknown/mixed
  // classifications retain the established driving default; no inferred cycling.
  return buildNavigatorUrl(provider, { waypoints: [...waypoints] }, { mode: routeMode })
}
