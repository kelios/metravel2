import AsyncStorage from '@react-native-async-storage/async-storage';
import journal from '@/services/offline/offlineOperationJournal.native';
import { OfflineOperations } from '@/services/offline/offlineOperations';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const meta = { key: 'travel:42', type: 'travel' as const, sourceId: 42, route: '/travels/42',
  title: 'Public route', publicResume: true, includePhotos: true };

beforeEach(async () => { await AsyncStorage.clear(); });

it('records only public resume metadata before starting, restores interrupted without executing runner, and clears on retry (#4522)', async () => {
  const started = new OfflineOperations(journal);
  let began!: () => void;
  const beginning = new Promise<void>(resolve => { began = resolve; });
  let finish!: (value: string) => void;
  const runner = jest.fn(() => { began(); return new Promise<string>(resolve => { finish = resolve; }); });
  const first = started.run({ ...meta, token: 'secret', snapshot: { private: true } } as typeof meta, runner);
  await beginning;
  const raw = await AsyncStorage.getItem('offline-operations:v1');
  expect(raw).not.toContain('secret');
  expect(raw).not.toContain('snapshot');
  const recovered = new OfflineOperations(journal);
  await recovered.hydrate();
  expect(recovered.list()).toEqual([expect.objectContaining({
    key: meta.key, status: 'failed', errorCode: 'OFFLINE_OPERATION_INTERRUPTED', done: 0, resumeIncludePhotos: true,
  })]);
  await expect(recovered.retry(meta.key)).resolves.toBeNull();
  expect(runner).toHaveBeenCalledTimes(1);
  // A fresh run represents the explicit user action on the reopened source.
  await expect(recovered.run(meta, async () => 'fresh')).resolves.toBe('fresh');
  expect(await journal.read()).toEqual([]);
  finish('old process terminated');
  await first;
});

it('does not persist private or unmarked operations; cancellation clears only interrupted metadata', async () => {
  const operations = new OfflineOperations(journal);
  await expect(operations.run({ ...meta, publicResume: false }, async () => { throw Error('private'); })).rejects.toThrow('private');
  expect(await journal.read()).toEqual([]);
  await expect(operations.run(meta, async () => { throw Error('network'); })).rejects.toThrow('network');
  const recovered = new OfflineOperations(journal);
  await recovered.hydrate();
  recovered.cancel(meta.key);
  await Promise.resolve();
  await Promise.resolve();
  expect(await journal.read()).toEqual([]);
});

it('does not allow unexpected routes or unknown fields from stored records', async () => {
  await AsyncStorage.setItem('offline-operations:v1', JSON.stringify([
    { ...meta, sourceId: '42', startedAt: 123, route: 'https://outside.example', token: 'secret' },
    { ...meta, sourceId: '42', startedAt: 123, route: '/travels/../settings' },
    { ...meta, sourceId: '42', startedAt: 123, token: 'secret' },
  ]));
  expect(await journal.read()).toEqual([{
    key: meta.key, type: meta.type, sourceId: '42', route: '/travels/42', title: meta.title,
    startedAt: 123, includePhotos: true,
  }]);
});

it('retains a retry-only cancellation cleanup failure instead of pretending it was durable (#4522)', async () => {
  const recoveredEntry = { ...meta, sourceId: '42', startedAt: 123 };
  let disk: import('@/services/offline/offlineOperationJournal.types').OfflineResumeEntry[] = [recoveredEntry];
  let fail = true;
  const adapter = {
    read: async () => disk,
    write: jest.fn(async (entries: typeof disk) => {
      if (fail) throw new Error('storage unavailable');
      disk = entries;
    }),
  };
  const ops = new OfflineOperations(adapter);
  await ops.hydrate();
  ops.cancel(meta.key);
  for (let n = 0; n < 8; n++) await Promise.resolve();
  expect(disk).toEqual([recoveredEntry]);
  expect(ops.get(meta.key)).toEqual(expect.objectContaining({ errorCode: 'OFFLINE_JOURNAL_CLEANUP_FAILED' }));
  expect(ops.get(meta.key)).not.toHaveProperty('resumeIncludePhotos');
  fail = false;
  await expect(ops.retry(meta.key)).resolves.toBeNull();
  expect(disk).toEqual([]);
  expect(ops.get(meta.key)).toBeNull();
});

it('retains all durable entries without catalog-based cleanup until explicit cancellation or success (#4522 hold)', async () => {
  const entry = { ...meta, sourceId: '42', startedAt: 123 };
  const unrelated = { ...entry, key: 'travel:43', sourceId: '43', route: '/travels/43' };
  let disk: import('@/services/offline/offlineOperationJournal.types').OfflineResumeEntry[] = [entry, unrelated];
  const adapter = {
    read: async () => disk,
    write: jest.fn(async (entries: typeof disk) => { disk = entries; }),
  };
  const ops = new OfflineOperations(adapter);
  await ops.hydrate();
  expect(ops.get(entry.key)).toMatchObject({ errorCode: 'OFFLINE_OPERATION_INTERRUPTED', resumeIncludePhotos: true });
  expect(ops.get(unrelated.key)?.errorCode).toBe('OFFLINE_OPERATION_INTERRUPTED');
  expect(adapter.write).not.toHaveBeenCalled();
  expect(disk).toEqual([entry, unrelated]);
  const runner = jest.fn(async () => 'saved result');
  await expect(ops.retry(entry.key)).resolves.toBeNull();
  expect(adapter.write).not.toHaveBeenCalled();
  await expect(ops.run(meta, runner)).resolves.toBe('saved result');
  expect(runner).toHaveBeenCalledTimes(1);
  expect(ops.get(entry.key)).toBeNull();
  expect(ops.get(unrelated.key)?.errorCode).toBe('OFFLINE_OPERATION_INTERRUPTED');
  expect(disk).toEqual([unrelated]);
});

it('rejects cleanup-only retry from an actual successful run without undoing the saved result (#4522)', async () => {
  let disk: import('@/services/offline/offlineOperationJournal.types').OfflineResumeEntry[] = [];
  let failCleanup = true;
  const adapter = {
    read: async () => disk,
    write: jest.fn(async (entries: typeof disk) => {
      if (failCleanup && entries.length === 0) throw new Error('storage unavailable');
      disk = entries;
    }),
  };
  const runner = jest.fn(async () => 'saved result');
  const ops = new OfflineOperations(adapter);
  await expect(ops.run(meta, runner)).resolves.toBe('saved result');
  expect(ops.get(meta.key)?.errorCode).toBe('OFFLINE_JOURNAL_CLEANUP_FAILED');
  expect(disk).toHaveLength(1);
  await expect(ops.retry(meta.key)).rejects.toThrow('storage unavailable');
  expect(runner).toHaveBeenCalledTimes(1);
  failCleanup = false;
  await ops.retry(meta.key);
  expect(disk).toEqual([]);
  expect(ops.get(meta.key)).toBeNull();
});
