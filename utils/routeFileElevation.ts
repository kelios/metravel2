import type { ParsedRoutePreview } from '@/types/travelRoutes';
import { buildElevationProfile } from '@/utils/routeFileParser';
import { parseRouteCoordinate } from '@/utils/routeCoordinate';
import { buildOpenMeteoElevationQuery, requestOpenMeteoElevation } from '@/utils/openMeteoElevation';

const MAX_SAMPLES = 60;

// Keep the original geometry: only sampled points receive measured terrain
// heights, so distances and recording gaps still belong to the real track.
export async function addMissingRouteElevation(preview: ParsedRoutePreview): Promise<ParsedRoutePreview> {
  if (preview.elevationProfile.length >= 2 || preview.linePoints.length < 2) return preview;
  const recordedProfile = buildElevationProfile(preview.linePoints);
  if (recordedProfile.length >= 2) return { ...preview, elevationProfile: recordedProfile };

  const count = Math.min(MAX_SAMPLES, preview.linePoints.length);
  const indices = Array.from({ length: count }, (_, i) =>
    Math.round(i * (preview.linePoints.length - 1) / (count - 1)));
  const coords: [number, number][] = [];
  for (const index of indices) {
    const parts = preview.linePoints[index].coord.split(',');
    if (parts.length !== 2) return preview;
    const lat = parseRouteCoordinate(parts[0]), lng = parseRouteCoordinate(parts[1]);
    if (lat === null || lng === null) return preview;
    coords.push([lat, lng]);
  }
  const query = buildOpenMeteoElevationQuery(coords);
  if (!query) return preview;
  const result = await requestOpenMeteoElevation(query);
  if (result.kind !== 'ready') return preview;
  const elevations = result.elevations;
  const linePoints = preview.linePoints.map((point) => ({ ...point }));
  indices.forEach((index, i) => {
    if (!Number.isFinite(linePoints[index].elevation)) linePoints[index].elevation = elevations[i];
  });
  return { ...preview, linePoints, elevationProfile: buildElevationProfile(linePoints) };
}
