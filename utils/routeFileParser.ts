import type { ParsedRoutePoint, ParsedRoutePreview, RouteElevationSample } from '@/types/travelRoutes';
import { parseRouteCoordinate } from '@/utils/routeCoordinate';
import { haversineMeters } from '@/utils/geoDistance';
import { parseRouteFileXml } from '@/utils/routeFileXmlDocument';

export type RouteFileFormat = 'gpx' | 'kml';

export interface NamedRouteFilePoint {
  coord: string;
  name: string;
}

export interface ParsedRouteFileGeometry {
  hasIndependentPoints: boolean;
  points: NamedRouteFilePoint[];
  lines: ParsedRoutePoint[][];
  /** Legacy server previews cannot establish geometry for the gx extension. */
  requiresSourcePreview?: true;
}

export type RouteFileMetadataResult =
  | {
      ok: true;
      format: RouteFileFormat;
      hasIndependentPoints: boolean;
      namedPoints: NamedRouteFilePoint[];
    }
  | {
      ok: false;
      reason: 'unsupported' | 'damaged';
    };

type ParsedRouteFileDocumentResult =
  | {
      ok: true;
      format: RouteFileFormat;
      document: Document;
    }
  | {
      ok: false;
      reason: 'unsupported' | 'damaged';
    };

// A "teleport" leg is a jump between two consecutive line points that is far
// larger than the route's own typical step — a recording gap (stitched <trkseg>),
// or, more commonly, <wpt> POIs that the backend preview stitches into the track
// line in document order (waypoints come before <trk>, so the merged line draws
// straight connectors from the sparse POIs into the real track — the Harzer
// Hexenstieg GPX shows a straight "triangle" plus a 52 km connector). Counting
// such legs inflates distance/elevation and paints phantom straight lines.
//
// The threshold is median-aware instead of a fixed cap: a leg is a teleport when
// it exceeds both an absolute floor AND a large multiple of the median leg. This
// self-calibrates — for a dense track (median ~metres) even a few-km jump is a
// teleport, while a genuinely sparse planned route (median ~km) keeps its legs
// because none of them is an outlier relative to the rest.
const MIN_TELEPORT_METERS = 3000;
const TELEPORT_MEDIAN_FACTOR = 12;

const toCoord = (lat: number, lng: number): string | null => {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return `${lat},${lng}`;
};

const normalizeElevation = (value: unknown): number | null => {
  if (value == null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
};

const parseCoordPair = (coord: string): { lat: number; lng: number } | null => {
  const parts = String(coord).split(',');
  if (parts.length !== 2) return null;
  const lat = parseRouteCoordinate(parts[0]);
  const lng = parseRouteCoordinate(parts[1]);
  if (lat === null || lng === null || toCoord(lat, lng) === null) return null;
  return { lat, lng };
};

const distanceMeters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number =>
  haversineMeters(a.lat, a.lng, b.lat, b.lng);

const medianOf = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// Distance (in metres) above which a leg between two consecutive line points is
// treated as a teleport rather than travelled distance. See MIN_TELEPORT_METERS.
const teleportThresholdMeters = (linePoints: ParsedRoutePoint[]): number => {
  const legs: number[] = [];
  let prevCoord = parseCoordPair(linePoints[0]?.coord ?? '');
  for (let i = 1; i < linePoints.length; i += 1) {
    const currentCoord = parseCoordPair(linePoints[i].coord);
    if (currentCoord && prevCoord && !linePoints[i].gapBefore) {
      legs.push(distanceMeters(prevCoord, currentCoord));
    }
    if (currentCoord) prevCoord = currentCoord;
  }
  if (legs.length === 0) return MIN_TELEPORT_METERS;
  return Math.max(MIN_TELEPORT_METERS, TELEPORT_MEDIAN_FACTOR * medianOf(legs));
};

export const calculateRouteDistanceKm = (linePoints: ParsedRoutePoint[]): number => {
  if (!Array.isArray(linePoints) || linePoints.length < 2) return 0;

  const teleportMeters = teleportThresholdMeters(linePoints);
  let totalDistanceM = 0;
  let prevCoord = parseCoordPair(linePoints[0].coord);

  for (let i = 1; i < linePoints.length; i += 1) {
    const currentCoord = parseCoordPair(linePoints[i].coord);
    if (currentCoord && prevCoord && !linePoints[i].gapBefore) {
      const legMeters = distanceMeters(prevCoord, currentCoord);
      if (legMeters <= teleportMeters) {
        totalDistanceM += legMeters;
      }
    }
    prevCoord = currentCoord;
  }

  return totalDistanceM / 1000;
};

// Split a line into contiguous segments, breaking wherever a teleport leg sits.
// Waypoints stitched into a track become one-point fragments (each isolated by a
// teleport on both sides) and can be dropped by callers that keep only real legs.
export const splitRouteLineSegments = (linePoints: ParsedRoutePoint[]): ParsedRoutePoint[][] => {
  if (!Array.isArray(linePoints) || linePoints.length === 0) return [];

  const teleportMeters = teleportThresholdMeters(linePoints);
  const segments: ParsedRoutePoint[][] = [];
  let current: ParsedRoutePoint[] = [];
  let prevCoord: { lat: number; lng: number } | null = null;

  for (let i = 0; i < linePoints.length; i += 1) {
    const point = linePoints[i];
    const currentCoord = parseCoordPair(point.coord);
    if (!currentCoord) continue;
    if (point.gapBefore || (prevCoord && distanceMeters(prevCoord, currentCoord) > teleportMeters)) {
      if (current.length > 0) segments.push(current);
      current = [];
    }
    current.push(point);
    prevCoord = currentCoord;
  }
  if (current.length > 0) segments.push(current);

  return segments;
};

// Общий построитель профиля высот: дистанция накапливается по линии, teleport-леги
// помечаются `gapBefore`, чтобы набор/сброс не считались через разрыв. Используется
// и парсерами GPX/KML, и декодером ORS-полилинии планировщика поездок.
export const buildElevationProfile = (linePoints: ParsedRoutePoint[]): RouteElevationSample[] => {
  if (!Array.isArray(linePoints) || linePoints.length < 2) return [];

  const teleportMeters = teleportThresholdMeters(linePoints);
  let totalDistanceM = 0;
  let prevCoord = parseCoordPair(linePoints[0].coord);
  const profile: RouteElevationSample[] = [];
  let pendingGap = false;

  for (let i = 0; i < linePoints.length; i += 1) {
    const current = linePoints[i];
    const currentCoord = parseCoordPair(current.coord);
    if (current.gapBefore) pendingGap = true;
    else if (currentCoord && prevCoord) {
      const legMeters = distanceMeters(prevCoord, currentCoord);
      if (legMeters <= teleportMeters) {
        totalDistanceM += legMeters;
      } else {
        pendingGap = true;
      }
    }
    prevCoord = currentCoord;

    if (Number.isFinite(current.elevation as number)) {
      profile.push({
        distanceKm: totalDistanceM / 1000,
        elevationM: Number(current.elevation),
        ...(pendingGap ? { gapBefore: true } : {}),
      });
      pendingGap = false;
    }
  }

  if (profile.length < 2) return [];
  return profile;
};

const parseKmlCoordinatesChunk = (raw: string): ParsedRoutePoint[] => {
  return raw
    .trim()
    .split(/\s+/)
    .map((part) => {
      const parts = part.split(',');
      if (parts.length < 2 || parts.length > 3) return null;
      const [lngStr, latStr, eleStr] = parts;
      const lng = parseRouteCoordinate(lngStr);
      const lat = parseRouteCoordinate(latStr);
      if (lng === null || lat === null) return null;
      const coord = toCoord(lat, lng);
      const elevation = normalizeElevation(eleStr);
      if (!coord) return null;
      return Number.isFinite(elevation as number) ? { coord, elevation } : { coord };
    })
    .filter((item): item is ParsedRoutePoint => Boolean(item));
};

const compactConsecutivePoints = (items: ParsedRoutePoint[]): ParsedRoutePoint[] => {
  const out: ParsedRoutePoint[] = [];

  for (const item of items) {
    const key = item.coord.trim();
    if (!key) continue;

    const elevation = normalizeElevation(item.elevation);
    const last = out[out.length - 1];
    if (last && last.coord === key && !item.gapBefore) {
      if (!Number.isFinite(last.elevation as number) && Number.isFinite(elevation as number)) {
        last.elevation = elevation;
      }
      continue;
    }

    out.push({ coord: key, ...(Number.isFinite(elevation as number) ? { elevation } : {}), ...(item.recordedAt ? { recordedAt: item.recordedAt } : {}), ...(item.gapBefore ? { gapBefore: true } : {}) });
  }

  return out;
};

const getElementsByLocalName = (root: Document | Element, tagName: string): Element[] => {
  const direct = Array.from(root.getElementsByTagName(tagName));
  if (direct.length > 0) return direct;

  const all = root.getElementsByTagName('*');
  const out: Element[] = [];
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i] as Element;
    if (String((el as any).localName ?? '').toLowerCase() === tagName.toLowerCase()) {
      out.push(el);
    }
  }
  return out;
};

const normalizedElementName = (element: Element): string =>
  String(element.localName || element.nodeName.split(':').pop() || '').toLowerCase();

const normalizeRouteFileFormat = (ext?: string): RouteFileFormat | null => {
  const normalized = String(ext ?? '').trim().toLowerCase().replace(/^\./, '');
  return normalized === 'gpx' || normalized === 'kml' ? normalized : null;
};

const coordFromGpxElement = (element: Element): string | null => {
  const latText = element.getAttribute('lat');
  const lngText = element.getAttribute('lon');
  if (latText == null || lngText == null || !latText.trim() || !lngText.trim()) {
    return null;
  }
  const lat = parseRouteCoordinate(latText);
  const lng = parseRouteCoordinate(lngText);
  return lat === null || lng === null ? null : toCoord(lat, lng);
};

const mergeNamedRouteFilePoint = (
  points: NamedRouteFilePoint[],
  nextPoint: NamedRouteFilePoint,
): void => {
  const existing = points.find((point) => point.coord === nextPoint.coord);
  if (!existing) {
    points.push(nextPoint);
    return;
  }

  const names = new Set(
    `${existing.name}\n${nextPoint.name}`
      .split('\n')
      .map((name) => name.trim())
      .filter(Boolean),
  );
  existing.name = Array.from(names).join(' · ');
};

const extractGpxNamedPoints = (document: Document): NamedRouteFilePoint[] => {
  const points: NamedRouteFilePoint[] = [];

  for (const waypoint of getElementsByLocalName(document, 'wpt')) {
    const coord = coordFromGpxElement(waypoint);
    const name = String(getElementsByLocalName(waypoint, 'name')[0]?.textContent ?? '').trim();
    if (!coord || !name) continue;
    mergeNamedRouteFilePoint(points, { coord, name });
  }

  return points;
};

const extractKmlNamedPoints = (document: Document): NamedRouteFilePoint[] => {
  const points: NamedRouteFilePoint[] = [];

  for (const placemark of getElementsByLocalName(document, 'Placemark')) {
    const name = String(getElementsByLocalName(placemark, 'name')[0]?.textContent ?? '').trim();
    if (!name) continue;
    for (const pointElement of getElementsByLocalName(placemark, 'Point')) {
      const coordinatesText = String(
        getElementsByLocalName(pointElement, 'coordinates')[0]?.textContent ?? '',
      ).trim();
      const parsedPoint = parseKmlCoordinatesChunk(coordinatesText)[0];
      if (!parsedPoint) continue;
      mergeNamedRouteFilePoint(points, { coord: parsedPoint.coord, name });
    }
  }

  return points;
};

const isGpxWaypoint = (node: Element): boolean => Boolean(coordFromGpxElement(node));

const isKmlPoint = (node: Element): boolean => {
  const coordinatesText = String(getElementsByLocalName(node, 'coordinates')[0]?.textContent ?? '').trim();
  return Boolean(parseKmlCoordinatesChunk(coordinatesText)[0]);
};

const hasGpxIndependentPoints = (document: Document): boolean =>
  getElementsByLocalName(document, 'wpt').some(isGpxWaypoint);

const hasKmlIndependentPoints = (document: Document): boolean =>
  getElementsByLocalName(document, 'Point').some(isKmlPoint);

const parseRouteFileDocument = (text: string, ext?: string): ParsedRouteFileDocumentResult => {
  const format = normalizeRouteFileFormat(ext);
  if (!format) return { ok: false, reason: 'unsupported' };
  if (!String(text).trim() || /<\s*!(?:DOCTYPE|ENTITY)\b/i.test(text)) {
    return { ok: false, reason: 'damaged' };
  }

  const document = parseRouteFileXml(text);
  const root = document?.documentElement;
  if (!document || !root || normalizedElementName(root) !== format) {
    return { ok: false, reason: 'damaged' };
  }

  return { ok: true, format, document };
};

/**
 * Validates the bounded import XML contract and extracts only named metadata.
 * Track/route geometry intentionally remains owned by parseRouteFilePreviews.
 */
export const parseRouteFileMetadata = (text: string, ext?: string): RouteFileMetadataResult => {
  const parsed = parseRouteFileDocument(text, ext);
  if (!parsed.ok) return parsed;

  const { document, format } = parsed;

  return {
    ok: true,
    format,
    hasIndependentPoints: format === 'gpx' ? hasGpxIndependentPoints(document) : hasKmlIndependentPoints(document),
    namedPoints: format === 'gpx' ? extractGpxNamedPoints(document) : extractKmlNamedPoints(document),
  };
};

const parseGpxPointsFromElementNodes = (nodes: Element[]): ParsedRoutePoint[] => {
  const points: ParsedRoutePoint[] = [];

  for (const node of nodes) {
    const coord = coordFromGpxElement(node);
    if (!coord) continue;

    const eleNode = getElementsByLocalName(node, 'ele')[0] ?? null;
    const elevation = normalizeElevation(eleNode?.textContent);
    points.push({ coord, elevation });
  }

  return compactConsecutivePoints(points);
};

const extractGpxLines = (document: Document): ParsedRoutePoint[][] => {
  const trackLines = getElementsByLocalName(document, 'trk')
    .flatMap((trackNode) => {
      const segments = getElementsByLocalName(trackNode, 'trkseg');
      // Keep explicitly separated recordings independent, regardless of spatial gap.
      return (segments.length ? segments : [trackNode])
        .map(segment => parseGpxPointsFromElementNodes(getElementsByLocalName(segment, 'trkpt')));
    })
    .filter((line) => line.length > 0);
  const routeLines = getElementsByLocalName(document, 'rte')
    .map((routeNode) => parseGpxPointsFromElementNodes(getElementsByLocalName(routeNode, 'rtept')))
    .filter((line) => line.length > 0);

  if (!trackLines.length) return routeLines;

  // A route may be a separate planned path, not another representation of the
  // recording. Suppress only identical ordered geometry; matching endpoints or
  // a similar name alone would discard legitimately distinct routes.
  const trackSignatures = new Set(trackLines.map(line => JSON.stringify(line.map(point => point.coord))));
  return [...trackLines, ...routeLines.filter(line =>
    !trackSignatures.has(JSON.stringify(line.map(point => point.coord))))];
};

const GX_KML_NAMESPACE = 'http://www.google.com/kml/ext/2.2';
const KML_NAMESPACE = 'http://www.opengis.net/kml/2.2';

const gxTrackElements = (document: Document): Element[] =>
  Array.from(document.getElementsByTagNameNS(GX_KML_NAMESPACE, 'Track'));

// A gx:Track uses indexed <when> and <gx:coord> lists. A blank coord is
// deliberately legal (missing sample); do not bridge that recording gap or
// reassign a later time to an earlier point. Original uploaded XML is untouched.
const extractGxTrackLines = (track: Element): ParsedRoutePoint[][] => {
  const coordinates = Array.from(track.getElementsByTagNameNS(GX_KML_NAMESPACE, 'coord'));
  const times = Array.from(track.getElementsByTagNameNS(KML_NAMESPACE, 'when'));
  const lines: ParsedRoutePoint[][] = [];
  let segment: ParsedRoutePoint[] = [];
  const flush = () => {
    const compacted = compactConsecutivePoints(segment);
    if (compacted.length >= 2) lines.push(compacted);
    segment = [];
  };
  coordinates.forEach((element, index) => {
    const parts = String(element.textContent ?? '').trim().split(/\s+/);
    const lng = parseRouteCoordinate(parts[0]);
    const lat = parseRouteCoordinate(parts[1]);
    const elevation = parts.length === 3 ? parseRouteCoordinate(parts[2]) : null;
    const coord = lng === null || lat === null ? null : toCoord(lat, lng);
    if (parts.length !== 3 || !coord || elevation === null) {
      flush();
      return;
    }
    const recordedAt = times.length === coordinates.length ? String(times[index].textContent ?? '').trim() : '';
    segment.push({ coord, elevation, ...(recordedAt ? { recordedAt } : {}) });
  });
  flush();
  return lines;
};

const extractKmlLines = (document: Document): ParsedRoutePoint[][] => {
  const lines: ParsedRoutePoint[][] = [];

  for (const lineStringNode of getElementsByLocalName(document, 'LineString')) {
    for (const coordsNode of getElementsByLocalName(lineStringNode, 'coordinates')) {
      const nodeText = String(coordsNode.textContent ?? '').trim();
      if (!nodeText) continue;
      const line = compactConsecutivePoints(parseKmlCoordinatesChunk(nodeText));
      if (line.length > 0) lines.push(line);
    }
  }

  return [...lines, ...gxTrackElements(document).flatMap(extractGxTrackLines)];
};

// Preview the selection without keeping the XML, elevations or names in the queue.
export const summarizeRouteAttachment = (text: string, ext: string) => {
  const parsed = parseRouteFileDocument(text, ext);
  if (!parsed.ok) return null;
  const { document, format } = parsed;
  const waypoints = format === 'gpx'
    ? getElementsByLocalName(document, 'wpt').filter(isGpxWaypoint).length
    : getElementsByLocalName(document, 'Point').filter(isKmlPoint).length;
  const lines = format === 'gpx' ? extractGpxLines(document) : extractKmlLines(document);
  const segments = lines.flatMap(splitRouteLineSegments).filter(line => line.length >= 2);
  if (!waypoints && !segments.length) return null;
  return {
    format,
    points: waypoints + segments.reduce((count, segment) => count + segment.length, 0),
    segments: segments.length,
    distanceKm: segments.reduce((km, segment) => km + calculateRouteDistanceKm(segment), 0),
  };
};

export const parseRouteFileGeometry = (text: string, ext?: string): ParsedRouteFileGeometry => {
  const parsed = parseRouteFileDocument(text, ext);
  if (!parsed.ok) return { hasIndependentPoints: false, points: [], lines: [] };

  const { document, format } = parsed;

  return {
    hasIndependentPoints:
      format === 'gpx'
        ? hasGpxIndependentPoints(document)
        : hasKmlIndependentPoints(document),
    points: format === 'gpx' ? extractGpxNamedPoints(document) : extractKmlNamedPoints(document),
    lines: format === 'gpx' ? extractGpxLines(document) : extractKmlLines(document),
    ...(format === 'kml' && gxTrackElements(document).length ? { requiresSourcePreview: true as const } : {}),
  };
};

export const parseRouteFilePreviews = (text: string, ext?: string): ParsedRoutePreview[] => {
  const { lines: lineGroups } = parseRouteFileGeometry(text, ext);

  return lineGroups
    .map((linePoints) => compactConsecutivePoints(linePoints))
    .filter((linePoints) => linePoints.length > 0)
    .map((linePoints) => ({
      linePoints,
      elevationProfile: buildElevationProfile(linePoints),
    }));
};

export const parseRouteFilePreview = (text: string, ext?: string): ParsedRoutePreview => {
  const previews = parseRouteFilePreviews(text, ext);
  if (previews.length === 0) {
    return {
      linePoints: [],
      elevationProfile: [],
    };
  }

  if (previews.length === 1) {
    return previews[0];
  }

  const linePoints = compactConsecutivePoints(previews.flatMap((preview, index) =>
    preview.linePoints.map((point, pointIndex) => index > 0 && pointIndex === 0
      ? { ...point, gapBefore: true }
      : point)));

  return {
    linePoints,
    elevationProfile: buildElevationProfile(linePoints),
  };
};

export const parseRouteFileToPoints = (text: string, ext?: string): ParsedRoutePoint[] =>
  parseRouteFilePreview(text, ext).linePoints;

// Drop teleport-isolated fragments (typically <wpt> POIs the backend preview
// stitches ahead of the real track) and rebuild the elevation profile from the
// cleaned line so distance/elevation are measured on the track alone. A preview
// with no teleport is returned untouched, so the common single-track case pays
// nothing. Line points carry elevation, so the profile is rebuilt without any
// re-download of the source file.
export const sanitizeRoutePreview = (preview: ParsedRoutePreview): ParsedRoutePreview => {
  const linePoints = Array.isArray(preview?.linePoints) ? preview.linePoints : [];
  if (linePoints.length < 2 || linePoints.some(point => point.gapBefore)) return preview;

  const segments = splitRouteLineSegments(linePoints);
  const totalPoints = segments.reduce((sum, segment) => sum + segment.length, 0);
  // No teleport: a single segment covering every point — leave the preview as-is.
  if (segments.length <= 1 && totalPoints === linePoints.length) return preview;

  const cleaned = segments.filter((segment) => segment.length >= 2).flat();
  // Never degrade a preview to unusable; keep the original if nothing real remains.
  if (cleaned.length < 2) return preview;

  return {
    ...preview,
    linePoints: cleaned,
    elevationProfile: buildElevationProfile(cleaned),
  };
};
