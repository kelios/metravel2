/**
 * #3727 на уровне визарда: пропуск необязательной остановки — только переход
 * (нет ответа, `quest_point_done` и гостевого гейта), явная отметка — прежний
 * ответ-пауза с `quest_point_done`.
 *
 * #3701 на уровне визарда: черновик точки переживает уход на другие точки и
 * возврат, но не новый сеанс (новый экземпляр визарда) и не попадает в прогресс.
 */
import React from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { mergeQuestUpgradeDrafts, readQuestUpgradeDrafts } from '@/utils/questUpgradeDraft'
import { questCooldownRegistry } from '@/components/quests/questCooldownRegistry'
import { questPlayerGeneration } from '@/hooks/useQuestSessionGeneration'
import { act, fireEvent, render } from '@testing-library/react-native'

const mockQueueAnalyticsEvent = jest.fn()
const mockCheckStep = jest.fn()
let mockHeaderInScreenRow = true

jest.mock('@/api/questAnswerCheck', () => ({
  ...jest.requireActual('@/api/questAnswerCheck'),
  checkQuestStepAnswer: (...args: unknown[]) => mockCheckStep(...args),
}))
jest.mock('@/components/quests/QuestStepInaccuracyAction', () => () => null)

jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (...args: any[]) => mockQueueAnalyticsEvent(...args),
}))
jest.mock('@/components/quests/questWizardHelpers', () => ({
  ...jest.requireActual('@/components/quests/questWizardHelpers'),
  notifyQuest: jest.fn(),
  confirmQuestAsync: jest.fn(async () => true),
}))
jest.mock('@/utils/consent', () => ({
  CONSENT_KEY: 'metravel_consent_v1',
  readConsent: () => ({ necessary: true, analytics: true, date: '2026-11-01' }),
  writeConsent: jest.fn(),
}))
jest.mock('@/utils/questAnswerTelemetry', () => ({
  recordQuestAnswerAttempt: jest.fn(),
  flushQuestAnswerAttempts: jest.fn(() => Promise.resolve()),
}))
jest.mock('@/components/quests/hooks/useQuestWizardResponsiveModel', () => ({
  ...jest.requireActual('@/components/quests/hooks/useQuestWizardResponsiveModel'),
  useQuestWizardResponsiveModel: () => ({
    screenW: 390,
    screenH: 844,
    isMobile: true,
    headerInScreenRow: mockHeaderInScreenRow,
    compactNav: true,
    compactDesktopLayout: false,
    useWideInlineLayout: false,
    useWideExcursionsSidebar: false,
  }),
}))
jest.mock('@/components/quests/questWizardSections', () => ({
  QuestDesktopMapPanel: () => null,
  QuestExcursionsInline: () => null,
  QuestExcursionsColumns: ({ children }: { children: React.ReactNode }) => children,
  QuestFinalePanel: ({ onContinue }: { onContinue: () => void }) => {
    const { Pressable } = require('react-native')
    return <Pressable testID="return-to-answers" onPress={onContinue} />
  },
}))
jest.mock('@/components/quests/useQuestFinaleMedia', () => ({
  useQuestFinaleMedia: () => ({
    frameW: 300,
    videoOk: true,
    setVideoOk: jest.fn(),
    videoUri: undefined,
    posterUri: undefined,
    youtubeEmbedUri: undefined,
    handleVideoError: jest.fn(),
    handleVideoRetry: jest.fn(),
  }),
}))
jest.mock('@/components/quests/useQuestReminder', () => ({ useQuestReminder: jest.fn() }))
jest.mock('@/components/quests/QuestPrintable', () => ({ generatePrintableQuest: jest.fn() }))
jest.mock('@/components/quests/questOfflineMapExport', () => ({
  exportQuestOfflineMap: jest.fn(),
  getQuestOfflineMapPoints: () => [],
  openQuestOfflineMapInApp: jest.fn(),
}))

import { QuestWizard } from '@/components/quests/QuestWizard'
import { translate as i18nT } from '@/i18n'
import { buildAnswerChecker } from '@/utils/questAdapters'

const makeStep = (id: string, answerType: string, answerValue: string, pointRole: string) => ({
  id,
  title: `Точка ${id}`,
  location: 'Варшава',
  story: `Story ${id}`,
  task: `Task ${id}`,
  lat: 52.25,
  lng: 21.01,
  answer: buildAnswerChecker(answerType, answerValue),
  pointRole,
})
const intro = {
  id: 'intro',
  title: 'Intro',
  location: '',
  story: 'Начало',
  task: '',
  lat: 52.25,
  lng: 21.01,
  answer: () => true,
  pointRole: 'start',
}
const steps = [
  makeStep('s1', 'exact', 'камень', 'required'),
  makeStep('s2', 'any', '', 'optional'),
  makeStep('s3', 'exact', 'дерево', 'required'),
  makeStep('s4', 'any', '', 'final'),
] as any[]
const finale = { story: 'Финал', video: undefined, poster: undefined } as any

const placeholder = () => i18nT('quests:components.quests.questWizardStepCard.vash_otvet_21a01dd5')
const pointDoneIndexes = () =>
  mockQueueAnalyticsEvent.mock.calls.filter((call) => call[0] === 'quest_point_done').map((call) => call[1].step_index)
const settle = () => act(async () => { await Promise.resolve() })
const waitFlip = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 260)) })

let storageKeySeq = 0

const renderWizard = async (extra: Record<string, unknown> = {}) => {
  const onProgressChange = jest.fn()
  const screen = await render(
    <QuestWizard
      title="Тест-квест"
      steps={steps}
      finale={finale}
      intro={intro as any}
      storageKey={`optional_stop_quest_${storageKeySeq}`}
      questId="test-quest"
      cityId="warsaw"
      questNumericId={4242}
      onProgressChange={onProgressChange}
      {...extra}
    />,
  )
  await settle()
  return { ...screen, onProgressChange }
}

const answerFirstPoint = async (screen: Awaited<ReturnType<typeof renderWizard>>) => {
  await fireEvent.press(screen.getByText('Начать квест'))
  await settle()
  await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'камень')
  await fireEvent.press(screen.getByTestId('quest-step-check'))
  await waitFlip()
  await settle()
}

const lastAnswers = (onProgressChange: jest.Mock) =>
  onProgressChange.mock.calls[onProgressChange.mock.calls.length - 1]?.[0]?.answers ?? {}

describe('QuestWizard: необязательная остановка (#3727)', () => {
  beforeEach(() => {
    mockHeaderInScreenRow = true
    jest.clearAllMocks()
    storageKeySeq += 1
    window.localStorage.clear()
  })

  it('пропуск переводит дальше без ответа, quest_point_done и гостевого гейта', async () => {
    const screen = await renderWizard({ guestMode: true, guestFreeSteps: 2 })
    await answerFirstPoint(screen)

    expect(screen.getByText('Точка s2')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('quest-step-optional-skip'))
    await settle()

    expect(screen.getByText('Точка s3')).toBeTruthy()
    expect(screen.queryByTestId('quest-guest-gate')).toBeNull()
    expect(pointDoneIndexes()).toEqual([0])
    expect(lastAnswers(screen.onProgressChange)).toEqual({ intro: 'start', s1: 'камень' })
  })

  it('явная отметка засчитывает посещение прежним контрактом', async () => {
    const screen = await renderWizard()
    await answerFirstPoint(screen)

    await fireEvent.press(screen.getByTestId('quest-step-optional-visit'))
    await settle()

    expect(screen.getByText('Точка s3')).toBeTruthy()
    expect(pointDoneIndexes()).toEqual([0, 1])
    expect(lastAnswers(screen.onProgressChange)).toEqual({ intro: 'start', s1: 'камень', s2: 'ok' })
  })
})

describe('QuestWizard: черновики ответа в сеансе (#3701)', () => {
  beforeEach(() => {
    mockHeaderInScreenRow = true
    jest.clearAllMocks()
    storageKeySeq += 1
    window.localStorage.clear()
  })

  const checked = { ...steps[0], numericId: 31, answerInput: { mode: 'checked' } }
  const row = (serverId: number | null) => ({
    currentIndex: 0, unlockedIndex: 0, serverId, answers: {}, attempts: {}, hints: {}, showMap: true,
  })

  it('saves a corrected server answer after rejected completion without recounting the point', async () => {
    const save = jest.fn()
    const rejected = { ...row(71), answers: { s1: 'first' }, completionRejected: true }
    const screen = await render(
      <QuestWizard title="Quest" steps={[checked]} finale={finale} questNumericId={4242}
        questId="rejected" storageKey="rejected__u81" onProgressChange={save} initialProgress={rejected} />,
    )
    await settle()
    await fireEvent.press(screen.getByTestId('return-to-answers'))
    mockCheckStep.mockResolvedValueOnce(true)
    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'corrected')
    await act(async () => screen.getByPlaceholderText(placeholder()).props.onSubmitEditing())
    await settle()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      answers: { s1: 'corrected' }, completed: true, serverId: 71,
    }))
    expect(pointDoneIndexes()).toEqual([])
  })

  it.each([72, null])('retires old checks, drafts and pauses on a confirmed 71 → %s', async (serverId) => {
    const key = 'remote_reset_' + storageKeySeq + '__u81'
    let finish!: (ok: boolean) => void
    mockCheckStep.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const save = jest.fn()
    const route = [checked, ...steps.slice(1)]
    const wizard = (id: number | null) => (
      <QuestWizard title="Quest" steps={route} finale={finale} questNumericId={4242}
        questId="remote-reset" storageKey={key} initialProgress={row(id)} onProgressChange={save} />
    )
    const screen = await render(wizard(0))
    await settle()
    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'draft 71')
    await screen.rerender(wizard(71))
    await settle()
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('draft 71')
    await act(() => { void screen.getByPlaceholderText(placeholder()).props.onSubmitEditing() })
    const signal = mockCheckStep.mock.calls[0][2]
    const cooldown = questCooldownRegistry.get(questPlayerGeneration(), key, 'remote-reset')
    cooldown.reject('s1')
    expect((await readQuestUpgradeDrafts(key)).get('4242:s1')).toBe('draft 71')
    await screen.rerender(wizard(serverId))
    await settle()
    expect(signal.aborted).toBe(true)
    expect(cooldown.until('s1')).toBe(0)
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')
    expect((await readQuestUpgradeDrafts(key)).size).toBe(0)
    await act(async () => finish(true))
    expect(JSON.stringify(save.mock.calls)).not.toContain('draft 71')
    expect(pointDoneIndexes()).toEqual([])
    mockCheckStep.mockResolvedValueOnce(true)
    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'new run')
    await act(async () => screen.getByPlaceholderText(placeholder()).props.onSubmitEditing())
    await settle()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      answers: { s1: 'new run' }, serverId: serverId ?? 0,
    }))
    expect(pointDoneIndexes()).toEqual([0])
  })

  it('does not clear new input twice when the same old row arrives late from storage', async () => {
    const key = 'slow_reset__u81'
    const route = [checked, ...steps.slice(1)]
    const wizard = (id: number) => (
      <QuestWizard title="Quest" steps={route} finale={finale} questNumericId={4242}
        questId="slow-reset" storageKey={key} initialProgress={row(id)} />
    )
    const screen = await render(wizard(71))
    await settle()
    const get = AsyncStorage.getItem
    let finish!: (value: string) => void
    const pending = new Promise<string>((resolve) => { finish = resolve })
    AsyncStorage.getItem = (name) => name === key ? pending : get(name)
    try {
      await screen.rerender(wizard(72))
      await settle()
      await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'draft 72')
      await act(async () => finish(JSON.stringify({ index: 0, unlocked: 0, serverId: 71 })))
      await settle()
      expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('draft 72')
      expect((await readQuestUpgradeDrafts(key)).get('4242:s1')).toBe('draft 72')
    } finally {
      AsyncStorage.getItem = get
    }
  })

  it('discards the ended run during storage hydration, including a failed upgrade draft removal', async () => {
    const key = 'hydrate_reset__u81'
    await AsyncStorage.setItem(key, JSON.stringify({ ...row(71), index: 0, unlocked: 0 }))
    await mergeQuestUpgradeDrafts(key, new Map(), '4242:s1', 'stale')
    const remove = AsyncStorage.removeItem
    AsyncStorage.removeItem = jest.fn().mockRejectedValue(new Error('disk'))
    try {
      const screen = await render(
        <QuestWizard title="Quest" steps={[checked]} finale={finale} questNumericId={4242}
          questId="hydrate-reset" storageKey={key} initialProgress={row(72)} />,
      )
      await settle()
      expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')
      expect((await readQuestUpgradeDrafts(key)).size).toBe(0)
    } finally {
      AsyncStorage.removeItem = remove
    }
    expect((await readQuestUpgradeDrafts(key)).size).toBe(0)
  })

  it('keeps unsent text across locale changes, then drops the pending check immediately on reset', async () => {
    let finish!: (ok: boolean) => void
    mockCheckStep.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const save = jest.fn()
    mockHeaderInScreenRow = false
    const wizard = (locale: string) => (
      <QuestWizard title="Quest" steps={[{ ...steps[0], contentLocale: locale, numericId: 31,
        answerInput: { mode: 'checked' } }, ...steps.slice(1)]}
        finale={finale} questId="locale-reset" storageKey="locale_reset__u81" onProgressChange={save} />
    )
    const screen = await render(wizard('ru'))
    await settle()
    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'draft 81')
    for (const locale of ['be', 'uk', 'pl', 'en']) {
      await screen.rerender(wizard(locale))
      await settle()
      expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('draft 81')
    }
    await act(() => { void screen.getByPlaceholderText(placeholder()).props.onSubmitEditing() })
    const signal = mockCheckStep.mock.calls[0][2]
    await fireEvent.press(screen.getAllByLabelText(i18nT('quests:components.quests.questWizardShell.sbrosit_progress_5f45dc36'))[0])
    await settle()
    expect(signal.aborted).toBe(true)
    await act(async () => finish(true))
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')
    expect(JSON.stringify(save.mock.calls)).not.toContain('draft 81')
    expect(pointDoneIndexes()).toEqual([])
  })

  it('isolates a public answer and an in-flight check when the owner changes on the same step', async () => {
    let finish!: (ok: boolean) => void
    mockCheckStep.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const route = [{ ...steps[0], numericId: 31, answerInput: { mode: 'checked' } }, ...steps.slice(1)]
    const save = jest.fn()
    const wizard = (userId: number) => (
      <QuestWizard title="Quest" steps={route} finale={finale} questNumericId={4242}
        storageKey={`same_quest__u${userId}`} onProgressChange={save} />
    )
    const screen = await render(wizard(81))
    await settle()
    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'private draft')
    await act(() => { void screen.getByPlaceholderText(placeholder()).props.onSubmitEditing() })
    const signal = mockCheckStep.mock.calls[0][2]
    await screen.rerender(wizard(82))
    await settle()
    expect(signal.aborted).toBe(true)
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')
    await act(async () => finish(true))
    expect(JSON.stringify(save.mock.calls)).not.toContain('private draft')
    expect(pointDoneIndexes()).toEqual([])
  })

  it('черновик точки возвращается после ухода и не переживает новый сеанс', async () => {
    const screen = await renderWizard()
    await fireEvent.press(screen.getByText('Начать квест'))
    await settle()

    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'черновик s1')
    await fireEvent.press(screen.getByText(i18nT('quests:components.quests.questWizardStepCard.propustit_0358f4b6')))
    await settle()
    await fireEvent.press(screen.getByTestId('quest-step-optional-skip'))
    await settle()
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')
    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'черновик s3')
    await fireEvent.press(screen.getByText(i18nT('quests:components.quests.questWizardStepCard.propustit_0358f4b6')))
    await settle()

    await fireEvent.press(screen.getByTestId('quest-step-pending-go-s1'))
    await settle()
    expect(screen.getByText('Точка s1')).toBeTruthy()
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('черновик s1')

    const answers = lastAnswers(screen.onProgressChange)
    expect(answers).toEqual({ intro: 'start' })
    expect(JSON.stringify(screen.onProgressChange.mock.calls)).not.toContain('черновик')
    expect(JSON.stringify(mockQueueAnalyticsEvent.mock.calls)).not.toContain('черновик')

    // Новый сеанс — новый экземпляр визарда того же квеста (тот же
    // questNumericId, чистый локальный прогресс): черновик в нём не всплывает.
    await screen.unmount()
    storageKeySeq += 1
    const next = await renderWizard()
    await fireEvent.press(next.getByText('Начать квест'))
    await settle()
    expect(next.getByText('Точка s1')).toBeTruthy()
    expect(next.getByPlaceholderText(placeholder()).props.value).toBe('')
  })
})
