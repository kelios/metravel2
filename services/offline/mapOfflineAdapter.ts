import { Platform } from 'react-native';
import type { OfflineMapPoint } from '@/api/mapOffline';
import type { OfflineBBox, OfflineRegion } from '@/utils/mapTileCache';
import { offlineCatalog, type OfflinePackageMutationScope } from './offlineCatalog';

export interface OfflineMapRegionSnapshot {
  region: OfflineRegion;
  points: OfflineMapPoint[];
  plannedTiles: number;
  readyTiles: number;
  failedTiles: number;
  tileBytes: number;
  pointCount: number;
  etag: string | null;
}

const keyForRegion = (regionId: string): string => `map-region:${regionId}`;

export const buildMapRegionId = (
  bbox: OfflineBBox,
  minZ: number,
  maxZ: number,
): string => {
  const coordinates = [bbox.west, bbox.south, bbox.east, bbox.north]
    .map((value) => Number(value).toFixed(5))
    .join(':');
  let hash = 2166136261;
  for (let index = 0; index < coordinates.length; index += 1) {
    hash ^= coordinates.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `region-${minZ}-${maxZ}-${(hash >>> 0).toString(36)}`;
};

export async function saveMapRegionOffline(
  region: OfflineRegion,
  points: OfflineMapPoint[],
  etag: string | null,
) {
  const snapshot: OfflineMapRegionSnapshot = {
    region,
    points,
    plannedTiles: region.tileCount,
    readyTiles: region.tileCount,
    failedTiles: 0,
    tileBytes: region.bytes,
    pointCount: points.length,
    etag,
  };
  return offlineCatalog.save({
    key: keyForRegion(region.id),
    type: 'map-region',
    sourceId: region.id,
    authScope: 'public',
    route: `/map?offlineRegion=${encodeURIComponent(region.id)}`,
    title: region.name,
    pinned: true,
    includePhotos: false,
    snapshot,
    etag,
    additionalBytes: region.bytes,
  });
}

export async function readMapRegionOffline(regionId: string): Promise<OfflineMapRegionSnapshot | null> {
  return offlineCatalog.read<OfflineMapRegionSnapshot>(keyForRegion(regionId));
}

export async function deleteMapRegionOffline(regionId: string, scope?: OfflinePackageMutationScope): Promise<void> {
  if (scope) {
    // The catalog serializes the ready-manifest check with save/pin/remove.
    // Loading the native adapter may yield; check the same intent again here.
    if (Platform.OS !== 'web') {
      return offlineCatalog.remove(keyForRegion(regionId), scope, async (canStart, begin) => {
        const { deleteRegionIfCurrent } = await import('@/utils/mapTileCache');
        return deleteRegionIfCurrent(regionId, canStart, begin);
      });
    }
    return offlineCatalog.remove(keyForRegion(regionId), scope);
  }
  if (Platform.OS !== 'web') {
    const { deleteRegion } = await import('@/utils/mapTileCache');
    await deleteRegion(regionId);
  }
  await offlineCatalog.remove(keyForRegion(regionId));
}
