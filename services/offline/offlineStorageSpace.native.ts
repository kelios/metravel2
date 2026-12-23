import { getFreeDiskStorageAsync } from 'expo-file-system/legacy';

/** Actual device free-space estimate, not the size or quota of our own catalog. */
export async function readAvailableOfflineStorageBytes(): Promise<number | null> {
  try {
    const bytes = await getFreeDiskStorageAsync();
    return Number.isFinite(bytes) && bytes >= 0 ? Math.floor(bytes) : null;
  } catch { return null; }
}
