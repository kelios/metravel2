import { fireEvent, render } from '@testing-library/react-native'
import type { MyAchievements } from '@/api/achievements'
import { MOCK_BADGES, MOCK_RANK } from '@/api/achievementsMock'
import AchievementsSection from '@/components/achievements/AchievementsSection'

import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore'

// The integrated award-sharing sheet now captures an actual committed account
// lifetime even when mounted closed. Use the same synthetic auth-store
// fixture as its own tests instead of a selector-only mock missing the store
// subscription and session-generation contract.
beforeEach(() => {
  resetAuthStoreForTests()
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '7', username: 'Новичок' })
})

let mockAchievements: MyAchievements | null = null

jest.mock('@/hooks/useAchievementsApi', () => ({
  useOwnPeerAchievements: () => ({ data: { peerReceived: [] } }),
  useMyAchievements: () => ({ data: mockAchievements, isFetching: false, isError: false }),
  useUserAchievements: () => ({ data: { peerReceived: [] } }),
}))

const badge = (slug: string) => {
  const found = MOCK_BADGES.find((item) => item.slug === slug)
  if (!found) throw new Error(`missing mock badge ${slug}`)
  return found
}

const city = badge('quest-city-series')
const regions = badge('quest-two-regions')

const mine = (earnedCity: boolean): MyAchievements => ({
  rank: MOCK_RANK,
  earned: earnedCity
    ? [{ id: 119, badge: city, earnedAt: '2026-11-01T00:00:00Z', period: null, discovery: null }]
    : [],
  locked: [
    ...(earnedCity ? [] : [{ badge: city, current: 1, threshold: 2 }]),
    { badge: regions, current: 0, threshold: 2 },
  ],
  recentlyEarned: [],
  activityTypes: [],
})

describe('geo badges in the profile achievements tab (#3241)', () => {
  it('shows an earned city-series badge and the locked two-regions condition', async () => {
    mockAchievements = mine(true)
    const view = await render(<AchievementsSection bare />)

    expect(view.getByText('Городская серия')).toBeTruthy()
    expect(view.getByText('Завершены два разных квеста в одном городе.')).toBeTruthy()
    expect(view.getByText('Два региона')).toBeTruthy()
    expect(view.getByText('Завершены квесты в двух разных регионах. Учитываются регионы Беларуси и Польши.')).toBeTruthy()
    expect(view.getByText('Квесты')).toBeTruthy()
    expect(view.getByText('Гео')).toBeTruthy()
    expect(view.queryByText('Пока нет значков. Публикуйте путешествия и проходите квесты — они появятся здесь.')).toBeNull()

    await fireEvent.press(view.getByLabelText(/Два региона/))
    expect(view.getByText('Как получить')).toBeTruthy()
  })

  it('shows both unlock conditions to a player who has not earned either badge', async () => {
    mockAchievements = mine(false)
    const view = await render(<AchievementsSection bare />)

    expect(view.getByText('Городская серия')).toBeTruthy()
    expect(view.getByText('Завершены два разных квеста в одном городе.')).toBeTruthy()
    expect(view.getByText('Два региона')).toBeTruthy()
    expect(view.getByText('0/2')).toBeTruthy()
    expect(view.getByText('1/2')).toBeTruthy()
  })
})

it('#4831 bare gallery filters earned/locked and visible badge names without changing progress', async () => {
  mockAchievements = mine(true)
  const before = JSON.stringify(mockAchievements)
  const view = await render(<AchievementsSection bare />)
  await fireEvent.press(view.getByTestId('badge-gallery-filter-earned'))
  expect(view.getByText('Городская серия')).toBeTruthy()
  expect(view.queryByText('Два региона')).toBeNull()
  await fireEvent.press(view.getByTestId('badge-gallery-filter-locked'))
  expect(view.getByText('Два региона')).toBeTruthy()
  expect(view.queryByText('Городская серия')).toBeNull()
  await fireEvent.press(view.getByTestId('badge-gallery-filter-all'))
  await fireEvent.changeText(view.getByTestId('badge-gallery-query'), 'региона')
  expect(view.getByText('Два региона')).toBeTruthy()
  expect(view.queryByText('Городская серия')).toBeNull()
  expect(JSON.stringify(mockAchievements)).toBe(before)
})
