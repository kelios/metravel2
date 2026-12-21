import { useQueries, type UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'

import { getActiveLocale } from '@/i18n/format'
import { GAME_GUEST_OWNER, useGameProgressStore } from '@/stores/gameProgressStore'
import { emptyGameOwnerProgress } from '@/utils/games/gameProgressMerge'
import { gameProgressKey, type GameActivity } from '../gameActivity'
import { gameActivityHref } from '../gameActivityHref'
import { CATALOG_STALE_MS, gameActivityQueryOptions, useGameCatalog } from '../useGameActivities'
import { useGameProgressOwner } from '../useGameProgressOwner'
import { buildPassport, passportEntry, type PassportEntry } from './passport'
import { isFreshDetail, readEntry } from './passportCache'

const empty = emptyGameOwnerProgress()
const combineDetails = (results: UseQueryResult<GameActivity | null>[]) =>
  results.flatMap(result => result.data ? [result.data] : [])

export function useGamePassport() {
  const owner = useGameProgressOwner()
  const progress = useGameProgressStore(state => (owner && state.byOwner[owner]) || empty)
  const { data: catalog } = useGameCatalog({ includeColoringSheets: true })
  const lang = getActiveLocale()
  // The list lacks bindings. Read only completed activities, reusing the game's detail cache.
  const completed = catalog?.filter(item => progress.activities[gameProgressKey(item)]?.status === 'completed') ?? []
  const cached = useMemo(() => {
    const entries = new Map<string, NonNullable<ReturnType<typeof readEntry>>>()
    for (const [key, record] of Object.entries(progress.activities)) {
      if (record.status !== 'completed') continue
      const entry = readEntry(key)
      if (entry) entries.set(key, entry)
    }
    return entries
  }, [progress.activities])
  const details = useQueries({
    combine: combineDetails,
    queries: completed
      .filter(item => item.origin === 'api' && !isFreshDetail(cached.get(gameProgressKey(item)), item, lang, CATALOG_STALE_MS))
      .map(item => gameActivityQueryOptions(item.id, lang)),
  })
  const entries = new Map<string, PassportEntry>(cached)
  for (const item of completed) {
    const key = gameProgressKey(item)
    if (item.bindings && !entries.has(key)) entries.set(key, passportEntry(item))
  }
  for (const item of details) entries.set(gameProgressKey(item), passportEntry(item))
  if (!owner) return null
  const first = catalog?.find(item => item.kind === 'coloring' && item.bindings?.some(b => b.targetType === 'travel'))
  return {
    ...buildPassport(progress, entries),
    guest: owner === GAME_GUEST_OWNER,
    firstHref: first ? gameActivityHref(first) : '/games/print',
  }
}
