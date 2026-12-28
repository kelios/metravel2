/**
 * Регрессия на два дефекта одного экрана, найденные разбором телеметрии
 * `quest_answer_attempt` (прохождения 285/286 от 15.08.2026):
 *
 * - #1428: между неверными попытками не было паузы, поэтому узкий диапазон
 *   ответов подбирался перебором (`2 → 3 → 1 → 4` за 11 секунд), а зависший
 *   игрок бесконечно тыкал наугад (6 отказов за 77 секунд, затем уход).
 * - #1430: единственным сигналом игроку было предложение подсказки уже после
 *   первой ошибки; кнопка «Пропустить шаг» не читалась как выход, и на сломанном
 *   шаге игрок не пользовался ни тем, ни другим.
 *
 * Тесты держат обе гарантии, включая локализацию приглашения пропустить шаг:
 * хардкод RU-строки уронит параметризованный кейс.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react-native'

import { QuestCooldownController } from '@/components/quests/questCooldownRegistry'
import { QuestStepCard } from '@/components/quests/questWizardStepCard'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { getThemedColors } from '@/constants/designSystem'
import { i18n, translate as i18nT } from '@/i18n'
import { checkQuestStepAnswer, QuestAnswerCheckError } from '@/api/questAnswerCheck'
import { recordQuestAnswerAttempt } from '@/utils/questAnswerTelemetry'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { openQuestUpgrade } from '@/utils/questUpgradeAction'
import { readQuestUpgradeDrafts } from '@/utils/questUpgradeDraft'
import { QuestClientUpgradeRequiredError } from '@/api/questProtocol'
import { buildAnswerChecker } from '@/utils/questAdapters'

jest.mock('@/utils/questUpgradeAction', () => ({ openQuestUpgrade: jest.fn() }))

jest.mock('@/components/quests/QuestStepInaccuracyAction', () => () => null)

jest.mock('@/api/questAnswerCheck', () => ({
  ...jest.requireActual('@/api/questAnswerCheck'),
  checkQuestStepAnswer: jest.fn(),
}))

jest.mock('@/utils/questAnswerTelemetry', () => ({
  recordQuestAnswerAttempt: jest.fn(),
}))

const colors = getThemedColors(false) as any
const styles = createQuestWizardStyles(colors, true, 390)

const baseStep = {
  id: 'step-1',
  title: 'Успенская церковь',
  location: 'Браслав',
  story: 'История',
  task: 'Сколько ярусов у колокольни?',
  hint: 'Посчитайте снизу вверх',
  lat: 55.64,
  lng: 27.04,
  inputType: 'number' as const,
}

// При возврате на шаг визард передаёт тот же контроллер пауз.
let questIdSeq = 1000

const renderCard = async (overrides: Record<string, unknown> = {}) => {
  const props = {
    colors,
    styles,
    step: { ...baseStep, answer: buildAnswerChecker('range', '{"min":2,"max":5}') },
    index: 1,
    attempts: 0,
    hintVisible: false,
    continueLabel: 'Дальше',
    onContinue: jest.fn(),
    onSubmit: jest.fn(),
    onWrongAttempt: jest.fn(),
    onToggleHint: jest.fn(),
    onSkip: jest.fn(),
    onSkipFarStep: jest.fn(),
    onSkipStuckStep: jest.fn(),
    questNumericId: (questIdSeq += 1),
    showMap: false,
    onToggleMap: jest.fn(),
    showLocationControls: false,
    ...overrides,
  } as any

  return { ...await render(<QuestStepCard {...props} />), props }
}

const submitAnswer = async (screen: Awaited<ReturnType<typeof render>>, answer: string) => {
  await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), answer)
  await fireEvent.press(screen.getByTestId('quest-step-check'))
}

afterEach(async () => {
  await cleanup()
  await i18n.changeLanguage('ru')
})

describe('#1428 — пауза между неверными попытками', () => {
  // Пауза измеряется таймером, поэтому только здесь время под контролем теста.
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.runOnlyPendingTimers()
    jest.useRealTimers()
  })

  // Типы `answer_pattern`, где ответ добывается перебором, а не решением.
  const bruteForceableCases: Array<[string, string, string]> = [
    ['range', '{"min":2,"max":5}', '9'],
    ['exact', '1896', '1900'],
    ['exact_any', '["синий","голубой"]', 'зелёный'],
    ['approx', '{"target":30,"tolerance":2}', '99'],
  ]

  it.each(bruteForceableCases)(
    'после неверного ответа на шаге %s кнопка проверки уходит на паузу',
    async (answerType, answerValue, wrongAnswer) => {
      const screen = await renderCard({
        step: { ...baseStep, answer: buildAnswerChecker(answerType, answerValue) },
      })

      await submitAnswer(screen, wrongAnswer)

      expect(screen.getByTestId('quest-step-cooldown-note')).toBeTruthy()
      expect(screen.getByTestId('quest-step-check').props.accessibilityState.disabled).toBe(true)
    },
  )

  it('вторая попытка не отправляется, пока пауза не истекла', async () => {
    const screen = await renderCard()
    const { props } = screen

    await submitAnswer(screen, '9')
    expect(props.onWrongAttempt).toHaveBeenCalledTimes(1)

    // Игрок пытается продолжить перебор сразу же — и кнопкой, и с клавиатуры.
    await fireEvent.press(screen.getByTestId('quest-step-check'))
    await fireEvent(screen.getByPlaceholderText(/Ваш ответ/), 'submitEditing')
    expect(props.onWrongAttempt).toHaveBeenCalledTimes(1)

    await act(() => {
      jest.advanceTimersByTime(3000)
    })

    expect(screen.queryByTestId('quest-step-cooldown-note')).toBeNull()
    await fireEvent.press(screen.getByTestId('quest-step-check'))
    expect(props.onWrongAttempt).toHaveBeenCalledTimes(2)
  })

  it('верный ответ с первой попытки уходит без паузы', async () => {
    const screen = await renderCard()

    await submitAnswer(screen, '3')

    expect(screen.queryByTestId('quest-step-cooldown-note')).toBeNull()
    expect(screen.props.onWrongAttempt).not.toHaveBeenCalled()
  })

  it('пауза переживает уход на соседний шаг и возврат — обхода в два тапа нет', async () => {
    // Полоса шагов на том же экране пускает на любой открытый шаг, а карточка
    // при этом перемонтируется: раньше дедлайн жил только в её стейте.
    const remountStep = {
      ...baseStep,
      id: 'step-remount',
      answer: buildAnswerChecker('range', '{"min":2,"max":5}'),
    }
    const cooldownController = new QuestCooldownController()
    const first = await renderCard({ questNumericId: 777, step: remountStep, cooldownController })
    await submitAnswer(first, '9')
    expect(first.getByTestId('quest-step-cooldown-note')).toBeTruthy()

    await first.unmount()
    const returned = await renderCard({ questNumericId: 777, step: remountStep, cooldownController })

    expect(returned.getByTestId('quest-step-cooldown-note')).toBeTruthy()
    await fireEvent.changeText(returned.getByPlaceholderText(/Ваш ответ/), '8')
    await fireEvent.press(returned.getByTestId('quest-step-check'))
    expect(returned.props.onWrongAttempt).not.toHaveBeenCalled()
  })

  it('сброс прогресса уносит и паузу: переигровка начинается с первой ступени', async () => {
    // Лестница 3 → 5 → 8 с считается по неверным попыткам, и без сброса
    // переигровка в той же вкладке встречала бы игрока унаследованной ступенью.
    const replayStep = {
      ...baseStep,
      id: 'step-replay',
      answer: buildAnswerChecker('range', '{"min":2,"max":5}'),
    }
    const cooldownController = new QuestCooldownController()
    const before = await renderCard({ questNumericId: 555, step: replayStep, cooldownController })
    await submitAnswer(before, '9')
    expect(before.getByTestId('quest-step-cooldown-note')).toBeTruthy()
    await before.unmount()

    cooldownController.clear()
    const replay = await renderCard({ questNumericId: 555, step: replayStep, cooldownController })

    expect(replay.queryByTestId('quest-step-cooldown-note')).toBeNull()
  })

  it('шаг с ответом «любое число» паузы не получает: подбирать там нечего', async () => {
    const screen = await renderCard({
      step: { ...baseStep, id: 'step-any-number', answer: buildAnswerChecker('any_number', '') },
    })

    await submitAnswer(screen, 'три')

    expect(screen.queryByTestId('quest-step-cooldown-note')).toBeNull()
  })

  it('свободный ответ паузу не получает: подбирать там нечего', async () => {
    const screen = await renderCard({
      step: {
        ...baseStep,
        inputType: 'text' as const,
        answer: buildAnswerChecker('any_text', '{"min_length":20}'),
      },
    })

    await fireEvent.changeText(screen.getByPlaceholderText(/Опиши своими словами/), 'коротко')
    await fireEvent.press(screen.getByTestId('quest-step-check'))

    expect(screen.queryByTestId('quest-step-cooldown-note')).toBeNull()
  })
})

describe('#1430 — выход вперёд после серии неудач', () => {
  it('после трёх неверных попыток подряд подсказка уступает место приглашению пропустить шаг', async () => {
    const before = await renderCard({ attempts: 2 })
    expect(before.queryByTestId('quest-step-skip-prompt')).toBeNull()

    const after = await renderCard({ attempts: 3 })
    expect(after.getByTestId('quest-step-skip-prompt')).toBeTruthy()
  })

  it('приглашение уводит со шага так, чтобы квест остался завершаемым', async () => {
    // Обычная ссылка «Пропустить» продолжает маршрут, но оставляет шаг в гейте
    // финала. Приглашение обещает «идти дальше», поэтому оно идёт через
    // `onSkipStuckStep` — тот же механизм, что снимает с гейта далёкую точку.
    const screen = await renderCard({ attempts: 3 })

    await fireEvent.press(screen.getByTestId('quest-step-skip-prompt'))

    expect(screen.props.onSkipStuckStep).toHaveBeenCalledTimes(1)
    expect(screen.props.onSkip).not.toHaveBeenCalled()
  })

  it('пока показано приглашение, серой ссылки «Пропустить» рядом нет', async () => {
    const withPrompt = await renderCard({ attempts: 3 })

    expect(withPrompt.queryByText('Пропустить')).toBeNull()
  })

  it('свободный ответ приглашения не получает: «слишком коротко» — не тупик', async () => {
    const screen = await renderCard({
      attempts: 3,
      step: {
        ...baseStep,
        id: 'step-free-text',
        inputType: 'text' as const,
        answer: buildAnswerChecker('any_text', '{"min_length":20}'),
      },
    })

    expect(screen.queryByTestId('quest-step-skip-prompt')).toBeNull()
  })

  it.each(['ru', 'be', 'uk', 'pl', 'en'])(
    'текст приглашения приходит из @/i18n на локали %s',
    async (locale) => {
      await act(async () => {
        await i18n.changeLanguage(locale)
      })

      const screen = await renderCard({ attempts: 3 })
      const expected = i18nT('quests:components.quests.questWizardStepCard.skipPrompt')

      // Незалокализованный хардкод дал бы одинаковый текст на всех пяти языках.
      expect(expected).not.toContain('questWizardStepCard')
      expect(screen.getByText(expected)).toBeTruthy()
    },
  )
})

describe('#1483 — Enter в поле ответа отправляет ответ', () => {
  it('поле ответа отключает автозаполнение браузера, иначе выпадашка глотает Enter', async () => {
    // react-native-web без явного значения ставит DOM autocomplete="on", и
    // подсказка автозаполнения браузера перехватывает Enter (выбирает подсказку и
    // делает preventDefault) — onSubmitEditing не срабатывает, ответ не уходит.
    // Явный "off" убирает выпадашку и возвращает Enter путь на кнопку проверки.
    const screen = await renderCard()

    expect(screen.getByPlaceholderText(/Ваш ответ/).props.autoComplete).toBe('off')
  })

  it('submitEditing верного ответа отправляет его тем же путём, что кнопка-стрелка', async () => {
    jest.useFakeTimers()
    try {
      const screen = await renderCard()

      await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), '3')
      await fireEvent(screen.getByPlaceholderText(/Ваш ответ/), 'submitEditing')
      // Верный ответ уходит через переворот карточки — onSubmit ждёт таймер.
      await act(() => {
        jest.advanceTimersByTime(200)
      })

      expect(screen.props.onSubmit).toHaveBeenCalledWith('3')
    } finally {
      jest.runOnlyPendingTimers()
      jest.useRealTimers()
    }
  })

  it('повторный Enter во время паузы дубль не отправляет', async () => {
    jest.useFakeTimers()
    try {
      const screen = await renderCard()

      // Неверный ответ уводит перебираемый шаг на паузу.
      await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), '9')
      await fireEvent(screen.getByPlaceholderText(/Ваш ответ/), 'submitEditing')
      expect(screen.props.onWrongAttempt).toHaveBeenCalledTimes(1)

      // Enter, пока пауза не истекла, молчит — как и отключённая кнопка.
      await fireEvent(screen.getByPlaceholderText(/Ваш ответ/), 'submitEditing')
      expect(screen.props.onWrongAttempt).toHaveBeenCalledTimes(1)
    } finally {
      jest.runOnlyPendingTimers()
      jest.useRealTimers()
    }
  })
})

describe('#4238 — проверка публичного шага', () => {
  const check = jest.mocked(checkQuestStepAnswer)
  const step = {
    ...baseStep,
    numericId: 406,
    answerInput: { mode: 'checked' as const },
    // Даже смешанный пакет не должен запускать прежнюю проверку.
    answer: buildAnswerChecker('any', ''),
  }

  beforeEach(() => {
    jest.clearAllMocks()
    check.mockReset()
  })

  it('передаёт серверу pk, сохраняет строку только после ответа, повторяет после потери связи', async () => {
    const drafts = new Map()
    const screen = await renderCard({ step, answerDrafts: drafts })
    check.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true)
    await submitAnswer(screen, '  Три  ')
    expect(check).toHaveBeenCalledWith(406, 'Три', expect.anything())
    expect(screen.getByTestId('quest-step-check-failure')).toBeTruthy()
    expect(screen.props.onSubmit).not.toHaveBeenCalled()
    expect(screen.props.onWrongAttempt).not.toHaveBeenCalled()
    expect(recordQuestAnswerAttempt).not.toHaveBeenCalled()
    expect(drafts.get(`${screen.props.questNumericId}:step-1`)).toBe('  Три  ')
    await fireEvent.press(screen.getByTestId('quest-step-check'))
    expect(screen.props.onSubmit).toHaveBeenCalledWith('Три', true)
    expect(drafts.size).toBe(0)
    expect(recordQuestAnswerAttempt).toHaveBeenCalledWith(expect.objectContaining({
      stepId: 'step-1', verdict: 'accepted', isFreeText: false,
    }))
  })

  it('retains the raw draft and offers an upgrade without counting or retrying the answer', async () => {
    const drafts = new Map<string, string>()
    const scope = 'upgrade-test__u169'
    const screen = await renderCard({ step, answerDrafts: drafts, upgradeDraftScope: scope })
    check.mockRejectedValueOnce(new QuestClientUpgradeRequiredError({ code: 'quest_client_upgrade_required', minimum_protocol: 2 }))
    await submitAnswer(screen, '  Три  ')
    expect(screen.getByTestId('quest-step-upgrade-action')).toBeTruthy()
    expect(screen.props.onSubmit).not.toHaveBeenCalled()
    expect(screen.props.onWrongAttempt).not.toHaveBeenCalled()
    expect(recordQuestAnswerAttempt).not.toHaveBeenCalled()
    expect((await readQuestUpgradeDrafts(scope)).get(`${screen.props.questNumericId}:step-1`)).toBe('  Три  ')
    await fireEvent.press(screen.getByTestId('quest-step-check'))
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('retains the latest unsent input if a background upgrade unmounts the wizard', async () => {
    const scope = 'background-unmount__u169'
    const screen = await renderCard({ step, answerDrafts: new Map(), upgradeDraftScope: scope })
    await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), 'first')
    await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), ' newest raw ')
    await screen.unmount()
    expect((await readQuestUpgradeDrafts(scope)).get(`${screen.props.questNumericId}:step-1`)).toBe(' newest raw ')
    expect(check).not.toHaveBeenCalled()
  })

  it('does not reload or open the store if draft persistence fails', async () => {
    const screen = await renderCard({ step, answerDrafts: new Map(), upgradeDraftScope: 'save-failed__u169' })
    const storage = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('quota'))
    try {
      check.mockRejectedValueOnce(new QuestClientUpgradeRequiredError({ code: 'quest_client_upgrade_required', minimum_protocol: 2 }))
      await submitAnswer(screen, 'Три')
      expect(screen.getByTestId('quest-step-upgrade-action')).toBeTruthy()
      await fireEvent.press(screen.getByTestId('quest-step-upgrade-action'))
      expect(openQuestUpgrade).not.toHaveBeenCalled()
      expect(screen.getByTestId('quest-step-check-failure')).toBeTruthy()
      expect(screen.props.onSubmit).not.toHaveBeenCalled()
    } finally { storage.mockRestore() }
  })

  it('отклонённый ответ сервера запускает паузу, даже если локальный checker принимает всё', async () => {
    const screen = await renderCard({ step, softStart: true, onRevealAnswer: jest.fn() })
    check.mockResolvedValueOnce(false)
    await submitAnswer(screen, '9')
    expect(screen.props.onWrongAttempt).toHaveBeenCalledTimes(1)
    expect(screen.props.onSubmit).not.toHaveBeenCalled()
    expect(screen.getByTestId('quest-step-cooldown-note')).toBeTruthy()
    expect(screen.queryByTestId('quest-step-soft-reveal-link')).toBeNull()
  })

  it('защищает от двойной отправки и отменяет запрос при смене шага', async () => {
    let finish!: (ok: boolean) => void
    check.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const screen = await renderCard({ step })
    await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), '5')
    await act(() => {
      const submit = screen.getByPlaceholderText(/Ваш ответ/).props.onSubmitEditing
      void submit()
      void submit()
    })
    expect(check).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('quest-step-checking')).toBeTruthy()
    await screen.rerender(
      <QuestStepCard {...screen.props} hintVisible step={{ ...step, answerInput: { ...step.answerInput } }} />,
    )
    expect(check.mock.calls[0][2]?.aborted).toBe(false)
    expect(screen.getByTestId('quest-step-checking')).toBeTruthy()
    await screen.rerender(<QuestStepCard {...screen.props} step={{ ...step, id: 'step-2' }} />)
    expect(check.mock.calls[0][2]?.aborted).toBe(true)
    await act(async () => finish(true))
    expect(screen.props.onSubmit).not.toHaveBeenCalled()
    expect(recordQuestAnswerAttempt).not.toHaveBeenCalled()
    expect(screen.queryByTestId('quest-step-checking')).toBeNull()
  })

  it.each([400, 404])('ошибка %i не является попыткой', async (status) => {
    const screen = await renderCard({ step })
    check.mockRejectedValueOnce(new QuestAnswerCheckError(status))
    await submitAnswer(screen, 'X')
    expect(screen.getByTestId('quest-step-check-failure')).toBeTruthy()
    expect(screen.props.onWrongAttempt).not.toHaveBeenCalled()
    expect(recordQuestAnswerAttempt).not.toHaveBeenCalled()
  })

  it('без pk и при лишних символах запрос не уходит', async () => {
    const screen = await renderCard({ step })
    await submitAnswer(screen, 'я'.repeat(513))
    expect(check).not.toHaveBeenCalled()
    await screen.rerender(<QuestStepCard {...screen.props} step={{ ...step, numericId: undefined }} />)
    await submitAnswer(screen, '5')
    expect(check).not.toHaveBeenCalled()
    expect(screen.props.onSubmit).not.toHaveBeenCalled()
  })

  it('явный any сохраняет необязательную остановку, посещение подтверждает сервер', async () => {
    const screen = await renderCard({
      step: { ...step, pointRole: 'optional', answerInput: { mode: 'any' } },
    })
    check.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true)
    await fireEvent.press(screen.getByTestId('quest-step-optional-visit'))
    expect(screen.props.onSubmit).not.toHaveBeenCalled()
    expect(screen.getByTestId('quest-step-check-failure')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('quest-step-optional-visit'))
    expect(check).toHaveBeenCalledWith(406, 'ok', expect.anything())
    expect(screen.props.onSubmit).toHaveBeenCalledWith('ok')
  })

  it('свободный ответ получает минимальную длину из метаданных и защиту телеметрии', async () => {
    const screen = await renderCard({
      step: { ...step, inputType: 'text', answerInput: { mode: 'any_text', min_length: 5 } },
    })
    check.mockResolvedValueOnce(false)
    await fireEvent.changeText(screen.getByPlaceholderText(/Опиши своими словами/), 'ой')
    await fireEvent.press(screen.getByTestId('quest-step-check'))
    expect(recordQuestAnswerAttempt).toHaveBeenCalledWith(expect.objectContaining({
      isFreeText: true, verdict: 'rejected',
    }))
    expect(screen.queryByTestId('quest-step-cooldown-note')).toBeNull()
  })

  it('соблюдает Retry-After и на следующем шаге, не считая отказ неверным ответом', async () => {
    jest.useFakeTimers()
    try {
      const screen = await renderCard({ step })
      check.mockRejectedValueOnce(new QuestAnswerCheckError(429, 7)).mockResolvedValueOnce(true)
      await submitAnswer(screen, '4')
      expect(screen.props.onWrongAttempt).not.toHaveBeenCalled()
      expect(screen.getByTestId('quest-step-retry-after')).toBeTruthy()
      await screen.rerender(<QuestStepCard {...screen.props} step={{ ...step, id: 'step-2' }} />)
      await act(() => { jest.advanceTimersByTime(6000) })
      await fireEvent.changeText(screen.getByPlaceholderText(/Ваш ответ/), '7')
      await fireEvent(screen.getByPlaceholderText(/Ваш ответ/), 'submitEditing')
      expect(check).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('quest-step-retry-after')).toBeTruthy()
      await act(() => { jest.advanceTimersByTime(1000) })
      await fireEvent.press(screen.getByTestId('quest-step-check'))
      expect(screen.props.onSubmit).toHaveBeenCalledWith('7', true)
    } finally {
      jest.useRealTimers()
    }
  })
})
