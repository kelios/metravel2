import type React from 'react'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let renderToString: typeof import('react-dom/server').renderToString
let Home: React.ComponentType
let clientPending = false
let chunk: Promise<void>
let setAuthReady: (ready: boolean) => void

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({ useIsFocused: () => true }))
  jest.doMock('@tanstack/react-query', () => ({ useQuery: () => ({}), useQueryClient: () => ({}) }))
  jest.doMock('@/context/AuthContext', () => {
    const { create } = require('zustand');
    const { useShallow } = require('zustand/react/shallow');
    const store = create(() => ({ isAuthenticated: false, userId: null, authReady: false }));
    setAuthReady = (authReady) => store.setState({ authReady });
    return { useAuth: (selector = (state: unknown) => state) => store(useShallow(selector)) };
  })
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => require('@/constants/designSystem').getThemedColors(false) }))
  jest.doMock('@/components/ui/SkeletonLoader', () => ({ SkeletonLoader: () => null }))
  jest.doMock('@/components/layout', () => ({ ResponsiveContainer: ({ children }: { children: React.ReactNode }) => createElement('div', null, children), ResponsiveStack: ({ children }: { children: React.ReactNode }) => createElement('div', null, children) }))
  jest.doMock('@/components/common/ContributionBanner', () => () => null)
  jest.doMock('@/components/home/HomeHero', () => () => null)
  jest.doMock('@/components/home/HomeQuickActions', () => () => null)
  jest.doMock('@/utils/analytics', () => ({ queueAnalyticsEvent: () => {} }))
  jest.doMock('@/utils/haptics', () => ({ hapticImpact: () => {} }))
  jest.doMock('@/api/travelUserQueries', () => ({}))
  jest.doMock('@/api/queryKeys', () => ({ queryKeys: { myTravelsCount: () => [] } }))
  jest.doMock('@/components/home/useHomeViewport', () => ({ useHomeViewport: () => ({ isSmallPhone: false, isPhone: false }) }))
  jest.doMock('@/components/quests/runtime/QuestDiscoveryContext', () => ({ useQuestDiscovery: () => ({ view: 'home' }) }))
  jest.doMock('@/constants/advent', () => ({ getAdventNow: () => new Date(), isAdventEntryVisible: () => false }))
  jest.doMock('@/hooks/useLocalCalendarDate', () => ({ useLocalCalendarDate: () => new Date() }))
  jest.doMock('@/utils/seo', () => ({ buildCanonicalUrl: () => 'https://metravel.by/' }))
  jest.doMock('@/components/home/homeDeferredSections', () => {
    const section = (name: string) => () => {
      if (clientPending) throw chunk
      return createElement('div', { 'data-testid': name }, 'Ready')
    }
    const empty = () => null
    return {
      HomeWeekendRoutesSection: section('weekends-ready'), HomeQuestsPromoSection: section('quests-ready'),
      EmailSubscriptionForm: empty, HomeAdventPromoSection: empty, HomeAppPromoSection: empty, HomeFAQSection: empty,
      HomeInspirationSections: empty, HomeNewRoutesSection: empty, HomePopularRoutesSection: empty, HomeBottomCtaSection: empty,
    }
  })
  ;({ createElement, act } = require('react'))
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ hydrateRoot } = require('react-dom/client'))
  Home = require('@/components/home/Home').default
})

it('keeps already-loaded weekend and forced SSR quest DOM during selective hydration before chunks resolve', async () => {
  clientPending = false
  setAuthReady(false)
  let resolve!: () => void
  chunk = new Promise<void>(r => { resolve = r })
  const container = document.createElement('div')
  container.innerHTML = renderToString(createElement(Home))
  document.body.appendChild(container)
  const weekend = container.querySelector('[data-testid="weekends-ready"]')
  const quest = container.querySelector('[data-testid="quests-ready"]')
  expect(weekend).not.toBeNull()
  expect(quest).not.toBeNull()
  clientPending = true
  let root!: ReturnType<typeof hydrateRoot>
  try {
    await act(async () => { root = hydrateRoot(container, createElement(Home)) })
    expect(container.querySelector('[data-testid="weekends-ready"]')).toBe(weekend)
    expect(container.querySelector('[data-testid="quests-ready"]')).toBe(quest)
    // Guest identity is unchanged, only the async auth readiness flag updates.
    await act(async () => { setAuthReady(true) })
    expect(container.querySelector('[data-testid="weekends-ready"]')).toBe(weekend)
    expect(container.querySelector('[data-testid="quests-ready"]')).toBe(quest)
    await act(async () => { clientPending = false; resolve(); await chunk })
    expect(container.querySelector('[data-testid="weekends-ready"]')).toBe(weekend)
    expect(container.querySelector('[data-testid="quests-ready"]')).toBe(quest)
  } finally {
    if (root) await act(async () => root.unmount())
    container.remove()
    clientPending = false
  }
})
