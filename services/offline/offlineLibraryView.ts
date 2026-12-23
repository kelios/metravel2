import type { OfflinePackageManifest } from './types';

export type OfflineLibrarySort = 'recent' | 'size';
// A presentation preference only, shared across mounts of the library route.
let sortPreference: OfflineLibrarySort = 'recent';
export const getOfflineLibrarySort = () => sortPreference;
export const setOfflineLibrarySort = (sort: OfflineLibrarySort) => { sortPreference = sort; };

export const measuredOfflineBytes = (item: OfflinePackageManifest): number | null =>
  Number.isFinite(item.bytes) && item.bytes > 0 ? item.bytes : null;

export function offlineBytes(items: readonly OfflinePackageManifest[]) {
  let bytes = 0;
  let unknown = 0;
  for (const item of items) {
    const measured = measuredOfflineBytes(item);
    if (measured === null) unknown++;
    else bytes += measured;
  }
  return { bytes, unknown };
}

export function offlineStorageBreakdown(items: readonly OfflinePackageManifest[]) {
  const unique = [...new Map(items.map(item => [item.key, item])).values()];
  return {
    total: offlineBytes(unique),
    pinned: offlineBytes(unique.filter(item => item.type !== 'map-region' && item.pinned)),
    recent: offlineBytes(unique.filter(item => item.type !== 'map-region' && !item.pinned)),
    maps: offlineBytes(unique.filter(item => item.type === 'map-region')),
  };
}

export const canClearTemporaryOffline = (item: OfflinePackageManifest): boolean =>
  item.status === 'ready' && item.pinned === false && item.type !== 'map-region';

export function sortOfflinePackages(items: readonly OfflinePackageManifest[], sort: OfflineLibrarySort) {
  const updated = (item: OfflinePackageManifest) => item.updatedAt ?? item.savedAt;
  return [...items].sort((a, b) => {
    const recency = updated(b) - updated(a);
    if (sort === 'recent') return recency;
    return (measuredOfflineBytes(b) ?? -1) - (measuredOfflineBytes(a) ?? -1) || recency;
  });
}
