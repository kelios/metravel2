// #215 — шкала «места рядом»: минимум 60 км был слишком крупным. Дали мелкий
// низкий край (10/25) для настоящего «рядом» и до 200 км для широкого охвата
// (400 км покрывало почти всю страну и почти не использовалось). Дефолт — 50 км
// (входит в набор, поэтому сегмент всегда подсвечен).
export const DEFAULT_RADIUS_KM = 50;

/** Half-width of the near-route corridor, in kilometres. */
export const ROUTE_CORRIDOR_KM = 3;
export const ROUTE_CORRIDOR_METERS = [300, 500, 1000, 2000, 3000, 5000] as const;
export type RouteCorridorMeters = (typeof ROUTE_CORRIDOR_METERS)[number];
export const DEFAULT_ROUTE_CORRIDOR_METERS: RouteCorridorMeters = 3000;
export function isRouteCorridorMeters(value: unknown): value is RouteCorridorMeters {
  return typeof value === 'number' && ROUTE_CORRIDOR_METERS.some(option => option === value);
}
export function normalizeRouteCorridorMeters(value: unknown): RouteCorridorMeters {
  return isRouteCorridorMeters(value) ? value : DEFAULT_ROUTE_CORRIDOR_METERS;
}

// Единый Минск-fallback центр карты для случаев «нет реальной геолокации»
// (permission denied / timeout / SSR). ВАЖНО: это один канонический центр —
// раньше разные модули использовали два близких, но разных Минск-центра
// (53.9006/27.559 и 53.8828449/27.7273595), из-за чего «вы здесь» и радиус-круг
// расходились, а fallback мог ошибочно классифицироваться как реальная позиция.
// Все fallback-центры теперь ссылаются сюда.
export const DEFAULT_MAP_CENTER = {
  latitude: 53.9006,
  longitude: 27.559,
} as const

export const MAP_TRAVELS_PER_PAGE = 30;

export const MAP_COMPACT_PANE_MAX_WIDTH = 560;
export const MAP_COMPACT_MIN_FIT_ZOOM = 11;
export const MAP_COLLAPSED_SHEET_OFFSET = 120;
export const MAP_RADIUS_FIT_AIR = 24;
