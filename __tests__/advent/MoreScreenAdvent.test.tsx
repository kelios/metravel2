import { fireEvent, render } from '@testing-library/react-native'

import MoreScreen from '@/app/(tabs)/more'
import { i18n } from '@/i18n'
import { fakeToday } from './fakeToday'

jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, userId: null, authReady: true }) }))

describe('More page lists the advent link from the announce day through the campaign (#2866, #3481)', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru')
  })
  afterEach(() => jest.useRealTimers())

  it('hides /advent before the announce (23.11)', async () => {
    fakeToday(new Date(2026, 10, 23, 12))
    const screen = await render(<MoreScreen />)
    expect(screen.queryByText('Адвент-календарь')).toBeNull()
    expect(screen.getByText('Случайный маршрут')).toBeTruthy()
  })

  it('shows /advent during the announce (30.11) after mount', async () => {
    fakeToday(new Date(2026, 10, 30, 12))
    const screen = await render(<MoreScreen />)
    expect(await screen.findByText('Адвент-календарь')).toBeTruthy()
  })

  it('shows /advent on 01.12 after mount', async () => {
    fakeToday(new Date(2026, 11, 1, 12))
    const screen = await render(<MoreScreen />)
    expect(await screen.findByText('Адвент-календарь')).toBeTruthy()
  })
  it('filters only visible public links and clears back to the full prerendered menu', async () => {
    fakeToday(new Date(2026, 10, 23, 12))
    const screen = await render(<MoreScreen />)
    const input = screen.getByTestId('more-page-search')
    await fireEvent.changeText(input, 'конкурс')
    expect(screen.getByText('Новости и объявления')).toBeTruthy()
    expect(screen.queryByText('Случайный маршрут')).toBeNull()
    await fireEvent.changeText(input, 'Адвент')
    expect(screen.queryByText('Адвент-календарь')).toBeNull()
    expect(screen.getByTestId('more-search-no-results')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('more-page-search-clear'))
    expect(screen.getByText('Случайный маршрут')).toBeTruthy()
    expect(screen.queryByText('Адвент-календарь')).toBeNull()
  })

})
