import { useLayoutEffect, useState } from 'react'
import type { TravelCoords } from '@/types/types'
import { offlineCatalog } from '@/services/offline/offlineCatalog'
import { readAllMapPointsOffline } from '@/services/offline/mapOfflineAdapter'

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
