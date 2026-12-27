import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

type CacheableRequestOptions = {
  method?: string;
  headers?: HeadersInit | null;
};

export type PublicStalePayloadMeta = {
  savedAt: string;
  sourceEndpoint: string;
};

type PublicStaleCacheEntry<T> = PublicStalePayloadMeta & {
  payload: T;
};

const CACHE_VERSION = 1;
const CACHE_PREFIX = `public_stale_v${CACHE_VERSION}:`;
const STALE_META = Symbol.for('metravel.publicStalePayloadMeta');

const hasAuthorizationHeader = (headers?: HeadersInit | null): boolean => {
  if (!headers) return false;

  if (headers instanceof Headers) {
    return headers.has('Authorization') || headers.has('authorization');
  }

  if (Array.isArray(headers)) {
    return headers.some(([key]) => String(key).toLowerCase() === 'authorization');
  }

  return Object.keys(headers).some((key) => key.toLowerCase() === 'authorization');
};

const normalizeValue = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export const normalizePublicStaleEndpoint = (endpoint: string): string => {
  const raw = String(endpoint || '').trim();
  if (!raw) return '';

  try {
    const url = new URL(raw, 'https://metravel.local');
    const params = Array.from(url.searchParams.entries())
      .map(([key, value]) => [normalizeValue(key), normalizeValue(value)] as const)
      .sort(([leftKey, leftValue], [rightKey, rightValue]) => {
        if (leftKey === rightKey) return leftValue.localeCompare(rightValue);
        return leftKey.localeCompare(rightKey);
      });
    const query = params
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
      .join('&');
    return `${url.pathname}${query ? `?${query}` : ''}`;
  } catch {
    return raw;
  }
};

const getCacheKey = (endpoint: string): string => {
  return `${CACHE_PREFIX}${normalizePublicStaleEndpoint(endpoint)}`;
};

export const isPublicStaleCacheAvailable = (): boolean => Platform?.OS !== 'web';

export const isCacheablePublicGet = (
  endpoint: string,
  options: CacheableRequestOptions = {},
): boolean => {
  const method = String(options.method || 'GET').toUpperCase();
  return Boolean(endpoint) && method === 'GET' && !hasAuthorizationHeader(options.headers);
};

export const isRecoverablePublicStaleError = (error: unknown): boolean => {
  const errorName = error instanceof Error ? error.name : '';
  const errorMessage = error instanceof Error ? error.message : String(error ?? '');
  if (
    errorName === 'AbortError' ||
    /\b(aborted|cancell?ed)\b/i.test(errorMessage)
  ) {
    return false;
  }

  const rawStatus =
    (error as { status?: unknown } | null)?.status ??
    (error as { response?: { status?: unknown } } | null)?.response?.status;
  const status = Number(rawStatus);
  if (Number.isFinite(status)) return status === 0 || status >= 500;

  return /failed to fetch|network request failed|network failed|timeout/i.test(errorMessage);
};

export const markPublicStalePayload = <T>(payload: T, meta: PublicStalePayloadMeta): T => {
  if (!payload || (typeof payload !== 'object' && typeof payload !== 'function')) return payload;

  try {
    Object.defineProperty(payload as object, STALE_META, {
      configurable: true,
      enumerable: false,
      value: meta,
    });
  } catch {
    // Non-extensible payloads still remain usable; the UI just won't show a banner.
  }

  return payload;
};

export const getPublicStalePayloadMeta = (payload: unknown): PublicStalePayloadMeta | null => {
  if (!payload || (typeof payload !== 'object' && typeof payload !== 'function')) return null;
  return ((payload as Record<symbol, PublicStalePayloadMeta | undefined>)[STALE_META]) ?? null;
};

// Automatic public fallback only. Explicit offline downloads have different keys
// and must never be enumerated as eviction candidates.
const MANIFEST_KEY = `public_stale_manifest_v${CACHE_VERSION}`;
const MAX_ENTRIES = 64;
const MAX_BYTES = 1024 * 1024;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
type ManifestEntry = { key: string; savedAt: number; bytes: number };
let storageTail: Promise<unknown> = Promise.resolve();
const serializeStorage = <T>(operation: () => Promise<T>): Promise<T> => {
  const result = storageTail.then(operation);
  storageTail = result.catch(() => undefined);
  return result;
};

// RN does not guarantee a DOM TextEncoder. JSON strings and key sizes are
// counted in UTF-8 bytes, including astral characters and storage metadata.
const byteLength = (value: string): number => {
  let bytes = 0;
  for (const character of value) {
    const code = character.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
};
const ownKey = (key: string) => key.startsWith(CACHE_PREFIX) && key.length > CACHE_PREFIX.length;
const isFresh = (savedAt: number, now: number) =>
  Number.isFinite(savedAt) && savedAt <= now && now - savedAt < TTL_MS;
const encodeManifest = (entries: ManifestEntry[]) => JSON.stringify({ version: CACHE_VERSION, entries });
const withinBudget = (entries: ManifestEntry[]) => entries.length <= MAX_ENTRIES &&
  entries.reduce((sum, entry) => sum + entry.bytes, 0) + byteLength(MANIFEST_KEY + encodeManifest(entries)) <= MAX_BYTES;

const parseEntry = <T>(key: string, raw: string, now: number): PublicStaleCacheEntry<T> | null => {
  try {
    const entry = JSON.parse(raw) as Partial<PublicStaleCacheEntry<T>>;
    if (!entry || !entry.payload || typeof entry.savedAt !== 'string' || typeof entry.sourceEndpoint !== 'string' ||
      !entry.sourceEndpoint || CACHE_PREFIX + entry.sourceEndpoint !== key || !isFresh(Date.parse(entry.savedAt), now)) return null;
    return entry as PublicStaleCacheEntry<T>;
  } catch {
    return null;
  }
};

const trim = (entries: ManifestEntry[], now: number): ManifestEntry[] => {
  // Newest first; stable input order breaks same-millisecond ties.
  const kept = entries.filter(entry => isFresh(entry.savedAt, now)).sort((a, b) => b.savedAt - a.savedAt);
  while (!withinBudget(kept)) kept.pop();
  return kept;
};
const removeKeys = async (keys: string[]) => {
  for (let i = 0; i < keys.length; i += 32) await AsyncStorage.multiRemove(keys.slice(i, i + 32));
};
const writeManifest = (entries: ManifestEntry[]) => AsyncStorage.setItem(MANIFEST_KEY, encodeManifest(entries));
const markManifestDirty = () => AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify({ dirty: true }));
const removeEvicted = (all: ManifestEntry[], kept: ManifestEntry[]) => {
  const retained = new Set(kept.map(entry => entry.key));
  return removeKeys(all.filter(entry => !retained.has(entry.key)).map(entry => entry.key));
};

const rebuildManifest = async (now: number, knownKeys?: string[]): Promise<ManifestEntry[]> => {
  const keys = knownKeys ?? (await AsyncStorage.getAllKeys()).filter(ownKey);
  let kept: ManifestEntry[] = [];
  for (let i = 0; i < keys.length; i += 32) {
    const expired: string[] = [];
    const entries: ManifestEntry[] = [];
    for (const [key, raw] of await AsyncStorage.multiGet(keys.slice(i, i + 32))) {
      const entry = raw && parseEntry(key, raw, now);
      if (!entry || raw === null) expired.push(key);
      else entries.push({ key, savedAt: Date.parse(entry.savedAt), bytes: byteLength(key + raw) });
    }
    const candidates = [...kept, ...entries];
    kept = trim(candidates, now);
    await removeKeys(expired);
    await removeEvicted(candidates, kept);
  }
  await writeManifest(kept);
  return kept;
};

const loadManifest = async (now: number, reconcileInventory = false): Promise<ManifestEntry[]> => {
  const raw = await AsyncStorage.getItem(MANIFEST_KEY);
  let parsed: { version?: number; dirty?: boolean; entries?: ManifestEntry[] } | null = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { /* Rebuild interrupted or corrupt manifest. */ }
  const entries = parsed?.entries;
  if (parsed?.version !== CACHE_VERSION || parsed.dirty || !Array.isArray(entries) || entries.length > MAX_ENTRIES ||
    !entries.every(entry => entry && typeof entry.key === 'string' && ownKey(entry.key) &&
      Number.isFinite(entry.savedAt) && Number.isSafeInteger(entry.bytes) && entry.bytes > 0) ||
    new Set(entries.map(entry => entry.key)).size !== entries.length || !withinBudget(entries)) {
    return rebuildManifest(now);
  }
  if (reconcileInventory || entries.some(entry => !isFresh(entry.savedAt, now))) {
    // An older writer can add or overwrite a payload without updating the
    // manifest. Reconcile our own keys and actual values before any write or
    // expiry eviction: an expired manifest timestamp may describe a fresh
    // payload that a legacy writer has since refreshed.
    const keys = (await AsyncStorage.getAllKeys()).filter(ownKey);
    const indexed = new Map(entries.map(entry => [entry.key, entry]));
    let mismatch = keys.length !== indexed.size || keys.some(key => !indexed.has(key));
    // Healthy inventory is already capped at 64 entries and 1 MiB. Read small
    // batches to avoid retaining old or oversized raw data, and stop on error.
    for (let i = 0; !mismatch && i < keys.length; i += 8) {
      const batch = await AsyncStorage.multiGet(keys.slice(i, i + 8));
      mismatch = batch.length !== Math.min(8, keys.length - i) || batch.some(([key, raw]) => {
        const meta = indexed.get(key);
        if (!meta || raw === null || raw.length > meta.bytes || byteLength(key + raw) !== meta.bytes) return true;
        const actual = parseEntry(key, raw, now);
        return !actual || Date.parse(actual.savedAt) !== meta.savedAt;
      });
    }
    if (mismatch) {
      await markManifestDirty();
      return rebuildManifest(now, keys);
    }
  }
  const kept = trim(entries, now);
  if (kept.length !== entries.length) {
    await markManifestDirty();
    await removeEvicted(entries, kept);
    await writeManifest(kept);
  }
  return kept;
};

export async function savePublicStalePayload<T>(
  endpoint: string,
  payload: T,
  options: CacheableRequestOptions = {},
): Promise<void> {
  if (!isPublicStaleCacheAvailable() || !isCacheablePublicGet(endpoint, options) || !payload) return;

  try {
    await serializeStorage(async () => {
      const now = Date.now();
      const key = getCacheKey(endpoint);
      if (!ownKey(key)) return;
      const entry: PublicStaleCacheEntry<T> = {
        payload,
        savedAt: new Date(now).toISOString(),
        sourceEndpoint: normalizePublicStaleEndpoint(endpoint),
      };
      const raw = JSON.stringify(entry);
      const meta = { key, savedAt: now, bytes: byteLength(key + raw) };
      const old = await loadManifest(now, true);
      // Do not evict valid entries attempting to cache a single oversized item.
      if (!withinBudget([meta])) return;
      const candidates = [meta, ...old.filter(item => item.key !== key)];
      const kept = trim(candidates, now);
      await markManifestDirty();
      await removeEvicted(old, kept);
      await AsyncStorage.setItem(key, raw);
      await writeManifest(kept);
    });
  } catch {
    // Cache writes are best effort and must never block fresh public data.
    // A dirty manifest is rebuilt on the next access, including after a crash.
  }
}

export async function readPublicStalePayload<T>(
  endpoint: string,
): Promise<(T & object) | null> {
  if (!isPublicStaleCacheAvailable() || !endpoint) return null;

  try {
    return await serializeStorage(async () => {
      const now = Date.now();
      const key = getCacheKey(endpoint);
      if (!ownKey(key)) return null;
      // A temporary manifest write failure must not hide a still-valid fallback.
      let entries: ManifestEntry[] | undefined;
      try { entries = await loadManifest(now); } catch { /* Best effort; validate the payload below. */ }
      let raw = await AsyncStorage.getItem(key);
      if (raw && entries && !entries.some(item => item.key === key && item.bytes === byteLength(key + raw!))) {
        // A legacy writer (e.g. downgrade) or interrupted migration may leave
        // a real payload absent from an otherwise well-formed manifest.
        try {
          await markManifestDirty();
          await rebuildManifest(now);
          raw = await AsyncStorage.getItem(key);
        } catch { /* Best effort; individual validation still applies. */ }
      }
      if (!raw) return null;
      const entry = parseEntry<T>(key, raw, now);
      if (!entry || !withinBudget([{ key, savedAt: Date.parse(entry.savedAt), bytes: byteLength(key + raw) }])) return null;
      return markPublicStalePayload(entry.payload, {
        savedAt: entry.savedAt,
        sourceEndpoint: entry.sourceEndpoint,
      }) as T & object;
    });
  } catch {
    return null;
  }
}
