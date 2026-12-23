// __tests__/hooks/useOfflineTravelCache.test.ts
// AND-10: background "recent" caching of an opened travel. Reads go through the
// travel offline adapter and the catalog, as in the app (#4442).

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const mockOfflinePackages = new Map<string, unknown>();

jest.mock('@/services/offline/packageStore', () => ({
  __esModule: true,
  default: {
    read: jest.fn(async (key: string) => mockOfflinePackages.get(key) ?? null),
    write: jest.fn(async (key: string, payload: unknown) => {
      mockOfflinePackages.set(key, payload);
      return { bytes: JSON.stringify(payload).length, includesAssetBytes: true };
    }),
    remove: jest.fn(async (key: string) => {
      mockOfflinePackages.delete(key);
    }),
  },
}));

import { cacheTravelOffline } from '@/hooks/useOfflineTravelCache';
import { offlineCatalog } from '@/services/offline/offlineCatalog';
import { readTravelOffline, saveTravelOffline } from '@/services/offline/travelOfflineAdapter';
import type { Travel } from '@/types/types';

const readyTravelIds = async () => (await offlineCatalog.list())
  .filter((item) => item.type === 'travel' && item.status === 'ready')
  .sort((left, right) => left.lastOpenedAt - right.lastOpenedAt)
  .map((item) => item.sourceId);

describe('cacheTravelOffline', () => {
  beforeEach(async () => {
    mockOfflinePackages.clear();
    await AsyncStorage.clear();
    // @ts-ignore -- override Platform.OS for native test scenario
    Platform.OS = 'android';
  });

  afterEach(() => {
    // @ts-ignore -- restore Platform.OS default for test isolation
    Platform.OS = 'web';
  });

  it('caches a travel and retrieves it', async () => {
    const mockTravel = { id: 42, name: 'Test Travel', description: 'A test' };
    await cacheTravelOffline(42, mockTravel);

    expect(await readTravelOffline(42)).toEqual(expect.objectContaining({
      ...mockTravel,
      schemaVersion: 1,
      descriptionHtml: 'A test',
    }));
  });

  it('ignores empty input and leaves uncached travels absent', async () => {
    await cacheTravelOffline(0, { id: 0 });
    await cacheTravelOffline(5, null);

    expect(await readTravelOffline(999)).toBeNull();
    expect(await readyTravelIds()).toEqual([]);
  });

  it('does not downgrade a pinned package during background recent caching', async () => {
    const pinnedTravel = {
      id: 77,
      name: 'Pinned travel',
      description: 'Pinned snapshot',
    } as Travel;
    await saveTravelOffline(pinnedTravel, { pinned: true, includePhotos: false });

    await cacheTravelOffline(77, {
      ...pinnedTravel,
      name: 'Background refresh',
      description: 'Lightweight recent snapshot',
    });

    const cached = await readTravelOffline(77);
    const manifest = await offlineCatalog.get('travel:77');
    expect(cached).toEqual(expect.objectContaining({
      name: 'Pinned travel',
      description: 'Pinned snapshot',
    }));
    expect(manifest).toEqual(expect.objectContaining({
      pinned: true,
      includePhotos: false,
    }));
  });

  it('does not reject an already viewed live travel if passive cache lookup fails', async () => {
    const lookup = jest.spyOn(offlineCatalog, 'get').mockRejectedValueOnce(new Error('synthetic disk failure'));
    try {
      await expect(cacheTravelOffline(91, { id: 91, name: 'Live route' })).resolves.toBeUndefined();
      expect(lookup).toHaveBeenCalledWith('travel:91');
      expect(await readyTravelIds()).toEqual([]);
    } finally {
      lookup.mockRestore();
    }
  });

  it('keeps one catalog entry per travel, most recently opened last', async () => {
    await cacheTravelOffline(1, { id: 1, name: 'First' });
    await cacheTravelOffline(2, { id: 2, name: 'Second' });
    expect(await readyTravelIds()).toEqual(['1', '2']);

    await cacheTravelOffline(1, { id: 1, name: 'First Updated' });
    expect(await readyTravelIds()).toEqual(['2', '1']);
    expect(await readTravelOffline(1)).toEqual(expect.objectContaining({ name: 'First Updated' }));
  });

  it('uses the same catalog contract on mobile web', async () => {
    // @ts-ignore -- override Platform.OS to test web behavior
    Platform.OS = 'web';

    await cacheTravelOffline(1, { id: 1, name: 'Web travel' });

    expect(await readTravelOffline(1)).toEqual(expect.objectContaining({
      id: 1,
      name: 'Web travel',
      schemaVersion: 1,
    }));
    expect(await readyTravelIds()).toEqual(['1']);
  });
});
