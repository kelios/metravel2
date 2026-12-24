import AsyncStorage from '@react-native-async-storage/async-storage';
import { OfflineCatalog, assertPublicSnapshotSafe } from '@/services/offline/offlineCatalog';

const mockPackages = new Map<string, unknown>();
const mockRemoveAssets = jest.fn(async () => undefined);
const mockPackageWrite = jest.fn(async (key: string, payload: unknown) => {
  mockPackages.set(key, payload);
  return { bytes: JSON.stringify(payload).length, includesAssetBytes: true };
});

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('@/services/offline/packageStore', () => ({
  __esModule: true,
  default: {
    read: jest.fn(async (key: string) => mockPackages.get(key) ?? null),
    write: (...args: [string, unknown]) => mockPackageWrite(...args),
    remove: jest.fn(async (key: string) => {
      mockPackages.delete(key);
    }),
  },
}));

jest.mock('@/services/offline/offlineAssets', () => ({
  __esModule: true,
  default: { remove: (...args: unknown[]) => mockRemoveAssets(...args) },
}));

const input = (key: string, overrides: Record<string, unknown> = {}) => ({
  key,
  type: 'travel' as const,
  sourceId: key,
  route: `/travels/${key}`,
  title: `Travel ${key}`,
  snapshot: { id: key, description: 'saved' },
  now: 1_000,
  ...overrides,
});

describe('OfflineCatalog', () => {
  beforeEach(() => {
    mockPackages.clear();
    mockRemoveAssets.mockClear();
    mockPackageWrite.mockClear();
    return AsyncStorage.clear();
  });

  it('round-trips a measured ready package and updates last-opened time', async () => {
    const catalog = new OfflineCatalog();
    const manifest = await catalog.save(input('one'));

    expect(manifest).toMatchObject({
      key: 'one',
      status: 'ready',
      pinned: false,
      assetCount: 0,
    });
    expect(manifest.bytes).toBeGreaterThan(0);
    await expect(catalog.read('one')).resolves.toEqual({ id: 'one', description: 'saved' });
  });

  it('keeps the snapshot and assets of a pinned quest during passive cache writes', async () => {
    const catalog = new OfflineCatalog();
    const key = 'quest:lida';
    const now = Date.now();
    const assets = [{ id: 'cover', uri: 'file:///cover', bytes: 42 }];
    const pinned = await catalog.save(input(key, {
      type: 'quest', now, pinned: true, includePhotos: true, assets, snapshot: { version: 1 },
    }));

    await expect(catalog.save(input(key, {
      type: 'quest', now, pinned: false, includePhotos: false,
      preservePinnedReady: true, snapshot: { version: 2 },
    }))).resolves.toEqual(pinned);

    await expect(catalog.read(key, undefined, { markOpened: false })).resolves.toEqual({ version: 1 });
    expect(mockPackageWrite).toHaveBeenCalledTimes(1);
    expect(mockRemoveAssets).not.toHaveBeenCalled();

    await catalog.setPinned(key, false);
    await expect(catalog.get(key)).resolves.toMatchObject({ status: 'ready', pinned: false });
    await expect(catalog.read(key, undefined, { markOpened: false })).resolves.toEqual({ version: 1 });
    await catalog.save(input(key, {
      type: 'quest', now, pinned: false, preservePinnedReady: true, snapshot: { version: 3 },
    }));
    await expect(catalog.read(key, undefined, { markOpened: false })).resolves.toEqual({ version: 3 });
    expect(mockPackageWrite).toHaveBeenCalledTimes(2);
  });

  it('counts bytes stored outside the package payload', async () => {
    const catalog = new OfflineCatalog();
    const manifest = await catalog.save(input('map', { additionalBytes: 4096 }));
    expect(manifest.bytes).toBeGreaterThanOrEqual(4096);
  });

  it('never exposes a user-scoped package to another identity', async () => {
    const catalog = new OfflineCatalog();
    await catalog.save(input('private', { authScope: 'user:42' }));

    await expect(catalog.read('private', 42)).resolves.toEqual({ id: 'private', description: 'saved' });
    await expect(catalog.read('private', 7)).resolves.toBeNull();
    await expect(catalog.list(7)).resolves.toEqual([]);
  });

  it('rejects private credentials in a public snapshot', () => {
    expect(() => assertPublicSnapshotSafe({ nested: { token: 'must-not-persist' } })).toThrow(
      'OFFLINE_PUBLIC_PACKAGE_CONTAINS_PRIVATE_DATA',
    );
  });

  it('evicts only unpinned LRU entries above the recent count', async () => {
    const catalog = new OfflineCatalog();
    await catalog.save(input('pinned', { pinned: true, now: 10 }));
    for (let index = 0; index < 22; index += 1) {
      await catalog.save(input(`recent-${index}`, { now: 100 + index }));
    }

    const items = await catalog.list();
    expect(items.filter((item) => item.pinned).map((item) => item.key)).toEqual(['pinned']);
    expect(items.filter((item) => !item.pinned)).toHaveLength(20);
    expect(items.some((item) => item.key === 'recent-0')).toBe(false);
    expect(items.some((item) => item.key === 'recent-21')).toBe(true);
  });

  it('removes package payload and manifest together', async () => {
    const catalog = new OfflineCatalog();
    await catalog.save(input('remove-me'));
    await catalog.remove('remove-me');

    await expect(catalog.read('remove-me')).resolves.toBeNull();
    await expect(catalog.summary()).resolves.toEqual({
      packageCount: 0,
      pinnedCount: 0,
      recentCount: 0,
      bytes: 0,
    });
  });

  it('restores the previous payload when the final manifest commit fails', async () => {
    const catalog = new OfflineCatalog();
    await catalog.save(input('atomic', { snapshot: { version: 1 } }));
    const setItem = jest.spyOn(AsyncStorage, 'setItem');
    setItem.mockRejectedValueOnce(new Error('manifest write failed'));

    await expect(catalog.save(input('atomic', {
      now: 2_000,
      snapshot: { version: 2 },
    }))).rejects.toThrow('manifest write failed');

    await expect(catalog.read('atomic', undefined, { markOpened: false }))
      .resolves.toEqual({ version: 1 });
    expect(mockPackageWrite).toHaveBeenLastCalledWith(
      'atomic',
      expect.objectContaining({ snapshot: { version: 1 } }),
    );
    setItem.mockClear();
  });
});

describe('confirmed temporary library removal (#4564)', () => {
  beforeEach(async () => { mockPackages.clear(); await AsyncStorage.clear(); });

  it('removes only matching unpinned non-map copies belonging to the initiating scope', async () => {
    const catalog = new OfflineCatalog();
    const now = Date.now();
    const a = await catalog.save(input('a', { now }));
    const b = await catalog.save(input('b', { now, authScope: 'user:42' }));
    const pinned = await catalog.save(input('pinned', { now, pinned: true }));
    const map = await catalog.save(input('map', { now, type: 'map-region' }));
    const foreign = await catalog.save(input('foreign', { now, authScope: 'user:7' }));
    const changed = await catalog.save(input('changed', { now }));
    await catalog.setPinned(changed.key, true);
    const newer = await catalog.save(input('newer', { now }));
    await catalog.save(input('newer', { now: now + 1, snapshot: { changed: true } }));
    await expect(catalog.removeTemporary([a, b, pinned, map, foreign, changed, newer], 42, () => true)).resolves.toBe(2);
    expect(mockPackages.has(a.key)).toBe(false);
    expect(mockPackages.has(b.key)).toBe(false);
    for (const item of [pinned, map, foreign, changed, newer]) expect(mockPackages.has(item.key)).toBe(true);
  });

  it('stops before mutation if the originating owner changes while a payload is read', async () => {
    const catalog = new OfflineCatalog();
    const item = await catalog.save(input('a', { now: Date.now() }));
    let checks = 0;
    await expect(catalog.removeTemporary([item], 42, () => ++checks < 3)).resolves.toBe(0);
    expect(mockPackages.has(item.key)).toBe(true);
    expect(await catalog.list()).toEqual([item]);
  });
});

describe('temporary clearing atomicity (#4564)', () => {
  beforeEach(async () => { mockPackages.clear(); await AsyncStorage.clear(); });

  it('keeps the original ready payload if removing the manifest fails', async () => {
    const catalog = new OfflineCatalog();
    const item = await catalog.save(input('temporary', { now: Date.now() }));
    const setItem = jest.spyOn(AsyncStorage, 'setItem');
    setItem.mockRejectedValueOnce(new Error('manifest failure'));
    try {
      await expect(catalog.removeTemporary([item], null, () => true)).rejects.toThrow('manifest failure');
      expect(await catalog.get(item.key)).toEqual(item);
      expect(await catalog.read(item.key, null, { markOpened: false })).toEqual({ id: item.key, description: 'saved' });
    } finally { setItem.mockClear(); }
  });

  it('fails closed on web even when browser locks exist, because old cached tabs need not cooperate', async () => {
    const { Platform } = require('react-native');
    const originalOS = Platform.OS;
    const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const request = jest.fn();
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request } } });
    Platform.OS = 'web';
    try {
      const catalog = new OfflineCatalog();
      const item = await catalog.save(input('temporary', { now: Date.now() }));
      await expect(catalog.removeTemporary([item], null, () => true)).resolves.toBe(0);
      expect(await catalog.get(item.key)).toEqual(item);
      expect(mockPackages.has(item.key)).toBe(true);
      expect(request).not.toHaveBeenCalled();
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
      await expect(catalog.removeTemporary([item], null, () => true)).resolves.toBe(0);
      expect(mockPackages.has(item.key)).toBe(true);
    } finally {
      Platform.OS = originalOS;
      if (oldNavigator) Object.defineProperty(globalThis, 'navigator', oldNavigator);
      else Reflect.deleteProperty(globalThis, 'navigator');
    }
  });
});


describe('scoped delayed package mutations (#5346)', () => {
  beforeEach(async () => { mockPackages.clear(); await AsyncStorage.clear(); });
  const scope = (item: Awaited<ReturnType<OfflineCatalog['save']>>, owner: string|null, isCurrent = () => true) => ({
    expectedManifestJson: JSON.stringify(item), currentUserId: owner, isCurrent,
  });
  it('does not pin or remove a same-key replacement queued after the original preview', async () => {
    const catalog = new OfflineCatalog();
    const now = Date.now();
    const item = await catalog.save(input('same', { now, authScope:'user:42' }));
    const replaced = catalog.save(input('same', { now: now+1, authScope:'user:7', snapshot:{id:'replacement'} }));
    await catalog.setPinned(item.key, true, scope(item, '42'));
    await catalog.remove(item.key, scope(item, '42'));
    expect(await catalog.get(item.key, '7')).toEqual(await replaced);
    expect(await catalog.read(item.key,'7',{markOpened:false})).toEqual({id:'replacement'});
  });
  it('rejects an unchanged private manifest for another owner and an active operation', async () => {
    const catalog = new OfflineCatalog();
    const item = await catalog.save(input('private-menu',{now:Date.now(),authScope:'user:42'}));
    await catalog.setPinned(item.key, true, scope(item,'7'));
    await catalog.remove(item.key, scope(item,'7'));
    const { offlineOperations } = require('@/services/offline/offlineOperations');
    const active = jest.spyOn(offlineOperations,'get').mockReturnValue({ key:item.key,status:'downloading' });
    try {
      await catalog.setPinned(item.key,true,scope(item,'42'));
      await catalog.remove(item.key,scope(item,'42'));
    } finally { active.mockRestore(); }
    expect(await catalog.get(item.key,'42')).toEqual(item);
  });
  it('checks session again after reading payload before the first destructive side effect', async () => {
    const catalog = new OfflineCatalog();
    const item = await catalog.save(input('session-menu',{now:Date.now()}));
    let checks=0;
    const beforeRemove = jest.fn(async () => true);
    await catalog.remove(item.key,scope(item,null,()=>++checks===1),beforeRemove);
    expect(beforeRemove).not.toHaveBeenCalled();
    expect(mockPackages.has(item.key)).toBe(true);
    expect(await catalog.get(item.key)).toEqual(item);
  });
  it('executes current pin, rejects the stale pre-pin preview, and accepts only a fresh explicit remove', async () => {
    const catalog = new OfflineCatalog();
    const item = await catalog.save(input('current-menu',{now:Date.now()}));
    await catalog.setPinned(item.key,true,scope(item,null));
    const pinned = await catalog.get(item.key);
    expect(pinned?.pinned).toBe(true);
    const beforeRemove = jest.fn(async (canStart:()=>boolean) => canStart());
    await catalog.remove(item.key,scope(item,null),beforeRemove);
    expect(beforeRemove).not.toHaveBeenCalled();
    expect(mockPackages.has(item.key)).toBe(true);
    await catalog.remove(item.key,scope(pinned!,null),beforeRemove);
    expect(beforeRemove).toHaveBeenCalledTimes(1);
    expect(mockPackages.has(item.key)).toBe(false);
    expect(await catalog.get(item.key)).toBeNull();
  });
});


describe('scoped map preflight dispatch boundary (#5346)', () => {
  beforeEach(async () => { mockPackages.clear(); await AsyncStorage.clear(); });
  it('rechecks after an awaited no-write map preflight before deleting the payload', async () => {
    const catalog = new OfflineCatalog();
    const item = await catalog.save(input('map-noop', {now:Date.now(),type:'map-region'}));
    let current = true;
    const preflight = jest.fn(async (canStart:()=>boolean) => {
      const accepted = canStart();
      await Promise.resolve();
      current = false;
      return accepted;
    });
    await catalog.remove(item.key,{expectedManifestJson:JSON.stringify(item),currentUserId:null,isCurrent:()=>current},preflight);
    expect(preflight).toHaveBeenCalledTimes(1);
    expect(mockPackages.has(item.key)).toBe(true);
    expect(await catalog.get(item.key)).toEqual(item);
  });
  it('completes the catalog half only after a real accepted map write, even if its owner retires during the write', async () => {
    const catalog = new OfflineCatalog();
    const item = await catalog.save(input('map-started',{now:Date.now(),type:'map-region'}));
    let current = true;
    const dispatched: string[] = [];
    const preflight = async (_canStart:()=>boolean, begin:()=>boolean) => {
      if (!begin()) return false;
      dispatched.push('fixture-native-write');
      await Promise.resolve();
      current = false;
      return true;
    };
    await catalog.remove(item.key,{expectedManifestJson:JSON.stringify(item),currentUserId:null,isCurrent:()=>current},preflight);
    expect(dispatched).toEqual(['fixture-native-write']);
    expect(mockPackages.has(item.key)).toBe(false);
    expect(await catalog.get(item.key)).toBeNull();
  });
});
