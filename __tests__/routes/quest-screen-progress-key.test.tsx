/**
 * @jest-environment jsdom
 */

// #1456: ключ локальной копии прогресса квеста обязан содержать id аккаунта —
// иначе на общем устройстве визард сливает прогресс следующего вошедшего с
// записью предыдущего (чужие ответы и монотонный `completed`).

import React from 'react'
import { act, render } from '@testing-library/react-native'

const presentationKey = 'metravel:quest-account-presentation:v1'
const presentationPath = '/quests/4/minsk-cmok'

const mockUseAuth = jest.fn(() => ({ authReady: true, isAuthenticated: true, userId: '17' } as any))
const mockQuestWizard = jest.fn(() => null)
const mockResetGuestProgress = jest.fn()
const mockPersistGuestProgress = jest.fn()
const mockSaveProgress = jest.fn()
const mockResetProgress = jest.fn()
/** Что вернул хук синхронизации: строка, подтверждённое отсутствие или упавшее чтение. */
const mockProgressSync = { progress: null as any, progressMissing: false, progressLoading: false }

// The native Jest preset would otherwise resolve the native extension on jsdom.
jest.mock('@/hooks/useUnfinishedQuestProgress', () => jest.requireActual('@/hooks/useUnfinishedQuestProgress.ts'))

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ city: '4', questId: 'minsk-cmok' }),
  Link: ({ children }: { children: React.ReactNode }) => children,
  useIsFocused: () => true,
  useRouter: () => ({ push: jest.fn() }),
}))

jest.mock('@/components/seo/LazyInstantSEO', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    background: '#fff',
    surface: '#fff',
    border: '#ddd',
    primary: '#f60',
    primaryDark: '#c50',
    text: '#222',
    textMuted: '#666',
    textOnPrimary: '#fff',
    warning: '#fa0',
  }),
}))

jest.mock('@/hooks/useQuestsApi', () => ({
  useQuestBundle: () => ({
    bundle: {
      id: 77,
      title: 'Тайна Свислочского Цмока',
      storageKey: 'minsk-cmok',
      steps: [],
      finale: null,
      intro: null,
      city: { name: 'Минск', countryCode: 'BY', lat: 53.9, lng: 27.56 },
    },
    loading: false,
    failure: null,
    refetch: jest.fn(),
  }),
  useQuestExistence: () => ({ pending: false, failure: null, refetch: jest.fn() }),
  useQuestProgressSync: () => ({
    progress: mockProgressSync.progress,
    progressLoading: mockProgressSync.progressLoading,
    progressMissing: mockProgressSync.progressMissing,
    saveProgress: mockSaveProgress,
    resetProgress: mockResetProgress,
  }),
  useQuestReviews: () => ({ data: [], isLoading: false, isError: false, refetch: jest.fn() }),
}))

jest.mock('@/hooks/useQuestRatingMeta', () => ({
  useQuestRatingMeta: () => ({ ratingAvg: null, ratingCount: 0 }),
}))

// #2148: вход в отзыв живёт на странице (`useQuestReviewInvite`) — без сети и react-query.
jest.mock('@/hooks/useQuestReview', () => ({
  useQuestReview: () => ({ review: null, isLoading: false }),
}))

jest.mock('@/hooks/useQuestCompletionMeta', () => ({
  useQuestCompletionMeta: () => ({ isCompletedByMe: false, completionsCount: 0 }),
}))

jest.mock('@/hooks/useQuestPioneerMeta', () => ({
  useQuestPioneerMeta: () => null,
}))

jest.mock('@/hooks/useActionConsent', () => ({
  useActionConsent: () => ({ granted: true, hydrated: true, grant: jest.fn() }),
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))

jest.mock('@/components/quests/QuestWizard', () => ({
  QuestWizard: (props: any) => mockQuestWizard(props),
}))

jest.mock('@/components/quests/useGuestQuestFlow', () => ({
  useGuestQuestFlow: () => ({
    guestInitial: null,
    guestReady: true,
    guestFreeSteps: 2,
    persistGuestProgress: mockPersistGuestProgress,
    resetGuestProgress: mockResetGuestProgress,
    goToLogin: jest.fn(),
    goToRegister: jest.fn(),
  }),
}))

jest.mock('@/components/quests/TravelsForQuestSection', () => ({
  __esModule: true,
  default: () => null,
}))

const renderQuestScreen = async () => {
  const QuestScreen = require('@/app/(tabs)/quests/[city]/[questId]').default
  await render(<QuestScreen />)
  await act(async () => {
    await Promise.resolve()
  })
  return mockQuestWizard.mock.calls[0][0] as any
}

describe('Quest screen: ключ прогресса привязан к аккаунту (#1456)', () => {
  beforeAll(() => {
    const RN = require('react-native')
    RN.Platform.OS = 'web'
    RN.Platform.select = (obj: Record<string, unknown>) => obj.web || obj.default
  })

  beforeEach(() => {
    mockQuestWizard.mockClear()
    mockPersistGuestProgress.mockClear()
    mockResetGuestProgress.mockClear()
    mockSaveProgress.mockClear()
    mockResetProgress.mockClear()
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: true, userId: '17' })
    mockProgressSync.progress = null
    mockProgressSync.progressMissing = false
    mockProgressSync.progressLoading = false
    document.head.innerHTML = ''
    sessionStorage.clear()
  })

  it('передаёт визарду ключ с id вошедшего пользователя', async () => {
    const props = await renderQuestScreen()

    expect(props.storageKey).toBe('minsk-cmok__u17')
  })

  it('второй аккаунт на том же устройстве получает другой ключ', async () => {
    const first = await renderQuestScreen()

    mockQuestWizard.mockClear()
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: true, userId: '42' })
    const second = await renderQuestScreen()

    expect(second.storageKey).not.toBe(first.storageKey)
    expect(second.storageKey).toBe('minsk-cmok__u42')
  })

  it('гость по-прежнему пишет под гостевым ключом', async () => {
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: false, userId: null })
    const props = await renderQuestScreen()

    expect(props.guestMode).toBe(true)
    expect(props.storageKey).toBe('guest_minsk-cmok')
  })

  it('гостевой «Сбросить» стирает и гостевую копию прохождения (#2047)', async () => {
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: false, userId: null })
    const props = await renderQuestScreen()

    expect(props.onProgressReset).toBe(mockResetGuestProgress)
  })

  it.each([false,true])('web save/reset still reaches original guest/auth callbacks with authReady owner (%s)', async (isAuthenticated)=>{
    // #4544 native resume metadata must never gate the existing web persistence path.
    mockUseAuth.mockReturnValue({isAuthenticated,userId:isAuthenticated?'17':null,authReady:true})
    const props=await renderQuestScreen()
    const progress={currentIndex:1,unlockedIndex:1,answers:{intro:'start'},attempts:{},hints:{},showMap:true}
    const save=isAuthenticated?mockSaveProgress:mockPersistGuestProgress
    const reset=isAuthenticated?mockResetProgress:mockResetGuestProgress
    expect(props.onProgressChange).toBe(save)
    expect(props.onProgressReset).toBe(reset)
    await act(async()=>{props.onProgressChange(progress);await props.onProgressReset(7)})
    expect(save).toHaveBeenCalledWith(progress)
    expect(reset).toHaveBeenCalledWith(7)
    expect(isAuthenticated?mockPersistGuestProgress:mockSaveProgress).not.toHaveBeenCalled()
  })

  it('залогиненный без ещё подтянувшегося userId не пишет под гостевой ключ', async () => {
    // Иначе запись гостевого визарда этого устройства слилась бы с аккаунтом:
    // штатная миграция гостевого прогресса (#1430) идёт по другому ключу.
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: true, userId: null })
    const props = await renderQuestScreen()

    expect(props.storageKey).not.toBe('guest_minsk-cmok')
    expect(props.storageKey).toBe('minsk-cmok__u:pending')
  })

  it('cold web restore waits for verified identity and the saved step before first wizard mount', async () => {
    const QuestScreen = require('@/app/(tabs)/quests/[city]/[questId]').default
    // A genuine prior verified presentation establishes the tab-only marker.
    const prior = await render(<QuestScreen />)
    expect(sessionStorage.getItem(presentationKey)).toBe(presentationPath)
    await prior.unmount()
    mockQuestWizard.mockClear()
    mockUseAuth.mockReturnValue({ authReady: false, isAuthenticated: false, userId: null })
    const view = await render(<QuestScreen />)
    expect(mockQuestWizard).not.toHaveBeenCalled()

    mockProgressSync.progressLoading = true
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: true, userId: '17' })
    await view.rerender(<QuestScreen />)
    expect(mockQuestWizard).not.toHaveBeenCalled()

    mockProgressSync.progress = { id: 42, current_index: 1, unlocked_index: 1,
      answers: {}, attempts: {}, hints: {}, show_map: true, completed: false,
      updated_at: '2026-09-20T10:00:00Z' }
    mockProgressSync.progressLoading = false
    await view.rerender(<QuestScreen />)
    expect(mockQuestWizard.mock.calls[0][0]).toMatchObject({
      storageKey: 'minsk-cmok__u17', initialProgress: { currentIndex: 1, serverId: 42 },
    })
    await view.unmount()

    // Same-session refresh must also seed the saved step on its first mount.
    mockQuestWizard.mockClear()
    await render(<QuestScreen />)
    await act(async () => { await Promise.resolve() })
    expect(mockQuestWizard.mock.calls[0][0]).toMatchObject({
      storageKey: 'minsk-cmok__u17', initialProgress: { currentIndex: 1, serverId: 42 },
    })
  })

  it('settled guest remains playable after identity verification fails', async () => {
    const QuestScreen = require('@/app/(tabs)/quests/[city]/[questId]').default
    // A genuine prior verified presentation establishes the tab-only marker.
    const prior = await render(<QuestScreen />)
    expect(sessionStorage.getItem(presentationKey)).toBe(presentationPath)
    await prior.unmount()
    mockQuestWizard.mockClear()
    mockUseAuth.mockReturnValue({ authReady: false, isAuthenticated: false, userId: null })
    const view = await render(<QuestScreen />)
    expect(mockQuestWizard).not.toHaveBeenCalled()
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: false, userId: null })
    await view.rerender(<QuestScreen />)
    expect(mockQuestWizard.mock.calls[0][0]).toMatchObject({
      guestMode: true, storageKey: 'guest_minsk-cmok',
    })
    expect(sessionStorage.getItem(presentationKey)).toBeNull()
  })

  it.each([null, '/quests/8/other-quest', '/pl/quests/4/minsk-cmok'])(
    'fresh quest remains a playable guest before identity settles (prior marker %s)', async (marker) => {
      if (marker) sessionStorage.setItem(presentationKey, marker)
      const QuestScreen = require('@/app/(tabs)/quests/[city]/[questId]').default
      mockUseAuth.mockReturnValue({ authReady: false, isAuthenticated: false, userId: null })
      await render(<QuestScreen />)
      await act(async () => { await Promise.resolve() })
      expect(mockQuestWizard.mock.calls[0][0]).toMatchObject({
        guestMode: true, storageKey: 'guest_minsk-cmok',
      })
      expect(sessionStorage.getItem(presentationKey)).toBe(marker)
    },
  )

  it('fresh quest stays playable when tab storage is unavailable', async () => {
    const read = Storage.prototype.getItem
    const getItem = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (key === presentationKey) throw new Error('storage denied')
      return read.call(this, key)
    })
    try {
      const QuestScreen = require('@/app/(tabs)/quests/[city]/[questId]').default
      mockUseAuth.mockReturnValue({ authReady: false, isAuthenticated: false, userId: null })
      await render(<QuestScreen />)
      await act(async () => { await Promise.resolve() })
      expect(mockQuestWizard.mock.calls[0][0]).toMatchObject({
        guestMode: true, storageKey: 'guest_minsk-cmok',
      })
    } finally { getItem.mockRestore() }
  })

  it('native ignores the web presentation marker', async () => {
    const RN = require('react-native')
    sessionStorage.setItem(presentationKey, presentationPath)
    RN.Platform.OS = 'ios'
    try {
      mockUseAuth.mockReturnValue({ authReady: false, isAuthenticated: false, userId: null })
      const props = await renderQuestScreen()
      expect(props).toMatchObject({ guestMode: true, storageKey: 'guest_minsk-cmok' })
      expect(sessionStorage.getItem(presentationKey)).toBe(presentationPath)
    } finally { RN.Platform.OS = 'web' }
  })

  it('does not expose a guest or old owner wizard while account identity is changing', async () => {
    const QuestScreen = require('@/app/(tabs)/quests/[city]/[questId]').default
    const view = await render(<QuestScreen />)
    await act(async () => { await Promise.resolve() })
    expect(mockQuestWizard.mock.calls[0][0]).toMatchObject({ storageKey: 'minsk-cmok__u17' })
    sessionStorage.removeItem(presentationKey)
    mockQuestWizard.mockClear()
    mockUseAuth.mockReturnValue({ authReady: false, isAuthenticated: false, userId: null })
    await view.rerender(<QuestScreen />)
    expect(mockQuestWizard).not.toHaveBeenCalled()
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: true, userId: '42' })
    mockProgressSync.progressLoading = true
    await view.rerender(<QuestScreen />)
    expect(mockQuestWizard).not.toHaveBeenCalled()
    mockProgressSync.progressLoading = false
    await view.rerender(<QuestScreen />)
    expect(mockQuestWizard.mock.calls[0][0]).toMatchObject({ storageKey: 'minsk-cmok__u42' })
  })

  // #2033: стереть копию прохождения, сброшенного на другом устройстве, визард
  // может только по ПОДТВЕРЖДЁННОМУ ответу сервера — упавшее чтение им не является.
  describe('состояние сервера для визарда (#2033)', () => {
    it('подтверждённое отсутствие строки приходит как serverId: null', async () => {
      mockProgressSync.progressMissing = true
      const props = await renderQuestScreen()

      expect(props.initialProgress.serverId).toBeNull()
    })

    it('упавшее чтение приходит пустым снапшотом без поколения', async () => {
      const props = await renderQuestScreen()

      expect(props.initialProgress).toBeDefined()
      expect(props.initialProgress.serverId).toBe(0)
    })

    it('прочитанная строка приходит со своим id', async () => {
      mockProgressSync.progress = {
        id: 42,
        current_index: 1,
        unlocked_index: 1,
        answers: { intro: 'start' },
        attempts: {},
        hints: {},
        show_map: true,
        completed: false,
        updated_at: '2026-09-20T10:00:00Z',
      }
      const props = await renderQuestScreen()

      expect(props.initialProgress.serverId).toBe(42)
    })
  })
})
