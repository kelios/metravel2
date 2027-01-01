import type { OfflinePackagePayload } from './types';
import type { OfflinePackageStore, OfflineRemovalSnapshot } from './packageStore.types';
import { utf8ByteLength } from './byteLength';
import {
  newRevision, openDatabase, readPackageRecord, REVISION, STORE_NAME,
  stripRevision, writePackageRecord, type StoredPackage,
} from './packageRecords.web';

const packageStore: OfflinePackageStore = {
  read: readPackageRecord,

  async write<T>(key: string, payload: OfflinePackagePayload<T>) {
    const raw = JSON.stringify(payload);
    await writePackageRecord(key, payload);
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
