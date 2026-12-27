import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiClient } from '@/api/client'
import { loadSourceCard } from '@/api/aiAssist/sourceCard'

jest.mock('@/api/quests', () => { throw new Error('Source cards must not load the full quest API') })
jest.mock('@/api/questBundleCache', () => { throw new Error('Source cards must not load offline packages') })
jest.mock('@/services/offline/offlineAssetHelpers', () => { throw new Error('Source cards must not package media') })
jest.mock('@/api/client', () => ({ apiClient: { get: jest.fn() } }))
jest.mock('@/api/travelDetailsQueries', () => ({ fetchTravel: jest.fn() }))
jest.mock('@/api/activeQueryClient', () => ({ getActiveQueryClient: () => null }))
jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({ userId: null }) } }))

const row = { id: 45, quest_id: 'walk', city_id: 'town', title: 'Прогулка' }
const ref = { type: 'quest', id: 45 } as const
const get = jest.mocked(apiClient.get)

describe('assistant compact quest source without the offline package graph', () => {
  afterEach(async () => {
    await AsyncStorage.removeItem('quest-list:v2:pl')
    jest.clearAllMocks()
  })

  it('reads the compact endpoint in the requested language', async () => {
    get.mockResolvedValueOnce([row])
    await expect(loadSourceCard(ref, 'pl')).resolves.toMatchObject({ title: row.title, path: '/quests/town/walk' })
    expect(get).toHaveBeenCalledWith('/quests/?compact=1&lang=pl&page_size=1000')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('can open a saved source on a cold offline visit', async () => {
    await AsyncStorage.setItem('quest-list:v2:pl', JSON.stringify({ version: 2, list: [row] }))
    get.mockRejectedValueOnce(new Error('offline'))
    await expect(loadSourceCard(ref, 'pl')).resolves.toMatchObject({ title: row.title, path: '/quests/town/walk' })
    expect(get).toHaveBeenCalledTimes(1)
  })
})
