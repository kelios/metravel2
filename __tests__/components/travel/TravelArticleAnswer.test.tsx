import { fireEvent, render, screen } from '@testing-library/react-native'

import { TravelArticleAnswer } from '@/components/travel/details/TravelArticleAnswer'

describe('TravelArticleAnswer (native)', () => {
  it('renders four translated labels beside the supplied text', async () => {
    await render(<TravelArticleAnswer
      answer={{
        kind: 'walk',
        facts: [
          { field: 'time', text: '40 минут' },
          { field: 'distance', text: '7 км' },
          { field: 'start', text: 'У плотины' },
          { field: 'dog', text: 'На поводке' },
        ],
      }}
      onChoice={jest.fn()}
    />)
    for (const label of ['Пешком', 'Длина', 'Старт', 'С собакой']) {
      expect(screen.getByText(label)).toBeTruthy()
    }
    expect(screen.getByText('40 минут')).toBeTruthy()
    expect(screen.getByText('На поводке')).toBeTruthy()
  })

  it('renders three accessible choices and passes the chosen anchor id', async () => {
    const onChoice = jest.fn()
    await render(<TravelArticleAnswer
      answer={{
        kind: 'collection',
        choices: [
          { id: 'travel-answer-bay', text: 'Бухта' },
          { id: 'travel-answer-river', text: 'Река' },
          { id: 'travel-answer-hill', text: 'Холм' },
        ],
        note: 'Расстояния по дороге.',
      }}
      onChoice={onChoice}
    />)

    expect(screen.getByText('Три варианта')).toBeTruthy()
    expect(screen.getAllByRole('button')).toHaveLength(3)
    expect(screen.getByText('Расстояния по дороге.')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Река' }))
    expect(onChoice).toHaveBeenCalledWith('travel-answer-river')
  })
})
