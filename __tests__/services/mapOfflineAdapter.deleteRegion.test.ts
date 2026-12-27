import { Platform } from 'react-native';
import type { OfflinePackageMutationScope } from '@/services/offline/offlineCatalog';
import { deleteMapRegionOffline } from '@/services/offline/mapOfflineAdapter';

const mockRemove = jest.fn(async (..._args: unknown[]) => undefined);
const mockDeleteRegion = jest.fn(async (_id: string) => undefined);
const mockDeleteRegionIfCurrent = jest.fn(async (
  _id: string, _canStart: () => boolean, _begin: () => boolean,
) => true);

jest.mock('@/services/offline/offlineCatalog', () => ({
  offlineCatalog: { remove: (...args: unknown[]) => mockRemove(...args) },
}));
jest.mock('@/utils/mapTileCache', () => ({
  deleteRegion: (id: string) => mockDeleteRegion(id),
  deleteRegionIfCurrent: (id: string, canStart: () => boolean, begin: () => boolean) =>
    mockDeleteRegionIfCurrent(id, canStart, begin),
}));

const scope: OfflinePackageMutationScope = {
  expectedManifestJson: 'exact-manifest',
  currentUserId: '104',
  isCurrent: () => true,
};
const originalPlatform = Platform.OS;

beforeEach(() => {
  mockRemove.mockClear();
  mockDeleteRegion.mockReset().mockResolvedValue(undefined);
  mockDeleteRegionIfCurrent.mockReset().mockResolvedValue(true);
});
afterEach(() => { Platform.OS = originalPlatform; });

it('web scoped and unscoped catalog removal never invokes the native tile adapter', async () => {
  Platform.OS = 'web';
  await deleteMapRegionOffline('sample', scope);
  await deleteMapRegionOffline('sample');
  expect(mockRemove.mock.calls).toEqual([['map-region:sample', scope], ['map-region:sample']]);
  expect(mockDeleteRegion).not.toHaveBeenCalled();
  expect(mockDeleteRegionIfCurrent).not.toHaveBeenCalled();
});

it.each(['ios', 'android'] as const)('scoped %s retains the exact catalog authorization callbacks', async os => {
  Platform.OS = os;
  await deleteMapRegionOffline('sample', scope);
  expect(mockRemove).toHaveBeenCalledTimes(1);
  expect(mockRemove).toHaveBeenCalledWith('map-region:sample', scope, expect.any(Function));
  expect(mockDeleteRegionIfCurrent).not.toHaveBeenCalled();

  const mutation = mockRemove.mock.calls[0][2] as (
    canStart: () => boolean, begin: () => boolean,
  ) => Promise<boolean>;
  const canStart = jest.fn(() => false);
  const begin = jest.fn(() => false);
  mockDeleteRegionIfCurrent.mockResolvedValueOnce(false);
  await expect(mutation(canStart, begin)).resolves.toBe(false);
  expect(mockDeleteRegionIfCurrent).toHaveBeenCalledWith('sample', canStart, begin);
  expect(mockDeleteRegion).not.toHaveBeenCalled();
});

it.each(['ios', 'android'] as const)('unscoped %s deletes tiles before catalog removal and propagates failure', async os => {
  Platform.OS = os;
  await deleteMapRegionOffline('sample');
  expect(mockDeleteRegion).toHaveBeenCalledWith('sample');
  expect(mockRemove).toHaveBeenCalledWith('map-region:sample');
  expect(mockDeleteRegion.mock.invocationCallOrder[0]).toBeLessThan(mockRemove.mock.invocationCallOrder[0]);

  mockRemove.mockClear();
  mockDeleteRegion.mockRejectedValueOnce(new Error('tile deletion failed'));
  await expect(deleteMapRegionOffline('sample')).rejects.toThrow('tile deletion failed');
  expect(mockRemove).not.toHaveBeenCalled();
});
