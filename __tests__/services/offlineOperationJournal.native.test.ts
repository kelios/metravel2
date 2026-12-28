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

jest.mock('@/services/offline/packageStore', () => jest.requireActual('@/services/offline/packageStore.ts'));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/', getInfoAsync: jest.fn(), readAsStringAsync: jest.fn(),
}));

async function afterCommitBeforeCleanup() {
  const { offlineCatalog } = await import('@/services/offline/offlineCatalog');
  const fs = await import('expo-file-system/legacy');
  const bytes = Buffer.from('%PDF-1.6\ncontent\n%%EOF');
  const asset = { id: 'pdf', uri: 'file:///docs/offline-content/v1/assets/travel%3A42/1700000000000-abc/0.pdf', bytes: bytes.length };
  jest.mocked(fs.getInfoAsync).mockResolvedValue({ exists: true, isDirectory: false, size: bytes.length } as import('expo-file-system/legacy').FileInfo);
  jest.mocked(fs.readAsStringAsync).mockResolvedValue(bytes.toString('base64'));
  const operations = new OfflineOperations(journal);
  // Capture storage at the exact boundary, before run() clears its entry.
  const interrupted = await operations.run(meta, async (_signal, _report, operationId) => {
    const ready = await offlineCatalog.save({ ...meta, operationId, pinned: true, snapshot: { id: 42 }, assets: [asset] });
    const entries = await journal.read();
    expect(entries[0].operationId).toBeTruthy();
    expect(ready.operationId).toBe(entries[0].operationId);
    return entries;
  });
  await journal.write(interrupted);
  return { fs, interrupted, bytes, offlineCatalog };
}

it('retires only the exact committed public save after restart (#4522)', async () => {
  const { interrupted } = await afterCommitBeforeCleanup();
  const other = { ...interrupted[0], key: 'travel:43', sourceId: '43', route: '/travels/43' };
  await journal.write([...interrupted, other]);
  const recovered = new OfflineOperations(journal);
  await recovered.hydrate();
  expect(recovered.get(meta.key)).toBeNull();
  expect(recovered.get(other.key)?.errorCode).toBe('OFFLINE_OPERATION_INTERRUPTED');
  expect(await journal.read()).toEqual([other]);
});

it.each(['manifest', 'payload', 'photos', 'catalog-error', 'foreign-uri', 'info-error', 'read-error',
  'unknown-size', 'short-read', 'unknown-format'] as const)(
  'keeps the resume offer and avoids invalidating an uncertain copy at %s (#4522)', async reason => {
    const { fs, interrupted, bytes, offlineCatalog } = await afterCommitBeforeCleanup();
    const manifest = 'offline-catalog:manifest:v1';
    if (reason === 'catalog-error') await AsyncStorage.setItem(manifest, '{');
    if (reason === 'payload' || reason === 'manifest') {
      const key = reason === 'payload' ? 'offline-package:v1:' + meta.key : manifest;
      const data = (await AsyncStorage.getItem(key))!;
      await AsyncStorage.setItem(key, data.replace(interrupted[0].operationId!, 'different'));
    }
    if (reason === 'photos') await journal.write([{ ...interrupted[0], includePhotos: false }]);
    if (reason === 'foreign-uri') {
      const key = 'offline-package:v1:' + meta.key;
      await AsyncStorage.setItem(key, (await AsyncStorage.getItem(key))!.replace('travel%3A42', 'travel%3A43'));
    }
    if (reason === 'info-error') jest.mocked(fs.getInfoAsync).mockRejectedValueOnce(new Error('busy'));
    if (reason === 'read-error') jest.mocked(fs.readAsStringAsync).mockRejectedValueOnce(new Error('busy'));
    if (reason === 'unknown-size') jest.mocked(fs.getInfoAsync).mockResolvedValueOnce({
      exists: true, isDirectory: false, size: NaN,
    } as import('expo-file-system/legacy').FileInfo);
    if (reason === 'short-read') jest.mocked(fs.readAsStringAsync).mockResolvedValueOnce(Buffer.alloc(2).toString('base64'));
    if (reason === 'unknown-format') jest.mocked(fs.readAsStringAsync).mockResolvedValueOnce(Buffer.alloc(bytes.length, 1).toString('base64'));
    const before = await AsyncStorage.getItem(manifest);
    const recovered = new OfflineOperations(journal);
    await recovered.hydrate();
    expect(recovered.get(meta.key)?.errorCode).toBe('OFFLINE_OPERATION_INTERRUPTED');
    expect(await journal.read()).toHaveLength(1);
    expect(await AsyncStorage.getItem(manifest)).toBe(before);
    if (reason !== 'catalog-error') expect((await offlineCatalog.get(meta.key))?.status).toBe('ready');
  });

it.each(['missing', 'short', 'sparse'])('persists failed for this exact %s file without discarding bytes (#4522)', async reason => {
  const { fs, bytes, offlineCatalog, interrupted } = await afterCommitBeforeCleanup();
  const before = await offlineCatalog.get(meta.key);
  const payload = await AsyncStorage.getItem('offline-package:v1:' + meta.key);
  const other = await offlineCatalog.save({ ...meta, key: 'travel:43', sourceId: 43, route: '/travels/43',
    pinned: true, snapshot: { id: 43 } });
  if (reason === 'missing') jest.mocked(fs.getInfoAsync).mockResolvedValueOnce({ exists: false, isDirectory: false, uri: 'file:///missing' });
  if (reason === 'short') jest.mocked(fs.getInfoAsync).mockResolvedValueOnce({
    exists: true, isDirectory: false, size: bytes.length - 1,
  } as import('expo-file-system/legacy').FileInfo);
  if (reason === 'sparse') jest.mocked(fs.readAsStringAsync).mockResolvedValueOnce(Buffer.alloc(bytes.length).toString('base64'));
  const notify = jest.fn();
  const unsubscribe = offlineCatalog.subscribe(notify);
  try {
    for (let restart = 0; restart < 2; restart++) {
      const recovered = new OfflineOperations(journal);
      await recovered.hydrate();
      expect(recovered.get(meta.key)?.errorCode).toBe('OFFLINE_OPERATION_INTERRUPTED');
      expect(await journal.read()).toEqual(interrupted);
      expect(await offlineCatalog.list()).toContainEqual({ ...before, status: 'failed' });
      expect((await offlineCatalog.get(meta.key))?.status).toBe('failed');
      expect(await offlineCatalog.read(meta.key)).toBeNull();
      expect(await offlineCatalog.get(other.key)).toEqual(other);
      expect(await AsyncStorage.getItem('offline-package:v1:' + meta.key)).toBe(payload);
    }
    expect(notify).toHaveBeenCalledTimes(1);
  } finally { unsubscribe(); }
});

it('preserves the journal and ready row when recording the failure is unavailable (#4522)', async () => {
  const { fs, offlineCatalog, interrupted } = await afterCommitBeforeCleanup();
  jest.mocked(fs.getInfoAsync).mockResolvedValueOnce({ exists: false, isDirectory: false, uri: 'file:///missing' });
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));
  const recovered = new OfflineOperations(journal);
  await recovered.hydrate();
  expect(recovered.get(meta.key)?.errorCode).toBe('OFFLINE_OPERATION_INTERRUPTED');
  expect(await journal.read()).toEqual(interrupted);
  expect((await offlineCatalog.get(meta.key))?.status).toBe('ready');
});

it('retries only cleanup if the verified save cannot be retired on restart', async () => {
  await afterCommitBeforeCleanup();
  const write = jest.spyOn(journal, 'write').mockRejectedValueOnce(new Error('offline'));
  try {
    const recovered = new OfflineOperations(journal);
    await recovered.hydrate();
    expect(recovered.get(meta.key)?.errorCode).toBe('OFFLINE_JOURNAL_CLEANUP_FAILED');
    await recovered.retry(meta.key);
    expect(await journal.read()).toEqual([]);
    expect(recovered.get(meta.key)).toBeNull();
  } finally { write.mockRestore(); }
});
