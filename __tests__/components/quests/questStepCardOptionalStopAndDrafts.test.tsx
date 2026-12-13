/**
 * #3727: на необязательной остановке (`point_role: optional`) с ответом-паузой
 * посещение и пропуск — два явных действия. Отметка идёт прежним путём
 * `onSubmit('ok')`, пропуск — только переход (`onContinue`). Роль берётся из
 * серверной классификации: тот же `any` без роли или с ролью `required`/`final`
 * остаётся прежней кнопкой «Далее».
 *
 * #3701: непроверенный ввод живёт в сеансовом хранилище визарда по ключу
 * (квест, шаг) и возвращается на свою точку; в `onSubmit`, попытки и чужие
 * точки он не попадает.
 */
import { fireEvent, render } from '@testing-library/react-native'

import { QuestStepCard } from '@/components/quests/questWizardStepCard'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { getThemedColors } from '@/constants/designSystem'
import { i18n, translate as i18nT } from '@/i18n'
import { buildAnswerChecker } from '@/utils/questAdapters'
import { recordQuestAnswerAttempt } from '@/utils/questAnswerTelemetry'

jest.mock('@/utils/questAnswerTelemetry', () => ({
  recordQuestAnswerAttempt: jest.fn(),
}))

const colors = getThemedColors(false) as any
const styles = createQuestWizardStyles(colors, true, 390)

const makeStep = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  title: `Точка ${id}`,
  location: 'Варшава',
  story: 'История',
  task: 'Задание',
  lat: 52.25,
  lng: 21.01,
  answer: buildAnswerChecker('exact', 'базилиск'),
  ...overrides,
})

const baseProps = (overrides: Record<string, unknown> = {}) => ({
  colors,
  styles,
  step: makeStep('s1'),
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
  onAnswerAttempt: jest.fn(),
  showMap: false,
  onToggleMap: jest.fn(),
  showLocationControls: false,
  questNumericId: 129,
  ...overrides,
}) as any

const anyStep = (id: string, pointRole?: string) =>
  makeStep(id, { answer: buildAnswerChecker('any', ''), pointRole })

const farLeg = { meters: 2400, km: 2.4, walkMinutes: 30, mode: 'foot' as const, notable: true, far: true }

describe('QuestStepCard — необязательная остановка (#3727)', () => {
  it('does not repeat an authored Polish optional marker under the step title (#4030)', async () => {
    const previousLocale = i18n.language
    try {
      await i18n.changeLanguage('pl')
      const title = 'Laona — domowy obiad po cypryjsku (dla chętnych)'
      const step = anyStep('laona', 'optional')
      const props = baseProps({ step: { ...step, title } })
      const screen = await render(<QuestStepCard {...props} />)

      expect(screen.getAllByText(title)).toHaveLength(1)
      expect(screen.queryByText('Punkt opcjonalny')).toBeNull()
      expect(screen.getByTestId('quest-step-optional-visit')).toBeTruthy()
      expect(screen.getByTestId('quest-step-optional-skip')).toBeTruthy()

      await screen.rerender(<QuestStepCard {...props} step={{ ...step, title: 'Laona' }} />)
      expect(screen.getByText('Punkt opcjonalny')).toBeTruthy()
    } finally {
      await i18n.changeLanguage(previousLocale)
    }
  })

  it('«Отметить посещение» идёт прежним путём ответа-паузы', async () => {
    const props = baseProps({ step: anyStep('stolica', 'optional') })
    const screen = await render(<QuestStepCard {...props} />)

    expect(screen.getByText(i18nT('quests:components.quests.questWizardStepCard.optionalStop.markVisited'))).toBeTruthy()
    expect(screen.queryByText(i18nT('quests:components.quests.questWizardStepCard.dalee_74add698'))).toBeNull()

    await fireEvent.press(screen.getByTestId('quest-step-optional-visit'))

    expect(props.onSubmit).toHaveBeenCalledWith('ok')
    expect(props.onAnswerAttempt).toHaveBeenCalledWith({ isCorrect: true, attemptNo: 1 })
    expect(props.onContinue).not.toHaveBeenCalled()
  })

  it('«Пропустить точку» только переводит дальше: без ответа и попытки', async () => {
    const props = baseProps({ step: anyStep('stolica', 'optional') })
    const screen = await render(<QuestStepCard {...props} />)

    await fireEvent.press(screen.getByTestId('quest-step-optional-skip'))

    expect(props.onContinue).toHaveBeenCalledTimes(1)
    expect(props.onSubmit).not.toHaveBeenCalled()
    expect(props.onAnswerAttempt).not.toHaveBeenCalled()
    expect(props.onSkip).not.toHaveBeenCalled()
    expect(props.onSkipFarStep).not.toHaveBeenCalled()
  })

  it('далёкая необязательная остановка не дублирует пропуск: он остаётся в блоке о расстоянии', async () => {
    const props = baseProps({ step: anyStep('bristol', 'optional'), isFarStep: true, approachLeg: farLeg })
    const screen = await render(<QuestStepCard {...props} />)

    expect(screen.getByTestId('quest-step-optional-visit')).toBeTruthy()
    expect(screen.queryByTestId('quest-step-optional-skip')).toBeNull()

    await fireEvent.press(screen.getByTestId('quest-step-far-skip'))
    expect(props.onSkipFarStep).toHaveBeenCalledTimes(1)
    expect(props.onSubmit).not.toHaveBeenCalled()
  })

  it.each([
    ['без роли', undefined],
    ['required', 'required'],
    ['final', 'final'],
  ])('шаг-пауза %s остаётся прежней кнопкой «Далее»', async (_label, role) => {
    const props = baseProps({ step: anyStep('pause', role) })
    const screen = await render(<QuestStepCard {...props} />)

    expect(screen.queryByTestId('quest-step-optional-actions')).toBeNull()
    await fireEvent.press(screen.getByText(i18nT('quests:components.quests.questWizardStepCard.dalee_74add698')))
    expect(props.onSubmit).toHaveBeenCalledWith('ok')
  })

  it('необязательная точка с настоящим вопросом сохраняет поле ответа', async () => {
    const props = baseProps({ step: makeStep('optional-question', { pointRole: 'optional' }) })
    const screen = await render(<QuestStepCard {...props} />)

    expect(screen.queryByTestId('quest-step-optional-actions')).toBeNull()
    expect(screen.getByTestId('quest-step-check')).toBeTruthy()
  })
})

describe('QuestStepCard — черновики ответа в сеансе (#3701)', () => {
  const placeholder = () => i18nT('quests:components.quests.questWizardStepCard.vash_otvet_21a01dd5')

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('каждая точка возвращает свой непроверенный текст и не пишет ответ или попытку', async () => {
    const drafts = new Map<string, string>()
    const props = baseProps({ answerDrafts: drafts, step: makeStep('p5') })
    const screen = await render(<QuestStepCard {...props} />)

    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'черновик пять')
    await screen.rerender(<QuestStepCard {...props} step={makeStep('p6')} />)
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')

    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'черновик шесть')
    await screen.rerender(<QuestStepCard {...props} step={makeStep('p5')} />)
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('черновик пять')

    await screen.rerender(<QuestStepCard {...props} step={makeStep('p6')} />)
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('черновик шесть')

    expect(props.onSubmit).not.toHaveBeenCalled()
    expect(props.onWrongAttempt).not.toHaveBeenCalled()
    expect(props.onAnswerAttempt).not.toHaveBeenCalled()
    expect(recordQuestAnswerAttempt).not.toHaveBeenCalled()
  })

  it('тот же шаг другого квеста черновик не наследует', async () => {
    const drafts = new Map<string, string>()
    const props = baseProps({ answerDrafts: drafts, step: makeStep('p5') })
    const screen = await render(<QuestStepCard {...props} />)

    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'текст квеста 129')
    await screen.rerender(<QuestStepCard {...props} questNumericId={10} />)

    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')
  })

  it('принятый ответ убирает черновик точки, очищенное хранилище даёт пустое поле', async () => {
    const drafts = new Map<string, string>()
    const props = baseProps({ answerDrafts: drafts, step: makeStep('p5') })
    const screen = await render(<QuestStepCard {...props} />)

    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'базилиск')
    expect(drafts.size).toBe(1)
    await fireEvent.press(screen.getByTestId('quest-step-check'))
    expect(drafts.size).toBe(0)
    expect(recordQuestAnswerAttempt).toHaveBeenCalledTimes(1)

    await fireEvent.changeText(screen.getByPlaceholderText(placeholder()), 'новый текст')
    drafts.clear()
    await screen.rerender(<QuestStepCard {...props} step={makeStep('p6')} />)
    await screen.rerender(<QuestStepCard {...props} step={makeStep('p5')} />)
    expect(screen.getByPlaceholderText(placeholder()).props.value).toBe('')
  })
})
