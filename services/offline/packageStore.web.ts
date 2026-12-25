import type { OfflinePackagePayload } from './types';
import type { OfflinePackageStore, OfflineRemovalSnapshot } from './packageStore.types';
import { utf8ByteLength } from './byteLength';

const DATABASE_NAME = 'metravel-offline-v1';
const DATABASE_VERSION = 1;
const STORE_NAME = 'packages';
const REVISION = '__offlineWriteRevision';
type StoredPackage<T = unknown> = OfflinePackagePayload<T> & { [REVISION]?: string };

// A revision represents a write, not the snapshot contents. Even an identical
// later save or a write by an older client must survive a stale deletion.
function newRevision(): string | null {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  if (typeof crypto?.getRandomValues !== 'function') return null;
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
function stripRevision<T>(value: StoredPackage<T>): OfflinePackagePayload<T> {
  const { [REVISION]: _revision, ...payload } = value;
  return payload;
}

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('OFFLINE_INDEXED_DB_UNAVAILABLE'));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('OFFLINE_INDEXED_DB_OPEN_FAILED'));
  });

const packageStore: OfflinePackageStore = {
  async read<T>(key: string): Promise<OfflinePackagePayload<T> | null> {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
        request.onsuccess = () => {
          const value = request.result as StoredPackage<T> | undefined;
          resolve(value?.schemaVersion === 1 ? stripRevision(value) : null);
        };
        request.onerror = () => reject(request.error);
      });
    } finally {
      database.close();
    }
  },

  async write<T>(key: string, payload: OfflinePackagePayload<T>) {
    const raw = JSON.stringify(payload);
    const database = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        const revision = newRevision();
        transaction.objectStore(STORE_NAME).put(revision ? { ...payload, [REVISION]: revision } : payload, key);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error ?? new Error('OFFLINE_INDEXED_DB_WRITE_ABORTED'));
      });
    } finally {
      database.close();
    }
    return { bytes: utf8ByteLength(raw), includesAssetBytes: true };
  },

  async readForRemoval(key: string): Promise<OfflineRemovalSnapshot> {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(key);
        let captured: OfflineRemovalSnapshot = { payload: null, revision: null };
        let failure: unknown;
        request.onsuccess = () => {
          try {
            const value = request.result as StoredPackage | undefined;
            if (value === undefined) return;
            if (value?.schemaVersion !== 1) throw new Error('OFFLINE_PACKAGE_INVALID');
            // Atomically stamp pre-revision legacy data without rewriting its
            // public payload. An old cached tab overwriting it later will drop
            // this revision and fail the subsequent compare-and-delete.
            const revision = typeof value[REVISION] === 'string' && value[REVISION] ? value[REVISION]! : newRevision();
            if (!revision) throw new Error('OFFLINE_WEB_REMOVAL_REVISION_UNAVAILABLE');
            if (value[REVISION] !== revision) store.put({ ...value, [REVISION]: revision }, key);
            captured = { payload: stripRevision(value), revision };
          } catch (error) { failure = error; transaction.abort(); }
        };
        transaction.oncomplete = () => resolve(captured);
        transaction.onerror = () => reject(failure ?? transaction.error);
        transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('OFFLINE_INDEXED_DB_READ_ABORTED'));
      });
    } finally { database.close(); }
  },

  async removeIfRevision(key: string, revision: string, captured: OfflinePackagePayload): Promise<boolean> {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(key);
        let removed = false;
        let failure: unknown;
        // GET and DELETE share the actual readwrite transaction; no gap for a
        // different tab's IDB write between the comparison and deletion.
        request.onsuccess = () => {
          try {
            const current = request.result as StoredPackage | undefined;
            if (current === undefined) { removed = true; return; }
            if (revision && current?.schemaVersion === 1 && current[REVISION] === revision &&
                JSON.stringify(stripRevision(current)) === JSON.stringify(captured)) {
              store.delete(key);
              removed = true;
            }
          } catch (error) { failure = error; transaction.abort(); }
        };
        transaction.oncomplete = () => resolve(removed);
        transaction.onerror = () => reject(failure ?? transaction.error);
        transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('OFFLINE_INDEXED_DB_WRITE_ABORTED'));
      });
    } finally { database.close(); }
  },

  async remove(key: string): Promise<void> {
    const database = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).delete(key);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  },
};

export default packageStore;
