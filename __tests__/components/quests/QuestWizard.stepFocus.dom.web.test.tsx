/**
 * #3720: переход между точками на одном экземпляре карточки уносит нажатый
 * контрол из DOM, и фокус падал в body. После перехода игрока фокус
 * возвращается на заголовок новой точки — только если он действительно потерян
 * и только после перехода, а не при восстановлении сессии.
 */
import type { Root } from 'react-dom/client'

let act: typeof import('react').act
let createElement: typeof import('react').createElement
let createRoot: typeof import('react-dom/client').createRoot
let QuestWizard: typeof import('@/components/quests/QuestWizard').QuestWizard
let buildAnswerChecker: typeof import('@/utils/questAdapters').buildAnswerChecker

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  // The jest-expo preset resolves `.native` files; the browser gets these variants.
  jest.doMock('@/components/ui/KeyboardAvoidingContainer', () => jest.requireActual('@/components/ui/KeyboardAvoidingContainer.tsx'))
  jest.doMock('@/components/ui/KeyboardFormScrollView', () => jest.requireActual('@/components/ui/KeyboardFormScrollView.tsx'))
  jest.doMock('@/hooks/nativeKeyboardFrame', () => jest.requireActual('@/hooks/nativeKeyboardFrame.ts'))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('react-native-gesture-handler', () => ({
    GestureHandlerRootView: ({ children }: { children: unknown }) => children,
    PinchGestureHandler: ({ children }: { children: unknown }) => children,
    State: { ACTIVE: 4 },
  }))
  jest.doMock('react-native-safe-area-context', () => {
    const { View } = jest.requireActual('react-native-web')
    return {
      SafeAreaView: View,
      SafeAreaProvider: ({ children }: { children: unknown }) => children,
      useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    }
  })
  jest.doMock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn() }))
  jest.doMock('@/utils/consent', () => ({
    CONSENT_KEY: 'metravel_consent_v1',
    readConsent: () => ({ necessary: true, analytics: true, date: '2026-11-01' }),
    writeConsent: jest.fn(),
  }))
  jest.doMock('@/utils/questAnswerTelemetry', () => ({
    recordQuestAnswerAttempt: jest.fn(),
    flushQuestAnswerAttempts: jest.fn(() => Promise.resolve()),
  }))
  jest.doMock('@/components/quests/hooks/useQuestWizardResponsiveModel', () => ({
    ...jest.requireActual('@/components/quests/hooks/useQuestWizardResponsiveModel'),
    useQuestWizardResponsiveModel: () => ({
      screenW: 1440,
      screenH: 900,
      isMobile: false,
      headerInScreenRow: false,
      compactNav: false,
      compactDesktopLayout: false,
      useWideInlineLayout: false,
      useWideExcursionsSidebar: false,
    }),
  }))
  jest.doMock('@/components/quests/questWizardSections', () => ({
    QuestDesktopMapPanel: () => null,
    QuestExcursionsInline: () => null,
    QuestExcursionsColumns: ({ children }: { children: unknown }) => children,
    QuestFinalePanel: () => null,
  }))
  jest.doMock('@/components/quests/useQuestFinaleMedia', () => ({
    useQuestFinaleMedia: () => ({
      frameW: 300, videoOk: true, setVideoOk: jest.fn(), videoUri: undefined, posterUri: undefined,
      youtubeEmbedUri: undefined, handleVideoError: jest.fn(), handleVideoRetry: jest.fn(),
    }),
  }))
  jest.doMock('@/components/quests/useQuestReminder', () => ({ useQuestReminder: jest.fn() }))
  jest.doMock('@/components/quests/QuestPrintable', () => ({ generatePrintableQuest: jest.fn() }))
  jest.doMock('@/components/quests/questOfflineMapExport', () => ({
    exportQuestOfflineMap: jest.fn(),
    getQuestOfflineMapPoints: () => [],
    openQuestOfflineMapInApp: jest.fn(),
  }))
  jest.doMock('@/components/quests/QuestPointNavigator', () => () => null)
  jest.doMock('@/components/quests/QuestStepInaccuracyAction', () => () => null)
  ;({ act, createElement } = require('react'))
  ;({ createRoot } = require('react-dom/client'))
  ;({ QuestWizard } = require('@/components/quests/QuestWizard'))
  ;({ buildAnswerChecker } = require('@/utils/questAdapters'))
})

const makeStep = (id: string, answerType: string, pointRole: string) => ({
  id,
  title: `Punkt ${id}`,
  location: 'Warszawa',
  story: `Story ${id}`,
  task: `Task ${id}`,
  lat: 52.25,
  lng: 21.01,
  answer: buildAnswerChecker(answerType, answerType === 'exact' ? 'syrena' : ''),
  pointRole,
})

let storageKeySeq = 0

const flushFrames = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 50))
})

const mountWizard = async (extra: Record<string, unknown> = {}) => {
  storageKeySeq += 1
  const host = document.createElement('div')
  document.body.appendChild(host)
  let root: Root | undefined
  await act(async () => {
    root = createRoot(host)
    root.render(createElement(QuestWizard, {
      title: 'Syrena',
      intro: { id: 'intro', title: 'Intro', location: '', story: 'Start', task: '', lat: 52.25, lng: 21.01, answer: () => true, pointRole: 'start' },
      steps: [makeStep('stolica', 'any', 'optional'), makeStep('syrena', 'exact', 'required'), makeStep('final', 'any', 'final')],
      finale: { story: 'Koniec' },
      storageKey: `step_focus_${storageKeySeq}`,
      questId: 'warsaw-syrenka',
      questNumericId: 10,
      ...extra,
    } as any))
  })
  await flushFrames()
  const unmount = async () => {
    await act(async () => root?.unmount())
    host.remove()
  }
  return { host, unmount }
}

const byTestId = (host: HTMLElement, id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const titleOf = (host: HTMLElement, text: string) =>
  Array.from(host.querySelectorAll<HTMLElement>('[tabindex="-1"]')).find((node) => node.textContent === text) ?? null

const activate = async (button: HTMLElement) => {
  button.focus()
  expect(document.activeElement).toBe(button)
  await act(async () => { button.click() })
  await flushFrames()
}

describe('QuestWizard web focus after moving between points (#3720)', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('moves lost focus to the next point title after the activator disappears', async () => {
    const { host, unmount } = await mountWizard()
    try {
      await activate(byTestId(host, 'quest-intro-start')!)
      const stolica = titleOf(host, 'Punkt stolica')
      expect(stolica).not.toBeNull()
      expect(document.activeElement).toBe(stolica)

      await activate(byTestId(host, 'quest-step-optional-skip')!)
      expect(byTestId(host, 'quest-step-optional-skip')).toBeNull()
      const syrena = titleOf(host, 'Punkt syrena')
      expect(syrena).not.toBeNull()
      expect(document.activeElement).toBe(syrena)
      expect(syrena!.getAttribute('tabindex')).toBe('-1')
    } finally {
      await unmount()
    }
  })

  it('keeps focus that has already moved elsewhere', async () => {
    const { host, unmount } = await mountWizard()
    const outside = document.createElement('input')
    document.body.appendChild(outside)
    try {
      await activate(byTestId(host, 'quest-intro-start')!)
      const skip = byTestId(host, 'quest-step-optional-skip')!
      skip.focus()
      await act(async () => {
        skip.click()
        outside.focus()
      })
      await flushFrames()
      expect(titleOf(host, 'Punkt syrena')).not.toBeNull()
      expect(document.activeElement).toBe(outside)
    } finally {
      outside.remove()
      await unmount()
    }
  })

  it('does not take focus when a saved session restores a later point', async () => {
    const { host, unmount } = await mountWizard({
      initialProgress: {
        currentIndex: 2,
        unlockedIndex: 2,
        answers: { intro: 'start', stolica: 'ok' },
        attempts: {},
        hints: {},
        showMap: false,
        updatedAt: Date.now(),
      },
    })
    try {
      expect(titleOf(host, 'Punkt syrena')).not.toBeNull()
      expect(document.activeElement).toBe(document.body)
    } finally {
      await unmount()
    }
  })
})

it.each([{ tags: [] }, { tags: ['ticket-required'] }])('optional preparation does not gate quest start for $tags', async ({ tags }) => {
  const { host, unmount } = await mountWizard({ tags })
  try {
    await activate(byTestId(host, 'quest-preparation-toggle')!)
    await activate(byTestId(host, 'quest-preparation-water')!)
    expect(byTestId(host, 'quest-preparation-water')?.getAttribute('aria-checked')).toBe('true')
    expect(byTestId(host, 'quest-preparation-charge')?.getAttribute('aria-checked')).toBe('false')
    await activate(byTestId(host, 'quest-intro-start')!)
    expect(titleOf(host, 'Punkt stolica')).not.toBeNull()
  } finally { await unmount() }
})

describe('local guest Start during the initial session check (#1484)', () => {
  let auth: typeof import('@/stores/authStore')
  let transition: typeof import('@/utils/authTransition')

  beforeEach(() => {
    auth = jest.requireActual('@/stores/authStore')
    transition = jest.requireActual('@/utils/authTransition')
    auth.resetAuthStoreForTests()
    window.localStorage.clear()
  })
  afterEach(() => auth.resetAuthStoreForTests())

  it('opens the first point and saves the guest handoff but keeps real commands blocked', async () => {
    const onProgressChange = jest.fn()
    const { host, unmount } = await mountWizard({ guestMode: true, storageKey: 'guest_cold', onProgressChange })
    try {
      // As on a fresh route, Start is already visible when idle verification begins.
      await act(async () => { transition.beginAuthPublication('verification') })
      await activate(byTestId(host, 'quest-intro-start')!)
      expect(titleOf(host, 'Punkt stolica')).not.toBeNull()
      expect(onProgressChange).toHaveBeenLastCalledWith(expect.objectContaining({
        currentIndex: 1, unlockedIndex: 1, answers: { intro: 'start' }, completed: false,
      }))
      onProgressChange.mockClear()
      await activate(byTestId(host, 'quest-step-optional-visit')!)
      expect(titleOf(host, 'Punkt stolica')).not.toBeNull()
      expect(onProgressChange).not.toHaveBeenCalled()
    } finally { await unmount() }
  })

  it.each([
    { storageKey: 'guest_private__u7', guestMode: true },
    { storageKey: 'guest_pending__u:pending', guestMode: true },
    { storageKey: 'guest_disabled', guestMode: false },
    { storageKey: 'guest_limit', guestMode: true, guestFreeSteps: 0 },
    { storageKey: 'guest_empty', guestMode: true, steps: [] },
  ])('does not open a blocked route under $storageKey', async (props) => {
    transition.beginAuthPublication('verification')
    const { host, unmount } = await mountWizard(props)
    try {
      await activate(byTestId(host, 'quest-intro-start')!)
      expect(byTestId(host, 'quest-intro-start')).not.toBeNull()
    } finally { await unmount() }
  })
})
