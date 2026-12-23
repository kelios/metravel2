// hooks/useOfflineTravelCache.ts
// Background "recent" snapshot of an opened travel (AND-10).
// OfflineCatalog owns persistence, LRU policy and web/native parity; reading a
// cached travel goes through services/offline/travelOfflineAdapter directly.
//
// #4442: the former facade also exported getOfflineTravelCached,
// getOfflineTravelCachedIds and a useOfflineTravelCache hook with no caller
// outside tests. They shipped in the article route chunk `[param]`, which has
// its own ceiling, so only the one function the travel page calls is left.

import type { Travel } from '@/types/types';
import { loadTravelOfflineAdapter } from '@/services/offline/loadTravelOfflineAdapter';

// #1552: called only after the first screen, so `await import(...)` inside the
// async function is a real chunk boundary. The adapter's import() lives in the
// single `loadTravelOfflineAdapter` root (#1393/#1543).
export async function cacheTravelOffline(id: number | string, data: unknown) {
  if (!id || !data || typeof data !== 'object') return;
  const travel = data as Travel;
  const sourceId = travel.id ?? travel.slug ?? id;
  try {
    const { offlineCatalog } = await import('@/services/offline/offlineCatalog');
    const existing = await offlineCatalog.get(`travel:${String(sourceId).trim()}`);

    // Opening a detail screen refreshes the lightweight "recent" fallback in
    // the background. It must never replace a user-pinned package (and its
    // downloaded photos) with the text-only recent snapshot.
    if (existing?.pinned && existing.status === 'ready') return;

    const { saveTravelOffline } = await loadTravelOfflineAdapter();
    await saveTravelOffline(travel, { routeParam: id });
  } catch {
    // Recent browsing is optional; a failed disk transaction must not reject
    // the already displayed live article. Explicit pinned saves remain strict.
    if (__DEV__) console.warn('Recent travel cache unavailable');
  }
}
