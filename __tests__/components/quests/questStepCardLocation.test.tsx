/**
 * Адрес точки на карточке шага читается целиком (#5268).
 *
 * В парковых квестах `location` — словесный ориентир, а не почтовый адрес:
 * «Аллея от большого камня к реке, скамейка с табличкой там, где дорожка
 * обходит круглую площадку». Лимит в две строки на ширине 390 отрезал именно
 * ориентир, а раскрыть остаток было нечем: нажатие на адрес открывает карты.
 */
import { render } from '@testing-library/react-native'

import { QuestStepCard } from '@/components/quests/questWizardStepCard'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { getThemedColors } from '@/constants/designSystem'
import { buildAnswerChecker } from '@/utils/questAdapters'

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: true, authReady: true, requireAuth: jest.fn() }),
}))

const LONG_LOCATION =
  'Аллея Энергетиков, извилистая дорожка вдоль забора. От большого камня к ней ведёт прямая дорожка на запад'

const colors = getThemedColors(false) as any

const renderCard = async (width: number) =>
  await render(
    <QuestStepCard
      {...({
        colors,
        styles: createQuestWizardStyles(colors, width < 768, width),
        step: {
          id: '5-alleya',
          title: 'Пятая нота',
          location: LONG_LOCATION,
          story: 'История',
          task: 'Сколько фонарей?',
          answer: buildAnswerChecker('range', '{"min":2,"max":5}'),
          lat: 52.09,
          lng: 23.69,
        },
        index: 5,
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
        showMap: false,
        onToggleMap: jest.fn(),
        showLocationControls: false,
      } as any)}
    />,
  )

describe('quest step card location (#5268)', () => {
  it.each([320, 390, 1440])('shows the whole address without a line limit at %d', async (width) => {
    const view = await renderCard(width)
    const location = view.getByTestId('quest-step-location')

    expect(location).toHaveTextContent(LONG_LOCATION)
    // Лимит строк без способа раскрыть остаток — и есть дефект: обрезанный
    // хвост игроку недоступен.
    expect(location.props.numberOfLines).toBeUndefined()
    expect(location.props.ellipsizeMode).toBeUndefined()
  })

  it('keeps the address a 44pt button that opens the maps', async () => {
    const view = await renderCard(390)
    const button = view.getByLabelText(`Открыть в картах: ${LONG_LOCATION}`)

    expect(button.props.accessibilityRole).toBe('button')
    expect(button.props.style).toEqual(expect.objectContaining({ minHeight: 44 }))
  })
})
