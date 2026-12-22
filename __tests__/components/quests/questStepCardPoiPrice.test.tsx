/**
 * Подпись строки цены в сведениях о месте (#5290).
 *
 * У привала в кафе поле цены заполнено («вход свободный, оплата по меню»), и
 * подпись «Билеты» рядом с кафе сбивала с толку. «Билеты» остаётся музею.
 */
import { render } from '@testing-library/react-native'

import { QuestStepCard } from '@/components/quests/questWizardStepCard'
import { createQuestWizardStyles } from '@/components/quests/questWizardStyles'
import { getThemedColors } from '@/constants/designSystem'
import { buildAnswerChecker } from '@/utils/questAdapters'

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ isAuthenticated: true, authReady: true, requireAuth: jest.fn() }),
}))

const colors = getThemedColors(false) as any

const renderCard = async (poiInfo: Record<string, unknown>) =>
  await render(
    <QuestStepCard
      {...({
        colors,
        styles: createQuestWizardStyles(colors, true, 390),
        step: {
          id: '3-snack',
          title: 'Перекус по желанию: «Пышечная»',
          location: 'Трудовая улица, 5',
          story: 'История',
          task: 'Что на вывеске?',
          answer: buildAnswerChecker('any_text', ''),
          lat: 52.43,
          lng: 31.0,
          poiInfo,
        },
        index: 3,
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

describe('quest step card price label (#5290)', () => {
  it('кафе: цена подписана нейтрально, не «Билеты»', async () => {
    const view = await renderCard({ isMuseum: false, ticketPrice: 'вход свободный, оплата по меню' })

    expect(view.getByText('вход свободный, оплата по меню')).toBeTruthy()
    expect(view.getByText('Цена')).toBeTruthy()
    expect(view.queryByText('Билеты')).toBeNull()
  })

  it('музей: подпись «Билеты» сохранилась', async () => {
    const view = await renderCard({ isMuseum: true, ticketPrice: '10 руб.' })

    expect(view.getByText('Билеты')).toBeTruthy()
    expect(view.queryByText('Цена')).toBeNull()
  })

  it('тип места не известен: подпись нейтральная', async () => {
    const view = await renderCard({ ticketPrice: 'бесплатно' })

    expect(view.getByText('Цена')).toBeTruthy()
    expect(view.queryByText('Билеты')).toBeNull()
  })
})
