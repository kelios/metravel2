import { buildMapRegionId, saveMapRegionOffline, readMapRegionOffline } from '@/services/offline/mapOfflineAdapter';
import type { OfflineRegion } from '@/utils/mapTileCache';
import type { OfflineMapPoint } from '@/api/mapOffline';
import { offlineCatalog } from '@/services/offline/offlineCatalog';

jest.mock('@/services/offline/offlineCatalog', () => ({
  offlineCatalog: { save: jest.fn(), read: jest.fn() },
}));

const region: OfflineRegion = {
  id: 'sample', name: 'Sample', bbox: { west: 23, south: 52, east: 24, north: 53 },
  minZ: 5, maxZ: 7, tileCount: 3, bytes: 42, savedAt: 123,
};
const points: OfflineMapPoint[] = [{
  id: 1, title: 'Castle', lat: 52, lng: 23, address: 'Address',
  categoryName: 'Castle', thumb: 'photo', urlTravel: '/travel/castle', slug: 'castle',
}];

beforeEach(() => { jest.mocked(offlineCatalog.save).mockClear(); jest.mocked(offlineCatalog.read).mockClear(); });

it('keeps stable rounded region IDs and zoom separation for future approved downloads', () => {
  const id = buildMapRegionId(region.bbox, 5, 7);
  expect(id).toMatch(/^region-5-7-[a-z0-9]+$/);
  expect(buildMapRegionId({ ...region.bbox, west: 23.000001 }, 5, 7)).toBe(id);
  expect(buildMapRegionId(region.bbox, 6, 7)).not.toBe(id);
  expect(buildMapRegionId({ ...region.bbox, west: 23.001 }, 5, 7)).not.toBe(id);
});

it('preserves public preparation snapshot, exact catalog manifest and direct read key', async () => {
  await saveMapRegionOffline(region, points, 'etag');
  const snapshot = {
    region, points, plannedTiles: 3, readyTiles: 3, failedTiles: 0,
    tileBytes: 42, pointCount: 1, etag: 'etag',
  };
  expect(offlineCatalog.save).toHaveBeenCalledWith({
    key: 'map-region:sample', type: 'map-region', sourceId: 'sample', authScope: 'public',
    route: '/map?offlineRegion=sample', title: 'Sample', pinned: true, includePhotos: false,
    snapshot, etag: 'etag', additionalBytes: 42,
  });
  jest.mocked(offlineCatalog.read).mockResolvedValueOnce(snapshot);
  await expect(readMapRegionOffline('sample')).resolves.toEqual(snapshot);
  expect(offlineCatalog.read).toHaveBeenCalledWith('map-region:sample');
});
