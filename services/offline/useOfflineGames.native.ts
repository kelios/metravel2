import { useEffect, useState, useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import { isAuthoredByBlocked } from '@/api/blockSensitiveQueries'
import type { GameActivity } from '@/components/games/gameActivity'
import { onlineManager } from '@tanstack/react-query'
import { offlineCatalog } from './offlineCatalog'
import { isPersistableGame } from './gameOfflineKinds'

const EMPTY: GameActivity[] = []
const subscribe = (listener: () => void) => onlineManager.subscribe(listener)
const getOnline = () => onlineManager.isOnline()

/** A null selection hides the slot (quiet place or no eligible games). A missing package returns []. */
export async function readOfflineGames(travelId?: number | string, slug?: string) {
  const games = new Map<string, GameActivity>()
  const packages = await offlineCatalog.list()
  for (const item of packages) {
    if (item.status !== 'ready' || !item.activityIds) continue
    if (travelId != null && item.key !== `travel:${travelId}`) continue
    if (!item.activityIds.length) {
      if (travelId != null) return null
      continue
    }
    if (slug && !item.activityIds.includes(slug)) continue
    const snapshot = await offlineCatalog.read<{ activities?: GameActivity[] }>(item.key, undefined, { markOpened: false })
    if (!snapshot || (item.type === 'travel' && isAuthoredByBlocked(snapshot))) continue
    for (const game of snapshot.activities ?? []) {
      if (isPersistableGame(game) && !games.has(game.id)) games.set(game.id, game)
    }
    if (slug && games.has(slug)) break
  }
  return [...games.values()]
}

export function useOfflineGames(travelId?: number | string, slug?: string) {
  // Use the same initial NetInfo status as the travel query, including during cold start.
  const online = useSyncExternalStore(subscribe, getOnline, getOnline)
  const offline = Platform.OS !== 'web' && !online
  const key = travelId != null ? `travel:${travelId}` : offline ? slug ?? '*' : null
  const [result, setResult] = useState<{ key: string; activities: GameActivity[] | null } | null>(null)
  useEffect(() => {
    if (!key) {
      setResult(null)
      return
    }
    let version = 0
    const refresh = async () => {
      const current = ++version
      const activities = await readOfflineGames(travelId, slug).catch(() => EMPTY)
      if (current === version) setResult({ key, activities })
    }
    const unsubscribe = offlineCatalog.subscribe(refresh)
    void refresh()
    return () => { version++; unsubscribe() }
  }, [key, travelId, slug])
  return {
    offline,
    activities: result?.key === key ? result.activities ?? EMPTY : EMPTY,
    hidden: result?.key === key && result.activities === null,
    pending: key !== null && result?.key !== key,
  }
}
