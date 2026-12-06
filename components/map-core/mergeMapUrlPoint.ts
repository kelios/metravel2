import { readMapPlaceId, resolveMapPointSourceId } from '@/api/mapPlaces';
import { CoordinateConverter } from '@/utils/coordinateConverter';
import { matchesMapLinkPopupKey } from '@/utils/mapPopupIdentity';
import type { Point } from './types';

/** Keep an explicit URL target visible independently of the fetched place layer. */
export function mergeMapUrlPoint(points: Point[], urlPoint?: Point | null): Point[] {
  if (!urlPoint) return points;
  const target = CoordinateConverter.fromLooseString(urlPoint.coord);
  if (!target || !CoordinateConverter.isValid(target)) return points;

  const isSameLocation = (point: Point) => {
    const coordinate = CoordinateConverter.fromLooseString(point.coord);
    return coordinate && Math.abs(coordinate.lat - target.lat) <= 0.000001 &&
      Math.abs(coordinate.lng - target.lng) <= 0.000001;
  };
  const sourceId = resolveMapPointSourceId(urlPoint);
  const popupKey = urlPoint.urlPopupKey;
  const matchingSource = points.findIndex(point => isSameLocation(point) && (
    popupKey ? matchesMapLinkPopupKey(point, popupKey)
      : sourceId !== null && resolveMapPointSourceId(point) === sourceId
  ));
  if (popupKey && matchingSource < 0) return [...points, urlPoint];
  const existing = matchingSource >= 0 ? matchingSource : points.findIndex(isSameLocation);
  if (existing < 0) return [...points, urlPoint];
  const point = points[existing];
  const linkedCategory = urlPoint.urlCategoryName?.trim();
  const linkedTravel = urlPoint.urlLinkedTravel;
  // The catalog already localized this label for the chosen point. A spatial
  // match alone can still refer to another source at the same coordinate.
  const categoryName = matchingSource >= 0 && linkedCategory ? linkedCategory : point.categoryName;
  if (point.coord === urlPoint.coord && point.address === urlPoint.address &&
      categoryName === point.categoryName && point.urlPopupKey === popupKey &&
      point.urlLinkedTravel === linkedTravel) return points;

  // Retain the published place identity, source pager and article actions while
  // using the exact requested coordinate and physical name, without a second pin.
  const updated = {
    ...point,
    coord: urlPoint.coord,
    address: urlPoint.address,
    ...(popupKey ? { urlPopupKey: popupKey } : {}),
    ...(linkedTravel ? { urlLinkedTravel: linkedTravel } : {}),
    ...(categoryName === point.categoryName ? {} : { categoryName }),
  };
  const result = points.slice();
  result[existing] = updated;
  const placeId = popupKey ? readMapPlaceId(point) : null;
  if (placeId !== null) {
    const firstSource = points.findIndex(item => readMapPlaceId(item) === placeId);
    if (firstSource < existing) {
      // The first record of a physical place owns its popup. Keep all sources
      // grouped together and let the requested source represent the marker.
      result.splice(existing, 1);
      result.splice(firstSource, 0, updated);
    }
  }
  return result;
}
