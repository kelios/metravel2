import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OfflinePackageManifest } from './types';

export const MANIFEST_KEY = 'offline-catalog:manifest:v1';

export const isValidManifest = (value: unknown): value is OfflinePackageManifest => {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<OfflinePackageManifest>;
  return item.schemaVersion === 1
    && typeof item.key === 'string'
    && typeof item.sourceId === 'string'
    && typeof item.route === 'string'
    && typeof item.title === 'string'
    && ['travel', 'article', 'quest', 'game', 'map-region'].includes(String(item.type))
    && ['downloading', 'ready', 'failed'].includes(String(item.status));
};

export const isStrictlyValidManifest = (row: unknown): row is OfflinePackageManifest => {
  if (!isValidManifest(row)) return false;
  const validTime = (time: unknown) => typeof time === 'number' && Number.isFinite(time) && time >= 0;
  return Boolean(row.key.trim()) && (row.authScope === 'public' || /^user:[^\s:]+$/.test(row.authScope ?? ''))
    && typeof row.pinned === 'boolean' && typeof row.includePhotos === 'boolean'
    && validTime(row.savedAt) && validTime(row.lastOpenedAt) && (row.updatedAt === null || validTime(row.updatedAt))
    && typeof row.bytes === 'number' && Number.isFinite(row.bytes) && row.bytes >= 0
    && Number.isSafeInteger(row.assetCount) && row.assetCount >= 0
    && (row.etag === null || typeof row.etag === 'string');
};

/** Only a successful, explicitly empty read is absence. A malformed row,
 * duplicate key or temporary read failure is not a license to overwrite the
 * catalog or inventory apparently orphaned user downloads (#4765). */
export async function readManifestStrict(): Promise<OfflinePackageManifest[]> {
  const raw = await AsyncStorage.getItem(MANIFEST_KEY);
  if (raw === null) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('OFFLINE_MANIFEST_INVALID'); }
  if (!Array.isArray(parsed) || !parsed.every(isStrictlyValidManifest)
    || new Set(parsed.map(item => item.key)).size !== parsed.length) {
    throw new Error('OFFLINE_MANIFEST_INVALID');
  }
  return parsed;
}
