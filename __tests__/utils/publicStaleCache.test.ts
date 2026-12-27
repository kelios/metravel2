import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { ApiError } from '@/api/client';
import {
  getPublicStalePayloadMeta,
  isCacheablePublicGet,
  isRecoverablePublicStaleError,
  markPublicStalePayload,
  normalizePublicStaleEndpoint,
  readPublicStalePayload,
  savePublicStalePayload,
} from '@/utils/publicStaleCache';

describe('publicStaleCache', () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(async () => {
    await AsyncStorage.clear();
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: originalPlatformOS,
    });
  });

  it('normalizes query params so equivalent endpoints share one key', () => {
    expect(normalizePublicStaleEndpoint('https://api.example.test/travels/?b=2&a=1')).toBe('/travels/?a=1&b=2');
    expect(normalizePublicStaleEndpoint('/travels/?query=%D0%BC%D0%B8%D0%BD%D1%81%D0%BA&page=0')).toBe('/travels/?page=0&query=%D0%BC%D0%B8%D0%BD%D1%81%D0%BA');
  });

  it('saves and reads a native public payload with stale metadata', async () => {
    const payload = { data: [{ id: 1, name: 'Cached route' }], total: 1 };

    await savePublicStalePayload('/travels/?page=0&query=cache', payload);

    const cached = await readPublicStalePayload<typeof payload>('/travels/?query=cache&page=0');
    expect(cached).toEqual(payload);
    expect(getPublicStalePayloadMeta(cached)).toEqual(expect.objectContaining({
      sourceEndpoint: '/travels/?page=0&query=cache',
    }));
  });

  it('does not cache web or Authorization responses', async () => {
    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'web',
    });

    await savePublicStalePayload('/travels/?page=0', { data: [], total: 0 });
    expect(await readPublicStalePayload('/travels/?page=0')).toBeNull();

    Object.defineProperty(Platform, 'OS', {
      configurable: true,
      value: 'android',
    });

    expect(isCacheablePublicGet('/travels/', {
      headers: { Authorization: 'Token secret' },
    })).toBe(false);
  });

  it('recovers only network and 5xx failures', () => {
    expect(isRecoverablePublicStaleError(new ApiError(0, 'offline'))).toBe(true);
    expect(isRecoverablePublicStaleError(new ApiError(503, 'unavailable'))).toBe(true);
    expect(isRecoverablePublicStaleError(new Error('Network request failed'))).toBe(true);
    expect(isRecoverablePublicStaleError(new ApiError(404, 'missing'))).toBe(false);
    expect(isRecoverablePublicStaleError(new ApiError(401, 'auth'))).toBe(false);
    expect(isRecoverablePublicStaleError(new DOMException('Aborted', 'AbortError'))).toBe(false);
  });

  it('attaches stale metadata as non-enumerable payload state', () => {
    const payload = { data: [] };
    const marked = markPublicStalePayload(payload, {
      savedAt: '2026-06-25T10:00:00.000Z',
      sourceEndpoint: '/travels/',
    });

    expect(getPublicStalePayloadMeta(marked)).toEqual({
      savedAt: '2026-06-25T10:00:00.000Z',
      sourceEndpoint: '/travels/',
    });
    expect(JSON.stringify(marked)).toBe('{"data":[]}');
  });

  const prefix = 'public_stale_v1:';
  const manifest = 'public_stale_manifest_v1';
  const legacy = async (endpoint: string, age: number, payload: object = { data: [] }) => {
    await AsyncStorage.setItem(prefix + endpoint, JSON.stringify({
      payload, savedAt: new Date(Date.now() - age).toISOString(), sourceEndpoint: endpoint,
    }));
  };

  it('migrates only its prefix and preserves fresh legacy payload metadata', async () => {
    await legacy('/expired', 31 * 86400000);
    await legacy('/fresh', 60000, { data: [1] });
    const originalRaw = await AsyncStorage.getItem(prefix + '/fresh');
    await AsyncStorage.setItem('saved_download:12', 'keep');
    await AsyncStorage.setItem(prefix + '/broken', '{');
    const fresh = await readPublicStalePayload('/fresh');
    expect(fresh).toEqual({ data: [1] });
    expect(getPublicStalePayloadMeta(fresh)?.savedAt).toBe(JSON.parse(originalRaw!).savedAt);
    expect(await readPublicStalePayload('/expired')).toBeNull();
    expect(await AsyncStorage.getItem(prefix + '/broken')).toBeNull();
    expect(await AsyncStorage.getItem('saved_download:12')).toBe('keep');
  });

  it('bounds thousands of endpoints and evicts oldest first', async () => {
    for (let i = 0; i < 1000; i += 1) {
      await legacy(`/route/${String(i).padStart(4, '0')}`, (1000-i)*1000);
    }
    await Promise.all(Array.from({ length: 10 }, (_, i) => savePublicStalePayload(`/new/${i}`, { i })));
    const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix));
    expect(keys.length).toBeLessThanOrEqual(64);
    expect(await readPublicStalePayload('/route/0000')).toBeNull();
    expect(await readPublicStalePayload('/new/9')).toEqual({ i: 9 });
  });

  it('bounds UTF-8 bytes, rejects oversized writes, and includes persisted manifest overhead', async () => {
    const payload = { data: '🐕'.repeat(100000) };
    await savePublicStalePayload('/a', payload);
    await savePublicStalePayload('/b', payload);
    await savePublicStalePayload('/c', payload);
    await savePublicStalePayload('/oversize', { data: '界'.repeat(400000) });
    expect(await readPublicStalePayload('/oversize')).toBeNull();
    expect(await readPublicStalePayload('/c')).toEqual(payload);
    expect(await readPublicStalePayload('/a')).toBeNull();
    const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix) || key === manifest);
    const values = await AsyncStorage.multiGet(keys);
    const bytes = values.reduce((n, [key, value]) => n + Buffer.byteLength(key + (value || ''), 'utf8'), 0);
    expect(bytes).toBeLessThanOrEqual(1024 * 1024);
  });

  it('recovers a dirty or malformed manifest without deleting other storage', async () => {
    await savePublicStalePayload('/first', { data: [1] });
    await legacy('/orphan', 1000, { data: [2] });
    await AsyncStorage.setItem(manifest, '{bad');
    await AsyncStorage.setItem('other', 'keep');
    expect(await readPublicStalePayload('/orphan')).toEqual({ data: [2] });
    expect(await readPublicStalePayload('/first')).toEqual({ data: [1] });
    expect(await AsyncStorage.getItem('other')).toBe('keep');
    expect(JSON.parse((await AsyncStorage.getItem(manifest))!).entries).toHaveLength(2);
    await AsyncStorage.setItem(manifest, JSON.stringify({ dirty: true }));
    expect(await readPublicStalePayload('/first')).toEqual({ data: [1] });
  });

  it('keeps network writes best-effort on quota failure and recovers at next operation', async () => {
    await savePublicStalePayload('/first', { data: [1] });
    const setItem = jest.mocked(AsyncStorage.setItem);
    setItem.mockRejectedValueOnce(new Error('quota'));
    await expect(savePublicStalePayload('/lost', { data: [2] })).resolves.toBeUndefined();
    expect(await readPublicStalePayload('/first')).toEqual({ data: [1] });
    await savePublicStalePayload('/later', { data: [3] });
    expect(await readPublicStalePayload('/later')).toEqual({ data: [3] });
    await savePublicStalePayload('/private', { secret: true }, { headers: { authorization: 'private' } });
    expect(await AsyncStorage.getItem(prefix + '/private')).toBeNull();
  });


  it('preserves canonical encoded keys without double-normalizing stored metadata', async () => {
    const endpoint = '/travels/?query=%252525';
    const payload = { data: [1] };
    await savePublicStalePayload(endpoint, payload);
    expect(await readPublicStalePayload(endpoint)).toEqual(payload);
  });

  it('expires previously cached entries after the TTL, without touching downloads', async () => {
    const now = Date.now();
    const fakeNow = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      await savePublicStalePayload('/expiring', { data: [1] });
      await AsyncStorage.setItem('saved_download:12', 'keep');
      fakeNow.mockReturnValue(now + 30 * 86400000);
      expect(await readPublicStalePayload('/expiring')).toBeNull();
      expect(await AsyncStorage.getItem(prefix + '/expiring')).toBeNull();
      expect(await AsyncStorage.getItem('saved_download:12')).toBe('keep');
    } finally { fakeNow.mockRestore(); }
  });

  it('rebuilds corrupt metadata with a foreign key without evicting that key', async () => {
    await AsyncStorage.setItem('user_download', 'keep');
    await legacy('/first', 1000, { data: [1] });
    await AsyncStorage.setItem(manifest, JSON.stringify({ version: 1, entries: [{
      key: 'user_download', savedAt: Date.now(), bytes: 15,
    }] }));
    expect(await readPublicStalePayload('/first')).toEqual({ data: [1] });
    expect(await AsyncStorage.getItem('user_download')).toBe('keep');
    await legacy('/orphan', 1000, { data: [2] });
    expect(await readPublicStalePayload('/orphan')).toEqual({ data: [2] });
    expect(JSON.parse((await AsyncStorage.getItem(manifest))!).entries).toHaveLength(2);
  });

  it('recovers after a crash or quota error between payload write and manifest commit', async () => {
    await savePublicStalePayload('/first', { data: [1] });
    const setItem = jest.mocked(AsyncStorage.setItem);
    const actual = setItem.getMockImplementation()!;
    setItem.mockImplementationOnce(actual).mockImplementationOnce(actual).mockRejectedValueOnce(new Error('quota'));
    await savePublicStalePayload('/second', { data: [2] });
    expect(JSON.parse((await AsyncStorage.getItem(manifest))!).dirty).toBe(true);
    expect(await readPublicStalePayload('/second')).toEqual({ data: [2] });
    expect(JSON.parse((await AsyncStorage.getItem(manifest))!).entries).toHaveLength(2);
  });


  it('reconciles an unindexed legacy writer before unrelated saves without touching downloads', async () => {
    for (let i = 0; i < 64; i += 1) await legacy(`/original/${i}`, (100+i)*1000);
    await savePublicStalePayload('/normal', { data: [1] });
    const large = { data: '🐕'.repeat(100000) };
    await legacy('/orphan/a', 1000, large);
    await legacy('/orphan/b', 2000, large);
    await legacy('/orphan/c', 3000, large);
    await AsyncStorage.setItem('saved_download:12', 'keep');
    await savePublicStalePayload('/unrelated', { data: [2] });
    const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix));
    expect(keys.length).toBeLessThanOrEqual(64);
    const values = await AsyncStorage.multiGet([...keys, manifest]);
    const bytes = values.reduce((n, [key, value]) => n + Buffer.byteLength(key + (value || ''), 'utf8'), 0);
    expect(bytes).toBeLessThanOrEqual(1024 * 1024);
    expect(await AsyncStorage.getItem('saved_download:12')).toBe('keep');
    expect(await readPublicStalePayload('/unrelated')).toEqual({ data: [2] });
  });


  it('reconciles an overwritten existing key even when inventory is unchanged', async () => {
    await savePublicStalePayload('/normal', { data: [1] });
    await legacy('/normal', 1000, { data: '🐕'.repeat(300000) });
    await AsyncStorage.setItem('saved_download:12', 'keep');
    jest.mocked(AsyncStorage.multiGet).mockClear();
    await savePublicStalePayload('/unrelated', { data: [2] });
    expect(jest.mocked(AsyncStorage.multiGet).mock.calls.every(([keys]) => keys.every(key => key.startsWith(prefix)))).toBe(true);
    const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(prefix));
    expect(keys.length).toBeLessThanOrEqual(64);
    const values = await AsyncStorage.multiGet([...keys, manifest]);
    const bytes = values.reduce((n, [key, value]) => n + Buffer.byteLength(key + (value || ''), 'utf8'), 0);
    expect(bytes).toBeLessThanOrEqual(1024 * 1024);
    expect(await AsyncStorage.getItem(prefix + '/normal')).toBeNull();
    expect(await AsyncStorage.getItem('saved_download:12')).toBe('keep');
    expect(await readPublicStalePayload('/unrelated')).toEqual({ data: [2] });
  });

  it('reconciles an overwritten savedAt of identical byte length before expiration', async () => {
    await savePublicStalePayload('/normal', { data: [1] });
    await legacy('/normal', 31 * 86400000, { data: [1] });
    await savePublicStalePayload('/unrelated', { data: [2] });
    expect(await AsyncStorage.getItem(prefix + '/normal')).toBeNull();
    expect(await readPublicStalePayload('/unrelated')).toEqual({ data: [2] });
  });


  it('does not evict a freshly overwritten legacy payload using an expired manifest timestamp', async () => {
    const now = Date.now();
    const fakeNow = jest.spyOn(Date, 'now').mockReturnValue(now - 31 * 86400000);
    try {
      await savePublicStalePayload('/normal', { data: [1] });
      fakeNow.mockReturnValue(now);
      await legacy('/normal', 1000, { data: [2] });
      const fresh = await readPublicStalePayload('/normal');
      expect(fresh).toEqual({ data: [2] });
      expect(getPublicStalePayloadMeta(fresh)?.savedAt).toBe(new Date(now - 1000).toISOString());
      expect(await AsyncStorage.getItem(prefix + '/normal')).not.toBeNull();
    } finally { fakeNow.mockRestore(); }
  });

});
