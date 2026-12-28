import React from 'react'
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AppState } from 'react-native'
import { useUnfinishedQuestProgress } from '@/hooks/useUnfinishedQuestProgress.native'
import type { FrontendQuestBundle } from '@/utils/questAdapters'
import { verifyUnfinishedQuest } from '@/api/questResume'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { apiClient } from '@/api/client'
import { ApiError } from '@/api/clientErrors'
import { __resetQuestBundleDenialProcessForTests, readQuestBundleDenial } from '@/services/offline/questBundleDenial'
import {
  __resetQuestProgressQueue,
  pauseQuestProgressForUpgrade,
  questProgressUpgradeRequired,
} from '@/utils/questProgressQueue'
import { saveGuestQuestProgress } from '@/utils/guestQuestProgress'
import { buildQuestProgressStorageKey } from '@/utils/questProgressStorage'
import { readUnfinishedQuest, questResumeEdition, recordUnfinishedQuest } from '@/utils/lastUnfinishedQuest'
import HomeUnfinishedQuest from '@/components/home/HomeUnfinishedQuest.native'

const mockPush = jest.fn()
let mockPath = '/'
let mockAuth = { authReady: true, isAuthenticated: false, userId: null as string | null }
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  usePathname: () => mockPath,
  useRouter: () => ({ push: mockPush }),
}))
jest.mock('@/stores/authStore', () => ({
  getAuthSessionGeneration: () => 1,
  useAuthStore: Object.assign((selector: (state: typeof mockAuth) => unknown) => selector(mockAuth), {
    getState: () => mockAuth,
    subscribe: () => () => {},
  }),
}))
jest.mock('@/utils/authTokenStore', () => ({
  getSessionWriteMark: () => 1,
  subscribeSessionWriteMark: () => () => {},
}))
jest.mock('@/hooks/useQuestContentLocale', () => ({ useQuestContentLocale: () => 'ru' }))
jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn() } }))
jest.mock('@/utils/questAdapters', () => ({ adaptBundle: (bundle: unknown) => bundle }))
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({ text: '#000', textSecondary: '#444', surface: '#fff', border: '#eee' }),
}))
jest.mock('@/components/layout', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/components/ui/Button', () => ({
  __esModule: true,
  default: ({
    label,
    testID,
    onPress,
    disabled,
  }: {
    label: string
    testID: string
    onPress: () => void
    disabled: boolean
  }) => {
    const { Pressable, Text } = require('react-native')
    return (
      <Pressable testID={testID} onPress={onPress} disabled={disabled}>
        <Text>{label}</Text>
      </Pressable>
    )
  },
}))

const request = jest.mocked(apiClient.request)
const renderHome = () => {
  const client = new QueryClient()
  return render(<HomeUnfinishedQuest />, {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
}
const bundle = {
  id: 17,
  questId: 'synthetic-quest',
  storageKey: 'synthetic-v1',
  contentLocale: 'ru',
  steps: [{ id: 'first' }],
  city: { id: 123 },
  title: 'Synthetic unfinished',
  isCompletedByMe: false,
}
const identity = {
  cityId: String(bundle.city.id),
  questId: bundle.questId,
  storageBase: bundle.storageKey,
  edition: questResumeEdition(bundle),
}
const progress = {
  currentIndex: 1,
  unlockedIndex: 1,
  answers: { intro: 'start' },
  attempts: {},
  hints: {},
  showMap: true,
  completed: false,
  updatedAt: Date.now() - 13 * 3600000,
}
const initialState = AppState.currentState
afterEach(() => {
  __resetQuestProgressQueue()
  __resetQuestBundleDenialProcessForTests()
  AppState.currentState = initialState
})
const old = Date.now() - 13 * 3600000
beforeEach(async () => {
  AppState.currentState = 'active'
  await AsyncStorage.clear()
  jest.clearAllMocks()
  mockPath = '/'
  mockAuth = { authReady: true, isAuthenticated: false, userId: null }
  request.mockImplementation(async (_path, options) => {
    options?.beforeFetch?.()
    return bundle as never
  })
})

it('offers only a verified native guest choice, explicit tap rechecks edition, never auto-navigates', async () => {
  await saveGuestQuestProgress(bundle.questId, progress)
  await recordUnfinishedQuest('guest', identity, progress, () => true, old)
  const ui = await renderHome()
  const action = await ui.findByTestId('home-continue-unfinished-quest')
  expect(mockPush).not.toHaveBeenCalled()
  await fireEvent.press(action)
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/quests/123/synthetic-quest'))
  expect(request).toHaveBeenCalledTimes(2)
  expect(request.mock.calls.every(([, options]) => options?.method === 'GET')).toBe(true)
})

it('hides verified card if edition changed before explicit tap, no automatic route', async () => {
  await saveGuestQuestProgress(bundle.questId, progress)
  await recordUnfinishedQuest('guest', identity, progress, () => true, old)
  const ui = await renderHome()
  const action = await ui.findByTestId('home-continue-unfinished-quest')
  request.mockResolvedValue({ ...bundle, steps: [{ id: 'new-edition' }] })
  await fireEvent.press(action)
  await waitFor(() => expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull())
  expect(mockPush).not.toHaveBeenCalled()
})

it('auth owner switch / remote completion suppress the offer; deep link path does not render action', async () => {
  mockAuth = { authReady: true, isAuthenticated: true, userId: '42' }
  const storage = buildQuestProgressStorageKey(bundle.storageKey, { isAuthenticated: true, userId: '42' })
  await AsyncStorage.setItem(storage, JSON.stringify({ ...progress, index: 1, unlocked: 1, serverId: 7 }))
  await recordUnfinishedQuest('user:42', identity, progress, () => true, old)
  request.mockImplementation(async (path, options) => {
    options?.beforeFetch?.()
    return (path.startsWith('/quest-progress/') ? { id: 7, user: 42, quest: 17, completed: true } : bundle) as never
  })
  const ui = await renderHome()
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
  expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull()
  mockAuth.userId = '43'
  await ui.rerender(<HomeUnfinishedQuest />)
  expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull()
  mockPath = '/quests/123/synthetic-quest'
  await act(async () => ui.rerender(<HomeUnfinishedQuest />))
  expect(mockPush).not.toHaveBeenCalled()
})

it.each([71, 72])('binds a local unsynced offer to live run 71 and rechecks %i on tap', async (secondId) => {
  mockAuth = { authReady: true, isAuthenticated: true, userId: '42' }
  const storage = buildQuestProgressStorageKey(bundle.storageKey, { isAuthenticated: true, userId: '42' })
  const saved = JSON.stringify({ ...progress, index: 1, unlocked: 1, serverId: 0 })
  await AsyncStorage.setItem(storage, saved)
  await recordUnfinishedQuest('user:42', identity, progress, () => true, old)
  let id = 71
  request.mockImplementation(async (path, options) => {
    options?.beforeFetch?.()
    const remote = { id, user: 42, quest: 17, completed: false, early_finish: false }
    return (path.startsWith('/quest-progress/') ? remote : bundle) as never
  })
  const ui = await renderHome()
  const action = await ui.findByTestId('home-continue-unfinished-quest')
  id = secondId
  await fireEvent.press(action)
  expect(request.mock.calls.filter(([path]) => path.startsWith('/quest-progress/'))).toHaveLength(2)
  expect(mockPush).toHaveBeenCalledTimes(secondId === 71 ? 1 : 0)
  expect(await AsyncStorage.getItem(storage)).toBe(saved)
})

it('auth positive choice verifies owner and generation, and late old owner cannot navigate', async () => {
  mockAuth = { authReady: true, isAuthenticated: true, userId: '42' }
  const storage = buildQuestProgressStorageKey(bundle.storageKey, { isAuthenticated: true, userId: '42' })
  await AsyncStorage.setItem(storage, JSON.stringify({ ...progress, index: 1, unlocked: 1, serverId: 7 }))
  await recordUnfinishedQuest('user:42', identity, progress, () => true, old)
  const remote = { id: 7, user: 42, quest: 17, completed: false, early_finish: false }
  request.mockImplementation(async (path, options) => {
    options?.beforeFetch?.()
    return (path.startsWith('/quest-progress/') ? remote : bundle) as never
  })
  const ui = await renderHome()
  const action = await ui.findByTestId('home-continue-unfinished-quest')
  expect(mockPush).not.toHaveBeenCalled()
  await fireEvent.press(action)
  await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1))
  expect(mockPush).toHaveBeenCalledWith('/quests/123/synthetic-quest')
  const privateReads = request.mock.calls.filter(([path]) => path.startsWith('/quest-progress/'))
  expect(privateReads).toHaveLength(2)
  for (const [, options] of privateReads) {
    expect(options).toMatchObject({
      method: 'GET',
      scopedMutation: true,
      cache: 'no-store',
      headers: { 'X-MeTravel-Expected-Owner': '42' },
      beforeFetch: expect.any(Function),
    })
  }
  let late!: (value: unknown) => void
  request.mockImplementationOnce(async (_path, options) => {
    options?.beforeFetch?.()
    return new Promise((resolve) => {
      late = resolve
    }) as never
  })
  await act(() => {
    void action.props.onPress()
  })
  await waitFor(() => expect(late).toBeDefined())
  mockAuth.userId = '43'
  expect(() => privateReads[0][1]?.beforeFetch?.()).toThrow()
  await ui.rerender(<HomeUnfinishedQuest />)
  await act(async () => late(bundle))
  expect(mockPush).toHaveBeenCalledTimes(1)
  expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull()
})

it('stays on Home when revalidation fails offline and keeps the original progress', async () => {
  await saveGuestQuestProgress(bundle.questId, progress)
  await recordUnfinishedQuest('guest', identity, progress, () => true, old)
  const ui = await renderHome()
  const action = await ui.findByTestId('home-continue-unfinished-quest')
  request.mockRejectedValueOnce(new Error('offline'))
  await fireEvent.press(action)
  await waitFor(() => expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull())
  expect(mockPush).not.toHaveBeenCalled()
  expect(await readUnfinishedQuest('guest')).toMatchObject(identity)
})

it('drops an in-flight tap when the app goes to the background', async () => {
  const events = jest.mocked(AppState.addEventListener)
  await saveGuestQuestProgress(bundle.questId, progress)
  await recordUnfinishedQuest('guest', identity, progress, () => true, old)
  const ui = await renderHome()
  const action = await ui.findByTestId('home-continue-unfinished-quest')
  let finish!: (value: unknown) => void
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await act(() => {
    void action.props.onPress()
  })
  await waitFor(() => expect(finish).toBeDefined())
  await fireEvent.press(action)
  expect(request).toHaveBeenCalledTimes(2)
  const changed = events.mock.calls.find(([event]) => event === 'change')?.[1]
  await act(() => {
    changed?.('background')
  })
  await act(() => {
    finish(bundle)
  })
  expect(mockPush).not.toHaveBeenCalled()
  expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull()
})

it.each([false, true])(
  'records only real play and forwards the original native save/reset for auth=%s',
  async (authenticated) => {
    const userId = authenticated ? '42' : null
    mockAuth = { authReady: true, isAuthenticated: authenticated, userId }
    const owner = authenticated ? 'user:42' : 'guest'
    const save = jest.fn()
    const reset = jest.fn().mockResolvedValue(true)
    if (authenticated) {
      await AsyncStorage.setItem(
        buildQuestProgressStorageKey(bundle.storageKey, mockAuth),
        JSON.stringify({ ...progress, index: 1, unlocked: 1 }),
      )
    } else {
      await saveGuestQuestProgress(bundle.questId, progress)
    }
    const input = {
      bundle: bundle as unknown as FrontendQuestBundle,
      questId: bundle.questId,
      focused: true,
      isAuthenticated: authenticated,
      userId,
      onProgressChange: save,
      onProgressReset: reset,
    }
    const { result, rerender } = await renderHook((props: typeof input) => useUnfinishedQuestProgress(props), {
      initialProps: input,
    })
    const now = Date.now() + 13 * 3600000
    expect(await readUnfinishedQuest(owner, now)).toBeNull()
    const initial = result.current
    initial.onProgressChange(progress)
    expect(save).toHaveBeenCalledWith(progress)
    expect(await readUnfinishedQuest(owner, now)).toMatchObject(identity)
    await rerender({ ...input, bundle: { ...input.bundle } })
    expect(result.current.onProgressChange).toBe(initial.onProgressChange)
    expect(await initial.onProgressReset(7)).toBe(true)
    expect(reset).toHaveBeenCalledWith(7)
    expect(await readUnfinishedQuest(owner, now)).toBeNull()
    await rerender({ ...input, questId: 'other' })
    initial.onProgressChange(progress)
    expect(save).toHaveBeenCalledTimes(1)
    expect(await readUnfinishedQuest(owner, now)).toBeNull()
  },
)

it.each([
  { user: 43 },
  { user: '42' },
  { id: 8 },
  { quest: 18 },
  { early_finish: true },
  { completed: true },
  { status: 404 },
  { status: 409 },
  { status: 426, data: { code: 'other', minimum_protocol: 2 } },
  { status: 426, data: { code: 'quest_client_upgrade_required', minimum_protocol: 1 } },
])('suppresses an unverified progress response %j', async (variant) => {
  const storage = buildQuestProgressStorageKey(bundle.storageKey, { isAuthenticated: true, userId: '42' })
  await AsyncStorage.setItem(storage, JSON.stringify({ ...progress, index: 1, unlocked: 1, serverId: 7 }))
  await recordUnfinishedQuest('user:42', identity, progress, () => true, old)
  request.mockImplementation(async (path) => {
    if (!path.startsWith('/quest-progress/')) return bundle as never
    if ('status' in variant) throw variant
    return { id: 7, user: 42, quest: 17, completed: false, early_finish: false, ...variant } as never
  })
  const result = await verifyUnfinishedQuest('user:42', 'ru', new AbortController().signal, () => true)
  expect(request).toHaveBeenCalledTimes(2)
  expect(result).toBeNull()
  expect(questProgressUpgradeRequired('42')).toBe(false)
  expect(await readUnfinishedQuest('user:42')).toMatchObject(identity)
})

describe('progress protocol in the native resume offer', () => {
  const upgrade = new ApiError(426, 'upgrade', { code: 'quest_client_upgrade_required', minimum_protocol: 2 })
  const remote = { id: 7, user: 42, quest: 17, completed: false, early_finish: false }
  const verify = (signal = new AbortController().signal) =>
    verifyUnfinishedQuest('user:42', 'ru', signal, () => mockAuth.userId === '42')

  beforeEach(async () => {
    mockAuth = { authReady: true, isAuthenticated: true, userId: '42' }
    const storage = buildQuestProgressStorageKey(bundle.storageKey, mockAuth)
    await AsyncStorage.setItem(storage, JSON.stringify({ ...progress, index: 1, unlocked: 1, serverId: 7 }))
    await recordUnfinishedQuest('user:42', identity, progress, () => true, old)
    request.mockImplementation(async (path) => (path.startsWith('/quest-progress/') ? remote : bundle) as never)
  })

  it.each([false, true])(
    'marks the denied package and blocks another visit for its owner only (concurrent pause %s)',
    async (concurrentPause) => {
      request.mockResolvedValueOnce(bundle).mockImplementationOnce(async () => {
        if (concurrentPause) pauseQuestProgressForUpgrade('42', upgrade)
        throw upgrade
      })
      await expect(verify()).resolves.toBeNull()
      expect(request.mock.calls[1][0]).toBe('/quest-progress/quest/synthetic-quest/')
      expect(questProgressUpgradeRequired('42')).toBe(true)
      expect(questProgressUpgradeRequired('43')).toBe(false)
      expect(questProgressUpgradeRequired(null)).toBe(false)
      await waitFor(async () => {
        expect(await readQuestBundleDenial(bundle.questId)).toMatchObject({ status: 426, data: upgrade.data })
      })
      await expect(verify()).resolves.toBeNull()
      const ui = await renderHome()
      expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull()
      expect(request).toHaveBeenCalledTimes(2)
      expect(await readUnfinishedQuest('user:42')).toMatchObject({ ...identity, serverId: 7 })
    },
  )

  it('keeps a bundle upgrade separate from the progress queue', async () => {
    request.mockRejectedValueOnce(upgrade)
    await expect(verify()).resolves.toBeNull()
    expect(request).toHaveBeenCalledTimes(1)
    expect(questProgressUpgradeRequired('42')).toBe(false)
  })

  it.each(['owner change', 'abort'])('ignores a late progress 426 after %s', async (reason) => {
    const controller = new AbortController()
    request.mockResolvedValueOnce(bundle).mockImplementationOnce(async () => {
      if (reason === 'abort') controller.abort()
      else mockAuth.userId = '43'
      throw upgrade
    })
    await expect(verify(controller.signal)).resolves.toBeNull()
    expect(request).toHaveBeenCalledTimes(2)
    expect(questProgressUpgradeRequired('42')).toBe(false)
    expect(questProgressUpgradeRequired('43')).toBe(false)
    expect(await readQuestBundleDenial(bundle.questId)).toBeNull()
  })

  it('discards a successful progress response when another writer paused the owner', async () => {
    request.mockResolvedValueOnce(bundle).mockImplementationOnce(async () => {
      pauseQuestProgressForUpgrade('42', upgrade)
      return remote as never
    })
    await expect(verify()).resolves.toBeNull()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('withdraws an existing offer on background pause and blocks even the captured tap', async () => {
    pauseQuestProgressForUpgrade('43', upgrade)
    const ui = await renderHome()
    const action = await ui.findByTestId('home-continue-unfinished-quest')
    const press = action.props.onPress
    await act(() => {
      pauseQuestProgressForUpgrade('42', upgrade)
    })
    expect(ui.queryByTestId('home-continue-unfinished-quest')).toBeNull()
    await act(async () => {
      await press()
    })
    expect(request).toHaveBeenCalledTimes(2)
    expect(mockPush).not.toHaveBeenCalled()
  })
})
