import { fireEvent, render, waitFor } from '@testing-library/react-native'
import { QueryClientProvider } from '@tanstack/react-query'

import AdventProgressCard from '@/components/profile/AdventProgressCard'
import { ApiError } from '@/api/clientErrors'
import { useAdventProgressStore } from '@/stores/adventProgressStore'
import { useAuthStore } from '@/stores/authStore'
import { i18n } from '@/i18n'
import { queryKeys } from '@/api/queryKeys'
import { resolveAdventLocalDay, resolveAdventTimeZone } from '@/utils/advent/adventTimezone'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { createTestQueryClient } from '../helpers/testQueryClient'
import { fakeToday } from './fakeToday'

const mockPush = jest.fn()
let mockFocused = true
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useIsFocused: () => mockFocused }))
let mockAuth = { isAuthenticated: true, userId: '7', authReady: true }
jest.mock('@/context/AuthContext', () => ({ useAuth: () => mockAuth }))
const mockFetchAdventProgress = jest.fn()
const mockSyncAdventProgress = jest.fn()
jest.mock('@/api/advent', () => ({
  ...jest.requireActual('@/api/advent'),
  fetchAdventProgress: (...args: unknown[]) => mockFetchAdventProgress(...args),
  syncAdventProgress: (...args: unknown[]) => mockSyncAdventProgress(...args),
}))

const missing = () => Promise.reject(new ApiError(404, 'Not found'))

const renderCard = (client = createTestQueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <AdventProgressCard />
    </QueryClientProvider>,
  )

describe('AdventProgressCard in the profile overview (#2866)', () => {
  beforeEach(async () => {
    useAdventProgressStore.setState({ byOwner: {} })
    useAuthStore.setState({ isAuthenticated: false, userId: null })
    mockAuth = { isAuthenticated: true, userId: '7', authReady: true }
    mockFocused = true
    mockFetchAdventProgress.mockImplementation(missing)
    mockSyncAdventProgress.mockImplementation(missing)
    await i18n.changeLanguage('ru')
  })
  afterEach(() => jest.useRealTimers())

  it('is hidden outside the campaign window', async () => {
    fakeToday(new Date(2026, 10, 30, 12))
    expect((await renderCard()).queryByTestId('profile-advent-card')).toBeNull()
  })

  it('shows progress and streak of the signed-in user only', async () => {
    fakeToday(new Date(2026, 11, 3, 12))
    useAdventProgressStore.setState({
      byOwner: {
        u7: { opened: { '1': '2026-12-01', '2': '2026-12-02', '3': '2026-12-03' }, tasksDone: {} },
        u8: { opened: { '1': '2026-12-01' }, tasksDone: {} },
      },
    })
    const screen = await renderCard()
    expect(screen.getByText('3 из 24 дверец · Серия: 3')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('profile-advent-card'))
    expect(mockPush).toHaveBeenCalledWith('/advent')
  })

  it('shows zero for another identity', async () => {
    fakeToday(new Date(2026, 11, 3, 12))
    useAdventProgressStore.setState({ byOwner: { u7: { opened: { '1': '2026-12-01' }, tasksDone: {} } } })
    mockAuth = { isAuthenticated: true, userId: '9', authReady: true }
    expect((await renderCard()).getByText('0 из 24 дверец · Серия: 0')).toBeTruthy()
  })

  // #3508: новый браузер — локально пусто, а на сервере открыто 5 дверец. Раньше
  // карточка ждала визита на /advent и показывала «0 из 24».
  it('reads account progress from the server on a fresh device', async () => {
    fakeToday(new Date(2026, 11, 5, 12))
    useAuthStore.setState({ isAuthenticated: true, userId: '7', authReady: true })
    mockFetchAdventProgress.mockResolvedValue({
      opened: { '1': '2026-12-01', '2': '2026-12-02', '3': '2026-12-03', '4': '2026-12-04', '5': '2026-12-05' },
      tasksDone: {},
      streak: 5,
    })
    const screen = await renderCard()
    await waitFor(() => expect(screen.getByText('5 из 24 дверец · Серия: 5')).toBeTruthy())
    expect(useAdventProgressStore.getState().byOwner.u7?.opened['5']).toBe('2026-12-05')
  })

  // Табы остаются смонтированными: профиль в фоне, пока на /advent открывают дверцы.
  // Кэш прогресса общий, и без фокуса карточка не должна слать второй POST того же снимка.
  it('does not sync while the profile tab is not focused', async () => {
    fakeToday(new Date(2026, 11, 5, 12))
    useAuthStore.setState({ isAuthenticated: true, userId: '7', authReady: true })
    useAdventProgressStore.setState({ byOwner: { u7: { opened: { '1': '2026-12-01', '5': '2026-12-05' }, tasksDone: {} } } })
    const client = createTestQueryClient()
    client.setQueryData(queryKeys.adventProgress('7', resolveAdventTimeZone(), getCatalogMatchScopeKey(), resolveAdventLocalDay()), { opened: { '1': '2026-12-01' }, tasksDone: {}, streak: 1 })
    mockFocused = false
    const screen = await renderCard(client)
    expect(screen.getByTestId('profile-advent-card')).toBeTruthy()
    expect(mockFetchAdventProgress).not.toHaveBeenCalled()
    expect(mockSyncAdventProgress).not.toHaveBeenCalled()
  })
})
