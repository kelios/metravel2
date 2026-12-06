import { readMapPlaceId, resolveMapPointSourceId, type MapPlaceRecordLike } from '@/api/mapPlaces'

export function getMapLinkPopupKey(id: string): string | undefined {
  if (!id) return undefined
  const sourceId = resolveMapPointSourceId({ id })
  return sourceId === null ? `place:${id}` : `point:${sourceId}`
}

export function matchesMapLinkPopupKey(
  point: MapPlaceRecordLike & { urlPopupKey?: string },
  popupKey: string,
): boolean {
  if (point.urlPopupKey === popupKey) return true
  const sourceId = resolveMapPointSourceId(point)
  const placeId = readMapPlaceId(point)
  return (sourceId !== null && popupKey === `point:${sourceId}`) ||
    (placeId !== null && popupKey === `place:${placeId}`) ||
    (typeof point.id === 'string' && popupKey === `place:${point.id.trim()}`)
}
