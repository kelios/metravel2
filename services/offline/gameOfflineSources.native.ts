import { manifestToGameActivities, mergeGameActivities, type GameActivity } from '@/components/games/gameActivity'
import { fetchGameActivitiesFor, fetchGameActivity } from '@/components/games/gameActivityApi'
import { loadGamesMediaJson, parseColoringSheets, parseGamesMediaManifest } from '@/components/games/gamesMedia'
import { manifestActivitiesForTravel, selectSlotActivities } from '@/components/games/slot/activitySlotRules'
import { articleSlotSource } from '@/components/games/slot/articleSlotSource'
import { SLOT_PLACEMENTS } from '@/components/games/slot/slotPlacement'
import { resolveTravelAuthoredLocale } from '@/components/travel/details/travelAuthoredLocale'
import { getActiveLocale } from '@/i18n/format'
import type { Travel } from '@/types/types'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'
import type { OfflineAssetSource } from './offlineAssets.types'
import { isPersistableGame } from './gameOfflineKinds'

export function checkCancelled(signal: AbortSignal) {
  if (signal.aborted) throw Object.assign(new Error('OFFLINE_OPERATION_ABORTED'), { name: 'AbortError' })
}

async function firstReleaseForTravel(travelId: number, signal: AbortSignal) {
  const manifest = parseGamesMediaManifest(await loadGamesMediaJson('/travel-games-media/manifest.json', signal))
  const index = await loadGamesMediaJson(manifest.coloringIndexUrl, signal)
  const sheets = parseColoringSheets(index, manifest.revision)
  return manifestActivitiesForTravel(manifestToGameActivities(manifest, sheets), travelId)
}

/** Same sources, order and visibility as the article slot, even if it hasn't been mounted yet. */
export async function collectTravelActivities(travel: Travel, signal: AbortSignal): Promise<GameActivity[]> {
  checkCancelled(signal)
  const source = articleSlotSource(travel)
  if (!source) return []
  const { travelId, firstRelease, catalogCount } = source
  const { surface, universal } = SLOT_PLACEMENTS.article_bottom
  const lang = getActiveLocale()
  const [catalog, manifest] = await Promise.allSettled([
    catalogCount > 0 ? fetchGameActivitiesFor({ type: 'travel', id: String(travelId) }, { lang, universal }, signal) : null,
    firstRelease.length ? firstReleaseForTravel(travelId, signal) : [],
  ])
  checkCancelled(signal)
  const data = catalog.status === 'fulfilled' ? catalog.value : null
  if (data?.quiet) return []
  const cards = mergeGameActivities(manifest.status === 'fulfilled' ? manifest.value : [], data?.activities ?? [])
  if (!cards.length) {
    if (catalog.status === 'rejected') throw catalog.reason
    if (manifest.status === 'rejected') throw manifest.reason
  }
  return selectSlotActivities(cards.filter(isPersistableGame), {
    surface, uiLocale: lang, max: Infinity,
    pageLocale: resolveTravelAuthoredLocale(travel) ?? (travel.content_locale == null ? 'ru' : null),
  }).items
}

/** A sheet is self-contained. Route tasks use the edition file, as in TravelRouteTasks. */
export async function prepareGameActivities(activities: GameActivity[], signal: AbortSignal): Promise<GameActivity[]> {
  checkCancelled(signal)
  const lang = getActiveLocale()
  const prepare = async (card: GameActivity) => {
    if (card.origin === 'manifest' || card.payload || (card.kind === 'coloring' && card.printUrl) ||
        (card.kind === 'route-tasks' && card.payloadUrl)) return card
    const detail = await fetchGameActivity(card.id, lang, signal).catch(error => {
      checkCancelled(signal)
      if (!card.payloadUrl) throw error
      return null
    })
    checkCancelled(signal)
    if (!detail || detail.id !== card.id || detail.kind !== card.kind) {
      if (card.payloadUrl) return card
      throw new Error('OFFLINE_GAME_DETAIL_UNAVAILABLE')
    }
    return {
      ...card,
      payload: detail.payload,
      payloadUrl: detail.payload ? null : card.payloadUrl,
      bindings: detail.bindings ?? card.bindings,
      sheetCount: card.sheetCount ?? detail.sheetCount,
      printUrl: detail.printUrl ?? card.printUrl,
      printLocale: detail.printLocale ?? card.printLocale,
    }
  }
  // The catalog can contain up to 100 games. Bound concurrent detail requests on mobile.
  const eligible = activities.filter(isPersistableGame)
  const prepared: GameActivity[] = []
  const batchSize = 4
  for (let i = 0; i < eligible.length; i += batchSize) {
    checkCancelled(signal)
    prepared.push(...await Promise.all(eligible.slice(i, i + batchSize).map(prepare)))
  }
  return prepared
}

/** Keep the exact id for the snapshot rewrite. Never hand a file URI or a third-party URL to the downloader. */
export function gameAssetSources(activities: GameActivity[]): OfflineAssetSource[] {
  const files = new Map<string, string>()
  function add(id: string | null, extension: 'pdf' | 'json' | 'webp') {
    if (!id) return
    const path = id.startsWith(SITE_CANONICAL_ORIGIN) ? id.slice(SITE_CANONICAL_ORIGIN.length) : id
    if (!/^\/travel-games-media\/[a-z0-9_-]+\/[a-z0-9_-]+\.[a-z]+$/i.test(path) || !path.endsWith('.' + extension)) {
      throw new Error('OFFLINE_GAME_ASSET_INVALID')
    }
    files.set(id, SITE_CANONICAL_ORIGIN + path)
  }
  for (const card of activities) {
    add(card.printUrl, 'pdf')
    add(card.payloadUrl, 'json')
    add(card.coverUrl, 'webp')
  }
  return Array.from(files, ([id, url]) => ({ id, url }))
}
