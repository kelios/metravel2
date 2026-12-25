import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OfflineCatalog, assertPublicSnapshotSafe } from '@/services/offline/offlineCatalog';

const mockPackages = new Map<string, unknown>();
const mockNativeFiles = new Map<string, 'file' | 'directory'>();
const mockGetNativeInfo = jest.fn(async (uri: string) => {
  const kind = mockNativeFiles.get(uri);
  return kind ? { exists: true, isDirectory: kind === 'directory' } : { exists: false };
});
const mockDeleteNative = jest.fn(async (uri: string, _options: { idempotent: boolean }) => { mockNativeFiles.delete(uri); });
const mockSweep = jest.fn(async () => 0);
const mockFinishNativeSweep = jest.fn();
const mockPackageRemove = jest.fn(async (key: string) => { mockPackages.delete(key); });
const mockReadForRemoval = jest.fn(async (key: string) => ({ payload: mockPackages.get(key) ?? null, revision: mockPackages.has(key) ? 'captured-'+key : null }));
const mockRemoveIfRevision = jest.fn(async (key: string, _revision: string, _payload: unknown) => { mockPackages.delete(key); return true; });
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
    remove: (...args: [string]) => mockPackageRemove(...args),
    readForRemoval: (key: string) => mockReadForRemoval(key),
    removeIfRevision: (key: string, revision: string, payload: unknown) => mockRemoveIfRevision(key, revision, payload),
  },
}));

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///test/',
  getInfoAsync: (uri: string) => mockGetNativeInfo(uri),
  deleteAsync: (uri: string, options: { idempotent: boolean }) => mockDeleteNative(uri, options),
}));
jest.mock('@/services/offline/offlineOrphanCleanup', () => ({ runOfflineOrphanCleanup: (...args: unknown[]) => mockSweep(...args) }));
jest.mock('@/services/offline/offlineAssets', () => ({
  __esModule: true,
  default: { remove: (...args: unknown[]) => mockRemoveAssets(...args) },
  finishNativeOfflineStartupSweep: () => mockFinishNativeSweep(),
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


// Fault boundaries for #4765/#4767. These are isolated synthetic packages, not
// real user downloads. The native journal intentionally contains no URL IDs.
const MANIFEST = 'offline-catalog:manifest:v1';
const JOURNAL = 'offline-catalog:removal-intents:v1';
const originalGet = (AsyncStorage.getItem as jest.Mock).getMockImplementation()!;
const originalSet = (AsyncStorage.setItem as jest.Mock).getMockImplementation()!;
const storedManifest = async () => JSON.parse((await AsyncStorage.getItem(MANIFEST)) ?? '[]');
const storedJournal = async () => JSON.parse((await AsyncStorage.getItem(JOURNAL)) ?? '[]');
const assetFor = (key: string) => ({ id: 'https://example.test/photo.jpg?temporary=synthetic', uri: `file:///test/offline-content/v1/assets/${encodeURIComponent(key)}/1760000000000-gen/1.jpg`, bytes: 42 });
const faultRead = (key: string, occurrence = 1) => {
  let hits = 0;
  (AsyncStorage.getItem as jest.Mock).mockImplementation((name: string, ...args: unknown[]) => {
    if (name === key && ++hits === occurrence) return Promise.reject(new Error('synthetic read failure'));
    return originalGet(name, ...args);
  });
};
const faultWrite = (key: string, occurrence = 1, applied = false) => {
  let hits = 0;
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (name: string, value: string, ...args: unknown[]) => {
    if (name === key && ++hits === occurrence) {
      if (applied) await originalSet(name, value, ...args);
      throw new Error('synthetic write failure');
    }
    return originalSet(name, value, ...args);
  });
};
const recoverStorage = () => {
  (AsyncStorage.getItem as jest.Mock).mockImplementation(originalGet);
  (AsyncStorage.setItem as jest.Mock).mockImplementation(originalSet);
};

describe('strict offline manifest and durable removal journal', () => {
  let oldOS: typeof Platform.OS;
  let catalog: OfflineCatalog;
  const now=Date.now();
  const key='travel:a';
  beforeEach(async () => {
    oldOS=Platform.OS;
    // @ts-ignore synthetic native fixture
    Platform.OS='ios';
    recoverStorage(); await AsyncStorage.clear(); mockPackages.clear(); mockPackageWrite.mockClear();
    mockPackageRemove.mockReset().mockImplementation(async key=>{mockPackages.delete(key);});
    mockRemoveAssets.mockReset().mockResolvedValue(undefined); mockSweep.mockClear(); mockFinishNativeSweep.mockClear();
    mockNativeFiles.clear();
    mockGetNativeInfo.mockReset().mockImplementation(async uri => {
      const kind = mockNativeFiles.get(uri);
      return kind ? { exists: true, isDirectory: kind === 'directory' } : { exists: false };
    });
    mockDeleteNative.mockReset().mockImplementation(async uri => { mockNativeFiles.delete(uri); });
    mockReadForRemoval.mockClear(); mockRemoveIfRevision.mockReset().mockImplementation(async key=>{mockPackages.delete(key); return true;});
    catalog=new OfflineCatalog();
  });
  afterEach(()=>{recoverStorage(); Platform.OS=oldOS;});
  const seed = async () => {
    mockNativeFiles.set(assetFor(key).uri,'file');
    await catalog.save(input(key,{now, pinned:true, assets:[assetFor(key)], snapshot:{version:1}}));
    await catalog.save(input('travel:b',{now,pinned:true}));
    mockPackageRemove.mockClear(); mockRemoveAssets.mockClear();
  };
  it('protocol fence distinguishes exact public quest presence from private/missing or unreadable inventory', async () => {
    await catalog.save(input('quest:public', {type:'quest',sourceId:'public',now,pinned:true}));
    await catalog.save(input('quest:private', {type:'quest',sourceId:'private',authScope:'user:42',now,pinned:true}));
    expect(await catalog.hasPublicQuestPackageForValidation('public')).toBe(true);
    expect(await catalog.hasPublicQuestPackageForValidation('private')).toBe(false);
    expect(await catalog.hasPublicQuestPackageForValidation('missing')).toBe(false);
    const rows = await storedManifest();
    faultRead(MANIFEST);
    await expect(catalog.hasPublicQuestPackageForValidation('missing')).rejects.toThrow('synthetic read failure');
    recoverStorage();
    await AsyncStorage.setItem(MANIFEST, JSON.stringify([...rows, rows[0]]));
    await expect(catalog.hasPublicQuestPackageForValidation('public')).rejects.toThrow('OFFLINE_CATALOG_VALIDATION_UNAVAILABLE');
    expect(mockPackages.has('quest:public')).toBe(true);
  });
  it('initial manifest read failure cannot overwrite earlier downloads; successful retry preserves both', async()=>{
    await seed(); const before=await storedManifest();
    faultRead(MANIFEST);
    await expect(catalog.save(input('travel:c',{now}))).rejects.toThrow('synthetic read failure');
    recoverStorage(); expect(await storedManifest()).toEqual(before);
    expect(mockPackages.has(key)).toBe(true); expect(mockPackages.has('travel:b')).toBe(true); expect(mockPackages.has('travel:c')).toBe(false);
    await catalog.save(input('travel:c',{now}));
    expect((await catalog.list()).map(row=>row.key).sort()).toEqual(['travel:a','travel:b','travel:c']);
  });
  it('final manifest read failure after payload write restores exact previous ready copy and preserves unrelated rows',async()=>{
    await seed(); const before=await storedManifest();
    faultRead(MANIFEST,2);
    await expect(catalog.save(input(key,{now:now+1,snapshot:{version:2},pinned:true}))).rejects.toThrow('synthetic read failure');
    recoverStorage(); expect((await catalog.read(key,undefined,{markOpened:false}))).toEqual({version:1});
    expect((await storedManifest()).map((row:any)=>row.key).sort()).toEqual(before.map((row:any)=>row.key).sort());
    expect(mockPackages.has('travel:b')).toBe(true); expect(mockRemoveAssets).not.toHaveBeenCalled();
  });
  it.each(['invalid','duplicate','parse'])('rejects %s manifest as mutation or startup orphan evidence',async kind=>{
    await seed(); const rows=await storedManifest();
    const raw=kind==='invalid' ? JSON.stringify([...rows,{schemaVersion:1,key:'bad'}]) : kind==='duplicate' ? JSON.stringify([...rows,rows[0]]) : '{invalid';
    await AsyncStorage.setItem(MANIFEST,raw);
    await expect(catalog.save(input('travel:c',{now}))).rejects.toThrow('OFFLINE_MANIFEST_INVALID');
    await expect(catalog.setPinned(key,false)).rejects.toThrow('OFFLINE_MANIFEST_INVALID');
    await expect(catalog.markOpened(key)).rejects.toThrow('OFFLINE_MANIFEST_INVALID');
    await expect(catalog.remove(key)).rejects.toThrow('OFFLINE_MANIFEST_INVALID');
    await catalog.runStartupMaintenance();
    expect(await AsyncStorage.getItem(MANIFEST)).toBe(raw); expect(mockPackages.has(key)).toBe(true); expect(mockPackages.has('travel:b')).toBe(true);
    expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockRemoveAssets).not.toHaveBeenCalled(); expect(mockDeleteNative).not.toHaveBeenCalled(); expect(mockSweep).not.toHaveBeenCalled();
  });
  it('startup temporary manifest read failure never invokes orphan sweep',async()=>{
    await seed(); faultRead(MANIFEST); await catalog.runStartupMaintenance(); recoverStorage();
    expect(mockSweep).not.toHaveBeenCalled(); expect(mockPackages.has(key)).toBe(true);
    expect(mockFinishNativeSweep).toHaveBeenCalledTimes(1);
    await catalog.runStartupMaintenance();
    expect(mockFinishNativeSweep).toHaveBeenCalledTimes(1);
  });
  it('web startup maintenance never runs native inventory or retires native generation tracking',async()=>{
    Platform.OS='web';
    await catalog.runStartupMaintenance();
    expect(mockSweep).not.toHaveBeenCalled();
    expect(mockFinishNativeSweep).not.toHaveBeenCalled();
  });
  it('journal write failure leaves ready manifest and payload untouched',async()=>{
    await seed(); const before=await storedManifest(); faultWrite(JOURNAL);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    expect(await storedManifest()).toEqual(before); expect(mockPackages.has(key)).toBe(true); expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockRemoveAssets).not.toHaveBeenCalled();
  });
  it('ambiguous intent write never deletes data while a visible row still exists',async()=>{
    await seed(); faultWrite(JOURNAL,1,true);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    expect(await storedJournal()).toHaveLength(1); expect(mockPackageRemove).not.toHaveBeenCalled();
    await new OfflineCatalog().runStartupMaintenance();
    expect(await storedJournal()).toEqual([]); expect(mockPackages.has(key)).toBe(true); expect(mockPackageRemove).not.toHaveBeenCalled();
  });
  it('failed manifest removal after durable intent preserves ready bytes; recovery drops only stale intent',async()=>{
    await seed(); const before=await storedManifest(); faultWrite(MANIFEST);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    expect(await storedManifest()).toEqual(before); expect(await storedJournal()).toHaveLength(1); expect(mockPackageRemove).not.toHaveBeenCalled();
    await new OfflineCatalog().runStartupMaintenance();
    expect(await storedJournal()).toEqual([]); expect(mockPackages.has(key)).toBe(true); expect(mockPackages.has('travel:b')).toBe(true);
  });
  it('ambiguously committed manifest deletion never immediately deletes, strict absence recovery removes exact package and owned assets',async()=>{
    await seed(); faultWrite(MANIFEST,1,true);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    expect((await storedManifest()).map((row:any)=>row.key)).toEqual(['travel:b']); expect(mockPackageRemove).not.toHaveBeenCalled();
    const intents=await storedJournal(); expect(intents).toHaveLength(1);
    expect(intents[0].assets).toEqual([{id:'',uri:assetFor(key).uri,bytes:42}]); expect(JSON.stringify(intents)).not.toContain('temporary=synthetic');
    await new OfflineCatalog().runStartupMaintenance();
    expect(mockPackageRemove).toHaveBeenCalledWith(key); expect(mockDeleteNative).toHaveBeenCalledWith(intents[0].assets[0].uri,{idempotent:true});
    expect(await storedJournal()).toEqual([]); expect(mockPackages.has(key)).toBe(false); expect(mockPackages.has('travel:b')).toBe(true);
  });
  it.each([false,true])('payload delete failure (partially applied=%s) never restores a false ready row, retry resumes',async applied=>{
    await seed(); mockPackageRemove.mockImplementationOnce(async k=>{if(applied)mockPackages.delete(k);throw new Error('payload delete failure');});
    await expect(catalog.remove(key)).rejects.toThrow('payload delete failure');
    expect(await catalog.get(key)).toBeNull(); expect(await storedJournal()).toHaveLength(1);
    await new OfflineCatalog().remove(key);
    expect(await storedJournal()).toEqual([]); expect(mockPackages.has(key)).toBe(false); expect(mockPackages.has('travel:b')).toBe(true);
  });
  it('asset cleanup failure retains intent, new same-key save first resolves old generation only',async()=>{
    await seed(); mockDeleteNative.mockRejectedValueOnce(new Error('asset failure'));
    await expect(catalog.remove(key)).rejects.toThrow('asset failure');
    expect(await storedJournal()).toHaveLength(1); expect(await catalog.get(key)).toBeNull();
    const nextAsset={...assetFor(key),uri:assetFor(key).uri.replace('-gen/','-next/')};
    mockNativeFiles.set(nextAsset.uri,'file');
    await new OfflineCatalog().save(input(key,{now:now+1,pinned:true,assets:[nextAsset],snapshot:{version:2}}));
    expect((await storedJournal())).toEqual([]); expect(mockPackages.get(key)).toMatchObject({snapshot:{version:2},assets:[nextAsset]});
    expect(mockDeleteNative).toHaveBeenLastCalledWith(assetFor(key).uri,{idempotent:true});
    expect(mockNativeFiles.has(assetFor(key).uri)).toBe(false);
    expect(mockNativeFiles.has(nextAsset.uri)).toBe(true);
    expect(mockRemoveAssets).not.toHaveBeenCalled();
    expect(mockPackages.has('travel:b')).toBe(true);
  });
  it('native adapter rejects silent no-op, retains journal and retries exact remaining file only', async () => {
    await seed();
    const unrelated = assetFor(key).uri.replace('/1.jpg','/2.jpg');
    mockNativeFiles.set(unrelated, 'file');
    mockDeleteNative.mockResolvedValueOnce(undefined);
    await expect(catalog.remove(key)).rejects.toThrow('OFFLINE_REMOVAL_ASSET_DELETE_UNCONFIRMED');
    expect(await storedJournal()).toHaveLength(1);
    expect(mockNativeFiles.has(assetFor(key).uri)).toBe(true);
    await new OfflineCatalog().remove(key);
    expect(await storedJournal()).toEqual([]);
    expect(mockNativeFiles.has(assetFor(key).uri)).toBe(false);
    expect(mockNativeFiles.has(unrelated)).toBe(true);
    expect(mockDeleteNative.mock.calls.map(([uri]) => uri)).toEqual([assetFor(key).uri,assetFor(key).uri]);
  });
  it('native adapter rejects directory and read failures without clearing durable intent', async () => {
    await seed();
    mockNativeFiles.set(assetFor(key).uri,'directory');
    await expect(catalog.remove(key)).rejects.toThrow('OFFLINE_REMOVAL_ASSET_NOT_FILE');
    expect(await storedJournal()).toHaveLength(1);
    expect(mockDeleteNative).not.toHaveBeenCalled();
    mockNativeFiles.set(assetFor(key).uri,'file');
    mockGetNativeInfo.mockRejectedValueOnce(new Error('info failure'));
    await expect(new OfflineCatalog().remove(key)).rejects.toThrow('info failure');
    expect(await storedJournal()).toHaveLength(1);
    await new OfflineCatalog().remove(key);
    expect(await storedJournal()).toEqual([]);
  });
  it('native adapter retries after ambiguous delete without deleting a file already proven absent', async () => {
    await seed();
    mockDeleteNative.mockImplementationOnce(async uri => {
      mockNativeFiles.delete(uri);
      throw new Error('ambiguous delete');
    });
    await expect(catalog.remove(key)).rejects.toThrow('ambiguous delete');
    expect(await storedJournal()).toHaveLength(1);
    await new OfflineCatalog().remove(key);
    expect(await storedJournal()).toEqual([]);
    expect(mockDeleteNative).toHaveBeenCalledTimes(1);
  });
  it('journal clear failure after actual cleanup has no ready row; replay is idempotent',async()=>{
    await seed(); faultWrite(JOURNAL,2);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    expect(await catalog.get(key)).toBeNull(); expect(mockPackages.has(key)).toBe(false); expect(await storedJournal()).toHaveLength(1);
    await new OfflineCatalog().runStartupMaintenance(); expect(await storedJournal()).toEqual([]); expect(mockPackages.has('travel:b')).toBe(true);
  });
  it('stale intent never removes newer visible same-key row even with changed payload',async()=>{
    await seed(); const before=await storedManifest(); faultWrite(MANIFEST,1,true);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    await AsyncStorage.setItem(MANIFEST,JSON.stringify(before.map((row:any)=>row.key===key?{...row,updatedAt:now+1}:row)));
    mockPackages.set(key,{schemaVersion:1,snapshot:{version:99},assets:[assetFor(key)]});
    await new OfflineCatalog().runStartupMaintenance();
    expect(await storedJournal()).toEqual([]); expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockRemoveAssets).not.toHaveBeenCalled();
    expect(mockPackages.get(key)).toMatchObject({snapshot:{version:99}});
  });
  it('foreign asset URI in corrupted journal cannot delete anything or authorize orphan sweep',async()=>{
    await seed(); faultWrite(MANIFEST,1,true);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure');recoverStorage();
    const intents=await storedJournal(); intents[0].assets=[{id:'',uri:assetFor('travel:b').uri,bytes:42}];
    await AsyncStorage.setItem(JOURNAL,JSON.stringify(intents));
    await new OfflineCatalog().runStartupMaintenance();
    expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockRemoveAssets).not.toHaveBeenCalled(); expect(mockDeleteNative).not.toHaveBeenCalled(); expect(mockSweep).not.toHaveBeenCalled();
    expect(mockPackages.has(key)).toBe(true); expect(mockPackages.has('travel:b')).toBe(true);
  });
  it('web single deletion also commits manifest first and never writes a recovery journal',async()=>{
    // @ts-ignore synthetic web fixture
    Platform.OS='web'; await seed(); faultWrite(MANIFEST);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    expect(mockPackages.has(key)).toBe(true); expect(mockPackageRemove).not.toHaveBeenCalled(); expect(await AsyncStorage.getItem(JOURNAL)).toBeNull();
  });
  it('web compare-delete conflict protects a newer same-key payload without replay',async()=>{
    Platform.OS='web'; await seed();
    mockRemoveIfRevision.mockImplementationOnce(async key=>{mockPackages.set(key,{schemaVersion:1,snapshot:{version:99},assets:[]}); return false;});
    await expect(catalog.remove(key)).rejects.toThrow('OFFLINE_WEB_REMOVAL_CHANGED');
    expect(mockPackages.get(key)).toMatchObject({snapshot:{version:99}}); expect(mockPackageRemove).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(JOURNAL)).toBeNull();
  });
  it('corrupted journal using matching key under a different directory or identity cannot authorize deletion',async()=>{
    await seed(); faultWrite(MANIFEST,1,true);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    const valid=await storedJournal(); const wrongDirectory=JSON.parse(JSON.stringify(valid));
    wrongDirectory[0].assets[0].uri=assetFor(key).uri.replace('file:///test/', 'file:///test/nested/');
    await AsyncStorage.setItem(JOURNAL,JSON.stringify(wrongDirectory));
    await new OfflineCatalog().runStartupMaintenance();
    expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockRemoveAssets).not.toHaveBeenCalled();
    const traversal=JSON.parse(JSON.stringify(valid)); traversal[0].assets[0].uri=assetFor(key).uri.replace('/1.jpg','/%2e%2e');
    await AsyncStorage.setItem(JOURNAL,JSON.stringify(traversal));
    await new OfflineCatalog().runStartupMaintenance();
    expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockRemoveAssets).not.toHaveBeenCalled();
    const wrongIdentity=JSON.parse(JSON.stringify(valid)); wrongIdentity[0].manifestIdentity=wrongIdentity[0].manifestIdentity.replace(key,'travel:b');
    await AsyncStorage.setItem(JOURNAL,JSON.stringify(wrongIdentity));
    await new OfflineCatalog().runStartupMaintenance();
    expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockSweep).not.toHaveBeenCalled();
    expect(mockPackages.has(key)).toBe(true); expect(mockPackages.has('travel:b')).toBe(true);
  });
  it.each(['..', 'travel:a/b', 'travel:a%2fother', 'travel:a\\other'])('unsafe journal key %s never authorizes filesystem replay',async unsafe=>{
    await seed(); faultWrite(MANIFEST,1,true);
    await expect(catalog.remove(key)).rejects.toThrow('synthetic write failure'); recoverStorage();
    const intents=await storedJournal(); const identity=JSON.parse(intents[0].manifestIdentity); identity[0]=unsafe;
    intents[0].key=unsafe; intents[0].manifestIdentity=JSON.stringify(identity); intents[0].assets=[{id:'',uri:assetFor(unsafe).uri,bytes:42}];
    await AsyncStorage.setItem(JOURNAL,JSON.stringify(intents)); await new OfflineCatalog().runStartupMaintenance();
    expect(mockPackageRemove).not.toHaveBeenCalled(); expect(mockRemoveAssets).not.toHaveBeenCalled(); expect(mockDeleteNative).not.toHaveBeenCalled(); expect(mockSweep).not.toHaveBeenCalled();
    expect(mockPackages.has(key)).toBe(true); expect(mockPackages.has('travel:b')).toBe(true);
  });
  it('eviction manifest commit failure does not delete the previous recent package',async()=>{
    const base=Date.now(); for(let n=0;n<20;n++) await catalog.save(input(`travel:r${n}`,{now:base+n}));
    mockPackageRemove.mockClear();
    (AsyncStorage.setItem as jest.Mock).mockImplementation(async (name:string,value:string,...args:unknown[])=>{
      if(name===MANIFEST){const rows=JSON.parse(value); if(rows.some((r:any)=>r.key==='travel:r20')&&!rows.some((r:any)=>r.key==='travel:r0'))throw new Error('eviction manifest failure');}
      return originalSet(name,value,...args);
    });
    await expect(catalog.save(input('travel:r20',{now:base+20}))).resolves.toMatchObject({status:'ready'});
    recoverStorage(); expect(mockPackages.has('travel:r0')).toBe(true); expect(await catalog.get('travel:r0')).toMatchObject({status:'ready'});
    expect(mockPackageRemove).not.toHaveBeenCalled();
  });

});
