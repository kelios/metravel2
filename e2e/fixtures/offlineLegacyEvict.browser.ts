/**
 * Вытеснение недавних копий так, как его делает вкладка, открытая до #4767 (#5318).
 *
 * Замороженная копия `evictRecent` из `services/offline/offlineCatalog.ts` и `read`/`remove`
 * из `packageStore.web.ts` ревизии 7b27dba9f^. Такие вкладки живут с прежним кодом неделями,
 * поэтому вместе с каталогом этот файл не меняется и ничего из каталога не импортирует.
 */
const MANIFEST_KEY = 'offline-catalog:manifest:v1';
const MAX_RECENT_ITEMS = 20;
type Row = { key: string; pinned: boolean; lastOpenedAt: number };

const readManifest = (): Row[] => JSON.parse(localStorage.getItem(MANIFEST_KEY) ?? '[]');

const openDatabase = (): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const request = indexedDB.open('metravel-offline-v1', 1);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function onPackages(mode: IDBTransactionMode, run: (store: IDBObjectStore) => void): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('packages', mode);
      run(transaction.objectStore('packages'));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function legacyEvictRecent(): Promise<void> {
  const current = readManifest();
  const pinned = current.filter((item) => item.pinned);
  const recent = current.filter((item) => !item.pinned).sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
  const removed = recent.slice(MAX_RECENT_ITEMS);
  if (!removed.length) return;
  await Promise.all(removed.map(async (item) => {
    await onPackages('readonly', (store) => { store.get(item.key); });
    await onPackages('readwrite', (store) => { store.delete(item.key); });
  }));
  localStorage.setItem(MANIFEST_KEY, JSON.stringify([...pinned, ...recent.slice(0, MAX_RECENT_ITEMS)]));
}
