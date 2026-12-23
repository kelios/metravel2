import type React from 'react'
import { questPrivateSnapshot } from '../../fixtures/questPublicProjection'

let createElement: typeof import('react').createElement
let act: typeof import('react').act
let renderToString: typeof import('react-dom/server').renderToString
let hydrateRoot: typeof import('react-dom/client').hydrateRoot
let SelectedLinks: React.ComponentType<any>
let GraphSection: React.ComponentType<any>
let GraphContext: React.Context<any>
let Suspense: typeof import('react').Suspense
let finishGraphImport: (module: { default: React.ComponentType<any> }) => void
let graphImport: Promise<{ default: React.ComponentType<any> }>
const selectedPresentationNames: string[] = []
let graph: Record<string, unknown>
let width = 1440
const sentEvents: unknown[][] = []
const queuedEvents: unknown[][] = []
// The quest card uses the same hook, so impressions are kept per key.
const impressions = new Map<string, { node?: unknown; fire: () => void }>()
const mockFetchArticleLabels = jest.fn()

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
  jest.doMock('@/api/questArticleLabels', () => ({ fetchQuestArticleCityLabels: (...args: unknown[]) => mockFetchArticleLabels(...args) }))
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
  graphImport = new Promise(resolve => { finishGraphImport = resolve })
  jest.doMock('@/utils/chunkReload', () => {
    const actual = jest.requireActual('@/utils/chunkReload')
    return {
      ...actual,
      lazyWithRetry: (factory: () => Promise<unknown>, options: { name?: string }) =>
        options?.name === 'TravelSelectedLinks'
          ? require('react').lazy(() => graphImport)
          : actual.lazyWithRetry(factory, options),
    }
  })
  ;({ createElement, act, Suspense } = require('react'))
  ;({ renderToString } = require('react-dom/server.node'))
  ;({ hydrateRoot } = require('react-dom/client'))
  const ActualSelectedLinks = require('@/components/travel/details/sections/TravelSelectedLinks.web').default
  SelectedLinks = function RecordPresentation(props: any) {
    selectedPresentationNames.push(props.travel.name)
    return createElement(ActualSelectedLinks, props)
  }
  GraphSection = require('@/components/travel/details/sections/TravelLinkGraphSection.web').default
  GraphContext = require('@/components/travel/details/travelLoaderData').TravelLoaderDataContext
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

it('enriches only exact selected cards in a non-RU document and exposes source fallback (#4628)', async () => {
  const { createRoot } = require('react-dom/client')
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query')
  const { waitFor } = require('@testing-library/dom')
  const { i18n } = require('@/i18n')
  const previousFlag = process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS
  process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS = 'true'
  await i18n.changeLanguage('pl')
  const client = new QueryClient()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const source = graph as Record<string, any>
  const selected = source.quests[0]
  const two = { ...source, quests: [selected, { ...selected, quest: { ...selected.quest, id: 99, quest_id: 'other-fixture', title: 'Русский оригинал' } }] }
  mockFetchArticleLabels.mockReset().mockResolvedValue([{ numericId: 17, questId: 'fixture-city-walk', cityId: '7', title: 'Polska trasa', cityName: 'Miasto', locale: 'pl' }])
  try {
    await act(async () => { root.render(createElement(QueryClientProvider, { client }, createElement(SelectedLinks, { travel: { id: 42 }, styles: {}, graph: two }))) })
    await waitFor(() => expect([...container.querySelectorAll('a')].map(node => node.getAttribute('href'))).toEqual([
      '/pl/quests/7/fixture-city-walk', '/quests/7/other-fixture', '/travels/related',
    ]))
    expect(container.textContent).toContain('Polska trasa')
    expect(container.textContent).toContain('Русский оригинал')
    expect(container.textContent).toContain('Rosyjski oryginał')
    expect(mockFetchArticleLabels).toHaveBeenCalledTimes(1)
    expect(mockFetchArticleLabels).toHaveBeenCalledWith(7, 'pl', expect.anything())
  } finally {
    await act(async () => root.unmount())
    client.clear()
    container.remove()
    await i18n.changeLanguage('ru')
    if (previousFlag === undefined) delete process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS
    else process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS = previousFlag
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

it('retains the available SSR graph through a parent update while its real selected-links module is unresolved', async () => {
  const travel = { id: 42, slug: 'article', name: 'Initial title' }
  const styles = {}
  const payload = { travel, linkGraph: {
    ...graph, schema_version: 2, state: 'available', locale: 'ru', view: 'travel', travel_id: 42,
    publication_id: 'p', corpus_revision: 'c', source_revision: 's', content_revision: 'r',
  } }
  const serverTree = createElement('section', { 'data-travel-link-graph': 'available', 'aria-busy': false },
    createElement(Suspense, { fallback: null }, createElement(SelectedLinks, { travel, styles, graph })))
  const page = (nextTravel = travel, nextStyles = styles, nextPayload: any = payload) =>
    createElement(GraphContext.Provider, { value: nextPayload }, createElement(GraphSection, { travel: nextTravel, styles: nextStyles }))
  const container = document.createElement('div')
  container.innerHTML = renderToString(serverTree)
  document.body.appendChild(container)
  const section = container.querySelector('[data-travel-link-graph]')
  const card = container.querySelector('[data-testid="quest-for-city-section"]')
  const nav = container.querySelector('nav[data-travel-related-links]')
  const anchors = [...container.querySelectorAll('a')]
  const hrefs = anchors.map(a => a.getAttribute('href'))
  const errors: unknown[] = []
  let root: ReturnType<typeof hydrateRoot> | undefined
  try {
    expect(hrefs).toEqual(['/quests/7/fixture-city-walk', '/travels/related'])
    await act(async () => { root = hydrateRoot(container, page(), { onRecoverableError: e => errors.push(e) }) })
    expect(container.querySelector('nav')).toBe(nav)
    // An urgent parent takes responsive ownership / refreshes the travel object
    // while SelectedTravelLinks is still genuinely unresolved.
    await act(async () => root!.render(page({ ...travel, name: 'Refreshed title' }, {})))
    expect(container.querySelector('[data-travel-link-graph]')).toBe(section)
    expect(container.querySelector('[data-testid="quest-for-city-section"]')).toBe(card)
    expect(container.querySelector('nav[data-travel-related-links]')).toBe(nav)
    expect([...container.querySelectorAll('a')]).toEqual(anchors)
    expect((card as HTMLElement).style.display).not.toBe('none')
    expect((nav as HTMLElement).style.display).not.toBe('none')
    // A second urgent update before the genuine resolved module commits must
    // not advance presentation to either intermediate or latest value.
    await act(async () => root!.render(page({ ...travel, name: 'Latest title' }, {})))
    selectedPresentationNames.length = 0
    await act(async () => { finishGraphImport({ default: SelectedLinks }); await graphImport })
    expect(selectedPresentationNames[0]).toBe('Initial title')
    expect(selectedPresentationNames.at(-1)).toBe('Latest title')
    expect(container.querySelector('nav[data-travel-related-links]')).toBe(nav)
    expect(container.querySelector('[data-testid="quest-for-city-section"]')).toBe(card)
    expect([...container.querySelectorAll('a')]).toEqual(anchors)
    expect(errors).toEqual([])
    // A current valid graph refresh is not delayed along with presentation:
    // keep the quest anchor and replace the old related link with the new public path.
    const refreshedPayload = { ...payload, linkGraph: { ...payload.linkGraph, content_revision: 'r2', related: [{ path: '/travels/replacement', name: 'New related article' }] } }
    await act(async () => root!.render(page(travel, styles, refreshedPayload)))
    expect([...container.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(['/quests/7/fixture-city-walk', '/travels/replacement'])
    // The old article's valid graph must not be shown during a different route.
    await act(async () => root!.render(page({ ...travel, id: 43, slug: 'other' }, styles, refreshedPayload)))
    expect(container.querySelector('[data-travel-link-graph]')).toBeNull()
    await act(async () => root!.render(page(travel, styles, refreshedPayload)))
    expect(container.querySelectorAll('a')).toHaveLength(2)
    // Previous public links must not survive an explicit unavailable/withdrawn graph.
    await act(async () => root!.render(page(travel, styles, { ...payload, linkGraph: { state: 'error', errorCode: 'not_found', retryAfterSeconds: 5, sourceCheckedAt: null, sourceAgeSeconds: null } })))
    expect(container.querySelectorAll('a')).toHaveLength(0)
    expect(container.querySelector('[data-travel-link-graph]')?.getAttribute('data-travel-link-graph')).toBe('error')
  } finally {
    await act(async () => { finishGraphImport({ default: SelectedLinks }); await graphImport; root?.unmount() })
    container.remove()
  }
})

it('#4799 preserves graph rank but excludes canonical editorial duplicates and keeps uncertain candidates', () => {
  const travel = { id: 42, rich_text: { description: { safe_html: `
    <p><a href="https://www.metravel.by/travels/related/?utm_source=article&amp;x=1#h">Editorial <strong>route</strong></a></p>
    <p><a href="https://external.example/travels/replacement">External same path</a></p>
    <details><summary>More</summary><a href="/travels/disclosed">Inside collapsed section</a></details>
    <p><a href="/travel/editor">Edit route</a><a href="/travels/empty"></a></p>
    <a href="/travels/hidden" style="display:none">Hidden link</a>
    <!-- <a href="/travels/comment">Comment</a> -->
  `, plain_text: '' } } }
  const names = ['related', 'replacement', 'disclosed', 'editor', 'empty', 'hidden', 'comment']
  const next = { ...graph, related: names.map(name => ({ path: `/travels/${name}`, name })) }
  const container = document.createElement('div')
  container.innerHTML = renderToString(createElement(SelectedLinks, { travel, styles: {}, graph: next }))
  expect([...container.querySelectorAll('nav[data-travel-related-links] a')].map(a => a.getAttribute('href')))
    .toEqual(names.slice(1).map(name => `/travels/${name}`))
  container.innerHTML = renderToString(createElement(SelectedLinks, { travel, styles: {}, graph }))
  expect(container.querySelector('nav[data-travel-related-links]')).toBeNull()
  expect(container.querySelector('[data-testid="quest-for-city-section"]')).not.toBeNull()
  // Do not infer editorial availability from the unsanitized legacy field.
  container.innerHTML = renderToString(createElement(SelectedLinks, { travel: { id: 42, description: travel.rich_text.description.safe_html }, styles: {}, graph }))
  expect(container.querySelector('nav[data-travel-related-links] a')?.getAttribute('href')).toBe('/travels/related')
})
