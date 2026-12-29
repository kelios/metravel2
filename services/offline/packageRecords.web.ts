import type { OfflinePackagePayload } from './types';

// The catalog and offline packages share these records. Keep package removal
// and size accounting out of the web catalog's import graph.
const DATABASE_NAME = 'metravel-offline-v1';
const DATABASE_VERSION = 1;
export const STORE_NAME = 'packages';
export const REVISION = '__offlineWriteRevision';
export type StoredPackage<T = unknown> = OfflinePackagePayload<T> & { [REVISION]?: string };

// A revision represents a write, not the snapshot contents. Even an identical
// later save or a write by an older client must survive a stale deletion.
export function newRevision(): string | null {
  const crypto = globalThis.crypto;
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  if (typeof crypto?.getRandomValues !== 'function') return null;
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function stripRevision<T>(value: StoredPackage<T>): OfflinePackagePayload<T> {
  const { [REVISION]: _revision, ...payload } = value;
  return payload;
}

export const openDatabase = (): Promise<IDBDatabase> =>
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

export async function readPackageRecord<T>(key: string): Promise<OfflinePackagePayload<T> | null> {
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
}

export async function writePackageRecord<T>(key: string, payload: OfflinePackagePayload<T>): Promise<void> {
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
}
