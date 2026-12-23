import type { Travel } from '@/types/types';
import { parseRouteCoordinate } from '@/utils/routeCoordinate';
import { NEAR_TRAVELS_LIMIT } from './nearbyMapPoints';

export const MAX_NEAR_TRAVEL_MAP_POINTS = 50;
export const MAX_NEAR_TRAVEL_MAP_SOURCES = 20;

export type DirectTravelMapPoint = {
  id: string; coord: string; address: string;
  travelImageThumbUrl: string; categoryName: string; articleUrl: string;
};
export type TravelMapSource = { travelId: number | null } & (
  { kind: 'embedded'; points: DirectTravelMapPoint[] } |
  { kind: 'missing'; points: [] }
);
export type NearTravelSelection = { travels: Travel[]; mapSources: TravelMapSource[] };
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

function coordinate(raw: unknown): string | null {
  const parts = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  if (parts.length !== 2) return null;
  const lat = parseRouteCoordinate(parts[0]), lng = parseRouteCoordinate(parts[1]);
  return lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${lat},${lng}` : null;
}
const pair = (lat: unknown, lng: unknown): readonly [unknown, unknown] | null =>
  lat != null && lng != null ? [lat, lng] : null;

/** Legacy aliases normalize in the query select boundary, before render models.
 * First present array remains authoritative even if it is empty; malformed or
 * missing geometry must not be manufactured from a lower-priority source. */
export function decodeNearTravelMapSource(item: Travel): TravelMapSource {
  const raw = record(item) ?? {};
  const parsedId = Number(item.id);
  const travelId = Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : null;
  const directCoord = raw.coord ?? pair(raw.lat, raw.lng);
  const candidates = [raw.points, raw.travelAddress, raw.travel_address, raw.travel_points, raw.pointsList].find(Array.isArray)
    ?? (directCoord ? [{ coord: directCoord, title: item.name }] : []);
  const points: DirectTravelMapPoint[] = [];
  for (let j = 0; j < candidates.length; j++) {
    const point = record(candidates[j]);
    if (!point) continue;
    const coord = coordinate(point.coord ?? point.coordinates ?? point.location ?? pair(point.lat, point.lng) ?? pair(point.latitude, point.longitude));
    if (!coord) continue;
    points.push({
      id: `${item.id}-${j}`, coord,
      address: String(point.address || point.title || item.name || ''),
      travelImageThumbUrl: String(point.travelImageThumbUrl || point.travel_image_thumb_url || point.image || raw.travel_image_thumb_url || ''),
      categoryName: String(point.categoryName || point.category_name || raw.countryName || ''),
      articleUrl: String(point.urlTravel || point.articleUrl || point.article_url || ''),
    });
    if (points.length >= MAX_NEAR_TRAVEL_MAP_POINTS) break;
  }
  return points.length ? { travelId, kind: 'embedded', points } : { travelId, kind: 'missing', points: [] };
}

/** Stable React Query select function: cache and other observers keep Travel[]. */
export function selectNearTravelData(data: Travel[]): NearTravelSelection {
  const travels = data.slice(0, NEAR_TRAVELS_LIMIT);
  return { travels, mapSources: travels.slice(0, MAX_NEAR_TRAVEL_MAP_SOURCES).map(decodeNearTravelMapSource) };
}
