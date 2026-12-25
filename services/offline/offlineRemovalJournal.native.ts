import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OfflineRemovalIntent } from './offlineRemovalJournal.types';
export type { OfflineRemovalIntent } from './offlineRemovalJournal.types';
import type { OfflineStoredAsset } from './types';
import { utf8ByteLength } from './byteLength';

const JOURNAL_KEY = 'offline-catalog:removal-intents:v1';
const MAX_INTENTS = 64;
const MAX_JOURNAL_BYTES = 256 * 1024;
const GENERATION = /^\d{10,16}-[a-z0-9]+$/;
const ASSET_FILE = /^\d+(?:\.[a-z0-9]+)?$/i;
const ASSET_ROOT_SUFFIX = 'offline-content/v1/assets/';
const safeJournalKey = (key: string) => Boolean(key.trim()) && key !== '.' && key !== '..' &&
  !Array.from(key).some(char => char === '/' || char === '\\' || char === '%' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);

/** Only exact known package-generation files qualify for replay. A legacy,
 * external or malformed URI cannot turn a durable intent into a filesystem
 * deletion outside its package; native orphan inventory handles old debris. */
function isOwnedAsset(key: string, value: unknown): value is OfflineStoredAsset {
  if (!safeJournalKey(key) || !value || typeof value !== 'object') return false;
  const asset = value as Partial<OfflineStoredAsset>;
  if (typeof asset.id !== 'string' || typeof asset.uri !== 'string' || !Number.isSafeInteger(asset.bytes) || (asset.bytes ?? -1) < 0 ||
    !asset.uri.startsWith('file://') || /[?#]/.test(asset.uri)) return false;
  const directory = FileSystem.documentDirectory;
  if (!directory) return false;
  const root = directory + ASSET_ROOT_SUFFIX;
  if (!asset.uri.startsWith(root)) return false;
  const parts = asset.uri.slice(root.length).split('/');
  return parts.length === 3 && parts[0] === encodeURIComponent(key) && GENERATION.test(parts[1]) && ASSET_FILE.test(parts[2]);
}
export function ownedRemovalAssets(key: string, assets: readonly OfflineStoredAsset[]): OfflineStoredAsset[] {
  return assets.filter(asset => isOwnedAsset(key, asset)).map(({ uri, bytes }) => ({ id: '', uri, bytes }));
}
/** Unlike ordinary best-effort cleanup, durable replay must confirm every
 * exact owned file absent before clearing its intent. Never delete a parent
 * directory: another generation or unrelated bytes can coexist beneath it. */
export async function removeNativeRemovalAssets(key: string, assets: readonly OfflineStoredAsset[]): Promise<void> {
  if (!safeJournalKey(key) || !assets.every(asset => isOwnedAsset(key, asset) && asset.id === ''))
    throw new Error('OFFLINE_REMOVAL_JOURNAL_INVALID');
  for (const uri of new Set(assets.map(asset => asset.uri))) {
    const before = await FileSystem.getInfoAsync(uri);
    if (before.exists === false) continue;
    if (before.exists !== true || before.isDirectory !== false)
      throw new Error('OFFLINE_REMOVAL_ASSET_NOT_FILE');
    await FileSystem.deleteAsync(uri, { idempotent: true });
    const after = await FileSystem.getInfoAsync(uri);
    if (after.exists !== false) throw new Error('OFFLINE_REMOVAL_ASSET_DELETE_UNCONFIRMED');
  }
}
function isIntent(value: unknown): value is OfflineRemovalIntent {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<OfflineRemovalIntent>;
  if (row.version !== 1 || typeof row.key !== 'string' || !safeJournalKey(row.key) || typeof row.manifestIdentity !== 'string' ||
    !row.manifestIdentity || !Array.isArray(row.assets)) return false;
  let identity: unknown;
  try { identity = JSON.parse(row.manifestIdentity); } catch { return false; }
  if (!Array.isArray(identity) || identity.length !== 12 || identity[0] !== row.key ||
    typeof identity[3] !== 'string' || (identity[3] !== 'public' && !/^user:[^\s:]+$/.test(identity[3]))) return false;
  return row.assets.every(asset => isOwnedAsset(row.key!, asset) && asset.id === '');
}
function validate(raw: string): OfflineRemovalIntent[] {
  if (utf8ByteLength(raw) > MAX_JOURNAL_BYTES) throw new Error('OFFLINE_REMOVAL_JOURNAL_LIMIT');
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length > MAX_INTENTS || !parsed.every(isIntent) ||
    new Set(parsed.map(row => row.key)).size !== parsed.length) throw new Error('OFFLINE_REMOVAL_JOURNAL_INVALID');
  return parsed;
}
export async function readNativeRemovalIntents(): Promise<OfflineRemovalIntent[]> {
  const raw = await AsyncStorage.getItem(JOURNAL_KEY);
  return raw === null ? [] : validate(raw);
}
export async function writeNativeRemovalIntents(intents: readonly OfflineRemovalIntent[]): Promise<void> {
  const raw = JSON.stringify(intents);
  validate(raw);
  await AsyncStorage.setItem(JOURNAL_KEY, raw);
}
