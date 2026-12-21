import type { Travel } from '@/types/types'
import type { GameActivity } from '@/components/games/gameActivity'
import type { OfflineAssetDownloadOptions } from './offlineAssets.types'
import type { OfflineStoredAsset } from './types'

// Only native packages include games. Web keeps its existing IndexedDB policy.
export async function downloadTravelGames(_key: string, _travel: Travel, _options: OfflineAssetDownloadOptions):
  Promise<{ activities: GameActivity[]; assets: OfflineStoredAsset[] }> {
  return { activities: [], assets: [] }
}
