import { minimalLongitudeArc, nearestWorldLongitude, wrapLongitude } from '@/utils/circularLongitude';
import { parseRouteCoordinate } from '@/utils/routeCoordinate';
import { isValidCoordinate } from '@/utils/coordinateValidator';
import type { ImportedPoint } from '@/types/userPoints'

export function normalizeUserPoints(points: ImportedPoint[] = []) {
  return (points ?? [])
    .map((p: any) => {
      const lat = parseRouteCoordinate(p?.latitude)
      const lng = parseRouteCoordinate(p?.longitude)
      if (lat === null || lng === null || !isValidCoordinate(lat, lng)) return null
      return { ...(p as any), latitude: lat, longitude: lng } as ImportedPoint
    })
    .filter((p: any): p is ImportedPoint => p != null)
}

export function buildUserPointsTravelData(points: ImportedPoint[]) {
  return (points ?? []).map((p: any) => ({
    id: Number(p?.id),
    coord: `${Number(p?.latitude)},${Number(p?.longitude)}`,
    address: String(p?.name ?? p?.address ?? ''),
    travelImageThumbUrl: String(p?.photo ?? ''),
    categoryName: String(p?.category ?? ''),
  }))
}

/**
 * Центр карты: геолокация, иначе центр коллекции, иначе `null` — пустая
 * коллекция без геолокации открывает мир, а не зашитую столицу (#3135).
 */
export function getUserPointsCenter(
  center?: { lat: number; lng: number },
  safePoints: ReadonlyArray<{ latitude?: unknown; longitude?: unknown }> = [],
  allowWrap = true,
): { lat: number; lng: number } | null {
  if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng)) {
    return { lat: center.lat, lng: center.lng }
  }

  const coords = safePoints.flatMap(point => {
    const lat = parseRouteCoordinate(point.latitude);
    const lng = parseRouteCoordinate(point.longitude);
    return lat !== null && lng !== null && isValidCoordinate(lat, lng) ? [{ lat, lng }] : [];
  });
  if (coords.length) {
    const { west, east } = minimalLongitudeArc(coords.map(point => point.lng));
    const ref = (west + east) / 2;
    const lat = coords.reduce((sum, point) => sum + point.lat, 0) / coords.length;
    const lng = coords.reduce((sum, point) => sum + (allowWrap ? nearestWorldLongitude(point.lng, ref) : point.lng), 0) / coords.length;
    return { lat, lng: wrapLongitude(lng) };
  }

  return null
}

export type UserPointsBounds = [[number, number], [number, number]]

/**
 * Область, куда смотрит карта при открытии: не «все точки до единой», а та их
 * часть, где точек больше всего (#3131). У владельца 2656 точек в Европе и
 * четыре выброса — Карибы, Индия, Мадагаскар, Египет; `fitBounds` по всем
 * давал zoom 1–3 с одним слипшимся пятном и пустыми полосами вне мира.
 *
 * Берём медианный центр (устойчив к выбросам), сортируем точки по удалению от
 * него и строим рамку по ближайшей доле `share` (по умолчанию 90 %). Две точки
 * и меньше — рамка по всем. Возвращает `[[minLat, minLng], [maxLat, maxLng]]`
 * или `null`, если координат нет.
 */
export function getUserPointsFocusBounds(
  points: Array<{ latitude: number; longitude: number }>,
  share = 0.9,
  allowWrap = true,
): UserPointsBounds | null {
  const coords = (points ?? []).flatMap(point => {
    const lat = parseRouteCoordinate(point.latitude);
    const lng = parseRouteCoordinate(point.longitude);
    return lat !== null && lng !== null && isValidCoordinate(lat, lng) ? [{ lat, lng }] : [];
  });
  if (coords.length === 0) return null

  const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  }
  const centerLat = median(coords.map((c) => c.lat))
  const arc = minimalLongitudeArc(coords.map(c => c.lng));
  const centerLng = median(coords.map(c => allowWrap ? nearestWorldLongitude(c.lng, (arc.west + arc.east) / 2) : c.lng))
  const cosLat = Math.max(0.2, Math.cos((centerLat * Math.PI) / 180))

  const keep =
    coords.length <= 2
      ? coords
      : [...coords]
          .map((c) => {
            const dLat = c.lat - centerLat
            // Долгота укорачивается к полюсам: без поправки точки на одной
            // параллели считались бы дальше, чем они есть на местности.
            const dLng = ((allowWrap ? nearestWorldLongitude(c.lng, centerLng) : c.lng) - centerLng) * cosLat
            return { c, d: dLat * dLat + dLng * dLng }
          })
          .sort((a, b) => a.d - b.d)
          .slice(0, Math.max(1, Math.ceil(coords.length * Math.min(1, Math.max(0, share)))))
          .map((item) => item.c)

  let minLat = Infinity
  let maxLat = -Infinity
  for (const c of keep) {
    if (c.lat < minLat) minLat = c.lat
    if (c.lat > maxLat) maxLat = c.lat
  }
  const focusArc = allowWrap ? minimalLongitudeArc(keep.map(c => c.lng)) : keep.reduce(
    (bounds, point) => ({ west: Math.min(bounds.west, point.lng), east: Math.max(bounds.east, point.lng) }),
    { west: 180, east: -180 },
  );
  return [
    [minLat, focusArc.west],
    [maxLat, focusArc.east],
  ]
}
