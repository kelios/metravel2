import type React from 'react'
import { questPrivateSnapshot } from '../../fixtures/questPublicProjection'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let renderToString: typeof import('react-dom/server').renderToString
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let SelectedLinks: React.ComponentType<any>
let graph: Record<string, unknown>
let width = 1440
const sentEvents: unknown[][] = []
const queuedEvents: unknown[][] = []
// The quest card uses the same hook, so impressions are kept per key.
const impressions = new Map<string, { node?: unknown; fire: () => void }>()

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({ useRouter: () => ({ push: () => {} }),
    Link: ({ href, asChild, children, onPress, ...props }: { href: string; asChild?: boolean; children: React.ReactNode; onPress?: () => void }) => {
      const React = require('react')
      const onClick = onPress ? (event: Event) => { event.preventDefault(); onPress() } : undefined
      return asChild ? React.cloneElement(React.Children.only(children), { ...props, href })
        : React.createElement('a', { ...props, href, onClick }, children)
    } }))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => require('@/constants/designSystem').getThemedColors(false) }))
  jest.doMock('@/hooks/useResponsive', () => ({ useBreakpoints: () => ({ isMobile: width < 768, isPhone: width < 480, isSmallPhone: width < 375 }) }))
  jest.doMock('@/hooks/useTrackedImpression', () => ({
    useTrackedImpression: (key: string, fire: () => void) => {
      const entry = impressions.get(key) ?? { fire }
      entry.fire = fire
      impressions.set(key, entry)
      return { ref: (node: unknown) => { if (node) entry.node = node }, onLayout: () => {} }
    },
  }))
  jest.doMock('@/utils/analytics', () => ({
    queueAnalyticsEvent: (...args: unknown[]) => { queuedEvents.push(args) },
    sendAnalyticsEvent: (...args: unknown[]) => { sentEvents.push(args) },
  }))
  jest.doMock('@/components/ui/richMediaViewport', () => ({ useRichMediaVisibility: () => ({ visible: true }) }))
  jest.doMock('@/components/travel/details/sections/QuestForCitySection', () => {
    throw new Error('Selected graph must not load the legacy catalogue section')
  })
  jest.doMock('@/components/ui/ImageCardMedia', () => ({ source, loading, alt }: { source: { uri: string }; loading: string; alt: string }) =>
    require('react').createElement('img', { src: source?.uri, loading, alt }))
  ;({ createElement, act } = require('react'))
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ hydrateRoot } = require('react-dom/client'))
  SelectedLinks = require('@/components/travel/details/sections/TravelSelectedLinks.web').default
  const source = questPrivateSnapshot()
  const { buildTravelLinkGraphs } = require('@/utils/travelLinkGraph')
  graph = buildTravelLinkGraphs([
    { id: 42, name: 'Article', slug: 'article', cityName: 'Город', countryName: 'Беларусь' },
    { id: 7, name: 'Related article', slug: 'related', countryName: 'Беларусь' },
  ], source.catalog, source.bundles.ru)['42']
})

it.each([390, 768, 1440])('hydrates the selected real card and related nav at %spx without a new catalogue query or DOM swap', async (viewport) => {
  width = 1440
  const tree = createElement(SelectedLinks, { travel: { id: 42 }, styles: {}, graph })
  const container = document.createElement('div')
  container.innerHTML = renderToString(tree)
  document.body.appendChild(container)
  const card = container.querySelector('[data-testid="quest-for-city-section"]')
  const nav = container.querySelector('nav[data-travel-related-links]')
  expect([...container.querySelectorAll('a')].map((node) => node.getAttribute('href'))).toEqual([
    '/quests/7/fixture-city-walk', '/travels/related',
  ])
  expect(container.querySelectorAll('img[loading="lazy"]')).toHaveLength(1)
  expect(container.querySelectorAll('h1')).toHaveLength(0)
  const errors: unknown[] = []
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    width = viewport
    await act(async () => { root = hydrateRoot(container, tree, { onRecoverableError: (error) => errors.push(error) }) })
    expect(errors).toEqual([])
    expect(container.querySelector('[data-testid="quest-for-city-section"]')).toBe(card)
    expect(container.querySelector('nav')).toBe(nav)
    expect(container.querySelectorAll('a')).toHaveLength(2)
  } finally {
    await act(async () => root?.unmount())
    container.remove()
  }
})

// #3505: the related list reports its impression once per article and each click with position.
it('measures the related list impression and a link click with its position', async () => {
  const { createRoot } = require('react-dom/client')
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  sentEvents.length = 0
  queuedEvents.length = 0
  try {
    await act(async () => { root.render(createElement(SelectedLinks, { travel: { id: 42 }, styles: {}, graph })) })
    const nav = container.querySelector('nav[data-travel-related-links]')
    const related = impressions.get('related_links:42')
    expect(related?.node).toBe(nav)
    related?.fire()
    expect(queuedEvents).toContainEqual(['related_links_impression', { travel_id: '42', items: 1 }])
    const link = nav?.querySelector('a[href="/travels/related"]') as HTMLAnchorElement
    await act(async () => { link.click() })
    expect(sentEvents).toEqual([['related_links_click', { travel_id: '42', position: 1, target_path: '/travels/related' }]])
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
