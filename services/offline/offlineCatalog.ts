import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import packageStore from './packageStore';
import offlineAssets from './offlineAssets';
import { canClearTemporaryOffline } from './offlineLibraryView';
import { offlineOperations } from './offlineOperations';
import { devWarn } from '@/utils/logger';
import { OfflinePackageRollbackUncertain } from './offlinePackageTransaction';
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

  private async readManifest(): Promise<OfflinePackageManifest[]> {
    try {
      const raw = await AsyncStorage.getItem(MANIFEST_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isValidManifest);
    } catch {
      return [];
    }
  }

  private async writeManifest(items: OfflinePackageManifest[], bestEffortNotification = false): Promise<void> {
    await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify(items));
    if (bestEffortNotification) {
      // The durable commit already happened. A presentation observer cannot
      // turn this into a rollback of the accepted staged assets.
      try { this.emit(); }
      catch { devWarn('[offlineCatalog] committed manifest notification failed'); }
    } else this.emit();
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.operation.then(operation, operation);
    this.operation = next.then(() => undefined, () => undefined);
    return next;
  }

  /** One native startup maintenance pass; never read partial catalog as proof
   * of orphan ownership. The catalog queue serializes save/remove/migration. */
  runStartupMaintenance(): Promise<void> {
    if (Platform.OS === 'web') return Promise.resolve();
    if (!this.startupMaintenance) this.startupMaintenance = this.enqueue(async () => {
      const manifests = await this.readManifest();
      const { runOfflineOrphanCleanup } = await import('./offlineOrphanCleanup');
      await runOfflineOrphanCleanup(manifests, key => offlineOperations.get(key)?.status === 'downloading');
    }).catch(() => { devWarn('[offlineCatalog] startup orphan inventory unavailable'); });
    return this.startupMaintenance;
  }

  async list(currentUserId?: string | number | null): Promise<OfflinePackageManifest[]> {
    const items = await this.readManifest();
    return items
      .filter((item) => isVisibleForIdentity(item.authScope, currentUserId))
      .sort((left, right) => right.lastOpenedAt - left.lastOpenedAt);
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
      const manifest = await this.get(key, currentUserId);
      if (!manifest || manifest.status !== 'ready') return null;
      const payload = await packageStore.read<T>(key);
      if (!payload) return null;
      const { snapshot, bytes } = options.migrateSnapshot
        ? await options.migrateSnapshot(key, payload)
        : { snapshot: payload.snapshot };
      if (bytes != null) await this.updateMetadata(key, { bytes }).catch(() => undefined);
      if (options.markOpened !== false) void this.markOpened(key);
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

      const current = await this.readManifest();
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
        const latest = await this.readManifest();
        await this.writeManifest([...latest.filter((item) => item.key !== input.key), ready], true);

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
          const latest = await this.readManifest();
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
      // A delayed UI action must revalidate after queue wait and the payload
      // read, not only against the possibly stale rendered catalog.
      const guardedManifest = scope ? await this.readManifest() : null;
      const canStart = () => Boolean(scope && guardedManifest && this.canMutatePackage(key, guardedManifest, scope));
      if (scope && !canStart()) return;
      let dispatched = false;
      const begin = () => {
        if (dispatched) return true;
        if (!canStart()) return false;
        dispatched = true;
        return true;
      };
      const payload = await packageStore.read(key);
      if (scope && !canStart()) return;
      // For a native map, tile removal is the first side effect. Run it within
      // this same queued removal, and validate immediately before it starts.
      // Once accepted, finish both local halves rather than leave broken data.
      if (beforeRemove && (!scope || !await beforeRemove(canStart, begin))) return;
      // A web/no-legacy preflight may return true without starting a write.
      // Revalidate after its await; only a real prior dispatch grants cleanup.
      if (scope && !begin()) return;
      await packageStore.remove(key);
      if (payload?.assets?.length) await offlineAssets.remove(payload.assets);
      const current = await this.readManifest();
      await this.writeManifest(current.filter((item) => item.key !== key));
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
      const current = await this.readManifest();
      const candidates = new Map(confirmed.map(item => [item.key, JSON.stringify(item)]));
      for (const item of [...current]) {
        if (!isCurrent()) break;
        if (!canClearTemporaryOffline(item)
          || (item.authScope !== 'public' && (currentUserId == null || item.authScope !== `user:${String(currentUserId)}`))
          || candidates.get(item.key) !== JSON.stringify(item) || offlineOperations.get(item.key)) continue;
        const payload = await packageStore.read(item.key);
        if (!isCurrent()) break;
        if (offlineOperations.get(item.key)) continue;
        // Commit the removal from the visible list first. If that commit fails
        // the original payload/assets remain intact. If payload deletion fails,
        // restore the visible row only when its payload still exists.
        const index = current.indexOf(item);
        const remaining = current.filter(entry => entry !== item);
        await this.writeManifest(remaining);
        try {
          await packageStore.remove(item.key);
        } catch (error) {
          if (payload && await packageStore.read(item.key).catch(() => null)) {
            await this.writeManifest(current);
          }
          throw error;
        }
        current.splice(index, 1);
        removed++;
        if (payload?.assets?.length) await offlineAssets.remove(payload.assets);
      }
      return removed;
    });
  }

  async setPinned(key: string, pinned: boolean, scope?: OfflinePackageMutationScope): Promise<void> {
    return this.enqueue(async () => {
      const current = await this.readManifest();
      if (scope && !this.canMutatePackage(key, current, scope)) return;
      await this.writeManifest(current.map((item) => (
        item.key === key ? { ...item, pinned } : item
      )));
      if (!pinned) await this.evictRecent(Date.now());
    });
  }

  private async updateMetadata(key: string, patch: Partial<Pick<OfflinePackageManifest, 'bytes' | 'lastOpenedAt'>>) {
    const current = await this.readManifest();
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
    const current = await this.readManifest();
    const pinned = current.filter((item) => item.pinned);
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
    await Promise.all(removed.map(async (item) => {
      const payload = await packageStore.read(item.key);
      await packageStore.remove(item.key);
      if (payload?.assets?.length) await offlineAssets.remove(payload.assets);
    }));
    await this.writeManifest([...pinned, ...kept]);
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
