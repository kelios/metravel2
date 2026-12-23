import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'

import type { UserRank } from '@/api/achievements'
import { i18n } from '@/i18n'
import RankProgressCard from '@/components/profile/RankProgressCard'

const makeRank = (overrides: Partial<UserRank> = {}): UserRank => ({
  level: 2,
  title: 'Путешественник',
  totalPoints: 150,
  badgesCount: 3,
  currentLevelMinPoints: 100,
  nextLevelMinPoints: 300,
  nextLevelTitle: 'Исследователь',
  isMaxLevel: false,
  progressRatio: 0.25,
  remainingPoints: 150,
  ...overrides,
})

describe('RankProgressCard', () => {
  it('keeps the overview rank card visible while rank is loading', async () => {
    const onPress = jest.fn()
    const { getByTestId, getByText } = await render(
      <RankProgressCard rank={undefined} onPress={onPress} />,
    )

    await fireEvent.press(getByTestId('rank-progress-card'))

    expect(getByTestId('rank-progress-card-loading')).toBeTruthy()
    expect(getByText('Загружаем уровень, очки опыта и значки.')).toBeTruthy()
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('renders loaded rank details', async () => {
    const { getByTestId, getByText, queryByTestId } = await render(
      <RankProgressCard rank={makeRank()} />,
    )

    expect(getByTestId('rank-progress-card')).toBeTruthy()
    expect(queryByTestId('rank-progress-card-loading')).toBeNull()
    expect(getByText('Путешественник')).toBeTruthy()
  })
  it('localizes next rank copy and the card accessibility label on a language change (#5302)', async () => {
    const previous = i18n.language
    const rank = makeRank({ level: 4, title: 'Проводник', nextLevelTitle: 'Эксперт' })
    const view = await render(<RankProgressCard rank={rank} />)
    try {
      for (const [locale, current, next] of [
        ['ru', 'Проводник', 'Эксперт'], ['be', 'Правадыр', 'Эксперт'],
        ['uk', 'Провідник', 'Експерт'], ['pl', 'Przewodnik', 'Ekspert'], ['en', 'Guide', 'Expert'],
      ]) {
        await act(async () => { await i18n.changeLanguage(locale) })
        expect(view.getByText(i18n.t('profile:components.profile.RankProgressCard.zarabatyvayte_ochki_opyta_za_marshruty_otzyv_a62fafa3', { value1: next }))).toBeTruthy()
        expect(view.getByTestId('rank-progress-card').props.accessibilityLabel).toBe(
          i18n.t('profile:components.profile.RankProgressCard.uroven_value1_value2_e857944f', { value1: 4, value2: current }),
        )
      }
    } finally { await act(async () => { await i18n.changeLanguage(previous) }) }
  })

})
