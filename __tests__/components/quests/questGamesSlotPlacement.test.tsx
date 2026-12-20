/**
 * #4278: блок игр квеста живёт только до старта (интро) и на засчитанном финале. Во время
 * прохождения — ни на одном шаге маршрута — блока нет: игрок идёт по городу, а не выбирает
 * игры. Регресс фиксирует оба звена: гейт `questSlotPlacement` в мастере и саму карточку шага,
 * которая ставит слот только на интро.
 */
import { cleanup, render } from '@testing-library/react-native'
import { Text } from 'react-native'

import { questSlotPlacement } from '@/components/games/slot/slotPlacement'
import { QuestStepCard, clearQuestCooldowns } from '@/components/quests/questWizardStepCard'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { getThemedColors } from '@/constants/designSystem'
import { buildAnswerChecker } from '@/utils/questAdapters'

jest.mock('@/utils/questAnswerTelemetry', () => ({ recordQuestAnswerAttempt: jest.fn() }))

const colors = getThemedColors(false) as any
const styles = createQuestWizardStyles(colors, true, 390)
const SLOT = <Text testID="quest-games-slot">games</Text>

const renderStep = (id: string, index: number) => render(
  <QuestStepCard
    {...({
      colors, styles,
      step: { id, title: 'Шаг', location: 'Минск', story: 'История', task: 'Задание', hint: '', lat: 53.9, lng: 27.56,
        answer: buildAnswerChecker('exact', 'камень') },
      index, attempts: 0, hintVisible: false, continueLabel: 'Дальше',
      onContinue: jest.fn(), onSubmit: jest.fn(), onWrongAttempt: jest.fn(), onToggleHint: jest.fn(), onSkip: jest.fn(),
      onSkipFarStep: jest.fn(), onSkipStuckStep: jest.fn(), onAnswerAttempt: jest.fn(), onRevealAnswer: jest.fn(),
      questNumericId: 4278 + index, showMap: false, onToggleMap: jest.fn(), showLocationControls: false,
      // Мастер передаёт слот только по гейту; карточка шага — второе звено защиты.
      introGamesSlot: SLOT,
    } as any)}
  />,
)

afterEach(async () => {
  await cleanup()
  clearQuestCooldowns()
})

it('the wizard asks for the games block only on the intro and on a counted finale', () => {
  expect(questSlotPlacement({ stepId: 'intro', finaleShown: false, questCompleted: false })).toBe('quest_page')
  for (const stepId of ['1-ratusha', '2-sobor', '9-final-point']) {
    expect(questSlotPlacement({ stepId, finaleShown: false, questCompleted: false })).toBeNull()
  }
  expect(questSlotPlacement({ stepId: null, finaleShown: true, questCompleted: false })).toBeNull()
})

it('a route step never draws the games block, even if a slot was passed', async () => {
  const screen = await renderStep('1-ratusha', 1)
  expect(screen.queryByTestId('quest-games-slot')).toBeNull()
})

it('the intro draws the games block after its story', async () => {
  const screen = await renderStep('intro', 0)
  expect(screen.getByTestId('quest-games-slot')).toBeTruthy()
})
