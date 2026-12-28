import AsyncStorage from '@react-native-async-storage/async-storage';
import * as fs from 'expo-file-system/legacy';
import store from '@/services/offline/packageStore.native';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const mockFiles = new Map<string, string>();
const root = 'file:///docs/offline-content/v1/';
const key = 'travel:1';
const prefix = `${root}travel%3A1`;
const destination = `${prefix}.json`;
const oldBackup = `${prefix}.1000-abc.backup.json`;
const staging = `${prefix}.2000-abc.staging.json`;
const previous = { schemaVersion: 1 as const, snapshot: { id: 'previous' }, assets: [] };
const next = { schemaVersion: 1 as const, snapshot: { id: 'new' }, assets: [] };

jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  getInfoAsync: jest.fn(async (uri: string) => uri === root
    ? { exists: true, isDirectory: true }
    : mockFiles.has(uri) ? { exists: true, isDirectory: false, size: mockFiles.get(uri)!.length } : { exists: false }),
  readDirectoryAsync: jest.fn(async () => [...mockFiles.keys()].map(uri => decodeURIComponent(uri.slice(root.length)))),
  makeDirectoryAsync: jest.fn(async () => undefined),
  readAsStringAsync: jest.fn(async (uri: string) => { if (!mockFiles.has(uri)) throw new Error('missing'); return mockFiles.get(uri); }),
  writeAsStringAsync: jest.fn(async (uri: string, value: string) => { mockFiles.set(uri, value); }),
  moveAsync: jest.fn(async ({ from, to }: { from: string; to: string }) => {
    if (!mockFiles.has(from) || mockFiles.has(to)) throw new Error('invalid move');
    mockFiles.set(to, mockFiles.get(from)!); mockFiles.delete(from);
  }),
  deleteAsync: jest.fn(async (uri: string) => { mockFiles.delete(uri); }),
}));

beforeEach(async () => { mockFiles.clear(); jest.clearAllMocks(); await AsyncStorage.clear(); });

it('recovers the old verified backup from the exact process-kill window (#4471)', async () => {
  mockFiles.set(oldBackup, JSON.stringify(previous));
  mockFiles.set(staging, JSON.stringify(next));
  mockFiles.set(`${prefix}.3000-bad.backup.json`, 'not JSON');
  mockFiles.set(`${root}travel%3A10.4000-a.backup.json`, JSON.stringify(next));
  await expect(store.read(key)).resolves.toEqual(previous);
  expect(JSON.parse(mockFiles.get(destination)!)).toEqual(previous);
  expect(mockFiles.has(staging)).toBe(true);
  expect(mockFiles.has(`${prefix}.3000-bad.backup.json`)).toBe(true);
  expect(mockFiles.has(`${root}travel%3A10.4000-a.backup.json`)).toBe(true);
});

it('preserves the valid backup even if restoring its canonical filename fails', async () => {
  mockFiles.set(oldBackup, JSON.stringify(previous));
  jest.mocked(fs.moveAsync).mockRejectedValueOnce(new Error('temporary filesystem failure'));
  await expect(store.read(key)).resolves.toEqual(previous);
  expect(mockFiles.has(oldBackup)).toBe(true);
  await expect(store.read(key)).resolves.toEqual(previous);
  expect(mockFiles.has(destination)).toBe(true);
});

it('does not resurrect a removed package from a leftover backup', async () => {
  mockFiles.set(destination, JSON.stringify(next));
  mockFiles.set(oldBackup, JSON.stringify(previous));
  mockFiles.set(staging, JSON.stringify(next));
  await store.remove(key);
  await expect(store.read(key)).resolves.toBeNull();
  expect(mockFiles.size).toBe(0);
});

it('preserves the old package if the replacement move and rollback both fail', async () => {
  mockFiles.set(destination, JSON.stringify(previous));
  const move = jest.mocked(fs.moveAsync);
  const original = move.getMockImplementation();
  if (!original) throw new Error('missing FS mock');
  move.mockImplementationOnce(original)
    .mockRejectedValueOnce(new Error('interrupted replacement'))
    .mockRejectedValueOnce(new Error('interrupted rollback'));
  await expect(store.write(key, next)).rejects.toThrow('interrupted replacement');
  await expect(store.read(key)).resolves.toEqual(previous);
  await store.write(key, next);
  await expect(store.read(key)).resolves.toEqual(next);
  expect([...mockFiles.keys()]).toEqual([destination]);
});

it('distinguishes literal percent escapes and treats other catalog keys as canonical (#4471)', async () => {
  const otherKey = 'travel:1.3000-abc.backup';
  const other = root + encodeURIComponent(otherKey) + '.json';
  const percent = root + encodeURIComponent('travel:1%3A') + '.5000-abc.backup.json';
  await AsyncStorage.setItem('offline-catalog:manifest:v1', JSON.stringify([{
    key: otherKey, sourceId: '1.3000-abc.backup', type: 'travel', schemaVersion: 1, title: 'other',
    route: '/travels/other', status: 'ready', authScope: 'public', pinned: true, includePhotos: false,
    savedAt: 1, updatedAt: null, lastOpenedAt: 1, bytes: 42, assetCount: 0, etag: null,
  }]));
  mockFiles.set(other, JSON.stringify(next));
  mockFiles.set(percent, JSON.stringify(next));
  mockFiles.set(oldBackup, JSON.stringify(previous));
  await expect(store.read(key)).resolves.toEqual(previous);
  await store.remove(key);
  await expect(store.read(otherKey)).resolves.toEqual(next);
  await expect(store.read('travel:1%3A')).resolves.toEqual(next);
});

it('does not move or discard ambiguous backups if the catalog cannot be verified', async () => {
  await AsyncStorage.setItem('offline-catalog:manifest:v1', '[{}]');
  mockFiles.set(oldBackup, JSON.stringify(previous));
  await expect(store.read(key)).resolves.toBeNull();
  await expect(store.remove(key)).rejects.toThrow('OFFLINE_MANIFEST_INVALID');
  expect(mockFiles.has(oldBackup)).toBe(true);
});
