import { fireEvent, render, screen } from '@testing-library/react-native'

import { TravelArticleAnswer } from '@/components/travel/details/TravelArticleAnswer'
import { openExternalUrl } from '@/utils/externalLinks'
import { trackArticleAnswerImpression } from '@/utils/growthFunnelAnalytics'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { CITY_NAV_IDS } from '@/components/travel/details/travelArticleAnswerMarkup'

jest.mock('@/utils/externalLinks', () => ({ openExternalUrl: jest.fn(() => Promise.resolve(true)) }))
jest.mock('@/utils/growthFunnelAnalytics', () => ({ trackArticleAnswerImpression: jest.fn() }))
jest.mock('@/utils/analytics', () => ({ queueAnalyticsEvent: jest.fn() }))

describe('TravelArticleAnswer (native)', () => {
  it('renders four translated labels beside the supplied text', async () => {
    await render(<TravelArticleAnswer
      travelId={7}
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
      travelId={7}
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

  it('renders all city targets as native accessible buttons without web analytics', async () => {
    const onChoice = jest.fn()
    await render(<TravelArticleAnswer travelId={816} answer={{ kind: 'city-navigation', heading: 'Выбрать город',
      note: 'Проверено 17 декабря 2026.', choices: CITY_NAV_IDS.map(id => ({ id, text: id })) }} onChoice={onChoice} />)
    expect(screen.getAllByRole('button')).toHaveLength(7)
    expect(screen.getByText('Проверено 17 декабря 2026.')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'krakow-2026' }))
    expect(onChoice).toHaveBeenCalledWith('krakow-2026')
    expect(queueAnalyticsEvent).not.toHaveBeenCalled()
  })

  it('renders a facts row as its label and one text with the source link inline', async () => {
    await render(<TravelArticleAnswer
      travelId={7}
      answer={{
        kind: 'facts',
        rows: [
          { label: 'Вроцлав', value: [{ text: '20 ноября – 7 января' }] },
          {
            label: 'Связь',
            value: [{ text: 'По телефону ' }, { text: '+375 17 353 87 39', href: 'tel:+375173538739' }],
          },
        ],
      }}
      onChoice={jest.fn()}
    />)

    expect(screen.getByText('Коротко')).toBeTruthy()
    expect(screen.getByText('Вроцлав')).toBeTruthy()
    expect(screen.getByText('По телефону +375 17 353 87 39')).toBeTruthy()
    await fireEvent.press(screen.getByRole('link', { name: '+375 17 353 87 39' }))
    expect(openExternalUrl).toHaveBeenCalledWith('tel:+375173538739', { allowedProtocols: ['http:', 'https:', 'tel:'] })
  })

  it('sends no impression on native: the app has no visit landing page (#4223)', async () => {
    await render(<TravelArticleAnswer
      travelId={7}
      answer={{ kind: 'walk', facts: [{ field: 'time', text: '40 минут' }] }}
      onChoice={jest.fn()}
    />)
    await fireEvent(screen.getByTestId('travel-article-answer'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 120 } },
    })
    expect(trackArticleAnswerImpression).not.toHaveBeenCalled()
  })
})
