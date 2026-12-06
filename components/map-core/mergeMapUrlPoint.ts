import { resolveMapPointSourceId } from '@/api/mapPlaces';
import { CoordinateConverter } from '@/utils/coordinateConverter';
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
  const matchingSource = sourceId == null ? -1 : points.findIndex(point =>
    resolveMapPointSourceId(point) === sourceId && isSameLocation(point),
  );
  const existing = matchingSource >= 0 ? matchingSource : points.findIndex(isSameLocation);
  if (existing < 0) return [...points, urlPoint];
  const point = points[existing];
  const linkedCategory = urlPoint.urlCategoryName?.trim();
  // The catalog already localized this label for the chosen point. A spatial
  // match alone can still refer to another source at the same coordinate.
  const categoryName = matchingSource >= 0 && linkedCategory ? linkedCategory : point.categoryName;
  if (point.coord === urlPoint.coord && point.address === urlPoint.address && categoryName === point.categoryName) return points;

  // Retain the published place identity, source pager and article actions while
  // using the exact requested coordinate and physical name, without a second pin.
  return points.map((item, index) => index === existing
    ? {
        ...item,
        coord: urlPoint.coord,
        address: urlPoint.address,
        ...(categoryName === point.categoryName ? {} : { categoryName }),
      }
    : item);
}
