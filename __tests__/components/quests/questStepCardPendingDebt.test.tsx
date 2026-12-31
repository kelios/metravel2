/**
 * #1633: ссылка «Пропустить» переносит игрока вперёд, но точку с гейта финала
 * НЕ снимает — в отличие от «Пропустить точку» (#1432) и приглашения уйти со
 * сломанного шага (#1430). До этой правки игрок доходил до последней точки
 * маршрута и упирался в тупик: финала нет, объяснения нет, выхода нет.
 * Разбор прохождений 24–28.08.2026: 4 из 6 закончились ровно так, 0 засчитано.
 */
import { StyleSheet } from 'react-native'

import { fireEvent, render } from '@testing-library/react-native'

import { QuestStepCard } from '@/components/quests/questWizardStepCard'
import { BUTTON_MIN_TARGET } from '@/components/ui/buttonGroupLayout'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { getThemedColors } from '@/constants/designSystem'
import { buildAnswerChecker } from '@/utils/questAdapters'

const colors = getThemedColors(false) as any
const styles = createQuestWizardStyles(colors, true, 390)

const renderCard = async (overrides: Record<string, unknown> = {}) => {
  const props = {
    colors,
    styles,
    step: {
      id: '7-simeonovskiy-sobor',
      title: 'Свято-Симеоновский собор',
      location: 'Брест',
      story: 'История',
      task: 'Сколько куполов?',
      answer: buildAnswerChecker('range', '{"min":4,"max":6}'),
      lat: 52.09,
      lng: 23.69,
    },
    index: 7,
    attempts: 0,
    hintVisible: false,
    continueLabel: 'К финалу',
    onContinue: jest.fn(),
    onSubmit: jest.fn(),
    onWrongAttempt: jest.fn(),
    onToggleHint: jest.fn(),
    onSkip: jest.fn(),
    onSkipFarStep: jest.fn(),
    onSkipStuckStep: jest.fn(),
    onFinishHere: jest.fn(),
    onGoToStep: jest.fn(),
    showMap: false,
    onToggleMap: jest.fn(),
    showLocationControls: false,
    pendingBehind: [{ id: '5-nikolaevskaya-cerkov', title: 'Свято-Николаевская церковь', index: 1 }],
    ...overrides,
  } as any

  return { ...await render(<QuestStepCard {...props} />), props }
}

describe('QuestStepCard — долг маршрута перед финалом', () => {
  it('называет отложенную точку и даёт вернуться к ней', async () => {
    const screen = await renderCard()

    expect(screen.getByTestId('quest-step-pending-notice')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('quest-step-pending-go-5-nikolaevskaya-cerkov'))

    expect(screen.props.onGoToStep).toHaveBeenCalledWith(1)
  })

  it('даёт выход на финал, не завися от блока далёкой точки', async () => {
    // «Завершить квест здесь» до #1633 рисовалась только внутри блока о
    // расстоянии (`showFarStepBlock`), поэтому игрок в тупике её не видел.
    const screen = await renderCard({ isFarStep: false, approachLeg: null, canFinishHere: false })

    await fireEvent.press(screen.getByTestId('quest-step-pending-finish'))

    expect(screen.props.onFinishHere).toHaveBeenCalledTimes(1)
  })

  it('держит возвраты строками списка и одну кнопку: долг бывает и на семь точек', async () => {
    // Ряд из семи кнопок с длинными названиями разваливался в столбик на 320–390,
    // а без переноса уезжал за карточку.
    const pendingBehind = Array.from({ length: 7 }, (_, i) => ({
      id: `p-${i + 1}`,
      title: `${i + 1}. Печать очень длинного названия точки маршрута`,
      index: i,
    }))
    const screen = await renderCard({ pendingBehind })

    pendingBehind.forEach((pending) => {
      const row = screen.getByTestId(`quest-step-pending-go-${pending.id}`)
      expect(StyleSheet.flatten(row.props.style)).toMatchObject({ flexDirection: 'row', minHeight: BUTTON_MIN_TARGET })
    })
    expect(screen.getAllByTestId('quest-step-pending-finish')).toHaveLength(1)
  })

  it('без единого ответа не предлагает завершить: прохождение ещё не начато', async () => {
    const screen = await renderCard({ pendingOutcome: 'unavailable' })

    expect(screen.getByTestId('quest-step-pending-notice')).toBeTruthy()
    expect(screen.queryByTestId('quest-step-pending-finish')).toBeNull()
    expect(screen.queryByText(/завершите квест здесь/)).toBeNull()
  })

  it('молчит, когда долга нет', async () => {
    const screen = await renderCard({ pendingBehind: [] })

    expect(screen.queryByTestId('quest-step-pending-notice')).toBeNull()
  })

  it('молчит на уже отвеченной точке: там место занимает переход к финалу', async () => {
    const screen = await renderCard({ savedAnswer: '5' })

    expect(screen.queryByTestId('quest-step-pending-notice')).toBeNull()
  })
})
