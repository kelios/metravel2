// #4238: online legacy keys must never be recoverable from the offline snapshot.
const mockOfflinePackages = new Map<string, unknown>()

jest.mock('@/services/offline/packageStore', () => ({
  __esModule: true,
  default: {
    read: jest.fn(async (key: string) => mockOfflinePackages.get(key) ?? null),
    write: jest.fn(async (key: string, payload: unknown) => {
      mockOfflinePackages.set(key, payload)
      return { bytes: JSON.stringify(payload).length, includesAssetBytes: true }
    }),
    remove: jest.fn(async (key: string) => {
      mockOfflinePackages.delete(key)
    }),
  },
}))

import { verifyUnfinishedQuest } from '@/api/questResume'
import * as resume from '@/utils/lastUnfinishedQuest'
import packageStore from '@/services/offline/packageStore'
import { offlineCatalog } from '@/services/offline/offlineCatalog'
import { __resetQuestBundleDenialProcessForTests, ensureQuestBundleDenialDurable, QUEST_BUNDLE_DENIAL_PREFIX, withQuestBundleValidation } from '@/services/offline/questBundleDenial'
import { readQuestOffline, saveQuestOffline } from '@/services/offline/questOfflineAdapter'
import { apiClient, ApiError } from '@/api/client'
import { fetchQuestByQuestId, fetchQuestsCompactCatalog, fetchQuestsList } from '@/api/quests'
import type { ApiQuestBundle, ApiQuestMeta } from '@/api/quests'
import {
  readCachedQuestBundle,
  writeCachedQuestBundle,
  readCachedQuestsList,
  writeCachedQuestsList,
  QUEST_BUNDLE_CACHE_PREFIX,
} from '@/api/questBundleCache'
import { LEGACY_QUEST_LIST_CACHE_KEY, questListCacheKey } from '@/api/questListCache'
import { adaptBundle, adaptMeta } from '@/utils/questAdapters'
import { filterQuestsCompletedByOthers } from '@/utils/questCatalogSelection'

const questBundleDenialKey = (questId: string) => `${QUEST_BUNDLE_DENIAL_PREFIX}${encodeURIComponent(questId)}`;

jest.mock('@/api/client', () => ({
  apiClient: { request: jest.fn(), get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  ApiError: jest.requireActual('@/api/clientErrors').ApiError,
}))

const AsyncStorage = require('@react-native-async-storage/async-storage')
const mockedGet = apiClient.get as jest.MockedFunction<typeof apiClient.get>

const QUEST_ID = 'minsk-cmok'

const makeRawBundle = (): ApiQuestBundle => ({
  id: 777,
  quest_id: QUEST_ID,
  title: 'Тест-квест',
  cover_url: 'https://metravel.by/cover.jpg',
  steps: JSON.stringify([
    {
      id: 1,
      step_id: 'step-1',
      title: 'Первая точка',
      location: 'Площадь',
      story: 'История',
      task: 'Кто изображён на фасаде?',
      answer_pattern: { type: 'exact', value: 'дракон' },
      lat: 53.9,
      lng: 27.56,
      maps_url: 'https://maps.example/1',
      image_url: 'https://metravel.by/step-1.jpg',
      order: 1,
    },
  ]),
  finale: { text: 'Финал', video_url: null, poster_url: null },
  intro: null,
  storage_key: 'quest_minsk_cmok',
  city: { id: 1, name: 'Минск', lat: '53.9', lng: '27.56', country_code: 'BY' },
})

describe('questBundleCache offline round-trip', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    AsyncStorage.__reset?.()
    __resetQuestBundleDenialProcessForTests()
    mockOfflinePackages.clear()
  })

  const key = `quest:${QUEST_ID}`
  const assertKeyless = (value: unknown) => {
    expect(JSON.stringify(value)).not.toMatch(/answer_pattern|answer_value|answer_type|answer_variants|дракон|private-key/)
  }

  it('keeps content and public input metadata while dropping keys from storage', async () => {
    const bundle = makeRawBundle()
    await writeCachedQuestBundle(QUEST_ID, bundle, 1_700_000_000_000)

    const stored = await AsyncStorage.getItem(`${QUEST_BUNDLE_CACHE_PREFIX}${QUEST_ID}`)
    expect(stored).toBeNull()
    expect(mockOfflinePackages.has(`quest:${QUEST_ID}`)).toBe(true)

    const read = await readCachedQuestBundle(QUEST_ID)
    expect(read).toMatchObject({
      title: bundle.title,
      steps: [{ id: 1, step_id: 'step-1', task: 'Кто изображён на фасаде?', answer_input: { mode: 'checked' } }],
    })
    assertKeyless(read)
    assertKeyless(mockOfflinePackages.get(key))
    expect(JSON.stringify(bundle)).toContain('дракон')
  })

  it('migrates a legacy bundle once and removes its old writable key', async () => {
    const bundle = makeRawBundle()
    await AsyncStorage.setItem(`${QUEST_BUNDLE_CACHE_PREFIX}${QUEST_ID}`, JSON.stringify({
      version: 1,
      savedAt: 1_700_000_000_000,
      bundle,
    }))

    const migrated = await readCachedQuestBundle(QUEST_ID)
    expect(migrated?.quest_id).toBe(QUEST_ID)
    assertKeyless(migrated)
    await expect(AsyncStorage.getItem(`${QUEST_BUNDLE_CACHE_PREFIX}${QUEST_ID}`)).resolves.toBeNull()
    await expect(readCachedQuestBundle(QUEST_ID)).resolves.toEqual(migrated)
    assertKeyless(mockOfflinePackages.get(key))
  })

  it('sanitizes direct pins including old intro, public/legacy mixtures and serialized free input', async () => {
    const bundle = {
      ...makeRawBundle(),
      is_completed_by_me: true,
      user_rating: 5 as const,
      intro: JSON.stringify({ id: 7, answer_type: 'exact', answer_value: 'private-key' }),
      steps: JSON.stringify([
        { id: 1, answer_pattern: JSON.stringify({ type: 'any_text', value: '{"min_length":6}' }) },
        { id: 2, answer_pattern: { type: 'range', value: { min: 4, max: 6 } } },
        { id: 3, answer_input: { mode: 'any_number', value: 'private-key' }, answer_pattern: 'any' },
        { id: 4, answer_input: { mode: 'checked' }, answer_variants: ['private-key'] },
      ]),
    }
    await saveQuestOffline(bundle, { pinned: true, trackOperation: false })
    const read = await readQuestOffline(QUEST_ID)
    expect(read).toMatchObject({
      intro: { id: 7, answer_input: { mode: 'checked' } },
      steps: [
        { answer_input: { mode: 'any_text', min_length: 6 }, input_type: 'text' },
        { answer_input: { mode: 'checked' }, input_type: 'number' },
        { answer_input: { mode: 'any_number' } },
        { answer_input: { mode: 'checked' } },
      ],
    })
    expect(read).not.toHaveProperty('is_completed_by_me')
    expect(read).not.toHaveProperty('user_rating')
    assertKeyless(read)
    assertKeyless(mockOfflinePackages.get(key))
    expect(packageStore.write).toHaveBeenCalledTimes(1)
  })

  it.each(['open', 'passive save', 'write failure'])('upgrades pinned snapshots with photos on %s', async (scenario) => {
    const assets = [{ id: 'hero', uri: 'file:///hero.jpg', bytes: 42 }]
    await offlineCatalog.save({
      key, type: 'quest', sourceId: QUEST_ID, pinned: true, includePhotos: true, assets,
      route: '/quests/1/minsk-cmok', title: 'Pinned', snapshot: { ...makeRawBundle(), title: 'Pinned' },
    })
    if (scenario === 'write failure') jest.mocked(packageStore.write).mockRejectedValueOnce(new Error('quota'))
    if (scenario === 'passive save') {
      await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
      assertKeyless(mockOfflinePackages.get(key))
    }
    const clean = await readCachedQuestBundle(QUEST_ID)
    expect(clean?.title).toBe('Pinned')
    assertKeyless(clean)
    if (scenario === 'write failure') {
      expect(JSON.stringify(mockOfflinePackages.get(key))).toContain('дракон')
      await readCachedQuestBundle(QUEST_ID)
    }
    expect(mockOfflinePackages.get(key)).toMatchObject({ assets, snapshot: { title: 'Pinned' } })
    assertKeyless(mockOfflinePackages.get(key))
    await expect(offlineCatalog.get(key)).resolves.toMatchObject({ pinned: true, includePhotos: true, assetCount: 1 })
  })

  it('returns null for a missing quest', async () => {
    expect(await readCachedQuestBundle('does-not-exist')).toBeNull()
  })

  it('falls back to cache when the network fetch fails and adaptBundle stays functional', async () => {
    // Заранее положили сырой бандл (как после прошлой онлайн-загрузки).
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())

    // Сеть недоступна — fetch падает.
    mockedGet.mockRejectedValue(new Error('offline'))

    const bundle = await fetchQuestByQuestId(QUEST_ID)
    expect(bundle.quest_id).toBe(QUEST_ID)

    // The cached route remains readable but acceptance requires a server response.
    const adapted = adaptBundle(bundle)
    expect(adapted.steps).toHaveLength(1)
    const checker = adapted.steps[0].answer
    expect(adapted.steps[0].answerInput).toEqual({ mode: 'checked' })
    expect(adapted.steps[0].answerDisplay).toBeUndefined()
    expect(checker('Дракон')).toBe(false)
    expect(checker('кот')).toBe(false)
  })

  it('does not return an offline bundle after the server requires a new quest protocol', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const before = await readCachedQuestBundle(QUEST_ID)
    mockedGet.mockRejectedValueOnce(new ApiError(426, 'upgrade', { code: 'quest_client_upgrade_required', minimum_protocol: 2 }))
    await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ name: 'QuestClientUpgradeRequiredError', status: 426 })
    expect(before).not.toBeNull()
    expect(await readCachedQuestBundle(QUEST_ID)).toBeNull()
    assertKeyless(mockOfflinePackages.get(key))
  })

  it.each([401, 403, 426, 429])('does not mask authoritative non-upgrade HTTP %s using cached quest', async status => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const rejection = new ApiError(status, 'ordinary rejection', { code: 'other' })
    mockedGet.mockRejectedValueOnce(rejection)
    await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toBe(rejection)
  })

  describe('live resume offer against a warm offline package', () => {
    const verify = () => verifyUnfinishedQuest('user:81', 'ru', new AbortController().signal, () => true)
    const request = jest.mocked(apiClient.request)
    beforeEach(async () => {
      const raw = makeRawBundle()
      await writeCachedQuestBundle(QUEST_ID, raw)
      const bundle = adaptBundle(raw)
      jest.spyOn(resume, 'readUnfinishedQuest').mockResolvedValue({
        owner: 'user:81', serverId: 71, cityId: '1', questId: QUEST_ID, storageBase: 'quest_minsk_cmok',
        edition: resume.questResumeEdition(bundle), savedAt: 123,
      })
    })
    afterEach(() => {
      jest.mocked(resume.readUnfinishedQuest).mockRestore()
      request.mockReset()
    })

    it.each([401, 404, 426])('retains a bundle HTTP %i denial across restart and offline reads', async status => {
      const data = status === 426 ? { code: 'quest_client_upgrade_required', minimum_protocol: 2 } : ''
      request.mockRejectedValueOnce(new ApiError(status, 'denied', data))
      await expect(verify()).resolves.toBeNull()
      __resetQuestBundleDenialProcessForTests()
      request.mockRejectedValueOnce(new ApiError(401, 'no local token'))
      await expect(verify()).resolves.toBeNull()
      mockedGet.mockRejectedValueOnce(new Error('offline'))
      await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({
        status, ...(status === 426 ? { name: 'QuestClientUpgradeRequiredError' } : {}),
      })
      expect(await readCachedQuestBundle(QUEST_ID)).toBeNull()
    })

    it.each(['missing token', 'cancel', 'offline', 'missing progress'])('does not deny the bundle on %s', async reason => {
      if (reason === 'missing progress') request.mockResolvedValueOnce(makeRawBundle()).mockRejectedValueOnce(new ApiError(404, 'missing'))
      if (reason === 'missing token') request.mockRejectedValueOnce(new ApiError(401, 'no local token'))
      if (reason === 'cancel') request.mockRejectedValueOnce(Object.assign(new Error('cancel'), { name: 'AbortError' }))
      if (reason === 'offline') request.mockRejectedValueOnce(new Error('offline'))
      await expect(verify()).resolves.toBeNull()
      expect(request).toHaveBeenCalledTimes(reason === 'missing progress' ? 2 : 1)
      expect(await readCachedQuestBundle(QUEST_ID)).toMatchObject({ quest_id: QUEST_ID })
    })
  })

  it('does not resurrect a denied durable package on a later network failure until a live success', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const before = await readCachedQuestBundle(QUEST_ID)
    mockedGet.mockRejectedValueOnce(new ApiError(426, 'upgrade', { code: 'quest_client_upgrade_required', minimum_protocol: 2 }))
    await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ status: 426 })
    mockedGet.mockRejectedValueOnce(new Error('offline'))
    await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ status: 426 })
    expect(before).not.toBeNull()
    expect(await readCachedQuestBundle(QUEST_ID)).toBeNull()
    mockedGet.mockResolvedValueOnce(makeRawBundle())
    await expect(fetchQuestByQuestId(QUEST_ID)).resolves.toMatchObject({ quest_id: QUEST_ID })
    mockedGet.mockRejectedValueOnce(new Error('offline'))
    await expect(fetchQuestByQuestId(QUEST_ID)).resolves.toMatchObject({ quest_id: QUEST_ID })
  })

  it('does not write a validation marker for a quest without a cached package', async () => {
    mockedGet.mockResolvedValueOnce(makeRawBundle())
    const before = AsyncStorage.setItem.mock.calls.length
    await fetchQuestByQuestId(QUEST_ID, { persistOffline: false })
    const writes = AsyncStorage.setItem.mock.calls.slice(before)
    expect(writes.some(([storageKey]: [string]) => storageKey === questBundleDenialKey(QUEST_ID))).toBe(false)
    expect(await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))).toBeNull()
  })

  it('clears only its own pending fence on an ordinary network failure before any known denial', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    mockedGet.mockRejectedValueOnce(new Error('offline'))
    await expect(fetchQuestByQuestId(QUEST_ID)).resolves.toMatchObject({ quest_id: QUEST_ID })
    expect(await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))).toBeNull()
  })

  it('survives process reload and locale/encoded slug aliases without erasing any package or progress', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const packageBefore = JSON.stringify(mockOfflinePackages.get(key))
    await AsyncStorage.setItem('quest_progress_queue_v2', 'synthetic-progress')
    mockedGet.mockRejectedValueOnce(new ApiError(426, 'upgrade', { code: 'quest_client_upgrade_required', minimum_protocol: 2 }))
    await expect(fetchQuestByQuestId(QUEST_ID, { locale: 'ru' })).rejects.toMatchObject({ status: 426 })
    const marker = await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))
    expect(marker).toContain('minimumProtocol')
    expect(marker).not.toMatch(/answer|owner|token|progress|дракон/)
    __resetQuestBundleDenialProcessForTests()
    mockedGet.mockRejectedValueOnce(new Error('offline'))
    await expect(fetchQuestByQuestId('minsk%2Dcmok', { locale: 'pl' })).rejects.toMatchObject({ name: 'QuestClientUpgradeRequiredError', status: 426 })
    expect(await readQuestOffline(QUEST_ID)).toBeNull()
    expect(await readCachedQuestBundle('minsk%2Dcmok')).toBeNull()
    expect(JSON.stringify(mockOfflinePackages.get(key))).toBe(packageBefore)
    expect(await AsyncStorage.getItem('quest_progress_queue_v2')).toBe('synthetic-progress')
    mockedGet.mockResolvedValueOnce(makeRawBundle())
    await expect(fetchQuestByQuestId(QUEST_ID, { locale: 'pl' })).resolves.toMatchObject({ quest_id: QUEST_ID })
    expect(await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))).toBeNull()
  })

  it('leaves a durable pending fence after interruption and only live success lifts it', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    await expect(withQuestBundleValidation(QUEST_ID, async () => { throw Object.assign(new Error('process interrupted'), { name: 'AbortError' }) })).rejects.toThrow('interrupted')
    expect(await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))).toContain('pending')
    __resetQuestBundleDenialProcessForTests()
    mockedGet.mockRejectedValueOnce(new Error('offline'))
    await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ status: 426 })
    expect(await readCachedQuestBundle(QUEST_ID)).toBeNull()
    mockedGet.mockResolvedValueOnce(makeRawBundle())
    await fetchQuestByQuestId(QUEST_ID)
    expect(await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))).toBeNull()
  })

  it('fences reload with a verified pending marker when the final denial write fails', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const before = JSON.stringify(mockOfflinePackages.get(key))
    const original = AsyncStorage.setItem.getMockImplementation()
    AsyncStorage.setItem.mockImplementation(async (storageKey: string, value: string) => {
      if (storageKey === questBundleDenialKey(QUEST_ID) && JSON.parse(value).kind === 'denied') throw new Error('quota')
      return original(storageKey, value)
    })
    try {
      mockedGet.mockRejectedValueOnce(new ApiError(426, 'upgrade', { code: 'quest_client_upgrade_required', minimum_protocol: 2 }))
      await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ name: 'QuestClientUpgradeRequiredError' })
      await expect(ensureQuestBundleDenialDurable(QUEST_ID)).rejects.toThrow()
      expect(await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))).toContain('pending')
      __resetQuestBundleDenialProcessForTests()
      mockedGet.mockRejectedValueOnce(new Error('offline'))
      await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ status: 426 })
      expect(await readCachedQuestBundle(QUEST_ID)).toBeNull()
      expect(JSON.stringify(mockOfflinePackages.get(key))).toBe(before)
    } finally { AsyncStorage.setItem.mockImplementation(original) }
  })

  it('does not treat an unreadable offline manifest as proof no cached package exists', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const original = AsyncStorage.getItem.getMockImplementation()
    AsyncStorage.getItem.mockImplementation(async (storageKey: string) => {
      if (storageKey === 'offline-catalog:manifest:v1') throw new Error('unreadable')
      return original(storageKey)
    })
    try {
      await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ status: 426 })
      expect(mockedGet).not.toHaveBeenCalled()
    } finally { AsyncStorage.getItem.mockImplementation(original) }
  })

  it('bounds durable marker count without evicting any known denial', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const marker = JSON.stringify({ version: 1, generation: 'previous', kind: 'denied', status: 426, minimumProtocol: 2 })
    for (let i = 0; i < 128; i++) await AsyncStorage.setItem(questBundleDenialKey(`denied-${i}`), marker)
    await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ status: 426 })
    expect(mockedGet).not.toHaveBeenCalled()
    expect(await AsyncStorage.getItem(questBundleDenialKey('denied-0'))).toBe(marker)
    expect(await AsyncStorage.getItem(questBundleDenialKey(QUEST_ID))).toBeNull()
  })

  it('serializes competing package markers at the last available capacity slot', async () => {
    const other = 'other-capacity-quest'
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    await writeCachedQuestBundle(other, { ...makeRawBundle(), quest_id: other })
    const marker = JSON.stringify({ version: 1, generation: 'previous', kind: 'denied', status: 426, minimumProtocol: 2 })
    for (let i = 0; i < 127; i++) await AsyncStorage.setItem(questBundleDenialKey(`bound-${i}`), marker)
    const validated = () => Promise.resolve('dispatched')
    const results = await Promise.allSettled([withQuestBundleValidation(QUEST_ID, validated), withQuestBundleValidation(other, validated)])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
    expect((await AsyncStorage.getAllKeys()).filter((value: string) => value.startsWith('quest-bundle:denial:v1:'))).toHaveLength(128)
  })

  it('does not send a request against a known package when its pending fence cannot persist', async () => {
    await writeCachedQuestBundle(QUEST_ID, makeRawBundle())
    const original = AsyncStorage.setItem.getMockImplementation()
    AsyncStorage.setItem.mockImplementation(async (storageKey: string, value: string) => {
      if (storageKey === questBundleDenialKey(QUEST_ID)) throw new Error('quota')
      return original(storageKey, value)
    })
    try {
      await expect(fetchQuestByQuestId(QUEST_ID)).rejects.toMatchObject({ status: 426 })
      expect(mockedGet).not.toHaveBeenCalled()
    } finally { AsyncStorage.setItem.mockImplementation(original) }
  })

  it('keeps live legacy matching while caching the public snapshot', async () => {
    mockedGet.mockResolvedValue(makeRawBundle())

    const live = await fetchQuestByQuestId(QUEST_ID)
    expect(adaptBundle(live).steps[0].answer('Дракон')).toBe(true)
    assertKeyless(mockOfflinePackages.get(key))

    const cached = await readCachedQuestBundle(QUEST_ID)
    expect(cached?.quest_id).toBe(QUEST_ID)
  })

  it('does not cache the bundle when the reader opts out of the offline commit', async () => {
    mockedGet.mockResolvedValue(makeRawBundle())

    // Городская посадочная читает бандлы квестов, которых посетитель не
    // открывал (#1569): такой квест не должен занимать слот «недавних».
    await fetchQuestByQuestId(QUEST_ID, { persistOffline: false })
    await Promise.resolve()

    expect(await readCachedQuestBundle(QUEST_ID)).toBeNull()
  })

  it('rethrows when the fetch fails and there is no cache', async () => {
    mockedGet.mockRejectedValue(new Error('offline'))
    await expect(fetchQuestByQuestId('uncached-quest')).rejects.toThrow('offline')
  })
})

const makeRawMeta = (): ApiQuestMeta[] => [
  {
    id: 777,
    quest_id: QUEST_ID,
    title: 'Тест-квест',
    points: '5',
    city_id: '1',
    city_name: 'Минск',
    lat: '53.9',
    lng: '27.56',
    duration_min: 60,
    difficulty: 'easy',
    tags: null,
    pet_friendly: false,
    cover_url: 'https://metravel.by/cover.jpg',
    rating_avg: 4.5,
    rating_count: 10,
    user_rating: null,
    completions_count: 3,
    is_completed_by_me: false,
    first_completer: null,
  },
]

describe('questsList offline round-trip', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    AsyncStorage.__reset?.()
    __resetQuestBundleDenialProcessForTests()
    mockOfflinePackages.clear()
  })

  it('preserves public metadata and marks the shared snapshot personal status unavailable', async () => {
    const list = makeRawMeta()
    await writeCachedQuestsList(list, 'ru', 1_700_000_000_000)

    const stored = await AsyncStorage.getItem(questListCacheKey('ru'))
    expect(stored).toContain('"version":2')

    expect(await readCachedQuestsList('ru')).toEqual(list.map((quest) => ({
      ...quest,
      personal_status_unavailable: true,
    })))
  })

  it('never persists or revives route proof from an older ordinary catalog envelope', async () => {
    const old = [{ ...makeRawMeta()[0], verified_route: { distance_m: 1400, step_free: true } }]
    await AsyncStorage.setItem(questListCacheKey('ru'), JSON.stringify({ version: 2, savedAt: 1, list: old }))
    expect((await readCachedQuestsList('ru'))?.[0]).not.toHaveProperty('verified_route')
    expect(adaptMeta((await readCachedQuestsList('ru'))![0]).verifiedRoute).toBeUndefined()
    await writeCachedQuestsList(old, 'ru')
    const next = JSON.parse((await AsyncStorage.getItem(questListCacheKey('ru'))) as string)
    expect(next.list[0]).not.toHaveProperty('verified_route')
    await AsyncStorage.removeItem(questListCacheKey('ru'))
    await AsyncStorage.setItem(LEGACY_QUEST_LIST_CACHE_KEY, JSON.stringify({ version: 1, savedAt: 1, list: old }))
    expect((await readCachedQuestsList('ru'))?.[0]).not.toHaveProperty('verified_route')
  })

  it('returns null when nothing is cached', async () => {
    expect(await readCachedQuestsList('ru')).toBeNull()
  })

  it('caches the raw list on a successful fetch', async () => {
    mockedGet.mockResolvedValue(makeRawMeta())

    await fetchQuestsList()
    // Даём отработать fire-and-forget записи в кэш.
    await Promise.resolve()

    const cached = await readCachedQuestsList('ru')
    expect(cached?.[0]?.quest_id).toBe(QUEST_ID)
  })

  it('falls back to the cached list when the network fetch fails', async () => {
    await writeCachedQuestsList(makeRawMeta(), 'ru')
    mockedGet.mockRejectedValue(new Error('offline'))

    const list = await fetchQuestsList()
    expect(list).toHaveLength(1)
    expect(list[0].quest_id).toBe(QUEST_ID)
  })

  it('rethrows when the list fetch fails and there is no cache', async () => {
    mockedGet.mockRejectedValue(new Error('offline'))
    await expect(fetchQuestsList()).rejects.toThrow('offline')
  })

  it('does not attribute sanitized own completions to others and restores filtering after a fresh response', async () => {
    const mineOnly = { ...makeRawMeta()[0], is_completed_by_me: true, completions_count: 1 }
    await writeCachedQuestsList([mineOnly], 'ru')
    mockedGet.mockRejectedValue(new Error('offline'))

    const offline = (await fetchQuestsList()).map(adaptMeta)
    expect(offline[0]).toMatchObject({ isCompletedByMe: false, completionsCount: 1, personalStatusUnavailable: true })
    expect(filterQuestsCompletedByOthers(offline)).toEqual([])

    // A fresh successful response replaces the shared snapshot, including its marker.
    mockedGet.mockResolvedValue([{ ...mineOnly, is_completed_by_me: false }])
    const online = (await fetchQuestsList()).map(adaptMeta)
    expect(online[0].personalStatusUnavailable).toBe(false)
    expect(filterQuestsCompletedByOthers(online).map((quest) => quest.id)).toEqual([QUEST_ID])
  })
})

// #1793: ключ каталога один на устройство, поэтому персональные поля не должны
// ни попадать в него, ни выходить из него — иначе после выхода или смены
// аккаунта следующий пользователь видит чужие «Пройден» и чужую оценку.
describe('questsList cache keeps personal fields out of device-shared storage', () => {
  const makeCompletedMeta = (): ApiQuestMeta[] =>
    makeRawMeta().map((meta) => ({ ...meta, is_completed_by_me: true, user_rating: 5 as const }))

  const writeLegacyEnvelope = async (list: ApiQuestMeta[]) => {
    await AsyncStorage.setItem(
      LEGACY_QUEST_LIST_CACHE_KEY,
      JSON.stringify({ version: 1, savedAt: 1_700_000_000_000, list }),
    )
  }

  beforeEach(() => {
    jest.clearAllMocks()
    AsyncStorage.__reset?.()
    __resetQuestBundleDenialProcessForTests()
    mockOfflinePackages.clear()
  })

  it('does not persist the personal flag or rating', async () => {
    await writeCachedQuestsList(makeCompletedMeta(), 'ru')

    const stored = JSON.parse((await AsyncStorage.getItem(questListCacheKey('ru'))) as string)
    expect(stored.list[0].is_completed_by_me).toBe(false)
    expect(stored.list[0].user_rating).toBeNull()
    // Общие поля остаются: офлайн-карточка по-прежнему знает рейтинг и счётчик.
    expect(stored.list[0].rating_avg).toBe(4.5)
    expect(stored.list[0].completions_count).toBe(3)
  })

  it('drops the personal flag from a cache written by an older client', async () => {
    await writeLegacyEnvelope(makeCompletedMeta())

    const cached = await readCachedQuestsList('ru')
    expect(cached?.[0]?.is_completed_by_me).toBe(false)
    expect(cached?.[0]?.user_rating).toBeNull()
    expect(cached?.[0]?.personal_status_unavailable).toBe(true)
  })

  it('does not show the previous account completions in the offline catalog', async () => {
    await writeLegacyEnvelope(makeCompletedMeta())
    mockedGet.mockRejectedValue(new Error('offline'))

    const list = await fetchQuestsList()
    expect(list[0].is_completed_by_me).toBe(false)
  })

  it('does not show them in the offline compact catalog either', async () => {
    await writeLegacyEnvelope(makeCompletedMeta())
    mockedGet.mockRejectedValue(new Error('offline'))

    const list = await fetchQuestsCompactCatalog()
    expect(list[0].is_completed_by_me).toBe(false)
  })
})

// #2197: каталог хранится по локали контента, сохранённый квест — одной записью
// с `content_locale` в снимке. Без сети лучше пройти квест на другом языке, чем
// потерять его.
describe('offline copies by content locale', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    AsyncStorage.__reset?.()
    __resetQuestBundleDenialProcessForTests()
    mockOfflinePackages.clear()
  })

  const metaOn = (locale: string): ApiQuestMeta[] =>
    makeRawMeta().map((meta) => ({ ...meta, title: `title-${locale}`, content_locale: locale }))

  it('writes the catalog under its own locale and reads that copy first', async () => {
    await writeCachedQuestsList(metaOn('ru'), 'ru')
    await writeCachedQuestsList(metaOn('pl'), 'pl')

    expect(await AsyncStorage.getItem(questListCacheKey('pl'))).toContain('title-pl')
    expect((await readCachedQuestsList('pl'))?.[0]?.title).toBe('title-pl')
    expect((await readCachedQuestsList('ru'))?.[0]?.title).toBe('title-ru')
  })

  it('falls back to a copy on another locale before the legacy list', async () => {
    await writeCachedQuestsList(metaOn('be'), 'be')
    await AsyncStorage.setItem(
      LEGACY_QUEST_LIST_CACHE_KEY,
      JSON.stringify({ version: 1, savedAt: 1, list: makeRawMeta().map((meta) => ({ ...meta, title: 'legacy' })) }),
    )

    const cached = await readCachedQuestsList('pl')
    expect(cached?.[0]?.title).toBe('title-be')
    expect(adaptMeta(cached![0]).contentLocale).toBe('be')
  })

  it('drops the unreachable legacy list once a localized copy is written', async () => {
    await AsyncStorage.setItem(
      LEGACY_QUEST_LIST_CACHE_KEY,
      JSON.stringify({ version: 1, savedAt: 1, list: makeRawMeta() }),
    )
    await writeCachedQuestsList(metaOn('pl'), 'pl')

    expect(await AsyncStorage.getItem(LEGACY_QUEST_LIST_CACHE_KEY)).toBeNull()
    expect((await readCachedQuestsList('ru'))?.[0]?.title).toBe('title-pl')
  })

  it('reads the pre-translation v1 list as Russian when no localized copy exists', async () => {
    await AsyncStorage.setItem(
      LEGACY_QUEST_LIST_CACHE_KEY,
      JSON.stringify({ version: 1, savedAt: 1, list: makeRawMeta() }),
    )
    mockedGet.mockRejectedValue(new Error('offline'))

    const list = await fetchQuestsList({ locale: 'en' })
    expect(list[0].quest_id).toBe(QUEST_ID)
    expect(adaptMeta(list[0]).contentLocale).toBe('ru')
    // Легаси-копия не мигрируется и не переписывается.
    expect(await AsyncStorage.getItem(questListCacheKey('en'))).toBeNull()
  })

  it('opens the saved quest offline on another language and keeps one catalog record', async () => {
    mockedGet.mockResolvedValue({ ...makeRawBundle(), title: 'Smok', content_locale: 'pl', available_locales: ['ru', 'pl'] })
    await fetchQuestByQuestId(QUEST_ID, { locale: 'pl' })
    expect(mockedGet.mock.calls[0][0]).toBe(`/quests/by-quest-id/${QUEST_ID}/?lang=pl`)

    mockedGet.mockRejectedValue(new Error('offline'))
    const offline = await fetchQuestByQuestId(QUEST_ID, { locale: 'en' })
    expect(offline.title).toBe('Smok')
    const adapted = adaptBundle(offline)
    expect(adapted.contentLocale).toBe('pl')
    expect(adapted.steps.every((step) => step.contentLocale === 'pl')).toBe(true)
    expect([...mockOfflinePackages.keys()].filter((key) => key.includes(QUEST_ID))).toEqual([`quest:${QUEST_ID}`])
  })
})
