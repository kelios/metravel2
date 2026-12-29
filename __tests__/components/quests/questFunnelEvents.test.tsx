/**
 * INV2-18 (#1498): воронка прохождения квеста была слепой между «стартом» и
 * «точка засчитана» — на один старт приходилось 1,56 пройденной точки при
 * маршруте в 7–10 точек, и по данным нельзя было сказать, на каком вопросе
 * ломается прохождение.
 *
 * Тесты держат три события, которые отвечают на этот вопрос:
 * `quest_step_view` (дошёл до точки), `quest_answer_submit` (сколько попыток и
 * какие) и `quest_hint` (взял подсказку) — вместе с их правилами схлопывания:
 * просмотр и подсказка считаются один раз на точку, попытка — каждая.
 */
import React from 'react'
import { act, fireEvent, render, renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'

const mockQueueAnalyticsEvent = jest.fn()
const mockAuthenticatedServerAnswer = jest.fn()
const mockQuestStartArguments = jest.fn()
let mockCurrentStepSubmit: ((answer: string, confirmedByServer?: true) => void) | undefined
jest.mock('@/utils/questFunnelAnalytics', () => {
  const actual = jest.requireActual<typeof import('@/utils/questFunnelAnalytics')>('@/utils/questFunnelAnalytics')
  return {
    ...actual,
    trackQuestStart: (...args: Parameters<typeof actual.trackQuestStart>) => {
      mockQuestStartArguments(...args)
      return actual.trackQuestStart(...args)
    },
  }
})
jest.mock('@/components/quests/hooks/useQuestWizardAnalytics', () => ({
  ...jest.requireActual('@/components/quests/hooks/useQuestWizardAnalytics'),
  trackAuthenticatedQuestServerAnswer: (questId: string) => mockAuthenticatedServerAnswer(questId),
}))
jest.mock('@/components/quests/questWizardStepCard', () => {
  const actual = jest.requireActual<typeof import('@/components/quests/questWizardStepCard')>('@/components/quests/questWizardStepCard')
  const react = require('react') as typeof import('react')
  return {
    ...actual,
    QuestStepCard: (props: React.ComponentProps<typeof actual.QuestStepCard>) => {
      mockCurrentStepSubmit = props.onSubmit
      return react.createElement(actual.QuestStepCard, props)
    },
  }
})
const mockQuestWizardResponsiveModel = {
  screenW: 390,
  screenH: 844,
  isMobile: true,
  headerInScreenRow: true,
  compactNav: true,
  compactDesktopLayout: false,
  useWideInlineLayout: false,
  useWideExcursionsSidebar: false,
}
jest.mock('@/utils/analytics', () => ({
  queueAnalyticsEvent: (...args: any[]) => mockQueueAnalyticsEvent(...args),
}))
// Воронка прохождения требует согласия на аналитику: она пишет запись о
// прохождении в localStorage. Настоящий `readConsent` под jest всегда отдаёт
// null (`Platform.OS` здесь не `web`), поэтому согласие задаётся моком.
jest.mock('@/utils/consent', () => ({
  CONSENT_KEY: 'metravel_consent_v1',
  readConsent: () => ({ necessary: true, analytics: true, date: '2026-09-19' }),
  writeConsent: jest.fn(),
}))
jest.mock('@/utils/questAnswerTelemetry', () => ({
  recordQuestAnswerAttempt: jest.fn(),
  flushQuestAnswerAttempts: jest.fn(() => Promise.resolve()),
}))
jest.mock('@/components/quests/hooks/useQuestWizardResponsiveModel', () => ({
  ...jest.requireActual('@/components/quests/hooks/useQuestWizardResponsiveModel'),
  useQuestWizardResponsiveModel: () => mockQuestWizardResponsiveModel,
}))

// Тяжёлые под-секции визарда — карта/экскурсии/финал/офлайн — к воронке шагов
// отношения не имеют.
jest.mock('@/components/quests/questWizardSections', () => ({
  QuestDesktopMapPanel: () => null,
  QuestExcursionsInline: () => null,
  QuestExcursionsColumns: ({ children }: { children: React.ReactNode }) => children,
  QuestFinalePanel: ({ onContinue }: { onContinue: () => void }) => {
    const { Pressable } = require('react-native')
    return <Pressable testID="return-for-correction" onPress={onContinue} />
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
import { useQuestWizardAnalytics } from '@/components/quests/hooks/useQuestWizardAnalytics'
import { __resetAppTelemetry, setAppTelemetryEnabled } from '@/utils/appTelemetry'
import { buildAnswerChecker } from '@/utils/questAdapters'
import { buildQuestProgressStorageKey } from '@/utils/questProgressStorage'

const autoPass = () => true

// `any_number` не входит в brute-forceable типы, поэтому неверная попытка не
// ставит паузу (#1428) и следующий ответ на том же шаге проходит сразу.
const makeStep = (id: string, title: string) => ({
  id,
  title,
  location: 'Минск',
  story: `Story ${id}`,
  task: `Task ${id}`,
  hint: `Hint ${id}`,
  lat: 53.9,
  lng: 27.56,
  inputType: 'number' as const,
  answer: buildAnswerChecker('any_number', ''),
})

const intro = {
  id: 'intro',
  title: 'Intro',
  location: '',
  story: 'Начало',
  task: '',
  lat: 53.9,
  lng: 27.56,
  answer: autoPass,
}
const steps = [makeStep('s1', 'Точка 1'), makeStep('s2', 'Точка 2')]
const finale = { story: 'Финал', video: undefined, poster: undefined } as any

const eventsNamed = (name: string) =>
  mockQueueAnalyticsEvent.mock.calls.filter((call) => call[0] === name).map((call) => call[1])

const eventNames = () => mockQueueAnalyticsEvent.mock.calls.map((call) => call[0])

let storageKeySeq = 0

describe('quest funnel events (#1498)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    storageKeySeq += 1
    window.localStorage.clear()
  })

  it('tracks step views, every answer attempt and the hint through the wizard', async () => {
    const { getByLabelText, getByPlaceholderText, getByTestId, getByText } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey={`funnel_test_quest_${storageKeySeq}`}
        questId="test-quest"
        cityId="minsk"
        questNumericId={4242}
      />,
    )

    // Асинхронный load прогресса из AsyncStorage иначе откатит currentIndex.
    await act(async () => {
      await Promise.resolve()
    })

    // Intro — ещё не точка маршрута: просмотр шага не считается.
    expect(eventsNamed('quest_step_view')).toHaveLength(0)

    await fireEvent.press(getByText('Начать квест'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(eventsNamed('quest_step_view')).toEqual([
      { quest_id: 'test-quest', step_index: 0 },
    ])
    // Intro — не точка маршрута: «точка засчитана» на нём не отправляется.
    expect(eventsNamed('quest_point_done')).toHaveLength(0)

    // Подсказка: считаем раскрытие, а не каждое нажатие на аккордеон.
    await fireEvent.press(getByLabelText('Показать подсказку'))
    await fireEvent.press(getByLabelText('Скрыть подсказку'))
    await fireEvent.press(getByLabelText('Показать подсказку'))
    expect(eventsNamed('quest_hint')).toEqual([
      { quest_id: 'test-quest', step_index: 0, attempt_no: 0 },
    ])

    // Ввод и нажатие идут отдельными вызовами: обёрнутые в один внешний `act`,
    // они бы не успели прокинуть состояние поля в обработчик проверки.
    const submit = async (answer: string) => {
      await fireEvent.changeText(getByPlaceholderText(/Ваш ответ/), answer)
      await fireEvent.press(getByTestId('quest-step-check'))
      await act(async () => {
        await Promise.resolve()
      })
    }

    await submit('нет')
    await submit('всё ещё нет')
    expect(eventsNamed('quest_answer_submit')).toEqual([
      { quest_id: 'test-quest', step_index: 0, is_correct: false, attempt_no: 1 },
      { quest_id: 'test-quest', step_index: 0, is_correct: false, attempt_no: 2 },
    ])

    // Верный ответ уходит в `onSubmit` через переворот карточки — по таймеру.
    await submit('7')
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250))
    })

    expect(eventsNamed('quest_answer_submit')).toHaveLength(3)
    expect(eventsNamed('quest_answer_submit')[2]).toEqual({
      quest_id: 'test-quest',
      step_index: 0,
      is_correct: true,
      attempt_no: 3,
    })
    // Уже существующее событие засчитанной точки осталось на том же индексе.
    expect(eventsNamed('quest_point_done')).toEqual([
      { quest_id: 'test-quest', step_index: 0 },
    ])
    // Переход на следующую точку — второй просмотр, уже с индексом 1.
    expect(eventsNamed('quest_step_view')).toEqual([
      { quest_id: 'test-quest', step_index: 0 },
      { quest_id: 'test-quest', step_index: 1 },
    ])
  })

  it('accepts a correction once after a live rejection and counts the next run independently', async () => {
    const save = jest.fn()
    const props = { title: 'Quest', steps: [steps[0]], finale, questId: 'live-rejection',
      storageKey: 'live_rejection__u81', onProgressChange: save }
    const row = { currentIndex: 0, unlockedIndex: 0, answers: {}, attempts: {}, hints: {}, showMap: true, serverId: 71 }
    const screen = await render(<QuestWizard {...props} initialProgress={row} />)
    await act(() => mockCurrentStepSubmit!('initial', true))
    expect(mockAuthenticatedServerAnswer).toHaveBeenCalledTimes(1)
    const rejected = { ...row, completionRejected: true, answers: { s1: 'initial' } }
    await screen.rerender(<QuestWizard {...props} initialProgress={rejected} />)
    await fireEvent.press(screen.getByTestId('return-for-correction'))
    const correct = mockCurrentStepSubmit!
    await act(() => {
      correct('second', true)
      correct('duplicate', true)
    })
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ answers: { s1: 'second' }, completed: true }))
    expect(mockAuthenticatedServerAnswer).toHaveBeenCalledTimes(1)
    expect(eventsNamed('quest_point_done')).toHaveLength(1)
    await screen.rerender(<QuestWizard {...props} initialProgress={{ ...row, serverId: 72 }} />)
    await act(() => mockCurrentStepSubmit!('next run', true))
    expect(mockAuthenticatedServerAnswer).toHaveBeenCalledTimes(2)
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ answers: { s1: 'next run' }, serverId: 72 }))
  })

  it.each([true, false])('tracks two server answers before the guest gate only after a confirmed first point (%s)', async confirmed => {
    const original = Platform.OS
    try {
      ;(Platform as { OS: string }).OS = 'web'
      const screen = await render(
        <QuestWizard title="Тест-квест" steps={[...steps, makeStep('s3', 'Точка 3')]} intro={intro}
          finale={finale} questId="test-quest" storageKey={`guest_funnel_${storageKeySeq}`} guestMode guestFreeSteps={2} />,
      )
      await act(async () => { await Promise.resolve() })
      await fireEvent.press(screen.getByText('Начать квест'))
      const first = mockCurrentStepSubmit!
      await act(() => {
        first('first fixture', confirmed ? true : undefined)
        if (confirmed) first('duplicate', true)
      })
      await act(() => mockCurrentStepSubmit!('second fixture', true))
      expect(screen.getByTestId('quest-guest-gate')).toBeTruthy()
      expect(mockAuthenticatedServerAnswer).not.toHaveBeenCalled()
      const guestEvents = eventNames().filter(name => name.startsWith('quest_guest_'))
      expect(guestEvents).toEqual([
        'quest_guest_fresh_start',
        ...(confirmed ? ['quest_guest_answer_1_accepted', 'quest_guest_answer_2_accepted'] : []),
        'quest_guest_gate_view',
      ])
      for (const name of guestEvents.filter(event => event.endsWith('_accepted'))) {
        expect(eventsNamed(name)).toEqual([{ quest_id: 'test-quest' }])
      }
    } finally {
      ;(Platform as { OS: string }).OS = original
    }
  })

  it('claims a confirmed step synchronously and drops an old account callback (#4337)', async () => {
    const props = { title: 'Тест-квест', steps, finale, intro, questId: 'test-quest' }
    const key = `funnel_owner_${storageKeySeq}`
    const a = buildQuestProgressStorageKey(key, { isAuthenticated: true, userId: 101 })
    const b = buildQuestProgressStorageKey(key, { isAuthenticated: true, userId: 102 })
    const screen = await render(<QuestWizard {...props} storageKey={a} />)
    await act(async () => { await Promise.resolve() })
    await fireEvent.press(screen.getByText('Начать квест'))
    expect(screen.getByTestId('quest-step-check')).toBeTruthy()
    const first = mockCurrentStepSubmit!
    await act(() => {
      first('test-fixture', true)
      first('test-fixture', true)
    })
    expect(mockAuthenticatedServerAnswer.mock.calls).toEqual([['test-quest']])
    expect(eventsNamed('quest_point_done')).toEqual([{ quest_id: 'test-quest', step_index: 0 }])

    const oldAccountNextStep = mockCurrentStepSubmit!
    await screen.rerender(<QuestWizard {...props} storageKey={b} />)
    await act(async () => { await Promise.resolve() })
    await act(() => oldAccountNextStep('stale-test-fixture', true))
    expect(mockAuthenticatedServerAnswer).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByText('Начать квест'))
    expect(screen.getByTestId('quest-step-check')).toBeTruthy()
    await act(() => mockCurrentStepSubmit!('other-owner-fixture', true))
    expect(mockAuthenticatedServerAnswer.mock.calls).toEqual([['test-quest'], ['test-quest']])
  })

  // Гость, упёршийся в гейт регистрации, стоит на следующей точке, но видит
  // вместо неё гейт. Просмотр этой точке не засчитывается — иначе провал на
  // гейте стал бы неотличим от провала на самом вопросе.
  it('does not count a step view behind the guest gate', async () => {
    const { getByPlaceholderText, getByTestId, getByText } = await render(
      <QuestWizard
        title="Тест-квест"
        steps={steps}
        finale={finale}
        intro={intro}
        storageKey={`funnel_gate_quest_${storageKeySeq}`}
        questId="test-quest"
        cityId="minsk"
        questNumericId={4243}
        guestMode
        guestFreeSteps={1}
      />,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await fireEvent.press(getByText('Начать квест'))
    await act(async () => {
      await Promise.resolve()
    })
    expect(eventsNamed('quest_step_view')).toEqual([
      { quest_id: 'test-quest', step_index: 0 },
    ])

    await fireEvent.changeText(getByPlaceholderText(/Ваш ответ/), '7')
    await fireEvent.press(getByTestId('quest-step-check'))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250))
    })

    // Гейт на экране вместо карточки следующей точки.
    expect(getByTestId('quest-guest-gate')).toBeTruthy()
    expect(eventsNamed('quest_guest_gate_view')).toHaveLength(1)
    expect(eventsNamed('quest_step_view')).toEqual([
      { quest_id: 'test-quest', step_index: 0 },
    ])
  })
})

describe('useQuestWizardAnalytics (#1498)', () => {
  const baseParams = {
    questId: 'test-quest',
    cityId: 'minsk',
    onRealStep: true,
    stepIndex: 0,
    stepVisible: true,
    questFinished: false,
    questCompleted: false,
    partiallyCompleted: false,
    finishedEarly: false,
    passedCount: 0,
    stepsCount: 3,
    guestGateActive: false,
    guestAnsweredCount: 0,
  }

  beforeEach(async () => {
    jest.clearAllMocks()
    window.localStorage.clear()
    // Jest идёт как native: старт воронки ждёт тумблер «Помогать улучшать
    // приложение», а не web-согласие, которое замокано выше.
    __resetAppTelemetry()
    await setAppTelemetryEnabled(true)
  })

  afterEach(() => {
    __resetAppTelemetry()
  })

  // Возврат к пройденной точке размывал бы кривую доходимости, ради которой
  // событие и заводится: по `quest_step_view` считают, сколько игроков дошло
  // до каждого `step_index`.
  it('counts a step view once per index even after the player walks back', async () => {
    const { rerender } = await renderHook((props: any) => useQuestWizardAnalytics(props), {
      initialProps: baseParams,
    })
    await rerender({ ...baseParams, stepIndex: 1 })
    await rerender({ ...baseParams, stepIndex: 0 })
    await rerender({ ...baseParams, stepIndex: 1 })

    expect(eventsNamed('quest_step_view')).toEqual([
      { quest_id: 'test-quest', step_index: 0 },
      { quest_id: 'test-quest', step_index: 1 },
    ])
  })

  it.each([
    [false, false, false],
    [true, true, false],
    [true, false, true],
  ])('fresh guest requires actual visible step (%s, gate %s)', async (stepVisible, guestGateActive, freshGuest) => {
    await renderHook(() => useQuestWizardAnalytics({ ...baseParams, guestMode: true, stepVisible, guestGateActive }))
    expect(mockQuestStartArguments).toHaveBeenCalledWith(
      expect.objectContaining({ questId: baseParams.questId }),
      freshGuest ? expect.any(Function) : undefined,
    )
  })

  it('reports the fresh web boundary with only the quest identity (#4337)', async () => {
    const originalOS = Platform.OS
    try {
      ;(Platform as { OS: string }).OS = 'web'
      await renderHook(() => useQuestWizardAnalytics({ ...baseParams, guestMode: true }))
      expect(eventsNamed('quest_guest_fresh_start')).toEqual([{ quest_id: baseParams.questId }])
    } finally {
      ;(Platform as { OS: string }).OS = originalOS
    }
  })

  it('keeps intro out of the funnel', async () => {
    await renderHook(() => useQuestWizardAnalytics({ ...baseParams, onRealStep: false, stepIndex: -1 }))
    expect(eventsNamed('quest_step_view')).toHaveLength(0)
    expect(eventsNamed('quest_start')).toHaveLength(0)
  })

  // «Сбросить прогресс» не размонтирует визард. `quest_point_done` и
  // `quest_answer_submit` дедупа не имеют и на втором проходе уйдут в любом
  // случае — если не сбросить рефы, к ним не будет ни старта, ни просмотров.
  it('starts the funnel over after a progress reset', async () => {
    const { rerender, result } = await renderHook((props: any) => useQuestWizardAnalytics(props), {
      initialProps: baseParams,
    })
    expect(eventsNamed('quest_start')).toHaveLength(1)
    expect(eventsNamed('quest_step_view')).toHaveLength(1)

    await act(() => {
      result.current.resetFunnelSession()
    })
    // Сброс возвращает игрока на intro, и только потом он стартует заново.
    await rerender({ ...baseParams, onRealStep: false, stepIndex: -1 })
    await rerender(baseParams)

    expect(eventsNamed('quest_start')).toHaveLength(2)
    expect(eventsNamed('quest_step_view')).toEqual([
      { quest_id: 'test-quest', step_index: 0 },
      { quest_id: 'test-quest', step_index: 0 },
    ])
  })

  // Воронку читают по порядку событий, а вехи считаются из записи прохождения,
  // которую заводит `quest_start`. Значит, ни одна веха не имеет права уйти в
  // поток раньше старта — ни с intro, ни без него.
  it('emits the funnel steps in order: start, then the milestones', async () => {
    const funnelSteps = () =>
      eventNames().filter((name) =>
        ['quest_start', 'quest_point_1_done', 'quest_progress_25', 'quest_progress_50'].includes(
          String(name),
        ),
      )

    const { rerender } = await renderHook((props: any) => useQuestWizardAnalytics(props), {
      initialProps: { ...baseParams, onRealStep: false, stepIndex: -1 },
    })
    expect(funnelSteps()).toEqual([])

    await rerender(baseParams)
    expect(funnelSteps()).toEqual(['quest_start'])

    // 1 из 3 точек — это и первая точка, и порог 25%.
    await rerender({ ...baseParams, passedCount: 1 })
    expect(funnelSteps()).toEqual(['quest_start', 'quest_point_1_done', 'quest_progress_25'])
  })

  // Прогресс приезжает из AsyncStorage и с бэкенда уже после первого рендера:
  // у квеста без intro визард стоит на первой точке, когда приходят чужие
  // закрытые точки. Очередь вех на этот скачок нарисовала бы всплеск, которого
  // не было.
  it('keeps restored progress out of the funnel', async () => {
    const { rerender } = await renderHook((props: any) => useQuestWizardAnalytics(props), {
      initialProps: { ...baseParams, stepsCount: 8 },
    })
    await rerender({ ...baseParams, stepsCount: 8, passedCount: 6 })

    expect(eventsNamed('quest_point_1_done')).toHaveLength(0)
    expect(eventsNamed('quest_progress_25')).toHaveLength(0)
    expect(eventsNamed('quest_progress_50')).toHaveLength(0)
  })

  it('does not emit answer or hint events without a real step', async () => {
    const { result } = await renderHook(() =>
      useQuestWizardAnalytics({ ...baseParams, onRealStep: false, stepIndex: -1 }),
    )
    await act(() => {
      result.current.trackAnswerSubmitted({ isCorrect: false, attemptNo: 1 })
      result.current.trackHintOpened({ attemptNo: 1 })
    })
    expect(eventsNamed('quest_answer_submit')).toHaveLength(0)
    expect(eventsNamed('quest_hint')).toHaveLength(0)
  })
})
