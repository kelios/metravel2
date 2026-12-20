import AsyncStorage from '@react-native-async-storage/async-storage'
import { act, renderHook } from '@testing-library/react-native'

import { useGameProgressOwner } from '@/components/games/useGameProgressOwner'
import { useAuthStore } from '@/stores/authStore'
import {
  buildGameOwnerKey,
  selectGameRecord,
  selectRouteTaskStatus,
  useGameProgressStore,
} from '@/stores/gameProgressStore'

const mockRelease = jest.fn()
const mockAcquire = jest.fn((_owner: string) => mockRelease)
jest.mock('@/utils/games/gameProgressSync', () => ({
  acquireGameProgressSync: (owner: string) => mockAcquire(owner),
}))

describe('gameProgressStore (#4274)', () => {
  beforeEach(() => {
    useGameProgressStore.setState({ byOwner: {} })
  })

  it('keeps guest and accounts apart and resets only the round on a new edition', () => {
    const { saveRound, completeGame, setRouteTask } = useGameProgressStore.getState()
    saveRound('guest', 'quiz:poland', 'e1', { index: 1 })
    saveRound('u1', 'quiz:poland', 'e1', { index: 4 })
    completeGame('u1', 'quiz:poland', 'e1', 6, '2026-12-05T10:00:00.000Z')
    completeGame('u1', 'quiz:poland', 'e1', 4, '2026-12-06T10:00:00.000Z')
    setRouteTask('u2', 201, 'mir castle', 'done')

    const state = useGameProgressStore.getState()
    expect(selectGameRecord('guest', 'quiz:poland')(state)?.round).toEqual({ index: 1 })
    expect(selectGameRecord('u1', 'quiz:poland')(state)).toEqual({
      edition: 'e1', status: 'completed', bestScore: 6, firstCompletedAt: '2026-12-05T10:00:00.000Z', round: { index: 4 },
    })
    expect(selectRouteTaskStatus('u2', 201, 'mir castle')(state)).toBe('done')
    expect(selectRouteTaskStatus('u1', 201, 'mir castle')(state)).toBeUndefined()
    expect(selectGameRecord(null, 'quiz:poland')(state)).toBeUndefined()

    useGameProgressStore.getState().saveRound('u1', 'quiz:poland', 'e2', { index: 0 })
    expect(selectGameRecord('u1', 'quiz:poland')(useGameProgressStore.getState())).toEqual({
      edition: 'e2', status: 'completed', bestScore: 6, firstCompletedAt: '2026-12-05T10:00:00.000Z', round: { index: 0 },
    })
  })

  it('adopts the guest into the account once and clears the guest entry', () => {
    const { saveRound, saveDeckView, completeGame, setRouteTask, adoptGuest } = useGameProgressStore.getState()
    completeGame('guest', 'quiz:world', 'e1', 9, '2026-12-01T00:00:00.000Z')
    saveDeckView('guest', 'deck:kids', 'e1', 'round')
    saveRound('guest', 'deck:kids', 'e1', { cursor: 2 })
    setRouteTask('guest', 201, 'nesvizh', 'done')
    completeGame('u1', 'quiz:world', 'e1', 5, '2026-12-03T00:00:00.000Z')

    expect(adoptGuest('guest')).toBe(false)
    expect(adoptGuest('u1')).toBe(true)
    const adopted = useGameProgressStore.getState().byOwner
    expect(adopted.guest).toBeUndefined()
    expect(adopted.u1.activities['quiz:world']).toMatchObject({ bestScore: 9, firstCompletedAt: '2026-12-01T00:00:00.000Z' })
    expect(adopted.u1.activities['deck:kids']).toMatchObject({ round: { cursor: 2 }, view: 'round' })
    expect(adopted.u1.routeTasks).toEqual({ '201:nesvizh': 'done' })

    expect(adoptGuest('u1')).toBe(false)
    expect(useGameProgressStore.getState().byOwner).toEqual(adopted)
  })

  it('persists and rehydrates through AsyncStorage, dropping malformed data', async () => {
    useGameProgressStore.getState().completeGame('guest', 'quiz:poland', 'e1', 3, '2026-12-02T00:00:00.000Z')
    const stored = JSON.parse((await AsyncStorage.getItem('game-progress-storage'))!)
    stored.state.byOwner.guest.activities.broken = { status: 'won' }
    await AsyncStorage.setItem('game-progress-storage', JSON.stringify(stored))

    // Без setState: запись стора сразу ушла бы в хранилище поверх подготовленного снимка.
    await useGameProgressStore.persist.rehydrate()
    expect(useGameProgressStore.getState().byOwner.guest.activities).toEqual({
      'quiz:poland': { edition: 'e1', status: 'completed', bestScore: 3, firstCompletedAt: '2026-12-02T00:00:00.000Z' },
    })
  })

  it('derives the owner key from auth identity', () => {
    expect(buildGameOwnerKey({ isAuthenticated: false, authReady: false })).toBeNull()
    expect(buildGameOwnerKey({ isAuthenticated: false, authReady: true })).toBe('guest')
    expect(buildGameOwnerKey({ isAuthenticated: true, userId: 42, authReady: true })).toBe('u42')
    expect(buildGameOwnerKey({ isAuthenticated: true, userId: null, authReady: true })).toBeNull()
  })
})

describe('useGameProgressOwner on native (#4274)', () => {
  it('waits for auth and for the asynchronous store hydration before handing out the owner', async () => {
    let finish: (() => void) | undefined
    const persist = useGameProgressStore.persist
    const hasHydrated = jest.spyOn(persist, 'hasHydrated').mockReturnValue(false)
    const onFinish = jest.spyOn(persist, 'onFinishHydration').mockImplementation((listener) => {
      finish = () => listener(useGameProgressStore.getState())
      return () => undefined
    })
    try {
      useAuthStore.setState({ authReady: false, isAuthenticated: false, userId: null })
      const { result } = await renderHook(() => useGameProgressOwner())
      expect(result.current).toBeNull()

      await act(() => { useAuthStore.setState({ authReady: true }) })
      expect(result.current).toBeNull()
      expect(finish).toBeDefined()

      await act(() => finish!())
      expect(result.current).toBe('guest')
    } finally {
      hasHydrated.mockRestore()
      onFinish.mockRestore()
    }
  })
})

describe('useGameProgressOwner turns on the account sync (#4404)', () => {
  beforeEach(() => {
    mockAcquire.mockClear()
    mockRelease.mockClear()
    useGameProgressStore.setState({ byOwner: {} })
  })

  it('a guest never loads the sync; an account acquires it and releases it on sign-out', async () => {
    useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
    const { result, unmount } = await renderHook(() => useGameProgressOwner())
    await act(async () => { await Promise.resolve() })
    expect(result.current).toBe('guest')
    expect(mockAcquire).not.toHaveBeenCalled()

    await act(async () => { useAuthStore.setState({ isAuthenticated: true, userId: '42' }) })
    await act(async () => { await Promise.resolve() })
    expect(result.current).toBe('u42')
    expect(mockAcquire).toHaveBeenCalledWith('u42')

    await act(async () => { useAuthStore.setState({ isAuthenticated: false, userId: null }) })
    expect(mockRelease).toHaveBeenCalledTimes(1)
    expect(mockAcquire).toHaveBeenCalledTimes(1)
    await unmount()
  })
})
