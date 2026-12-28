import React from 'react'
import { render, screen, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Home from '@/components/home/Home'
import { fetchMyTravels } from '@/api/travelUserQueries'
import { fakeToday } from '../../advent/fakeToday'

jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: false, userId: null }) }))
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useIsFocused: () => true,
  usePathname: () => '/',
  Link: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('@/api/travelUserQueries', () => ({
  ...jest.requireActual('@/api/travelUserQueries'),
  fetchMyTravels: jest.fn(),
}))
jest.mock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn(), queueAnalyticsEvent: jest.fn() }))
jest.mock('@/hooks/useProgressiveLoading', () => ({
  useProgressiveLoad: () => ({ shouldLoad: true, setElementRef: jest.fn() }),
}))
jest.mock('@/components/home/HomeHero', () => () => null)
jest.mock('@/components/home/HomeQuickActions', () => () => null)
jest.mock('@/components/common/EmailSubscriptionForm', () => () => null)
jest.mock('@/components/home/homeDeferredSections', () => {
  const { Text: MockText } = require('react-native')
  const marker = (name: string) => () => <MockText>{`section:${name}`}</MockText>
  return {
    EmailSubscriptionForm: () => null,
    HomeBottomCtaSection: () => null,
    HomeAppPromoSection: () => null,
    HomeFAQSection: () => null,
    HomeInspirationSections: () => null,
    HomeNewRoutesSection: () => null,
    HomePopularRoutesSection: () => null,
    HomeQuestsPromoSection: marker('quests'),
    HomeAdventPromoSection: marker('advent'),
    HomeWeekendRoutesSection: marker('weekends'),
  }
})

// Маркеры секций в порядке дерева.
const sectionOrder = () => screen.queryAllByText(/^section:/).map((node) => String(node.props.children))

// #3563: в анонс и кампанию баннер адвента стоит перед квестами — на прежнем месте
// за блоком квестов его почти никто не долистывал. Вне окна баннера нет вовсе.
describe('Home: advent banner placement (#3563)', () => {
  let client: QueryClient
  beforeEach(() => {
    ;(fetchMyTravels as jest.Mock).mockResolvedValue({ data: [], total: 0 })
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  })
  afterEach(() => {
    client.clear()
    jest.useRealTimers()
  })
  const tree = () => <QueryClientProvider client={client}><Home /></QueryClientProvider>

  it.each([
    ['announce', new Date(2026, 10, 26, 12)],
    ['campaign', new Date(2026, 11, 5, 12)],
  ])('puts the advent banner before the quests during the %s', async (_label, date) => {
    fakeToday(date)
    await render(tree())
    await waitFor(() => expect(sectionOrder()).toContain('section:advent'))
    expect(sectionOrder().slice(0, 3)).toEqual(['section:advent', 'section:quests', 'section:weekends'])
  })

  it('keeps the quests right after the hero outside the window', async () => {
    fakeToday(new Date(2027, 1, 1, 12))
    await render(tree())
    await waitFor(() => expect(sectionOrder()).toContain('section:quests'))
    expect(sectionOrder().slice(0, 2)).toEqual(['section:quests', 'section:weekends'])
  })
})
