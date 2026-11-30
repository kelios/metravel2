import { render } from '@testing-library/react-native'

import TravelPeerBadgesSection from '@/components/travel/details/TravelPeerBadgesSection'
import { useTravelPeerBadges } from '@/hooks/useAchievementsApi'
import { useAuthStore } from '@/stores/authStore'
import type { PeerBadgeReceived } from '@/api/achievements'
import type { Travel } from '@/types/types'

jest.mock('@/stores/authStore', () => ({
  useAuthStore: jest.requireActual('zustand').create(() => ({
    authReady: true, isAuthenticated: false, userId: null,
  })),
}))
jest.mock('@/context/AuthContext', () => ({
  useAuth: () => require('@/stores/authStore').useAuthStore(),
}))
jest.mock('@/hooks/useAchievementsApi', () => ({ useTravelPeerBadges: jest.fn() }))
jest.mock('@/components/travel/details/TravelDetailsStyles', () => ({
  useTravelDetailsStyles: () => ({ sectionContainer: {}, contentStable: {} }),
}))
jest.mock('@/components/achievements/PeerBadgeReceivedRow', () => {
  const { Text } = require('react-native')
  return function Row(props: { items: unknown[] }) {
    return props.items.length > 0 ? <Text testID="test-peer-received">{props.items.length}</Text> : null
  }
})
jest.mock('@/components/achievements/PeerBadgeGiveButton', () => {
  const { Text } = require('react-native')
  return function Give() {
    return <Text testID="test-peer-give">give</Text>
  }
})

const mockPeer = jest.mocked(useTravelPeerBadges)
const travel = { id: 42, userIds: '7' } as Travel
const award = { badge: { slug: 'inspiring', name: 'Inspiring' }, count: 2 } as PeerBadgeReceived
const withAwards = (items: PeerBadgeReceived[]) =>
  mockPeer.mockReturnValue({ data: items } as ReturnType<typeof useTravelPeerBadges>)
const signIn = (id: string) => useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: id })

describe('TravelPeerBadgesSection', () => {
  beforeEach(() => {
    useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null })
    withAwards([])
  })

  it('renders no empty region for a guest when the travel has no awards', async () => {
    const screen = await render(<TravelPeerBadgesSection travel={travel} />)
    expect(screen.queryByTestId('travel-details-peer-badges')).toBeNull()
  })

  it('shows received awards to a guest without the give button', async () => {
    withAwards([award])
    const screen = await render(<TravelPeerBadgesSection travel={travel} />)
    expect(screen.getByTestId('travel-details-peer-badges')).toBeTruthy()
    expect(screen.getByTestId('test-peer-received')).toBeTruthy()
    expect(screen.queryByTestId('test-peer-give')).toBeNull()
  })

  it('keeps the give button for a signed-in reader who is not the author', async () => {
    signIn('8')
    const screen = await render(<TravelPeerBadgesSection travel={travel} />)
    expect(screen.getByTestId('travel-details-peer-badges')).toBeTruthy()
    expect(screen.getByTestId('test-peer-give')).toBeTruthy()
  })

  it('hides the empty section from the author of the travel', async () => {
    signIn('7')
    const screen = await render(<TravelPeerBadgesSection travel={travel} />)
    expect(screen.queryByTestId('travel-details-peer-badges')).toBeNull()
  })
})
