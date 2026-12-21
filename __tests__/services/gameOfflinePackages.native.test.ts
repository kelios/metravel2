import AsyncStorage from '@react-native-async-storage/async-storage'
import * as fs from 'expo-file-system/legacy'

import { parseGameActivityCard } from '@/components/games/gameActivity'
import { saveRoadGames } from '@/services/offline/gameOfflineAdapter.native'
import { collectTravelActivities } from '@/services/offline/gameOfflineSources.native'
import offlineAssets from '@/services/offline/offlineAssets.native'
import { getSavedTravelPhotoCount, offlineCatalog } from '@/services/offline/offlineCatalog'
import { saveTravelOffline, readTravelOffline } from '@/services/offline/travelOfflineAdapter'
import { readOfflineGames } from '@/services/offline/useOfflineGames.native'
import type { Travel } from '@/types/types'
import { startGameFileAction, startGamePrintAction } from '@/utils/games/gameFileAction.native'
import { shareAsync } from '@/utils/fileTransfer'

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'))
jest.mock('@/services/offline/packageStore', () => jest.requireActual('@/services/offline/packageStore.ts'))
jest.mock('@/services/offline/gameOfflineSources.native', () => ({
  ...jest.requireActual('@/services/offline/gameOfflineSources.native'), collectTravelActivities: jest.fn(),
}))
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///docs/',
  makeDirectoryAsync: jest.fn(), getInfoAsync: jest.fn(), downloadAsync: jest.fn(),
  deleteAsync: jest.fn(() => Promise.resolve()), readAsStringAsync: jest.fn(),
}))
jest.mock('@/utils/fileTransfer', () => ({ isShareAvailable: async () => true, shareAsync: jest.fn() }))
jest.mock('@/utils/printAvailability', () => ({ isPrintAvailable: () => true }))
jest.mock('expo-print', () => ({ printAsync: jest.fn() }))

const travel = { id: 201, slug: 'castle', name: 'Замок', travel_image_thumb_url: 'https://metravel.by/cover.jpg' } as Travel
const deck = {
  ...parseGameActivityCard({ slug: 'walk', kind: 'deck', edition: 1, title: 'На прогулке' })!,
  legacyId: 'deck-one', origin: 'manifest' as const,
  payloadUrl: '/travel-games-media/v1/cards.json', printUrl: '/travel-games-media/v1/deck.pdf',
}
const payload = { schemaVersion: 1, id: 'deck-one', cards: [{ title: 'A', body: 'B' }, { title: 'C', body: 'D' }] }

beforeEach(async () => {
  jest.clearAllMocks()
  await AsyncStorage.clear()
  jest.mocked(fs.downloadAsync).mockResolvedValue({ status: 200 } as fs.FileSystemDownloadResult)
  jest.mocked(fs.getInfoAsync).mockResolvedValue({ exists: true, isDirectory: false, size: 64 } as fs.FileInfo)
  jest.mocked(fs.readAsStringAsync).mockResolvedValue(JSON.stringify(payload))
  jest.mocked(collectTravelActivities).mockResolvedValue([deck])
})

it.each([false, true])('persists playable content, preserves the edition and counts photos separately (photos %s)', async includePhotos => {
  const saved = await saveTravelOffline(travel, { pinned: true, includePhotos })
  expect(saved?.assetCount).toBe(includePhotos ? 3 : 2)
  expect(getSavedTravelPhotoCount(saved!)).toBe(includePhotos ? 1 : 0)
  expect(await readTravelOffline('castle')).toMatchObject({ activities_count: 1, activities: [
    { ...deck, printUrl: expect.stringMatching(/^file:.*\.pdf$/), payload },
  ] })
  expect(fs.readAsStringAsync).toHaveBeenCalledWith(expect.stringMatching(/\.json$/))
  await saveTravelOffline(travel)
  expect(collectTravelActivities).toHaveBeenCalledTimes(1)
  expect(await readOfflineGames(201)).toHaveLength(1)
  expect(await readOfflineGames(202)).toEqual([])
})

it('distinguishes a filtered or quiet article from an unsaved article', async () => {
  jest.mocked(collectTravelActivities).mockResolvedValueOnce([])
  await saveTravelOffline(travel, { pinned: true })
  expect(await readOfflineGames(201)).toBeNull()
  expect(await readOfflineGames(202)).toEqual([])
  expect(await readOfflineGames()).toEqual([])
})

it('reopens the standalone kit from the persisted catalog and shares and prints without downloading', async () => {
  const kit = await saveRoadGames([deck], 'В дорогу')
  expect(kit).toMatchObject({ type: 'game', route: '/games', assetCount: 2, pinned: true })
  jest.clearAllMocks()
  const [game] = await readOfflineGames(undefined, deck.id) ?? []
  expect(game.payload).toEqual(payload)
  await expect(startGameFileAction(game.printUrl!)).resolves.toBe(true)
  expect(shareAsync).toHaveBeenCalledWith(game.printUrl, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' })
  await expect(startGamePrintAction(game.printUrl!)).resolves.toBe('printed')
  expect(fs.downloadAsync).not.toHaveBeenCalled()
  expect(fs.deleteAsync).not.toHaveBeenCalled()
  await offlineCatalog.remove(kit.key)
  expect(fs.deleteAsync).toHaveBeenCalledWith(game.printUrl, { idempotent: true })
  expect(await readOfflineGames()).toEqual([])
})

it('removes a broken update but preserves the previous package', async () => {
  await saveTravelOffline(travel, { pinned: true })
  const original = await readOfflineGames(201) ?? []
  jest.mocked(fs.readAsStringAsync).mockResolvedValueOnce('{}')
  await expect(saveTravelOffline(travel, { pinned: true })).rejects.toThrow('Invalid walk')
  expect(await readOfflineGames(201)).toEqual(original)
  expect(fs.deleteAsync).toHaveBeenCalled()
  expect(fs.deleteAsync).not.toHaveBeenCalledWith(original[0].printUrl, expect.anything())
})

it('does not publish an empty PDF or hand a truncated copy to the share sheet', async () => {
  const file = { exists: true, isDirectory: false, size: 0 } as fs.FileInfo
  jest.mocked(fs.getInfoAsync).mockResolvedValueOnce(file)
  await expect(offlineAssets.download('game:road', [{ id: 'pdf', url: 'https://metravel.by/book.pdf' }]))
    .rejects.toThrow('OFFLINE_ASSET_WRITE_FAILED')
  expect(fs.deleteAsync).toHaveBeenCalled()
  jest.mocked(fs.getInfoAsync).mockResolvedValueOnce(file)
  await expect(startGameFileAction('file:///docs/offline-content/v1/assets/game%3Aroad/1-a/0.pdf')).resolves.toBe(false)
  expect(shareAsync).not.toHaveBeenCalled()
})

it('keeps suffixes with queries and rejects unrelated local files and traversal', async () => {
  const files = await offlineAssets.download('travel:201', ['A.PDF?q=1', 'B.JSON#part', 'C.txt'].map(id => ({ id, url: 'https://metravel.by/' + id })))
  expect(files.map(file => file.uri.split('.').pop())).toEqual(['pdf', 'json', 'img'])
  for (const uri of ['file:///private.pdf', files[0].uri.replace('0.pdf', '../private.pdf'), files[1].uri]) {
    await expect(startGameFileAction(uri)).resolves.toBe(false)
  }
  expect(shareAsync).not.toHaveBeenCalled()
})

it('cleans up a cancelled download and does not publish an incomplete package', async () => {
  const controller = new AbortController()
  jest.mocked(fs.downloadAsync).mockImplementationOnce(async () => {
    controller.abort()
    return { status: 200 } as fs.FileSystemDownloadResult
  })
  await expect(saveTravelOffline(travel, { pinned: true, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
  expect(fs.deleteAsync).toHaveBeenCalled()
  expect(await offlineCatalog.list()).toEqual([])
})
