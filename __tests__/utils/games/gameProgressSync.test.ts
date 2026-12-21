// #4404: синхронизация прогресса игр аккаунта с сервером (#4279) — GET на входе,
// PUT фактов с дебаунсом, ответ через `mergeOwner`, отказанные ключи остаются на
// устройстве, тихий повтор при сбое, гость без запросов.

import { ApiError } from '@/api/clientErrors'
import type { GameProgressServerState, GameProgressSnapshot } from '@/utils/games/gameProgressSnapshot'

const mockFetchGameProgress = jest.fn<Promise<GameProgressServerState>, []>()
const mockPutGameProgress = jest.fn<Promise<GameProgressServerState>, [GameProgressSnapshot]>()

jest.mock('@/api/gameProgress', () => ({
  fetchGameProgress: () => mockFetchGameProgress(),
  putGameProgress: (snapshot: GameProgressSnapshot) => mockPutGameProgress(snapshot),
}))

import { useAuthStore } from '@/stores/authStore'
import { useGameProgressStore } from '@/stores/gameProgressStore'
import {
  acquireGameProgressSync,
  GAME_PROGRESS_SYNC_DEBOUNCE_MS,
  GAME_PROGRESS_SYNC_RETRY_BASE_MS,
} from '@/utils/games/gameProgressSync'

const DONE_AT = '2026-12-10T10:00:00.000Z'
const serverState = (activities: GameProgressServerState['progress']['activities'] = {}, extra: Partial<GameProgressServerState> = {}) =>
  ({ progress: { activities, routeTasks: {} }, unknown: [], rejected: [], ...extra })

/** Сервер принимает всё присланное, кроме перечисленных ключей. */
const acceptExcept = (refused: { unknown?: string[]; rejected?: string[] } = {}) =>
  async (snapshot: GameProgressSnapshot): Promise<GameProgressServerState> => {
    const out = new Set([...(refused.unknown ?? []), ...(refused.rejected ?? [])])
    const activities = Object.fromEntries(Object.entries(snapshot.activities).filter(([key]) => !out.has(key)))
    return serverState(activities, {
      progress: { activities, routeTasks: snapshot.routeTasks ?? {} },
      unknown: refused.unknown ?? [],
      rejected: (refused.rejected ?? []).map((key) => ({ key, reason: 'invalid_record' })),
    })
  }

let nextUser = 100
let releases: (() => void)[] = []

/** Свой аккаунт на каждый тест: движок живёт на странице по владельцу. */
function signIn(): string {
  nextUser += 1
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: String(nextUser) })
  return `u${nextUser}`
}

function acquire(owner: string) {
  const release = acquireGameProgressSync(owner)
  releases.push(release)
  return release
}

const flush = (ms = 0) => jest.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  jest.useFakeTimers()
  mockFetchGameProgress.mockReset().mockResolvedValue(serverState())
  mockPutGameProgress.mockReset().mockImplementation(acceptExcept())
  useGameProgressStore.setState({ byOwner: {} })
})

afterEach(() => {
  releases.forEach((release) => release())
  releases = []
  jest.clearAllTimers()
  jest.useRealTimers()
})

describe('gameProgressSync (#4404)', () => {
  it('a guest makes no requests at all, even while playing', async () => {
    useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
    acquire('guest')
    const { saveRound, completeGame } = useGameProgressStore.getState()
    saveRound('guest', 'quiz:poland', '3', { index: 1 })
    completeGame('guest', 'quiz:poland', '3', 4, DONE_AT)
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 4)

    expect(mockFetchGameProgress).not.toHaveBeenCalled()
    expect(mockPutGameProgress).not.toHaveBeenCalled()
  })

  it('a new device reads the account once and merges it through mergeOwner', async () => {
    const owner = signIn()
    mockFetchGameProgress.mockResolvedValue(serverState({
      'quiz:poland': { edition: '3', status: 'completed', bestScore: 6, firstCompletedAt: DONE_AT },
    }))
    const originalMergeOwner = useGameProgressStore.getState().mergeOwner
    const mergeOwner = jest.spyOn(useGameProgressStore.getState(), 'mergeOwner')

    const release = acquire(owner)
    await flush()

    expect(mockFetchGameProgress).toHaveBeenCalledTimes(1)
    expect(mergeOwner).toHaveBeenCalledWith(owner, expect.objectContaining({ activities: expect.any(Object) }))
    expect(useGameProgressStore.getState().byOwner[owner].activities['quiz:poland']).toEqual({
      edition: '3', status: 'completed', bestScore: 6, firstCompletedAt: DONE_AT,
    })
    // Нового на устройстве нет — записывать нечего.
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).not.toHaveBeenCalled()

    // Возврат на игровой экран не читает сервер снова.
    release()
    acquire(owner)
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockFetchGameProgress).toHaveBeenCalledTimes(1)
    mergeOwner.mockRestore()
    useGameProgressStore.setState({ mergeOwner: originalMergeOwner })
  })

  it('on sign-in sends the local facts (without round and view) and keeps the local round', async () => {
    const owner = signIn()
    useGameProgressStore.setState({
      byOwner: {
        [owner]: {
          activities: {
            'quiz:poland': { edition: '/poland-v2.json', status: 'completed', bestScore: 4, firstCompletedAt: DONE_AT, round: { index: 2 } },
            'deck:kids': { edition: '/kids.json', status: 'started', bestScore: null, firstCompletedAt: null, view: 'round' },
          },
          routeTasks: { '201:mir': 'done' },
        },
      },
    })

    acquire(owner)
    await flush()

    expect(mockFetchGameProgress).toHaveBeenCalledTimes(1)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    expect(mockPutGameProgress).toHaveBeenCalledWith({
      routeTasks: { '201:mir': 'done' },
      activities: {
        'deck:kids': { edition: '/kids.json', status: 'started', bestScore: null, firstCompletedAt: null },
        'quiz:poland': { edition: '/poland-v2.json', status: 'completed', bestScore: 4, firstCompletedAt: DONE_AT },
      },
    })
    const local = useGameProgressStore.getState().byOwner[owner]
    expect(local.activities['quiz:poland'].round).toEqual({ index: 2 })
    expect(local.routeTasks).toEqual({ '201:mir': 'done' })
  })

  it('debounces start and completion into one PUT; moves inside the round send nothing', async () => {
    const owner = signIn()
    acquire(owner)
    await flush()
    expect(mockPutGameProgress).not.toHaveBeenCalled()

    const { saveRound, completeGame } = useGameProgressStore.getState()
    saveRound(owner, 'quiz:poland', '3', { index: 0 })
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS / 2)
    saveRound(owner, 'quiz:poland', '3', { index: 1 })
    completeGame(owner, 'quiz:poland', '3', 5, DONE_AT)
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS - 1)
    expect(mockPutGameProgress).not.toHaveBeenCalled()

    await flush(1)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    expect(mockPutGameProgress.mock.calls[0][0].activities['quiz:poland']).toEqual({
      edition: '3', status: 'completed', bestScore: 5, firstCompletedAt: DONE_AT,
    })

    // Ходы нового раунда меняют только `round`: запросов нет.
    saveRound(owner, 'quiz:poland', '3', { index: 0 })
    saveRound(owner, 'quiz:poland', '3', { index: 1 })
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
  })

  it('keeps unknown and rejected keys on the device and does not resend them until they change', async () => {
    const owner = signIn()
    mockPutGameProgress.mockImplementation(acceptExcept({ unknown: ['deck:draft'], rejected: ['quiz:clock'] }))
    const { saveRound, completeGame } = useGameProgressStore.getState()
    completeGame(owner, 'deck:draft', '1', 3, DONE_AT)
    completeGame(owner, 'quiz:clock', '1', 2, DONE_AT)
    completeGame(owner, 'quiz:poland', '1', 5, DONE_AT)

    acquire(owner)
    await flush()
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    const local = useGameProgressStore.getState().byOwner[owner].activities
    expect(Object.keys(local).sort()).toEqual(['deck:draft', 'quiz:clock', 'quiz:poland'])

    // Без новых фактов повторов нет — ни сразу, ни через минуты.
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 20)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)

    // Новый факт уходит без отказанных ключей.
    saveRound(owner, 'quiz:world', '1', { index: 0 })
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(2)
    expect(Object.keys(mockPutGameProgress.mock.calls[1][0].activities).sort()).toEqual(['quiz:poland', 'quiz:world'])

    // Изменившаяся отказанная запись пробуется снова — один раз.
    completeGame(owner, 'quiz:clock', '1', 9, '2026-12-11T10:00:00.000Z')
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(3)
    expect(mockPutGameProgress.mock.calls[2][0].activities['quiz:clock']).toMatchObject({ bestScore: 9 })
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 20)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(3)
  })

  it('a network failure is retried quietly later, the game is not blocked', async () => {
    const owner = signIn()
    acquire(owner)
    await flush()
    mockPutGameProgress
      .mockRejectedValueOnce(new ApiError(0, 'offline', { offline: true }))
      .mockRejectedValueOnce(new ApiError(503, 'unavailable'))

    const { completeGame, saveRound } = useGameProgressStore.getState()
    completeGame(owner, 'quiz:poland', '3', 5, DONE_AT)
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    // Игра пишет дальше, локальный факт на месте.
    saveRound(owner, 'quiz:poland', '3', { index: 1 })
    expect(useGameProgressStore.getState().byOwner[owner].activities['quiz:poland'].status).toBe('completed')

    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS - 1)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    await flush(1)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(2)
    // Пауза растёт.
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(2)
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(3)
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 20)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(3)
  })

  it('a failed first GET is retried before anything is written', async () => {
    const owner = signIn()
    completeGame(owner)
    mockFetchGameProgress.mockRejectedValueOnce(new Error('Network request failed'))

    acquire(owner)
    await flush()
    expect(mockFetchGameProgress).toHaveBeenCalledTimes(1)
    expect(mockPutGameProgress).not.toHaveBeenCalled()

    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS)
    expect(mockFetchGameProgress).toHaveBeenCalledTimes(2)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
  })

  it('after sign-out or another account the old owner sends nothing', async () => {
    const owner = signIn()
    acquire(owner)
    await flush()
    completeGame(owner)
    signIn()
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS * 2)
    expect(mockPutGameProgress).not.toHaveBeenCalled()
  })

  it('a 400 (broken body shape) is not retried; the next fact sends a new snapshot', async () => {
    const owner = signIn()
    acquire(owner)
    await flush()
    mockPutGameProgress.mockRejectedValueOnce(new ApiError(400, 'activities: At most 500 records.'))

    completeGame(owner)
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 20)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)

    useGameProgressStore.getState().saveRound(owner, 'quiz:world', '1', { index: 0 })
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(2)
  })

  it('a fact made while a PUT is in flight goes in one follow-up PUT', async () => {
    const owner = signIn()
    acquire(owner)
    await flush()
    let answer: (state: GameProgressServerState) => void = () => undefined
    mockPutGameProgress.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))

    useGameProgressStore.getState().saveRound(owner, 'quiz:poland', '3', { index: 0 })
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    completeGame(owner)
    // Дебаунс истекает, пока первый запрос ещё в пути: второго параллельного нет.
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)

    answer(serverState({ 'quiz:poland': { edition: '3', status: 'started', bestScore: null, firstCompletedAt: null } }))
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(2)
    expect(mockPutGameProgress.mock.calls[1][0].activities['quiz:poland']).toMatchObject({ status: 'completed' })
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 20)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(2)
  })

  it('a sign-out between the first GET and the PUT sends nothing under the new session', async () => {
    const owner = signIn()
    completeGame(owner)
    let answer: (state: GameProgressServerState) => void = () => undefined
    mockFetchGameProgress.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))

    acquire(owner)
    await flush()
    useAuthStore.setState({ isAuthenticated: false, userId: null })
    answer(serverState())
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 4)
    expect(mockPutGameProgress).not.toHaveBeenCalled()
  })

  it('401 stops the engine until the next acquire', async () => {
    const owner = signIn()
    mockFetchGameProgress.mockRejectedValue(new ApiError(401, 'auth'))
    const release = acquire(owner)
    await flush(GAME_PROGRESS_SYNC_RETRY_BASE_MS * 20)
    expect(mockFetchGameProgress).toHaveBeenCalledTimes(1)

    release()
    mockFetchGameProgress.mockResolvedValue(serverState())
    acquire(owner)
    await flush()
    expect(mockFetchGameProgress).toHaveBeenCalledTimes(2)
  })
})

function completeGame(owner: string) {
  useGameProgressStore.getState().completeGame(owner, 'quiz:poland', '3', 5, DONE_AT)
}


describe('route task sync #4432', () => {
  it('receives and merges marks, debounces local marks and does not resend remote marks', async () => {
    const owner = signIn()
    mockFetchGameProgress.mockResolvedValue(serverState({}, { progress: { activities: {}, routeTasks: { '201:mir': 'done' } } }))
    acquire(owner)
    await flush()
    expect(useGameProgressStore.getState().byOwner[owner].routeTasks['201:mir']).toBe('done')
    useGameProgressStore.getState().setRouteTask(owner, 201, 'nesvizh', 'skipped')
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS - 1)
    expect(mockPutGameProgress).not.toHaveBeenCalled()
    await flush(1)
    expect(mockPutGameProgress.mock.calls[0][0].routeTasks).toEqual({ '201:nesvizh': 'skipped' })
  })
  it('restores a known stronger server mark without sending or echoing a weaker local edit', async () => {
    const owner = signIn()
    mockFetchGameProgress.mockResolvedValue(serverState({}, { progress: { activities: {}, routeTasks: { '201:mir': 'done' } } }))
    acquire(owner)
    await flush()
    useGameProgressStore.getState().setRouteTask(owner, 201, 'mir', 'skipped')
    expect(useGameProgressStore.getState().byOwner[owner].routeTasks['201:mir']).toBe('skipped')
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS * 3)
    expect(useGameProgressStore.getState().byOwner[owner].routeTasks['201:mir']).toBe('done')
    expect(mockPutGameProgress).not.toHaveBeenCalled()
  })
  it('parks marks refused by the server, preserving them locally until changed', async () => {
    const owner = signIn()
    mockPutGameProgress.mockResolvedValue(serverState({}, { unknownRouteTasks: ['201:mir'] }))
    acquire(owner)
    await flush()
    useGameProgressStore.getState().setRouteTask(owner, 201, 'mir', 'skipped')
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS * 3)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(1)
    expect(useGameProgressStore.getState().byOwner[owner].routeTasks['201:mir']).toBe('skipped')
    useGameProgressStore.getState().setRouteTask(owner, 201, 'mir', 'done')
    await flush(GAME_PROGRESS_SYNC_DEBOUNCE_MS * 2)
    expect(mockPutGameProgress).toHaveBeenCalledTimes(2)
  })
})
