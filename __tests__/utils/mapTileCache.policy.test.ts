import { deleteRegionIfCurrent as deleteWebRegionIfCurrent } from '@/utils/mapTileCache.web';
import { isTileCacheEntryFresh, deleteRegionIfCurrent, deleteRegion } from '@/utils/mapTileCache';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///fixture/', deleteAsync: jest.fn(async () => undefined) }));

describe('native OSM tile cache policy', () => {
  const nowMs = Date.UTC(2026, 7, 13, 12, 0, 0);

  it('keeps a viewed tile only inside the seven-day cache window', () => {
    const sixDaysAgoSeconds = (nowMs - 6 * 24 * 60 * 60 * 1000) / 1000;

    expect(isTileCacheEntryFresh(sixDaysAgoSeconds, nowMs)).toBe(true);
  });

  it('expires old or unversioned entries instead of retaining them offline forever', () => {
    const eightDaysAgoSeconds = (nowMs - 8 * 24 * 60 * 60 * 1000) / 1000;

    expect(isTileCacheEntryFresh(eightDaysAgoSeconds, nowMs)).toBe(false);
    expect(isTileCacheEntryFresh(undefined, nowMs)).toBe(false);
    expect(isTileCacheEntryFresh((nowMs + 60_000) / 1000, nowMs)).toBe(false);
  });
});


describe('scoped legacy map removal (#5346)', () => {
  const region = {id:'old',name:'Old',bbox:{west:0,east:0,south:0,north:0},minZ:1,maxZ:1,tileCount:1,bytes:1,savedAt:1};
  beforeEach(async () => { jest.clearAllMocks(); await AsyncStorage.clear(); });

  it('does not delete tiles or registry if the menu owner becomes stale during the registry read', async () => {
    let stillCurrent = true;
    let resolve!: (value:string|null) => void;
    const read = jest.mocked(AsyncStorage.getItem).mockReturnValueOnce(new Promise(r => { resolve = r; }));
    const pending = deleteRegionIfCurrent('old',()=>stillCurrent);
    expect(read).toHaveBeenCalledWith('map-offline-regions');
    stillCurrent = false;
    resolve(JSON.stringify([region]));
    await expect(pending).resolves.toBe(false);
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });
  it('fails closed on unreadable guarded registry without touching files', async () => {
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('read failed'));
    await expect(deleteRegionIfCurrent('old',()=>true)).resolves.toBe(false);
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });
  it('deletes only the accepted legacy region and keeps the original unscoped API', async () => {
    await AsyncStorage.setItem('map-offline-regions',JSON.stringify([region]));
    await expect(deleteRegionIfCurrent('old',()=>true)).resolves.toBe(true);
    expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem('map-offline-regions')).toBe('[]');
    await AsyncStorage.setItem('map-offline-regions',JSON.stringify([region]));
    await expect(deleteRegion('old')).resolves.toBeUndefined();
    expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(2);
  });
  it('does not consume dispatch authorization when the native registry has no matching legacy target', async () => {
    const mark = jest.fn(()=>true);
    await expect(deleteRegionIfCurrent('old',()=>true,mark)).resolves.toBe(true);
    expect(mark).not.toHaveBeenCalled();
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });
  it('revalidates before registry write when all tiles belong to a second region and no tile was deleted', async () => {
    const other = {...region,id:'other'};
    await AsyncStorage.setItem('map-offline-regions',JSON.stringify([region,other]));
    jest.mocked(AsyncStorage.setItem).mockClear();
    let checks = 0, current = true;
    const guard = () => {
      if (++checks === 2) void Promise.resolve().then(() => { current = false; });
      return current;
    };
    const mark = jest.fn(()=>true);
    await expect(deleteRegionIfCurrent('old',guard,mark)).resolves.toBe(false);
    expect(mark).not.toHaveBeenCalled();
    expect(FileSystem.deleteAsync).not.toHaveBeenCalled();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem('map-offline-regions')).toBe(JSON.stringify([region,other]));
  });
  it('finishes coherent registry removal after the first actual tile dispatch even if session retires during it', async () => {
    await AsyncStorage.setItem('map-offline-regions',JSON.stringify([region]));
    let current = true;
    jest.mocked(FileSystem.deleteAsync).mockImplementationOnce(async () => { await Promise.resolve(); current = false; });
    const mark = jest.fn(()=>current);
    await expect(deleteRegionIfCurrent('old',()=>current,mark)).resolves.toBe(true);
    expect(mark).toHaveBeenCalledTimes(1);
    expect(FileSystem.deleteAsync).toHaveBeenCalledTimes(1);
    expect(await AsyncStorage.getItem('map-offline-regions')).toBe('[]');
  });

});


it('web platform parity checks current intent but never claims a native tile write', async () => {
  const mark = jest.fn(() => true);
  await expect(deleteWebRegionIfCurrent('old',()=>false,mark)).resolves.toBe(false);
  await expect(deleteWebRegionIfCurrent('old',()=>true,mark)).resolves.toBe(true);
  expect(mark).not.toHaveBeenCalled();
});
