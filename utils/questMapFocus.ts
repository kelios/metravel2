import { haversineKm } from '@/utils/geoDistance'

/** Сколько ближайших квестов берёт кадр, если в радиусе от человека их нет. */
const NEAREST_QUESTS_WITHOUT_NEARBY = 5

type CoordPoint = { coord: string }
type FocusUser = { lat: number; lng: number }

/**
 * Кадр карты квестов «вокруг меня»: сам человек и все показанные квесты в радиусе.
 * Если рядом пусто — человек и несколько ближайших, чтобы карта открывалась от него,
 * а не на весь мир. Набор маркеров при этом не меняется: это только кадр.
 */
export function buildQuestMapFocus(
  points: readonly CoordPoint[],
  user: FocusUser,
  radiusKm: number,
): CoordPoint[] {
  const ranked = points
    .map((point) => {
      const [lat, lng] = point.coord.split(',').map(Number)
      return { coord: point.coord, distanceKm: haversineKm(user.lat, user.lng, lat, lng) }
    })
    .filter(({ distanceKm }) => Number.isFinite(distanceKm))
    .sort((a, b) => a.distanceKm - b.distanceKm)
  const nearby = ranked.filter(({ distanceKm }) => distanceKm <= radiusKm)
  const framed = nearby.length > 0 ? nearby : ranked.slice(0, NEAREST_QUESTS_WITHOUT_NEARBY)
  return [{ coord: `${user.lat},${user.lng}` }, ...framed.map(({ coord }) => ({ coord }))]
}
