import packageStore from '@/services/offline/packageStore.web';
import type { OfflinePackagePayload } from '@/services/offline/types';

// A deterministic IDB transaction double exercises the actual adapter callbacks.
const records = new Map<string, unknown>();
const history: Array<[number, string, string, string]> = [];
let transactionId = 0;
let revision = 0;
const clone = (value: unknown) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const db = {
  close: jest.fn(),
  transaction: (_store: string, mode: string) => {
    const id = ++transactionId;
    let pending = 0;
    let aborted = false;
    const transaction: any = {
      error: null,
      abort() { aborted = true; queueMicrotask(() => transaction.onabort?.()); },
    };
    const request = (operation: string, key: string, work: () => unknown) => {
      const output: any = {};
      pending++;
      queueMicrotask(() => {
        if (aborted) return;
        history.push([id, mode, operation, key]);
        output.result = work(); output.onsuccess?.(); pending--;
        if (!aborted && pending === 0) queueMicrotask(() => transaction.oncomplete?.());
      });
      return output;
    };
    transaction.objectStore = () => ({
      get: (key: string) => request('get', key, () => clone(records.get(key))),
      put: (value: unknown, key: string) => request('put', key, () => records.set(key, clone(value))),
      delete: (key: string) => request('delete', key, () => records.delete(key)),
    });
    return transaction;
  },
};
const originalIDB = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
const restore = (key: string, descriptor: PropertyDescriptor | undefined) => {
  if (descriptor) Object.defineProperty(globalThis, key, descriptor);
  else Reflect.deleteProperty(globalThis, key);
};
const payload: OfflinePackagePayload = { schemaVersion: 1, snapshot: { version: 1 }, assets: [] };

beforeEach(() => {
  records.clear(); history.length = 0; transactionId = 0; revision = 0;
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: { open: () => {
    const request: any = { result: db }; queueMicrotask(() => request.onsuccess?.()); return request;
  } } });
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => `revision-${++revision}` } });
});
afterEach(() => { restore('indexedDB', originalIDB); restore('crypto', originalCrypto); });

it('protects a later same-key write even with identical payload and hides storage revisions', async () => {
  await packageStore.write('key', payload);
  const old = await packageStore.readForRemoval!('key');
  await packageStore.write('key', payload);
  expect(await packageStore.removeIfRevision!('key', old.revision!, old.payload!)).toBe(false);
  expect(await packageStore.read('key')).toEqual(payload);
  const newer = await packageStore.readForRemoval!('key'); expect(newer.revision).not.toBe(old.revision);
});
it('stamps legacy rows and protects an old unstamped replacement; successful compare/delete uses one transaction', async () => {
  records.set('key', clone(payload));
  const old = await packageStore.readForRemoval!('key'); expect(old.revision).toBeTruthy();
  records.set('key', clone(payload));
  expect(await packageStore.removeIfRevision!('key', old.revision!, old.payload!)).toBe(false);
  const newer = await packageStore.readForRemoval!('key');
  expect(await packageStore.removeIfRevision!('key', newer.revision!, newer.payload!)).toBe(true);
  expect(records.has('key')).toBe(false);
  const last = history.slice(-2); expect(last[0][0]).toBe(last[1][0]);
  expect(last.map(row => row.slice(1))).toEqual([['readwrite','get','key'],['readwrite','delete','key']]);
});
it('protects payload changed by a writer retaining the old revision', async () => {
  await packageStore.write('key', payload);
  const old = await packageStore.readForRemoval!('key');
  records.set('key', { ...(records.get('key') as object), snapshot: { version: 99 } });
  expect(await packageStore.removeIfRevision!('key', old.revision!, old.payload!)).toBe(false);
  expect(await packageStore.read('key')).toMatchObject({snapshot:{version:99}});
});
it('fails closed for corrupt legacy rows', async () => {
  records.set('key', { schemaVersion: 99 });
  await expect(packageStore.readForRemoval!('key')).rejects.toThrow('OFFLINE_PACKAGE_INVALID');
  expect(records.has('key')).toBe(true);
});
