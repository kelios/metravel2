import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { QueryClient } from '@tanstack/react-query';
import { getActiveQueryClient } from '@/api/activeQueryClient';
import type { ApiQuestBundle } from '@/api/questTypes';
import { ApiError } from '@/api/clientErrors';
import { asQuestUpgradeError, isAuthoritativeQuestBundleDenial, QuestClientUpgradeRequiredError, QUEST_UPGRADE_CODE, readQuestUpgradeRequirement } from '@/api/questProtocol';
import { offlineCatalog } from './offlineCatalog';

// Package namespace, not locale or account. One bounded, non-secret record per
// actual cached quest; do not silently evict a known denial to make space.
export const QUEST_BUNDLE_DENIAL_PREFIX = 'quest-bundle:denial:v1:';
const MAX_MARKERS = 128;
const MAX_ID_LENGTH = 160;
const MAX_RECORD_LENGTH = 256;
const isServer = () => Platform.OS === 'web' && typeof window === 'undefined';
type Marker = { version: 1; generation: string; kind: 'pending' | 'denied'; status?: number; minimumProtocol?: number };
const deferred = new Map<string, Marker>();
let deferredOverflow = false;
function rememberDeferred(id: string, marker: Marker) {
  if (!deferred.has(id) && deferred.size >= MAX_MARKERS) { deferredOverflow = true; return; }
  deferred.set(id, marker);
}
const operations = new Map<string, Promise<unknown>>();
let sequence = 0;
let markerWrites: Promise<unknown> = Promise.resolve();
const generation = () => `${Date.now().toString(36)}-${(++sequence).toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Exact public slug, with the route's percent-encoding decoded once. */
export function questPackageIdentity(value: string): string {
  const id = decodeURIComponent(String(value ?? '').trim());
  if (!id || id.length > MAX_ID_LENGTH || id === '.' || id === '..' || !/^[\p{L}\p{N}_.~-]+$/u.test(id)) {
    throw new Error('Invalid public quest package identity');
  }
  return id;
}
const markerKey = (id: string) => `${QUEST_BUNDLE_DENIAL_PREFIX}${encodeURIComponent(id)}`;
export const questBundleDenialKey = (questId: string) => markerKey(questPackageIdentity(questId));
const legacyKey = (id: string) => `quest-bundle:${id}`;
const storageFailure = () => new ApiError(426, 'Quest package validation unavailable');

function decodeMarker(raw: string | null): Marker | null {
  if (raw == null) return null;
  if (raw.length > MAX_RECORD_LENGTH) throw storageFailure();
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw storageFailure(); }
  const marker = value as Partial<Marker> | null;
  if (marker?.version !== 1 || typeof marker.generation !== 'string' || !/^[a-z0-9-]{1,64}$/.test(marker.generation)) throw storageFailure();
  if (marker.kind === 'pending') return { version: 1, generation: marker.generation, kind: 'pending' };
  if (marker.kind !== 'denied' || !Number.isInteger(marker.status) || marker.status! < 400 || marker.status! >= 500) throw storageFailure();
  if (marker.minimumProtocol !== undefined && (marker.status !== 426 || !Number.isSafeInteger(marker.minimumProtocol) || marker.minimumProtocol < 2)) throw storageFailure();
  return { version: 1, generation: marker.generation, kind: 'denied', status: marker.status, ...(marker.minimumProtocol === undefined ? {} : { minimumProtocol: marker.minimumProtocol }) };
}

async function durableMarker(id: string): Promise<Marker | null> {
  try { return decodeMarker(await AsyncStorage.getItem(markerKey(id))); }
  catch { throw storageFailure(); }
}

function persistMarker(id: string, marker: Marker): Promise<void> {
  // Count + write must also serialize across different package keys so two
  // simultaneous denials cannot each consume the final capacity slot.
  const write = async () => {
    if (!await durableMarker(id)) {
      const keys = await AsyncStorage.getAllKeys();
      if (keys.filter(key => key.startsWith(QUEST_BUNDLE_DENIAL_PREFIX)).length >= MAX_MARKERS) throw storageFailure();
    }
    await AsyncStorage.setItem(markerKey(id), JSON.stringify(marker));
    if ((await durableMarker(id))?.generation !== marker.generation) throw storageFailure();
  };
  const next = markerWrites.catch(() => undefined).then(() => {
    const locks = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.locks : undefined;
    return locks ? locks.request('metravel-quest-validation-marker-capacity', write) : write();
  });
  markerWrites = next;
  return next;
}

async function hasPackage(id: string): Promise<boolean> {
  // The legacy cache and the OfflineCatalog index are both durable package
  // sources. A read failure is not proof of absence.
  try {
    if (await AsyncStorage.getItem(legacyKey(id)) != null) return true;
    return await offlineCatalog.hasPublicQuestPackageForValidation(id);
  } catch { throw storageFailure(); }
}

function markerError(marker: Marker): ApiError | QuestClientUpgradeRequiredError {
  if (marker.kind === 'denied' && marker.minimumProtocol !== undefined) {
    return new QuestClientUpgradeRequiredError({ code: QUEST_UPGRADE_CODE, minimum_protocol: marker.minimumProtocol });
  }
  return new ApiError(marker.status ?? 426, 'Quest package requires live validation');
}

export async function readQuestBundleDenial(questId: string): Promise<ApiError | QuestClientUpgradeRequiredError | null> {
  if (isServer()) return null;
  const id = questPackageIdentity(questId);
  const marker = deferred.get(id) ?? await durableMarker(id);
  return marker ? markerError(marker) : deferredOverflow ? storageFailure() : null;
}

function serialize<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const run = () => {
    // Current web tabs with Web Locks share the same per-package validation
    // lease; native uses the single-process queue. Older web clients without
    // this capability still compare durable marker generations before clearing.
    const locks = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.locks : undefined;
    return locks ? locks.request(`metravel-quest-validation:${id}`, operation) : operation();
  };
  const next = (operations.get(id) ?? Promise.resolve()).catch(() => undefined).then(run);
  operations.set(id, next);
  const release = () => { if (operations.get(id) === next) operations.delete(id); };
  void next.then(release, release);
  return next;
}

/** A denied write is kept in memory and retried before any app-controlled reload. */
async function recordDeniedUnlocked(id: string, error: unknown, cached: boolean, mayRetire: () => boolean = () => true): Promise<void> {
  const upgrade = readQuestUpgradeRequirement(error);
  const status = (error as { status?: number }).status;
  if (!Number.isInteger(status) || status! < 400 || status! >= 500) return;
  const marker: Marker = { version: 1, generation: generation(), kind: 'denied', status, ...(upgrade ? { minimumProtocol: upgrade.minimum_protocol } : {}) };
  rememberDeferred(id, marker);
  const client = getActiveQueryClient();
  if (client && mayRetire()) retireQuestBundleQueries(client, id, markerError(marker));
  try {
    if (!cached && !await hasPackage(id)) return;
    await persistMarker(id, marker);
    if (deferred.get(id) === marker) deferred.delete(id);
  } catch {
    // The pre-dispatch pending marker still prevents a forced reload from
    // serving this package. Keep the exact typed denial in memory for retry.
  }
}

export async function recordQuestBundleDenial(questId: string, error: unknown, mayRetire?: () => boolean): Promise<void> {
  if (isServer()) return;
  const id = questPackageIdentity(questId);
  await serialize(id, async () => recordDeniedUnlocked(id, error, false, mayRetire));
}

export async function ensureQuestBundleDenialDurable(questId: string): Promise<void> {
  if (isServer()) return;
  const id = questPackageIdentity(questId);
  await serialize(id, async () => {
    const marker = deferred.get(id);
    if (!marker) {
      if (deferredOverflow || (await hasPackage(id) && !await durableMarker(id))) throw storageFailure();
      return;
    }
    if (!await hasPackage(id) && !await durableMarker(id)) return;
    await persistMarker(id, marker);
    if (deferred.get(id) === marker) deferred.delete(id);
  });
}

export type QuestBundleValidation = {
  denied: (error: unknown) => Promise<void>;
  transient: () => Promise<void>;
  live: (confirmedQuestId: string, assertCurrent?: () => void) => Promise<void>;
};

/** Only a live bundle response can revoke the public package. Transport
 * failures release this attempt's fence while retaining any prior denial. */
export async function handleQuestBundleFailure(validation: QuestBundleValidation, error: unknown): Promise<void> {
  const denial = asQuestUpgradeError(error) ?? error;
  if (isAuthoritativeQuestBundleDenial(denial)) {
    await validation.denied(denial);
    throw denial;
  }
  await validation.transient();
}

/** Serialize validation per public package across locale requests. The
 * write-ahead fence protects an existing package if a definitive rejection's
 * subsequent storage write fails or the process is interrupted. No write when
 * neither a package nor a marker exists. */
export function withQuestBundleValidation<T>(questId: string, work: (validation: QuestBundleValidation) => Promise<T>): Promise<T> {
  if (isServer()) return work({ denied: async () => {}, transient: async () => {}, live: async () => {} });
  const id = questPackageIdentity(questId);
  return serialize(id, async () => {
    const before = await durableMarker(id);
    const cached = Boolean(before) || await hasPackage(id);
    let pending = before;
    let createdPending = false;
    if (cached && !before) {
      pending = { version: 1, generation: generation(), kind: 'pending' };
      try { await persistMarker(id, pending); } catch { throw storageFailure(); }
      createdPending = true;
    }
    const clearIfCurrent = async (assertCurrent?: () => void) => {
      assertCurrent?.();
      const current = await durableMarker(id);
      assertCurrent?.();
      if (current?.generation === pending?.generation && current) {
        await AsyncStorage.removeItem(markerKey(id));
        if ((await durableMarker(id))?.generation === current.generation) throw storageFailure();
      }
    };
    const memoryBefore = deferred.get(id);
    return work({
      denied: error => recordDeniedUnlocked(id, error, cached),
      transient: async () => {
        // Clear only the pending marker this exact attempt created. An older
        // pending/denied record may reflect an interrupted or denied request.
        if (createdPending && !memoryBefore && !deferred.has(id) && !deferredOverflow) await clearIfCurrent();
      },
      live: async (confirmedQuestId, assertCurrent) => {
        if (questPackageIdentity(confirmedQuestId) !== id) return;
        await clearIfCurrent(assertCurrent);
        assertCurrent?.();
        if (deferred.get(id) === memoryBefore) deferred.delete(id);
      },
    });
  });
}

/** Test-only: simulate a new process without touching any durable marker. */
export function __resetQuestBundleDenialProcessForTests(): void {
  deferred.clear();
  deferredOverflow = false;
}

/** Retire exact public-package aliases across all warm locale query observers.
 * Store only the public local storage namespace on a typed upgrade error. */
export function retireQuestBundleQueries(client: QueryClient, questId: string, error: unknown, activeKey?: readonly unknown[]): void {
  const id = questPackageIdentity(questId);
  const upgrade = readQuestUpgradeRequirement(error);
  const status = (error as { status?: number } | null)?.status ?? 426;
  for (const query of client.getQueryCache().findAll({ predicate: candidate => {
    const key = candidate.queryKey;
    if (key[0] !== 'quest-bundle' || typeof key[1] !== 'string') return false;
    try { return questPackageIdentity(key[1]) === id; } catch { return false; }
  } })) {
    const cached = query.state.data as ApiQuestBundle | undefined;
    const previousError = query.state.error as QuestClientUpgradeRequiredError | null;
    const publicBase = cached?.storage_key ?? previousError?.draftStorageBase;
    const isActive = activeKey && JSON.stringify(query.queryKey) === JSON.stringify(activeKey);
    if (isActive) {
      query.setState({ data: undefined, dataUpdatedAt: 0 });
    } else {
      const denied = upgrade ? new QuestClientUpgradeRequiredError(upgrade, publicBase) : new ApiError(status, 'Quest bundle access denied');
      query.setState({ data: undefined, dataUpdatedAt: 0, status: 'error', error: denied, errorUpdatedAt: Date.now() });
    }
  }
}
