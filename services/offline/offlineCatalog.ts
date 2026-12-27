import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import packageStore from './packageStore';
import offlineAssets, { finishNativeOfflineStartupSweep } from './offlineAssets';
import { canClearTemporaryOffline } from './offlineLibraryView';
import { offlineOperations } from './offlineOperations';
import { devWarn } from '@/utils/logger';
import { OfflinePackageRollbackUncertain } from './offlinePackageTransaction';
import { readNativeRemovalIntents, writeNativeRemovalIntents, ownedRemovalAssets, removeNativeRemovalAssets, type OfflineRemovalIntent } from './offlineRemovalJournal';
import type {
  OfflineAuthScope,
  OfflinePackageManifest,
  OfflinePackagePayload,
  OfflineStorageSummary,
  SaveOfflinePackageInput,
} from './types';

const MANIFEST_KEY = 'offline-catalog:manifest:v1';
// Bulk deletion needs exclusive coordination with every tab (including
// old cached clients) and pre-save downloads. Native has one catalog queue;
// web cannot guarantee that exclusivity across deployed app versions yet.
export const canClearTemporaryOfflineSafely = () => Platform.OS !== 'web';
const MAX_RECENT_ITEMS = 20;
const MAX_RECENT_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_RECENT_BYTES = 100 * 1024 * 1024;
const SENSITIVE_PUBLIC_KEYS = /^(authorization|password|secret|token|access_token|refresh_token)$/i;

type CatalogListener = () => void;
export type OfflinePackageMutationScope = Readonly<{
  expectedManifestJson: string;
  currentUserId: string | number | null | undefined;
  isCurrent: () => boolean;
}>;
// `begin` is claimed only at the first irreversible native side effect.
// A successful no-op preflight must not consume a captured authorization.
type BeforePackageRemoval = (canStart: () => boolean, begin: () => boolean) => Promise<boolean>;

const isValidManifest = (value: unknown): value is OfflinePackageManifest => {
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

const isStrictlyValidManifest = (row: unknown): row is OfflinePackageManifest => {
  if (!isValidManifest(row)) return false;
  const validTime = (time: unknown) => typeof time === 'number' && Number.isFinite(time) && time >= 0;
  return Boolean(row.key.trim()) && (row.authScope === 'public' || /^user:[^\s:]+$/.test(row.authScope ?? ''))
    && typeof row.pinned === 'boolean' && typeof row.includePhotos === 'boolean'
    && validTime(row.savedAt) && validTime(row.lastOpenedAt) && (row.updatedAt === null || validTime(row.updatedAt))
    && typeof row.bytes === 'number' && Number.isFinite(row.bytes) && row.bytes >= 0
    && Number.isSafeInteger(row.assetCount) && row.assetCount >= 0
    && (row.etag === null || typeof row.etag === 'string');
};

const assertPublicSnapshotSafe = (value: unknown): void => {
  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  const visited = new Set<object>();

  while (pending.length) {
    const current = pending.pop();
    if (!current || current.depth > 20 || !current.value || typeof current.value !== 'object') continue;
    if (visited.has(current.value as object)) continue;
    visited.add(current.value as object);

    for (const [key, child] of Object.entries(current.value as Record<string, unknown>)) {
      if (SENSITIVE_PUBLIC_KEYS.test(key)) {
        throw new Error('OFFLINE_PUBLIC_PACKAGE_CONTAINS_PRIVATE_DATA');
      }
      pending.push({ value: child, depth: current.depth + 1 });
    }
  }
};

const isVisibleForIdentity = (
  authScope: OfflineAuthScope,
  currentUserId?: string | number | null,
): boolean => authScope === 'public' || authScope === `user:${String(currentUserId ?? '')}`;

class OfflineCatalog {
  private listeners = new Set<CatalogListener>();
  private operation = Promise.resolve();
  private startupMaintenance?: Promise<void>;

  subscribe(listener: CatalogListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  /** Only a successful, explicitly empty read is absence. A malformed row,
   * duplicate key or temporary read failure is not a license to overwrite the
   * catalog or inventory apparently orphaned user downloads (#4765). */
  private async readManifestStrict(): Promise<OfflinePackageManifest[]> {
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

  private async readManifest(): Promise<OfflinePackageManifest[]> {
    // Presentation may be temporarily empty. No mutation or cleanup may use
    // this best-effort projection as authoritative storage state.
    try {
      const raw = await AsyncStorage.getItem(MANIFEST_KEY);
      if (raw === null) return [];
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isValidManifest) : [];
    } catch { return []; }
  }

  private async writeManifest(items: OfflinePackageManifest[]): Promise<void> {
    if (!items.every(isStrictlyValidManifest) || new Set(items.map(item => item.key)).size !== items.length)
      throw new Error('OFFLINE_MANIFEST_INVALID');
    await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify(items));
    // Observer errors cannot turn a durable commit into a rollback of accepted
    // bytes or a deletion intent whose visible removal already committed.
    try { this.emit(); }
    catch { devWarn('[offlineCatalog] committed manifest notification failed'); }
  }

  /** A ready row is never restored on partially completed deletion. Native
   * cleanup is replayed only after a strict read proves this exact key absent.
   * Any visible same-key row (including newer save) retires the stale intent. */
  private async finishRemovalIntent(intent: OfflineRemovalIntent): Promise<void> {
    const intents = await readNativeRemovalIntents();
    const stored = intents.find(row => row.key === intent.key);
    if (!stored || JSON.stringify(stored) !== JSON.stringify(intent)) throw new Error('OFFLINE_REMOVAL_INTENT_CHANGED');
    const current = await this.readManifestStrict();
    if (!current.some(row => row.key === intent.key)) {
      await packageStore.remove(intent.key);
      if (intent.assets.length) await removeNativeRemovalAssets(intent.key, intent.assets);
    }
    await writeNativeRemovalIntents(intents.filter(row => row !== stored));
  }

  private async resumeRemovalForKey(key: string): Promise<void> {
    if (Platform.OS === 'web') return;
    const intent = (await readNativeRemovalIntents()).find(row => row.key === key);
    if (intent) await this.finishRemovalIntent(intent);
  }

  private async resumeNativeRemovals(): Promise<void> {
    for (const intent of await readNativeRemovalIntents()) await this.finishRemovalIntent(intent);
  }

  private async removeEntry(item: OfflinePackageManifest, stillAllowed = () => true, preflight?: () => Promise<boolean>): Promise<boolean> {
    if (!stillAllowed()) return false;
    const web = Platform.OS === 'web';
    if (web && (!packageStore.readForRemoval || !packageStore.removeIfRevision)) throw new Error('OFFLINE_WEB_REMOVAL_UNAVAILABLE');
    const webSnapshot = web ? await packageStore.readForRemoval!(item.key) : null;
    const payload = web ? webSnapshot?.payload ?? null : await packageStore.read(item.key);
    if (!stillAllowed()) return false;
    if (item.status === 'ready' && !payload) throw new Error('OFFLINE_READY_PAYLOAD_UNAVAILABLE');
    const removeVisibleRow = async (): Promise<boolean> => {
      const latest = await this.readManifestStrict();
      if (!stillAllowed() || !latest.some(row => row.key === item.key && JSON.stringify(row) === JSON.stringify(item))) return false;
      await this.writeManifest(latest.filter(row => row.key !== item.key));
      return true;
    };
    if (web) {
      // Cross-tab AsyncStorage metadata itself has no shared legacy lock. Do
      // not guess newer metadata or replay a deletion; IDB bytes are deleted
      // only by atomic revision compare after visible removal. A newer write
      // (even identical contents) survives, and conflict is explicit.
      if (payload && !webSnapshot?.revision) throw new Error('OFFLINE_WEB_REMOVAL_REVISION_UNAVAILABLE');
      if (preflight && !await preflight()) return false;
      if (!(await removeVisibleRow())) return false;
      if (payload && webSnapshot?.revision && !(await packageStore.removeIfRevision!(item.key, webSnapshot.revision, payload)))
        throw new Error('OFFLINE_WEB_REMOVAL_CHANGED');
      if (payload?.assets?.length) await offlineAssets.remove(payload.assets);
      return true;
    }
    const intents = await readNativeRemovalIntents();
    if (intents.some(row => row.key === item.key)) throw new Error('OFFLINE_REMOVAL_INTENT_PENDING');
    const intent: OfflineRemovalIntent = {
      version: 1, key: item.key,
      manifestIdentity: JSON.stringify([item.key, item.type, item.sourceId, item.authScope, item.status, item.pinned,
        item.savedAt, item.updatedAt, item.lastOpenedAt, item.etag, item.bytes, item.assetCount]),
      assets: ownedRemovalAssets(item.key, payload?.assets ?? []),
    };
    if (!stillAllowed()) return false;
    // Durable intent precedes visible commit. A rejected/ambiguous manifest
    // write must never remove payload bytes. Recovery rechecks strict storage.
    await writeNativeRemovalIntents([...intents, intent]);
    if (!stillAllowed()) return false;
    // Native map preflight may dispatch an irreversible tile write. Persist
    // the catalog deletion journal before it and preserve the captured fence.
    if (preflight && !await preflight()) return false;
    if (!(await removeVisibleRow())) return false;
    await this.finishRemovalIntent(intent);
    return true;
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.operation.then(operation, operation);
    this.operation = next.then(() => undefined, () => undefined);
    return next;
  }

  /** One native startup maintenance pass; never read partial catalog as proof
   * of orphan ownership. The catalog queue serializes save/remove/migration. */
  runStartupMaintenance(): Promise<void> {
    // Browser startup has no native filesystem inventory, so the entire
    // dependency belongs inside the native branch (rather than a dead import
    // after an early return in production web).
    if (Platform.OS !== 'web') {
      if (!this.startupMaintenance) this.startupMaintenance = this.enqueue(async () => {
        await this.readManifestStrict();
        await this.resumeNativeRemovals();
        const manifests = await this.readManifestStrict();
        const { runOfflineOrphanCleanup } = await import('./offlineOrphanCleanup');
        await runOfflineOrphanCleanup(manifests, key => offlineOperations.get(key)?.status === 'downloading');
      }).catch(() => {
        // No successful strict inventory means no orphan deletion this process.
        finishNativeOfflineStartupSweep();
        devWarn('[offlineCatalog] startup orphan inventory unavailable');
      });
      return this.startupMaintenance;
    }
    return Promise.resolve();
  }

  async list(currentUserId?: string | number | null): Promise<OfflinePackageManifest[]> {
    const items = await this.readManifest();
    return items
      .filter((item) => isVisibleForIdentity(item.authScope, currentUserId))
      .sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
  }

  /** A protocol write-ahead fence must never mistake an unreadable catalog
   * for an empty one. Ordinary presentation reads still use readManifest(). */
  async hasPublicQuestPackageForValidation(questId: string): Promise<boolean> {
    return this.enqueue(async () => {
      let parsed: OfflinePackageManifest[];
      try { parsed = await this.readManifestStrict(); }
      catch (error) {
        if (error instanceof Error && error.message === 'OFFLINE_MANIFEST_INVALID')
          throw new Error('OFFLINE_CATALOG_VALIDATION_UNAVAILABLE');
        throw error;
      }
      return parsed.some(item => item.key === `quest:${questId}` && item.type === 'quest'
        && item.sourceId === questId && item.authScope === 'public');
    });
  }

  async get(key: string, currentUserId?: string | number | null): Promise<OfflinePackageManifest | null> {
    const items = await this.readManifest();
    return items.find(
      (item) => item.key === key && isVisibleForIdentity(item.authScope, currentUserId),
    ) ?? null;
  }

  async read<T>(
    key: string,
    currentUserId?: string | number | null,
    options: {
      markOpened?: boolean;
      migrateSnapshot?: (key: string, payload: OfflinePackagePayload<T>) => Promise<{ snapshot: T; bytes?: number }>;
    } = {},
  ): Promise<T | null> {
    const readSnapshot = async () => {
      const manifest = options.migrateSnapshot
        ? (await this.readManifestStrict()).find(row => row.key === key && isVisibleForIdentity(row.authScope, currentUserId))
        : await this.get(key, currentUserId);
      if (!manifest || manifest.status !== 'ready') return null;
      const payload = await packageStore.read<T>(key);
      if (!payload) return null;
      const { snapshot, bytes } = options.migrateSnapshot
        ? await options.migrateSnapshot(key, payload)
        : { snapshot: payload.snapshot };
      if (bytes != null) await this.updateMetadata(key, { bytes }).catch(() => undefined);
      if (options.markOpened !== false) void this.markOpened(key).catch(() => undefined);
      return snapshot;
    };
    // A migration must never overwrite a concurrent download or resurrect a removed package.
    return options.migrateSnapshot ? this.enqueue(readSnapshot) : readSnapshot();
  }

  async save<T>(input: SaveOfflinePackageInput<T>): Promise<OfflinePackageManifest> {
    try { return (await this.saveWithDisposition(input)).manifest; }
    catch (error) {
      if (error instanceof OfflinePackageRollbackUncertain) throw error.originalError;
      throw error;
    }
  }

  /** Internal transaction result: a preserved ready copy did not accept newly staged assets. */
  async saveWithDisposition<T>(input: SaveOfflinePackageInput<T>): Promise<{
    manifest: OfflinePackageManifest;
    stagedAssetsAccepted: boolean;
  }> {
    return this.enqueue(async () => {
      const now = input.now ?? Date.now();
      const authScope = input.authScope ?? 'public';
      if (authScope === 'public') assertPublicSnapshotSafe(input.snapshot);

      await this.resumeRemovalForKey(input.key);
      const current = await this.readManifestStrict();
      const previous = current.find((item) => item.key === input.key);
      const previousPayload = previous?.status === 'ready'
        ? await packageStore.read(input.key)
        : null;
      // A ready manifest with an unreadable payload is not proof of absence.
      // Do not overwrite or remove potentially recoverable bytes.
      if (previous?.status === 'ready' && previousPayload == null) {
        throw new Error('OFFLINE_READY_PAYLOAD_UNAVAILABLE');
      }
      if (
        input.preservePinnedReady
        && previous?.pinned
        && previous.type === input.type
        && previous.authScope === authScope
        && previousPayload
      ) {
        return { manifest: previous, stagedAssetsAccepted: false };
      }
      const downloading: OfflinePackageManifest = {
        schemaVersion: 1,
        key: input.key,
        type: input.type,
        sourceId: String(input.sourceId),
        authScope,
        route: input.route,
        title: input.title,
        status: 'downloading',
        pinned: input.pinned ?? previous?.pinned ?? false,
        includePhotos: input.includePhotos ?? false,
        savedAt: previous?.savedAt ?? now,
        updatedAt: previous ? now : null,
        lastOpenedAt: now,
        etag: input.etag ?? null,
        bytes: previous?.bytes ?? 0,
        assetCount: previous?.assetCount ?? 0,
      };

      if (!previous || previous.status !== 'ready') {
        await this.writeManifest([...current.filter((item) => item.key !== input.key), downloading]);
      }

      const payload: OfflinePackagePayload<T> = {
        schemaVersion: 1,
        snapshot: input.snapshot,
        assets: input.assets ?? [],
      };
      try {
        const stored = await packageStore.write(input.key, payload);
        const assetBytes = payload.assets.reduce((sum, asset) => sum + Math.max(0, asset.bytes), 0);
        const ready: OfflinePackageManifest = {
          ...downloading,
          status: 'ready',
          bytes: stored.bytes
            + (stored.includesAssetBytes ? 0 : assetBytes)
            + Math.max(0, input.additionalBytes ?? 0),
          assetCount: payload.assets.length,
          ...(input.activityIds ? {
            activityIds: input.activityIds,
            gameAssetCount: input.gameAssetCount ?? 0,
          } : {}),
        };
        const latest = await this.readManifestStrict();
        await this.writeManifest([...latest.filter((item) => item.key !== input.key), ready]);

        // Cleanup happens only after payload and manifest are both committed.
        // A best-effort cleanup failure must not roll a visible package back to
        // a manifest whose payload has already been replaced.
        if (previousPayload?.assets?.length) {
          await offlineAssets.remove(previousPayload.assets).catch(() => undefined);
        }
        await this.evictRecent(now).catch(() => undefined);
        return { manifest: ready, stagedAssetsAccepted: true };
      } catch (error) {
        // packageStore commits before the small AsyncStorage manifest. Restore
        // both halves of the old ready package if the manifest commit fails.
        let payloadRollbackFailed = false;
        // A rejected write can still have moved the new file into place.
        // Attempt authoritative restoration/removal even on rejection.
        try {
          if (previous?.status === 'ready' && previousPayload) {
            await packageStore.write(input.key, previousPayload);
          } else {
            await packageStore.remove(input.key);
          }
        } catch {
          payloadRollbackFailed = true;
          devWarn('[offlineCatalog] payload rollback failed');
        }
        try {
          const latest = await this.readManifestStrict();
          const failed: OfflinePackageManifest = { ...downloading, status: 'failed' };
          await this.writeManifest([
            ...latest.filter((item) => item.key !== input.key),
            ...(previous?.status === 'ready' ? [previous] : [failed]),
          ]);
        } catch {
          devWarn('[offlineCatalog] manifest rollback failed');
          throw new OfflinePackageRollbackUncertain(error);
        }
        if (payloadRollbackFailed) throw new OfflinePackageRollbackUncertain(error);
        throw error;
      }
    });
  }

  private canMutatePackage(key: string, current: OfflinePackageManifest[], scope: OfflinePackageMutationScope): boolean {
    const matches = current.filter(item => item.key === key);
    return scope.isCurrent() && !offlineOperations.get(key) && matches.length === 1
      && (matches[0].authScope === 'public' || (scope.currentUserId != null && isVisibleForIdentity(matches[0].authScope, scope.currentUserId)))
      && JSON.stringify(matches[0]) === scope.expectedManifestJson;
  }

  async remove(key: string, scope?: OfflinePackageMutationScope, beforeRemove?: BeforePackageRemoval): Promise<void> {
    return this.enqueue(async () => {
      if (scope && !scope.isCurrent()) return;
      await this.resumeRemovalForKey(key);
      const current = await this.readManifestStrict();
      const item = current.find(row => row.key === key);
      if (!item || (beforeRemove && !scope)) return;
      // Preserve the #5346 expected manifest, owner/session, and active
      // operation fence after queue wait and every awaited read/preflight.
      const canStart = () => Boolean(scope && this.canMutatePackage(key, current, scope));
      if (scope && !canStart()) return;
      let dispatched = false;
      const begin = () => {
        if (dispatched) return true;
        if (!canStart()) return false;
        dispatched = true;
        return true;
      };
      // Only a real accepted map write authorizes follow-through after
      // retirement; a no-write preflight must not consume this authority.
      const allowed = () => !scope || dispatched || canStart();
      await this.removeEntry(item, allowed, beforeRemove ? () => beforeRemove(canStart, begin) : undefined);
    });
  }

  /** Delete only the unchanged temporary copies shown in a confirmed preview.
   * Serialized with save/pin/remove; re-check the initiating session at the
   * deletion boundary and never delete maps or an in-flight download. */
  async removeTemporary(
    confirmed: readonly OfflinePackageManifest[],
    currentUserId: string | number | null | undefined,
    isCurrent: () => boolean,
  ): Promise<number> {
    // Web cannot coordinate this destructive batch with older open tabs.
    if (!canClearTemporaryOfflineSafely()) return 0;
    return this.enqueue(async () => {
      if (!isCurrent() || !canClearTemporaryOfflineSafely()) return 0;
      let removed = 0;
      const candidates = new Map(confirmed.map(item => [item.key, JSON.stringify(item)]));
      for (const candidate of confirmed) {
        if (!isCurrent()) break;
        await this.resumeRemovalForKey(candidate.key);
        const current = await this.readManifestStrict();
        const item = current.find(row => row.key === candidate.key);
        if (!item || !canClearTemporaryOffline(item)
          || (item.authScope !== 'public' && (currentUserId == null || item.authScope !== `user:${String(currentUserId)}`))
          || candidates.get(item.key) !== JSON.stringify(item) || offlineOperations.get(item.key)) continue;
        if (await this.removeEntry(item, () => isCurrent() && !offlineOperations.get(item.key))) removed++;
      }
      return removed;
    });
  }

  async setPinned(key: string, pinned: boolean, scope?: OfflinePackageMutationScope): Promise<void> {
    return this.enqueue(async () => {
      const current = await this.readManifestStrict();
      if (scope && !this.canMutatePackage(key, current, scope)) return;
      await this.writeManifest(current.map((item) => (
        item.key === key ? { ...item, pinned } : item
      )));
      if (!pinned) await this.evictRecent(Date.now());
    });
  }

  private async updateMetadata(key: string, patch: Partial<Pick<OfflinePackageManifest, 'bytes' | 'lastOpenedAt'>>) {
    const current = await this.readManifestStrict();
    const item = current.find(entry => entry.key === key);
    if (!item) return;
    Object.assign(item, patch);
    await this.writeManifest(current);
  }

  async markOpened(key: string, now = Date.now()): Promise<void> {
    return this.enqueue(() => this.updateMetadata(key, { lastOpenedAt: now }));
  }

  async summary(currentUserId?: string | number | null): Promise<OfflineStorageSummary> {
    const items = await this.list(currentUserId);
    return {
      packageCount: items.length,
      pinnedCount: items.filter((item) => item.pinned).length,
      recentCount: items.filter((item) => !item.pinned).length,
      bytes: items.reduce((sum, item) => sum + Math.max(0, item.bytes), 0),
    };
  }

  private async evictRecent(now: number): Promise<void> {
    const current = await this.readManifestStrict();
    const recent = current
      .filter((item) => !item.pinned)
      .sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
    const kept: OfflinePackageManifest[] = [];
    const removed: OfflinePackageManifest[] = [];
    let bytes = 0;

    recent.forEach((item) => {
      const expired = now - item.lastOpenedAt > MAX_RECENT_AGE_MS;
      const exceedsCount = kept.length >= MAX_RECENT_ITEMS;
      const exceedsBytes = bytes + item.bytes > MAX_RECENT_BYTES;
      if (expired || exceedsCount || exceedsBytes) {
        removed.push(item);
      } else {
        kept.push(item);
        bytes += item.bytes;
      }
    });

    if (!removed.length) return;
    // Process exact rows serially through the same metadata-first removal
    // path. Do not lose unrelated rows if an individual delete fails.
    for (const candidate of removed) {
      await this.resumeRemovalForKey(candidate.key);
      const latest = await this.readManifestStrict();
      const item = latest.find(row => row.key === candidate.key);
      if (item && JSON.stringify(item) === JSON.stringify(candidate) && !item.pinned) await this.removeEntry(item);
    }
  }
}

/** Exclude game covers and documents from the travel photo counter. */
export function getSavedTravelPhotoCount(manifest?: OfflinePackageManifest): number | undefined {
  if (
    manifest?.type !== 'travel'
    || manifest.status !== 'ready'
    || !Number.isSafeInteger(manifest.assetCount)
    || manifest.assetCount < 0
  ) return undefined;
  return manifest.assetCount - (manifest.gameAssetCount ?? 0);
}

export const offlineCatalog = new OfflineCatalog();
export { OfflineCatalog, assertPublicSnapshotSafe };
