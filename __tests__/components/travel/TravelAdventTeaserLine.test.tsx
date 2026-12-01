import { fireEvent, render, screen } from '@testing-library/react-native'

import TravelAdventTeaserLine, { resolveTravelAdventTeaser } from '@/components/travel/details/sections/TravelAdventTeaserLine'
import { i18n } from '@/i18n'
import { sendAnalyticsEvent } from '@/utils/analytics'
import { fakeToday } from '../../advent/fakeToday'

jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn(), queueAnalyticsEvent: jest.fn() }))
jest.mock('expo-router', () => {
  const mockReact = require('react')
  return {
    router: { push: jest.fn() },
    Link: ({ href, asChild, children, ...props }: any) => (asChild
      ? mockReact.cloneElement(mockReact.Children.only(children), { ...props, href })
      : mockReact.createElement('a', { ...props, href }, children)),
  }
})

describe('resolveTravelAdventTeaser (#3563)', () => {
  it.each([
    [new Date(2026, 10, 23, 12), null],
    [new Date(2026, 10, 24, 0, 5), { kind: 'announce', day: null }],
    [new Date(2026, 11, 1, 0, 5), { kind: 'door', day: 1 }],
    [new Date(2026, 11, 24, 23, 55), { kind: 'door', day: 24 }],
    [new Date(2026, 11, 25, 12), { kind: 'campaign', day: null }],
    [new Date(2027, 0, 7, 23, 55), { kind: 'campaign', day: null }],
    [new Date(2027, 0, 8, 0, 5), null],
  ])('%s → %j', (date, expected) => {
    expect(resolveTravelAdventTeaser(date)).toEqual(expected)
  })
})

// Приложение гидратации не знает: строка рисуется сразу по местной дате, без даты сервера.
describe('TravelAdventTeaserLine в приложении (#3563)', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    await i18n.changeLanguage('ru')
  })
  afterEach(() => jest.useRealTimers())

  it('shows the door of the local day and links to /advent', async () => {
    fakeToday(new Date(2026, 11, 9, 10))
    await render(<TravelAdventTeaserLine />)
    const link = screen.getByTestId('travel-advent-teaser')
    expect(link.props.href).toBe('/advent')
    expect(link.props.accessibilityLabel).toBe('Сегодня открыта дверца 9 в адвент-календаре')
    await fireEvent.press(link)
    expect(sendAnalyticsEvent).toHaveBeenCalledWith('TravelClick_Advent', { day: 9, announce: false })
  })

  it('announces the calendar before the start', async () => {
    fakeToday(new Date(2026, 10, 28, 10))
    await render(<TravelAdventTeaserLine />)
    expect(screen.getByText('С 1 декабря — адвент-календарь путешественника')).toBeTruthy()
  })

  it('calls to the calendar after the main doors', async () => {
    fakeToday(new Date(2026, 11, 28, 10))
    await render(<TravelAdventTeaserLine />)
    expect(screen.getByText('Адвент-календарь путешественника: подарки ещё ждут')).toBeTruthy()
  })

  it('renders nothing outside the window', async () => {
    fakeToday(new Date(2027, 1, 1, 10))
    await render(<TravelAdventTeaserLine />)
    expect(screen.queryByTestId('travel-advent-teaser')).toBeNull()
  })
})
