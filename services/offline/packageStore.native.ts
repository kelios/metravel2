import { readManifestStrict } from './offlineManifest';
import * as FileSystem from 'expo-file-system/legacy';
import type { OfflinePackagePayload } from './types';
import type { OfflinePackageStore } from './packageStore.types';
import { utf8ByteLength } from './byteLength';

const ROOT = `${FileSystem.documentDirectory ?? ''}offline-content/v1/`;
const safeKey = (key: string) => encodeURIComponent(key);
const finalPath = (key: string) => `${ROOT}${safeKey(key)}.json`;
const operations = new Map<string, Promise<unknown>>();
let maintenance: Promise<unknown> | null = null;

/** Global startup inventory lease: drain all existing per-package operations
 * and fence new ones until the read-only inventory/safe deletion completes. */
export async function withNativePackageMaintenance<T>(work: () => Promise<T>): Promise<T> {
  if (maintenance) { await maintenance.catch(() => undefined); return withNativePackageMaintenance(work); }
  const pending = [...operations.values()];
  const next = Promise.all(pending.map(operation => operation.catch(() => undefined))).then(work);
  maintenance = next;
  try { return await next; } finally { if (maintenance === next) maintenance = null; }
}

// A reader must not try to recover the backup while an in-process writer is
// deliberately between the two native moves. Cold-start recovery uses the same lock.
function withPackageLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = operations.get(key) ?? Promise.resolve();
  const barrier = maintenance;
  const next = Promise.all([previous.catch(() => undefined), barrier?.catch(() => undefined)]).then(operation);
  operations.set(key, next);
  const release = () => { if (operations.get(key) === next) operations.delete(key); };
  void next.then(release, release);
  return next;
}

const ensureRoot = async (): Promise<void> => {
  const info = await FileSystem.getInfoAsync(ROOT);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(ROOT, { intermediates: true });
  }
};

async function transactionFiles(key: string) {
  const info = await FileSystem.getInfoAsync(ROOT);
  if (!info.exists) return [];
  // Expo lists literal filenames. Escape them only when creating a file URI.
  const prefix = `${key}.`;
  const candidates = (await FileSystem.readDirectoryAsync(ROOT))
    .filter(name => name.startsWith(prefix))
    .flatMap(name => {
      const match = /^(\d+)-[a-z0-9]+\.(backup|staging)\.json$/.exec(name.slice(prefix.length));
      return match ? [{ name, path: `${ROOT}${encodeURIComponent(name)}`, timestamp: Number(match[1]), kind: match[2] }] : [];
    });
  if (!candidates.length) return [];
  // A different source ID may itself end in a transaction-shaped suffix.
  const canonical = new Set((await readManifestStrict()).map(item => `${item.key}.json`));
  return candidates.filter(file => !canonical.has(file.name));
}

async function readVerified<T>(path: string): Promise<OfflinePackagePayload<T> | null> {
  const info = await FileSystem.getInfoAsync(path);
  if (!info.exists || info.isDirectory) return null;
  const raw = await FileSystem.readAsStringAsync(path);
  try {
    const parsed = JSON.parse(raw) as OfflinePackagePayload<T>;
    return parsed?.schemaVersion === 1 && 'snapshot' in parsed && Array.isArray(parsed.assets) ? parsed : null;
  } catch {
    return null;
  }
}

async function recoverBackup<T>(key: string): Promise<OfflinePackagePayload<T> | null> {
  const backups = (await transactionFiles(key)).filter(file => file.kind === 'backup')
    .sort((left, right) => right.timestamp - left.timestamp);
  for (const backup of backups) {
    const payload = await readVerified<T>(backup.path).catch(() => null);
    if (!payload) continue;
    // Never use an uncommitted staging file. Only a verified backup can be
    // returned, and a failed recovery move leaves that backup intact for retry.
    const destination = finalPath(key);
    const finalInfo = await FileSystem.getInfoAsync(destination);
    if (!finalInfo.exists) {
      await FileSystem.moveAsync({ from: backup.path, to: destination }).catch(() => undefined);
    }
    return payload;
  }
  return null;
}

async function cleanupTransactions(key: string, strict: boolean): Promise<void> {
  const files = await transactionFiles(key);
  for (const file of files) {
    const removing = FileSystem.deleteAsync(file.path, { idempotent: true });
    if (strict) await removing;
    else await removing.catch(() => undefined);
  }
}

const packageStore: OfflinePackageStore = {
  async read<T>(key: string): Promise<OfflinePackagePayload<T> | null> {
    return withPackageLock(key, async () => {
      try {
        return await readVerified<T>(finalPath(key)) ?? await recoverBackup<T>(key);
      } catch {
        // A storage read exception is not evidence that the final file is absent.
        return null;
      }
    });
  },

  async write<T>(key: string, payload: OfflinePackagePayload<T>) {
    return withPackageLock(key, async () => {
      await ensureRoot();
      const destination = finalPath(key);
      const transactionId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const staging = `${ROOT}${safeKey(key)}.${transactionId}.staging.json`;
      const backup = `${ROOT}${safeKey(key)}.${transactionId}.backup.json`;
      const raw = JSON.stringify(payload);
      let hasBackup = false;

      try {
        await FileSystem.writeAsStringAsync(staging, raw);
        const stagedInfo = await FileSystem.getInfoAsync(staging);
        if (!stagedInfo.exists || stagedInfo.isDirectory || !await readVerified<T>(staging)) {
          throw new Error('OFFLINE_PACKAGE_STAGING_FAILED');
        }
        const currentInfo = await FileSystem.getInfoAsync(destination);
        if (currentInfo.exists && !currentInfo.isDirectory) {
          await FileSystem.moveAsync({ from: destination, to: backup });
          hasBackup = true;
        }
        await FileSystem.moveAsync({ from: staging, to: destination });

        // The atomic move succeeded and the verified staged bytes are now the
        // canonical copy; only now may the old transaction files be discarded.
        await cleanupTransactions(key, false).catch(() => undefined);
        return {
          bytes: typeof stagedInfo.size === 'number' ? stagedInfo.size : utf8ByteLength(raw),
          includesAssetBytes: false,
        };
      } catch (error) {
        await FileSystem.deleteAsync(staging, { idempotent: true }).catch(() => undefined);
        if (hasBackup) {
          await FileSystem.moveAsync({ from: backup, to: destination }).catch(() => undefined);
        }
        throw error;
      }
    });
  },

  async remove(key: string): Promise<void> {
    return withPackageLock(key, async () => {
      // Do not allow cold-start recovery to resurrect an explicitly removed
      // package. Leave the final file in place if transaction cleanup fails.
      await cleanupTransactions(key, true);
      await FileSystem.deleteAsync(finalPath(key), { idempotent: true });
    });
  },
};

export default packageStore;
