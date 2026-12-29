import { useLayoutEffect, useState } from 'react'
import type { TravelCoords } from '@/types/types'
import { offlineCatalog } from '@/services/offline/offlineCatalog'
import type { OfflineMapRegionSnapshot } from '@/services/offline/mapOfflineAdapter'
import { buildTravelPath } from '@/utils/routePaths'

export async function readAllMapPointsOffline(): Promise<TravelCoords[]> {
  const packages = (await offlineCatalog.list()).filter(
    (item) => item.type === 'map-region' && item.status === 'ready',
  );
  const snapshots = await Promise.all(
    packages.map((item) => offlineCatalog.read<OfflineMapRegionSnapshot>(
      item.key,
      undefined,
      { markOpened: false },
    )),
  );
  const seen = new Set<string>();
  const result: TravelCoords[] = [];

  snapshots.forEach((snapshot) => {
    snapshot?.points.forEach((point) => {
      const key = `${point.id}:${point.lat},${point.lng}`;
      if (seen.has(key)) return;
      seen.add(key);
      result.push({
        id: point.id,
        name: point.title,
        address: point.title,
        fullAddress: point.address,
        categoryName: point.categoryName,
        coord: `${point.lat},${point.lng}`,
        lat: String(point.lat),
        lng: String(point.lng),
        travelImageThumbUrl: point.thumb,
        imageUrl: point.thumb,
        urlTravel: point.urlTravel || (buildTravelPath(point.slug, { encode: false }) ?? ''),
        slug: point.slug,
      } as TravelCoords);
    });
  });
  return result;
}

/** A single local reader per offline subscription. Ignore stale generations,
 * serialize reads, coalesce invalidations and never commit after stop. */
export function startLatestOfflineMapIndexReader<T>({ read, subscribe, publish }: {
  read: () => Promise<T>; subscribe: (listener: () => void) => () => void; publish: (snapshot: T) => void
}): () => void {
  let active = true
  let version = 0
  let settledVersion = 0
  let running = false
  const drain = async () => {
    if (running || !active) return
    running = true
    try {
      while (active && settledVersion !== version) {
        const requested = version
        try {
          const snapshot = await read()
          if (active && requested === version) publish(snapshot)
        } catch { /* retain the last committed snapshot; next catalog event can retry */ }
        settledVersion = requested
      }
    } finally { running = false }
  }
  const refresh = () => { if (!active) return; version++; void drain() }
  const unsubscribe = subscribe(refresh)
  refresh()
  return () => { if (!active) return; active = false; unsubscribe() }
}

/** Local catalog only; online mode does not subscribe or read. The visible
 * snapshot is unavailable immediately online, with pending reads retired at
 * the committed connectivity transition. */
export function useOfflineMapIndex(isConnected: boolean): TravelCoords[] | null {
  const [snapshot, setSnapshot] = useState<TravelCoords[] | null>(null)
  useLayoutEffect(() => {
    if (isConnected) { setSnapshot(null); return }
    return startLatestOfflineMapIndexReader({
      read: readAllMapPointsOffline,
      subscribe: listener => offlineCatalog.subscribe(listener),
      publish: setSnapshot,
    })
  }, [isConnected])
  return isConnected ? null : snapshot
}
