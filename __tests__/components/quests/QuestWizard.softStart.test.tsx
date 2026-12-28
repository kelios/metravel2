/**
 * #2905: мягкий старт первой обязательной точки на уровне визарда — подсказка
 * открывается сама и пишет `quest_point_1_hint_open{auto:true}`, «Открыть ответ
 * и идти дальше» показывает ответ тостом, засчитывает точку
 * (`quest_point_done`) и пишет `quest_point_1_revealed`; вторая точка — прежняя.
 */
import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'

const mockQueueAnalyticsEvent = jest.fn()
const mockNotifyQuest = jest.fn()

jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (...args: any[]) => mockQueueAnalyticsEvent(...args),
}))
jest.mock('@/components/quests/questWizardHelpers', () => ({
  ...jest.requireActual('@/components/quests/questWizardHelpers'),
  notifyQuest: (message: string) => mockNotifyQuest(message),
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
    headerInScreenRow: true,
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
  QuestFinalePanel: () => null,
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
import { buildAnswerChecker, buildAnswerDisplay } from '@/utils/questAdapters'

const makeStep = (id: string, answerType: string, answerValue: string) => ({
  id,
  title: `Точка ${id}`,
  location: 'Гродно',
  story: `Story ${id}`,
  task: `Task ${id}`,
  hint: `Hint ${id}`,
  lat: 53.68,
  lng: 23.82,
  answer: buildAnswerChecker(answerType, answerValue),
  answerDisplay: buildAnswerDisplay(answerType, answerValue),
})
const intro = {
  id: 'intro',
  title: 'Intro',
  location: '',
  story: 'Начало',
  task: '',
  lat: 53.68,
  lng: 23.82,
  answer: () => true,
}
const steps = [makeStep('s1', 'exact', 'камень'), makeStep('s2', 'exact', 'дерево')]
const finale = { story: 'Финал', video: undefined, poster: undefined } as any

const eventsNamed = (name: string) =>
  mockQueueAnalyticsEvent.mock.calls.filter((call) => call[0] === name).map((call) => call[1])

let storageKeySeq = 0

const settle = () => act(async () => { await Promise.resolve() })

describe('QuestWizard: мягкий старт первой точки (#2905)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    storageKeySeq += 1
    window.localStorage.clear()
  })

  it.each([false, true])('restores only explicitly opened dragon-keeper hints (explicit=%s)', async (explicit) => {
    const first = makeStep('1-lions', 'exact', 'камень')
    const view = await render(
      <QuestWizard
        title="Dragon keeper"
        steps={[first, steps[1]]}
        finale={finale}
        intro={intro}
        storageKey={`soft_start_dragon_${storageKeySeq}`}
        initialProgress={{
          currentIndex: 0, unlockedIndex: 0, attempts: {}, answers: {},
          hints: { '1-lions': true, ...(explicit ? { '1-lions:explicit-hint-v1': true } : {}) },
          showMap: false,
        }}
        questId="krakow-kids-dragon-keeper"
        cityId="krakow"
      />,
    )
    await settle()
    await fireEvent.press(view.getByText('Начать квест'))
    await settle()
    expect(view.getByText(first.task)).toBeTruthy()
    expect(view.queryByTestId('quest-step-story')).toBeNull()
    expect(eventsNamed('quest_point_1_hint_open')).toEqual([])
    const hint = view.getByTestId('quest-step-hint-toggle')
    expect(hint.props.accessibilityLabel).toBe(i18nT(explicit
      ? 'quests:components.quests.questWizardStepCard.skryt_podskazku_57f34c03'
      : 'quests:components.quests.questWizardStepCard.pokazat_podskazku_fea5f2bc'))
    if (explicit) await fireEvent.press(hint)
    await fireEvent.press(view.getByTestId('quest-step-hint-toggle'))
    expect(eventsNamed('quest_point_1_hint_open')).toEqual([
      { quest_id: 'krakow-kids-dragon-keeper', step_index: 0, auto: false },
    ])
    await fireEvent.press(view.getByTestId('quest-step-story-toggle'))
    expect(view.getByTestId('quest-step-story')).toHaveTextContent(first.story)
  })

  it('открывает подсказку сам, после отказа ведёт к ответу и засчитывает точку с пометкой revealed', async () => {
    const { getByText, getByTestId, getByPlaceholderText, queryByTestId, queryByText } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey={`soft_start_quest_${storageKeySeq}`}
        questId="test-quest"
        cityId="grodno"
        questNumericId={5151}
      />,
    )
    await settle()
    await fireEvent.press(getByText('Начать квест'))
    await settle()

    // Первая обязательная точка: подсказка уже открыта визардом, не игроком.
    expect(getByText(i18nT('quests:components.quests.questWizardStepCard.podskazka_5453c538', { value1: 'Hint s1' }))).toBeTruthy()
    expect(eventsNamed('quest_point_1_hint_open')).toEqual([{ quest_id: 'test-quest', step_index: 0, auto: true }])
    expect(getByTestId('quest-step-soft-reveal-link')).toBeTruthy()

    await fireEvent.changeText(getByPlaceholderText(/Ваш ответ/), 'кирпич')
    await fireEvent.press(getByTestId('quest-step-check'))
    await settle()
    expect(getByTestId('quest-step-soft-error')).toBeTruthy()
    expect(queryByText(i18nT('quests:components.quests.questWizardStepCard.nevernyy_otvet_22371740'))).toBeNull()

    await fireEvent.press(getByTestId('quest-step-soft-reveal'))
    await settle()

    expect(mockNotifyQuest).toHaveBeenCalledWith(i18nT('quests:components.quests.QuestWizard.answerRevealed', { value1: 'камень' }))
    expect(eventsNamed('quest_point_1_revealed')).toEqual([{ quest_id: 'test-quest', step_index: 0, attempt_no: 1 }])
    expect(eventsNamed('quest_point_done')).toEqual([{ quest_id: 'test-quest', step_index: 0 }])

    // Вторая точка — прежняя механика: подсказка по запросу, «Пропустить» на месте.
    expect(getByText('Task s2')).toBeTruthy()
    expect(queryByTestId('quest-step-soft-reveal-link')).toBeNull()
    expect(getByText(i18nT('quests:components.quests.questWizardStepCard.propustit_0358f4b6'))).toBeTruthy()
    expect(eventsNamed('quest_point_1_hint_open')).toHaveLength(1)
  })

  it('свободный ответ на первой точке: открывать нечего — ни авто-подсказки, ни событий мягкого старта', async () => {
    const freeTextSteps = [makeStep('f1', 'any_text', '{"min_length":10}'), makeStep('f2', 'exact', 'дерево')]
    const { getByText, queryByText, queryByTestId } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={freeTextSteps}
        finale={finale}
        intro={intro}
        storageKey={`soft_start_free_text_${storageKeySeq}`}
        questId="test-quest-free"
        cityId="grodno"
        questNumericId={5152}
      />,
    )
    await settle()
    await fireEvent.press(getByText('Начать квест'))
    await settle()

    expect(getByText('Task f1')).toBeTruthy()
    expect(queryByText(i18nT('quests:components.quests.questWizardStepCard.podskazka_5453c538', { value1: 'Hint f1' }))).toBeNull()
    expect(queryByTestId('quest-step-soft-reveal-link')).toBeNull()
    expect(eventsNamed('quest_point_1_hint_open')).toEqual([])
  })

  it.each([
    ['проверяемый ответ', 'exact', 'камень'],
    ['свободный ответ', 'any_text', '{"min_length":3}'],
  ])('до первого ответа говорит, что задание решают на месте, и держит обещание вернуть на эту точку (%s)', async (_label, type, value) => {
    const storageKey = `not_there_yet_${storageKeySeq}`
    const note = i18nT('quests:components.quests.questWizardStepCard.notThereYet')
    const quest = (
      <QuestWizard
        title="Тест-квест"
        steps={[makeStep('n1', type, value), steps[1]]}
        finale={finale}
        intro={intro}
        storageKey={storageKey}
        questId="test-quest-home"
        cityId="grodno"
        questNumericId={5153}
      />
    )
    const first = await render(quest)
    await settle()
    expect(first.queryByText(note)).toBeNull()
    await fireEvent.press(first.getByText('Начать квест'))
    await settle()
    expect(first.getByTestId('quest-step-not-there-yet')).toHaveTextContent(note)
    await first.unmount()
    await settle()

    // Вернулся в другой день: та же точка, без вводной и кнопки старта.
    const second = await render(quest)
    await settle()
    expect(second.getByText('Task n1')).toBeTruthy()
    expect(second.queryByText('Начать квест')).toBeNull()

    jest.useFakeTimers()
    try {
      await fireEvent.changeText(second.getByPlaceholderText(/.+/), 'камень')
      await fireEvent.press(second.getByTestId('quest-step-check'))
      await act(async () => { jest.advanceTimersByTime(1000) })
    } finally {
      jest.useRealTimers()
    }
    await settle()
    expect(second.queryByTestId('quest-step-not-there-yet')).toBeNull()
  })

  it.each([
    ['пауза без вопроса', [makeStep('p1', 'any', ''), steps[1]], {}, 'Task p1'],
    ['посещена необязательная точка перед ней', [{ ...makeStep('o1', 'any', ''), pointRole: 'optional' }, ...steps.map((step) => ({ ...step, pointRole: 'required' }))], { o1: 'ok' }, 'Task s1'],
  ])('не говорит «если вы ещё дома»: %s', async (_label, questSteps, answers, task) => {
    const view = await render(
      <QuestWizard
        title="Тест-квест"
        steps={questSteps as any}
        finale={finale}
        intro={intro}
        storageKey={`not_there_yet_hidden_${storageKeySeq}`}
        initialProgress={{
          currentIndex: Object.keys(answers).length + 1, unlockedIndex: 2, attempts: {}, hints: {}, showMap: false,
          answers: { intro: 'start', ...answers } as Record<string, string>,
        }}
        questId="test-quest-hidden-note"
        cityId="grodno"
      />,
    )
    await settle()
    expect(view.getByText(task as string)).toBeTruthy()
    expect(view.queryByTestId('quest-step-not-there-yet')).toBeNull()
  })
})
