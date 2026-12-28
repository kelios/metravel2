import { readAsStringAsync } from 'expo-file-system/legacy'
import type { Travel } from '@/types/types'
import type { GameActivity } from '@/components/games/gameActivity'
import { parseRoadQuiz, parseWalkCards, parseRouteTasks } from '@/components/games/gamesMedia'
import { offlineCatalog } from './offlineCatalog'
import { offlineOperations } from './offlineOperations'
import offlineAssets from './offlineAssets'
import type { OfflineAssetDownloadOptions } from './offlineAssets.types'
import { checkCancelled, collectTravelActivities, gameAssetSources, prepareGameActivities } from './gameOfflineSources.native'

async function downloadGames(key: string, cards: GameActivity[], signal: AbortSignal,
  onProgress?: OfflineAssetDownloadOptions['onProgress']) {
  checkCancelled(signal)
  const prepared = await prepareGameActivities(cards, signal)
  const sources = gameAssetSources(prepared)
  const assets = await offlineAssets.download(key, sources, { signal, onProgress })
  try {
    const paths = new Map(assets.map(asset => [asset.id, asset.uri]))
    const local = (id: string | null) => {
      if (!id) return null
      const uri = paths.get(id)
      if (!uri) throw new Error('OFFLINE_GAME_FILE_MISSING')
      return uri
    }
    const activities: GameActivity[] = []
    for (const card of prepared) {
      checkCancelled(signal)
      // payloadUrl is also the edition key. Preserve it across updates and play the embedded content.
      const json = local(card.payloadUrl)
      const payload = json ? JSON.parse(await readAsStringAsync(json)) : card.payload
      if (card.kind === 'coloring' && !card.printUrl) throw new Error('OFFLINE_GAME_FILE_MISSING')
      if (card.kind === 'quiz') parseRoadQuiz(payload, card.legacyId || undefined)
      if (card.kind === 'deck') parseWalkCards(payload, card.legacyId || undefined)
      if (card.kind === 'route-tasks') {
        const travelId = Number(card.bindings?.find(binding => binding.targetType === 'travel')?.targetId)
        parseRouteTasks(payload, { id: card.legacyId || card.id, travelId })
      }
      activities.push({ ...card, payload, printUrl: local(card.printUrl), coverUrl: local(card.coverUrl) })
    }
    checkCancelled(signal)
    return { activities, assets }
  } catch (error) {
    await offlineAssets.remove(assets)
    throw error
  }
}

export async function downloadTravelGames(key: string, travel: Travel, options: OfflineAssetDownloadOptions) {
  const signal = options.signal ?? new AbortController().signal
  checkCancelled(signal)
  const cards = await collectTravelActivities(travel, signal)
  return downloadGames(key, cards, signal, options.onProgress)
}

export const ROAD_KIT_ID = 'road'

export function saveRoadGames(cards: GameActivity[], title: string) {
  const meta = { key: `game:${ROAD_KIT_ID}`, type: 'game' as const, sourceId: ROAD_KIT_ID, route: '/games', title, publicResume: true }
  return offlineOperations.run(meta, async (signal, onProgress, operationId) => {
    const { activities, assets } = await downloadGames(meta.key, cards, signal, onProgress)
    try {
      if (!activities.length) throw new Error('OFFLINE_GAME_EMPTY')
      checkCancelled(signal)
      return await offlineCatalog.save({
        ...meta, operationId, pinned: true, snapshot: { activities }, assets,
        activityIds: activities.map(game => game.id), gameAssetCount: assets.length,
      })
    } catch (error) {
      await offlineAssets.remove(assets)
      throw error
    }
  })
}
