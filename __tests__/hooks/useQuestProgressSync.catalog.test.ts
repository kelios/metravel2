import AsyncStorage from '@react-native-async-storage/async-storage'
import { QUEST_PROGRESS_QUEUE_KEY } from '@/utils/questProgressQueue'
import { act, renderHook } from '@testing-library/react-native'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { setActiveQueryClient } from '@/api/activeQueryClient'
import { queryKeys } from '@/api/queryKeys'
import type { ApiQuestMeta, ApiQuestProgress } from '@/api/quests'
import { QUESTS_LIST_STALE_TIME } from '@/hooks/questsListCachePolicy'

let mockOwnerId: string | null = 'A'
jest.mock('@/stores/authStore', () => ({
  getAuthSessionGeneration: () => 0,
  useAuthStore: { subscribe: () => () => {}, getState: () => ({ authReady: true, userId: mockOwnerId, isAuthenticated: mockOwnerId !== null }) },
}))
jest.mock('@/hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: true }) }))
jest.mock('@/api/quests', () => ({
  fetchQuestProgress: jest.fn(), withQuestProgress: jest.fn(), updateProgress: jest.fn(),
  deleteProgress: jest.fn().mockResolvedValue(undefined),
}))

const { fetchQuestProgress, withQuestProgress, updateProgress } = require('@/api/quests') as {
  fetchQuestProgress: jest.Mock; withQuestProgress: jest.Mock; updateProgress: jest.Mock
}
const { useQuestProgressSync } = require('@/hooks/useQuestsApi') as typeof import('@/hooks/useQuestsApi')
const progress = { id: 42, quest: 1, user: 10, answers: {}, attempts: {}, hints: {}, skipped: {}, completed: false } as ApiQuestProgress
const catalog = (completed: boolean) => [{ quest_id: 'q', is_completed_by_me: completed }] as ApiQuestMeta[]
const pending = { currentIndex: 1, unlockedIndex: 1, answers: { one: 'answer' }, attempts: {}, hints: {}, showMap: false, completed: true }
const flush = async () => { await act(async () => { for (let i = 0; i < 15; i++) await Promise.resolve() }) }

describe('quest completion catalog refresh after server acknowledgement', () => {
  let client: QueryClient
  let fetchCatalog: jest.Mock
  let unsubscribe: () => void
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockOwnerId = 'A'
    fetchQuestProgress.mockResolvedValue(progress)
    // #1905: писатель получает серверную запись из очереди квеста.
    withQuestProgress.mockImplementation((_questId: string, task: (p: ApiQuestProgress) => Promise<unknown>) => task(progress))
    updateProgress.mockResolvedValue({ ...progress, completed: true })
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
    setActiveQueryClient(client)
    client.setQueryData(queryKeys.questsCatalog('ru'), catalog(false))
    client.setQueryData(queryKeys.userPointsAll('A'), ['point'])
    fetchCatalog = jest.fn().mockResolvedValue(catalog(true))
    const observer = new QueryObserver(client, { queryKey: queryKeys.questsCatalog('ru'), queryFn: fetchCatalog, staleTime: QUESTS_LIST_STALE_TIME })
    unsubscribe = observer.subscribe(() => undefined)
  })
  afterEach(() => {
    unsubscribe()
    setActiveQueryClient(null)
    client.clear()
    jest.clearAllTimers()
    jest.useRealTimers()
  })
  const mount = async () => {
    const rendered = await renderHook(() => useQuestProgressSync('q', true))
    await flush()
    return rendered
  }
  const save = async (result: { current: ReturnType<typeof useQuestProgressSync> }, completed = true) => {
    await act(() => result.current.saveProgress({ ...pending, completed }))
    await act(() => jest.advanceTimersByTime(2000))
    await flush()
  }

  it('does not refresh while PATCH is pending; refreshes once after ACK and deduplicates repeat saves', async () => {
    const { result, unmount } = await mount()
    let acknowledge!: (value: ApiQuestProgress) => void
    updateProgress.mockImplementationOnce(() => new Promise<ApiQuestProgress>((resolve) => { acknowledge = resolve }))
    await save(result)
    expect(fetchCatalog).not.toHaveBeenCalled()
    acknowledge({ ...progress, completed: true })
    await flush()
    expect(fetchCatalog).toHaveBeenCalledTimes(1)
    await save(result)
    expect(fetchCatalog).toHaveBeenCalledTimes(1)
    expect(client.getQueryState(queryKeys.userPointsAll('A'))?.isInvalidated).toBe(false)
    await unmount()
  })

  it('clears stale catalog credit after rejection and refreshes on a later confirmation', async () => {
    const { result, unmount } = await mount()
    client.setQueryData(queryKeys.questsCatalog('ru'), catalog(true))
    updateProgress.mockResolvedValueOnce({ ...progress, completed: false, completionRejected: true })
    await save(result)
    expect(result.current.progress?.completionRejected).toBe(true)
    expect(client.getQueryData(queryKeys.questsCatalog('ru'))).toEqual(catalog(false))
    expect(fetchCatalog).not.toHaveBeenCalled()
    await save(result)
    expect(result.current.progress?.completed).toBe(true)
    expect(fetchCatalog).toHaveBeenCalledTimes(1)
    await unmount()
  })

  it('failed PATCH and partial progress do not refresh', async () => {
    const { result, unmount } = await mount()
    updateProgress.mockRejectedValueOnce(new Error('offline'))
    await save(result)
    expect(fetchCatalog).not.toHaveBeenCalled()
    updateProgress.mockResolvedValue({ ...progress, completed: false })
    await save(result, false)
    expect(fetchCatalog).not.toHaveBeenCalled()
    await unmount()
  })

  it('unmount during in-flight completion preserves pending without a duplicate PATCH', async () => {
    const { result, unmount } = await mount()
    const acknowledgements: Array<(value: ApiQuestProgress) => void> = []
    updateProgress.mockImplementation(() => new Promise<ApiQuestProgress>((resolve) => { acknowledgements.push(resolve) }))
    await save(result)
    await unmount()
    await flush()
    expect(acknowledgements).toHaveLength(1)
    const queued = JSON.parse((await AsyncStorage.getItem(QUEST_PROGRESS_QUEUE_KEY)) ?? '[]')
    expect(queued).toEqual(expect.arrayContaining([expect.objectContaining({ questId: 'q', ownerId: 'A', snapshot: expect.objectContaining({ answers: pending.answers }) })]))
    acknowledgements[0]({ ...progress, completed: true, answers: pending.answers, current_index: 1, unlocked_index: 1, show_map: false })
    await flush()
    expect(fetchCatalog).toHaveBeenCalledTimes(1)
    expect(updateProgress).toHaveBeenCalledTimes(1)
    const leftover = JSON.parse((await AsyncStorage.getItem(QUEST_PROGRESS_QUEUE_KEY)) ?? '[]')
    expect(leftover.find((entry: any) => entry.questId === 'q' && entry.ownerId === 'A')).toBeUndefined()
  })

  it('late acknowledgement for account A does not affect B catalog', async () => {
    const { result, unmount } = await mount()
    let acknowledge!: (value: ApiQuestProgress) => void
    updateProgress.mockImplementationOnce(() => new Promise<ApiQuestProgress>((resolve) => { acknowledge = resolve }))
    await save(result)
    mockOwnerId = 'B'
    acknowledge({ ...progress, completed: true })
    await flush()
    expect(fetchCatalog).not.toHaveBeenCalled()
    expect(client.getQueryData(queryKeys.questsCatalog('ru'))).toEqual(catalog(false))
    await unmount()
  })

  it('reset then replay can refresh the completion again', async () => {
    const { result, unmount } = await mount()
    await save(result)
    expect(fetchCatalog).toHaveBeenCalledTimes(1)
    // Сервер подтвердил удаление строки: каталог перечитывается — число
    // прохождений в нём уже без этого игрока (#2092).
    fetchCatalog.mockResolvedValueOnce(catalog(false))
    await act(async () => result.current.resetProgress())
    await flush()
    expect(fetchCatalog).toHaveBeenCalledTimes(2)
    expect(client.getQueryData(queryKeys.questsCatalog('ru'))).toEqual(catalog(false))
    await save(result)
    expect(fetchCatalog).toHaveBeenCalledTimes(3)
    await unmount()
  })

  // #2033: прохождение сброшено на другом устройстве — визард стёр копию, но
  // «Пройден» в кэше каталога и бандла этого устройства жил бы до 30 минут.
  it('confirmed missing progress drops a stale completion mark; a failed read keeps it', async () => {
    const markCompleted = () => {
      client.setQueryData(queryKeys.questsCatalog('ru'), catalog(true))
      client.setQueryData(queryKeys.questBundle('q', 'ru'), { id: 1, quest_id: 'q', is_completed_by_me: true })
    }
    const bundleMark = () => client.getQueryData<{ is_completed_by_me?: boolean }>(queryKeys.questBundle('q', 'ru'))?.is_completed_by_me

    markCompleted()
    fetchQuestProgress.mockRejectedValueOnce(new Error('Network request failed'))
    const failed = await mount()
    expect(client.getQueryData(queryKeys.questsCatalog('ru'))).toEqual(catalog(true))
    expect(bundleMark()).toBe(true)
    await failed.unmount()

    fetchQuestProgress.mockResolvedValueOnce(null)
    const missing = await mount()
    expect(client.getQueryData(queryKeys.questsCatalog('ru'))).toEqual(catalog(false))
    expect(bundleMark()).toBe(false)
    await missing.unmount()

    markCompleted()
    fetchQuestProgress.mockResolvedValueOnce({ ...progress, id: 57, completed: false })
    const restarted = await mount()
    expect(bundleMark()).toBe(false)
    await restarted.unmount()

    markCompleted()
    fetchQuestProgress.mockResolvedValueOnce({ ...progress, completed: true })
    const completed = await mount()
    expect(bundleMark()).toBe(true)
    expect(fetchCatalog).not.toHaveBeenCalled()
    await completed.unmount()
  })

  it('inactive catalog is marked stale without a network fetch', async () => {
    unsubscribe()
    const { result, unmount } = await mount()
    await save(result)
    expect(fetchCatalog).not.toHaveBeenCalled()
    expect(client.getQueryState(queryKeys.questsCatalog('ru'))?.isInvalidated).toBe(true)
    expect(client.getQueryData(queryKeys.questsCatalog('ru'))).toEqual(catalog(true))
    await unmount()
  })
})
