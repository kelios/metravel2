/**
 * @jest-environment jsdom
 */

import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { HelmetProvider } from 'expo-router/vendor/react-helmet-async/lib'
import { activeHelmetHeads, readHelmetHead } from '../helpers/helmetHead'
import { beginPrint } from '@/utils/printHtml.web'
import * as QuestPrintable from '@/components/quests/QuestPrintable'
import { translate as i18nT } from '@/i18n'
import { ACTION_CONSENT_KEY, CONSENT_TYPES } from '@/utils/actionConsent'

const mockUseIsFocused = jest.fn(() => true)
const mockUseLocalSearchParams = jest.fn(() => ({ city: '4', questId: 'minsk-cmok' }))
const mockRouterPush = jest.fn()
const mockUseQuestServing = jest.fn((_options: unknown) => ({ projection: null, pending: false, offline: false, refetch: jest.fn() }))
const mockPublishVersions = jest.fn()
const mockTrackQuestView = jest.fn()
jest.mock('@/utils/questFunnelAnalytics', () => ({ trackQuestView: (...args: unknown[]) => mockTrackQuestView(...args) }))
jest.mock('@/hooks/useQuestServing', () => ({ useQuestServing: (options: unknown) => mockUseQuestServing(options) }))
jest.mock('@/hooks/useQuestVersionNavigation', () => ({ usePublishQuestVersionNavigation: (...args: unknown[]) => mockPublishVersions(...args) }))
jest.mock('@/components/quests/QuestVersionLinks', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/quests/QuestLocaleUnavailable', () => ({
  __esModule: true,
  default: (props: { temporary: boolean }) => {
    const { Text } = require('react-native')
    return <Text testID="quest-locale-unavailable">{props.temporary ? 'retryable-locale' : 'unavailable-locale'}</Text>
  },
}))
const mockUseAuth = jest.fn(() => ({ authReady: true, isAuthenticated: true }))
const mockUseQuestBundle = jest.fn(() => ({
  bundle: {
    id: 77,
    questId: 'minsk-cmok',
    title: 'Тайна Свислочского Цмока: Легенда оживает',
    storageKey: 'minsk-cmok',
    coverUrl: undefined as string | undefined,
    steps: [],
    finale: null,
    intro: null,
    city: { id: 4, name: 'Минск', countryCode: 'BY', lat: 53.9, lng: 27.56 },
  },
  loading: false,
  failure: null,
  refetch: jest.fn(),
}))
const mockUseQuestProgressSync = jest.fn(() => ({
  progress: null,
  progressLoading: false,
  saveProgress: jest.fn(),
  resetProgress: jest.fn(),
}))

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockUseLocalSearchParams(),
  Link: ({ children, ...props }: { children: React.ReactNode }) => {
    const { Text } = require('react-native')
    return <Text {...props} accessibilityRole="link">{children}</Text>
  },
  useIsFocused: () => mockUseIsFocused(),
  useRouter: () => ({ push: mockRouterPush }),
}))

jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => ({
    background: '#fff',
    surface: '#fff',
    border: '#ddd',
    primary: '#f60',
    text: '#222',
    textMuted: '#666',
    textOnPrimary: '#fff',
  }),
}))

jest.mock('@/hooks/useQuestsApi', () => ({
  useQuestBundle: (...args: any[]) => mockUseQuestBundle(...args),
  // #3227: проба существования квеста для адреса с префиксом без опубликованной версии.
  useQuestExistence: () => ({ pending: false, failure: null, refetch: jest.fn() }),
  useQuestProgressSync: (...args: any[]) => mockUseQuestProgressSync(...args),
  useQuestReviews: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}))

jest.mock('@/hooks/useQuestRatingMeta', () => ({
  useQuestRatingMeta: () => ({ ratingAvg: null, ratingCount: 0 }),
}))

// #2148: вход в отзыв живёт на странице (`useQuestReviewInvite`) — без сети и react-query.
jest.mock('@/hooks/useQuestReview', () => ({
  useQuestReview: () => ({ review: null, isLoading: false }),
}))

jest.mock('@/hooks/useQuestCompletionMeta', () => ({
  useQuestCompletionMeta: () => ({ isCompletedByMe: false, completionsCount: 0 }),
}))

jest.mock('@/hooks/useQuestPioneerMeta', () => ({
  useQuestPioneerMeta: () => null,
}))

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}))

const mockQuestWizard = jest.fn(() => null)

jest.mock('@/components/quests/QuestWizard', () => ({
  QuestWizard: (props: any) => mockQuestWizard(props),
}))

const mockUseGuestQuestFlow = jest.fn(() => ({
  guestInitial: null,
  guestReady: true,
  guestFreeSteps: 2,
  persistGuestProgress: jest.fn(),
  goToLogin: jest.fn(),
  goToRegister: jest.fn(),
}))

jest.mock('@/components/quests/useGuestQuestFlow', () => ({
  useGuestQuestFlow: (...args: any[]) => mockUseGuestQuestFlow(...args),
}))

jest.mock('@/components/quests/TravelsForQuestSection', () => ({
  __esModule: true,
  default: () => null,
}))

const IMAGE_SELECTORS = [
  'meta[property="og:image"]',
  'meta[property="og:image:secure_url"]',
  'meta[name="twitter:image"]',
]

const appendImageHead = (image: string) => {
  for (const [attribute, value] of [
    ['property', 'og:image'],
    ['property', 'og:image:secure_url'],
    ['name', 'twitter:image'],
  ]) {
    const node = document.createElement('meta')
    node.setAttribute(attribute, value)
    node.setAttribute('content', image)
    document.head.appendChild(node)
  }
}

const expectSingleImageHead = (image: string) => {
  for (const selector of IMAGE_SELECTORS) {
    const nodes = document.head.querySelectorAll(selector)
    expect(nodes).toHaveLength(1)
    expect(nodes[0].getAttribute('content')).toBe(image)
  }
}

const expectSingleQuestGraph = (image: string) => {
  const scripts = document.head.querySelectorAll('script#quest-structured-data[type="application/ld+json"]')
  expect(scripts).toHaveLength(1)
  expect(JSON.parse(scripts[0].textContent ?? '')['@graph']).toContainEqual(expect.objectContaining({
    '@type': ['TouristTrip', 'CreativeWork'],
    image: [image],
  }))
}

jest.mock('expo-router/head', () => require('../helpers/helmetHead').createHelmetHeadMock())

// Read the current real Head/Helmet result, rather than renderer internals.
const readHelmetStructuredData = async (_screen: Awaited<ReturnType<typeof render>>) => {
  const { html } = readHelmetHead()

  const template = document.createElement('template')
  template.innerHTML = html
  const scripts = template.content.querySelectorAll('script')
  expect(scripts).toHaveLength(1)
  expect(scripts[0].type).toBe('application/ld+json')
  return { html, jsonLd: JSON.parse(scripts[0].textContent ?? '') }
}

// Check the social tags LazyInstantSEO wrote to head (#2756: the head manager,
// not helmet copies) and Helmet's emitted JSON-LD before any timers.
const expectRenderedImage = async (screen: Awaited<ReturnType<typeof render>>, image: string) => {
  for (const key of ['og:image', 'og:image:secure_url', 'twitter:image']) {
    const nodes = document.head.querySelectorAll(`meta[property="${key}"], meta[name="${key}"]`)
    expect(nodes).toHaveLength(1)
    expect(nodes[0].getAttribute('content')).toBe(image)
  }
  const { jsonLd } = await readHelmetStructuredData(screen)
  expect(jsonLd['@graph']).toContainEqual(expect.objectContaining({
    '@type': ['TouristTrip', 'CreativeWork'],
    image: [image],
  }))
}

const originalCanUseDOM = HelmetProvider.canUseDOM
beforeAll(() => { HelmetProvider.canUseDOM = false })
afterAll(() => { HelmetProvider.canUseDOM = originalCanUseDOM })

describe('Quest screen title sync', () => {
  let QuestScreen: typeof import('@/app/(tabs)/quests/[city]/[questId]').default

  beforeAll(() => {
    const RN = require('react-native')
    RN.Platform.OS = 'web'
    RN.Platform.select = (obj: Record<string, unknown>) => obj.web || obj.default
    QuestScreen = require('@/app/(tabs)/quests/[city]/[questId]').default
  })

  beforeEach(() => {
    jest.useFakeTimers()
    window.localStorage.removeItem(ACTION_CONSENT_KEY)
    document.documentElement.removeAttribute('data-metravel-print-document')
    mockUseIsFocused.mockReturnValue(true)
    mockUseLocalSearchParams.mockReturnValue({ city: '4', questId: 'minsk-cmok' })
    mockRouterPush.mockClear()
    mockUseQuestServing.mockReset()
    mockUseQuestServing.mockReturnValue({ projection: null, pending: false, offline: false, refetch: jest.fn() })
    mockPublishVersions.mockClear()
    mockTrackQuestView.mockClear()
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: true })
    mockUseQuestBundle.mockClear()
    mockUseQuestBundle.mockReturnValue({
      bundle: {
        id: 77,
        questId: 'minsk-cmok',
        title: 'Тайна Свислочского Цмока: Легенда оживает',
        storageKey: 'minsk-cmok',
        coverUrl: undefined,
        steps: [],
        finale: null,
        intro: null,
        city: { id: 4, name: 'Минск', countryCode: 'BY', lat: 53.9, lng: 27.56 },
      },
      loading: false,
      failure: null,
      refetch: jest.fn(),
    })
    mockUseQuestProgressSync.mockClear()
    mockUseQuestProgressSync.mockReturnValue({
      progress: null,
      progressLoading: false,
      saveProgress: jest.fn(),
      resetProgress: jest.fn(),
    })
    mockQuestWizard.mockClear()
    mockUseGuestQuestFlow.mockClear()
    mockUseGuestQuestFlow.mockReturnValue({
      guestInitial: null,
      guestReady: true,
      guestFreeSteps: 2,
      persistGuestProgress: jest.fn(),
      goToLogin: jest.fn(),
      goToRegister: jest.fn(),
    })
    document.body.innerHTML = ''
    document.head.innerHTML = [
      '<meta name="description" content="old desc">',
      '<meta property="og:title" content="Energylandia - польский Диснейленд.">',
      '<meta property="og:description" content="old desc">',
      '<meta property="og:url" content="https://metravel.by/travels/energylandia-polskiy-disneylend">',
      '<meta property="og:type" content="article">',
      '<meta name="twitter:title" content="Energylandia - польский Диснейленд.">',
      '<meta name="twitter:description" content="old desc">',
      '<meta name="robots" content="noindex, nofollow">',
      '<link rel="canonical" href="https://metravel.by/travels/energylandia-polskiy-disneylend">',
    ].join('')
    document.title = 'Energylandia - польский Диснейленд.'
  })

  afterEach(async () => {
    await act(() => {
      jest.runOnlyPendingTimers()
    })
    jest.useRealTimers()
    jest.restoreAllMocks()
    window.localStorage.removeItem(ACTION_CONSENT_KEY)
  })

  const plRoute = { locale: 'pl', cityId: 4, questSlug: 'minsk-cmok', path: '/pl/quests/4/minsk-cmok' } as const
  const projection = {
    schema_version: 1, release_id: 'release-test', city_id: 4, quest_slug: 'minsk-cmok', locale: 'pl',
    state: 'available', canonical_path: plRoute.path, ru_source_path: '/quests/4/minsk-cmok',
    versions: [{ locale: 'ru', path: '/quests/4/minsk-cmok' }, { locale: 'pl', path: plRoute.path }],
  }

  it('the RU detail is a revalidation-only serving caller (#2364)', async () => {
    await render(<QuestScreen />)
    const ruCalls = mockUseQuestServing.mock.calls
      .map(([options]) => options as { locale: string; enabled: boolean; requireBootstrap?: boolean; cityId?: number })
      .filter((options) => options.cityId === 4)
    expect(ruCalls.length).toBeGreaterThan(0)
    expect(ruCalls.every((options) => options.locale === 'ru' && options.requireBootstrap === true)).toBe(true)
  })

  it('gates the exact prefixed bundle query while E is pending and preserves the static head', async () => {
    mockUseQuestServing.mockReturnValue({ projection: null, pending: true, offline: false, refetch: jest.fn() })
    await render(<QuestScreen route={plRoute} />)
    expect(mockUseQuestBundle).toHaveBeenLastCalledWith(undefined, 'pl')
    expect(activeHelmetHeads.size).toBe(0)
    expect(mockQuestWizard).not.toHaveBeenCalled()
    expect(mockTrackQuestView).not.toHaveBeenCalled()
    expect(document.title).toBe('Energylandia - польский Диснейленд.')
  })

  it('uses E for prefixed canonical, reciprocal alternates and JSON-LD language with unchanged quest identity', async () => {
    window.localStorage.setItem(ACTION_CONSENT_KEY, JSON.stringify({
      [CONSENT_TYPES.QUEST_START]: { version: '1', date: '2026-10-10T00:00:00Z' },
    }))
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'pl', city: { ...original.bundle.city, id: 4 } } } as any)
    mockUseQuestServing.mockReturnValue({ projection, pending: false, offline: false, refetch: jest.fn() } as any)
    const screen = await render(<QuestScreen route={plRoute} />)
    await act(async () => { jest.advanceTimersByTime(0); await Promise.resolve() })
    expect(mockUseQuestBundle).toHaveBeenLastCalledWith('minsk-cmok', 'pl')
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`https://metravel.by${plRoute.path}`)
    expect([...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((node) => [node.getAttribute('hreflang'), node.getAttribute('href')])).toEqual([
      ['ru', 'https://metravel.by/quests/4/minsk-cmok'], ['pl', `https://metravel.by${plRoute.path}`], ['x-default', 'https://metravel.by/quests/4/minsk-cmok'],
    ])
    const { jsonLd } = await readHelmetStructuredData(screen)
    expect(jsonLd['@graph']).toContainEqual(expect.objectContaining({ '@type': ['TouristTrip', 'CreativeWork'], inLanguage: 'pl' }))
    expect(mockQuestWizard).toHaveBeenCalledWith(expect.objectContaining({
      questId: 'minsk-cmok', cityId: '4', publicQuestUrl: `https://metravel.by${plRoute.path}`,
    }))
    await screen.rerender(<QuestScreen route={plRoute} />)
    expect(mockTrackQuestView).toHaveBeenCalledTimes(1)
    expect(mockTrackQuestView).toHaveBeenCalledWith({ questId: 'minsk-cmok', cityId: '4', source: 'quest_detail' })
  })

  const ruSharePath = '/quests/4/minsk-cmok'
  const plSharePath = '/pl/quests/4/minsk-cmok'
  const enSharePath = '/en/quests/4/minsk-cmok'
  const ruServingProjection = {
    ...projection, locale: 'ru', canonical_path: ruSharePath,
    versions: [...projection.versions, { locale: 'en', path: enSharePath }],
  }

  it.each([
    { contentLocale: 'pl', servingData: ruServingProjection, expected: plSharePath },
    { contentLocale: 'en', servingData: ruServingProjection, expected: enSharePath },
    { contentLocale: 'ru', servingData: ruServingProjection, expected: ruSharePath },
    { contentLocale: 'be', servingData: ruServingProjection, expected: ruSharePath },
    { contentLocale: undefined, servingData: ruServingProjection, expected: ruSharePath },
    { contentLocale: 'pl', servingData: null, expected: ruSharePath },
    { contentLocale: 'pl', servingData: { ...ruServingProjection, state: 'unavailable', versions: [] }, expected: ruSharePath },
    { contentLocale: 'pl', servingData: { ...ruServingProjection, release_id: null }, expected: ruSharePath },
    { contentLocale: 'pl', servingData: { ...ruServingProjection, quest_slug: 'different-quest' }, expected: ruSharePath },
    { contentLocale: 'pl', servingData: { ...ruServingProjection, city_id: 1 }, expected: ruSharePath },
    { contentLocale: 'pl', servingData: { ...ruServingProjection, versions: [{
      locale: 'pl', path: '/pl/quests/4/different-quest',
    }] }, expected: ruSharePath },
  ])('shares $expected for $contentLocale without changing the unprefixed document canonical', async ({ contentLocale, servingData, expected }) => {
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: false })
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale } } as any)
    mockUseQuestServing.mockReturnValue({ projection: servingData, pending: false, offline: false, refetch: jest.fn() } as any)
    await render(<QuestScreen />)
    await act(async () => { jest.advanceTimersByTime(500); await Promise.resolve() })
    expect(mockQuestWizard).toHaveBeenLastCalledWith(expect.objectContaining({
      publicQuestUrl: `https://metravel.by${expected}`,
    }))
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`https://metravel.by${ruSharePath}`)
  })

  // #3321: after hydration the screen keeps the published document's graph, so a
  // rendering crawler sees the same single quest node with route facts, not a rebuilt one.
  it('keeps the published quest graph verbatim as its only JSON-LD', async () => {
    const published = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': ['TouristTrip', 'CreativeWork'], name: 'Published title', url: `https://metravel.by${plRoute.path}`, inLanguage: 'pl',
          timeRequired: 'PT120M', potentialAction: { '@type': 'TravelAction', distance: '2303 m' }, isAccessibleForFree: true,
          tripOrigin: { '@type': 'Place', geo: { '@type': 'GeoCoordinates', latitude: 50.05, longitude: 19.93 } } },
        { '@type': 'BreadcrumbList', itemListElement: [] },
      ],
    } as const
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'pl', city: { ...original.bundle.city, id: 4 } } } as any)
    const screen = await render(<QuestScreen route={plRoute} publicProjection={projection as any} publicStructuredData={published as any} />)
    await act(async () => { jest.advanceTimersByTime(0); await Promise.resolve() })
    const { jsonLd } = await readHelmetStructuredData(screen)
    expect(jsonLd).toEqual(published)
    expect(jsonLd['@graph'].filter((node: { '@type': unknown }) => [node['@type']].flat().includes('TouristTrip'))).toHaveLength(1)
  })

  it('keeps the authenticated quest consent gate on an available prefixed version', async () => {
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'pl' } } as any)
    mockUseQuestServing.mockReturnValue({ projection, pending: false, offline: false, refetch: jest.fn() } as any)
    const screen = await render(<QuestScreen route={plRoute} />)
    await act(async () => { jest.advanceTimersByTime(500); await Promise.resolve() })
    expect(screen.getByTestId('quest-consent-checkbox')).toBeTruthy()
    expect(screen.getByTestId('quest-consent-start')).toBeDisabled()
    expect(mockQuestWizard).not.toHaveBeenCalled()
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`https://metravel.by${plRoute.path}`)
  })

  it('removes a revoked prefix head and cancels the delayed patches that could restore it', async () => {
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'pl' } } as any)
    mockUseQuestServing.mockReturnValue({ projection, pending: false, offline: false, refetch: jest.fn() } as any)
    const screen = await render(<QuestScreen route={plRoute} />)
    await act(async () => { jest.advanceTimersByTime(0) })
    mockUseQuestServing.mockReturnValue({ projection: { ...projection, state: 'unavailable', canonical_path: null, versions: [] }, pending: false, offline: false, refetch: jest.fn() } as any)
    await screen.rerender(<QuestScreen route={plRoute} />)
    await act(async () => { jest.advanceTimersByTime(500) })
    expect(screen.getByTestId('quest-locale-unavailable')).toBeTruthy()
    expect(document.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.querySelector('link[rel="alternate"][hreflang]')).toBeNull()
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow')
  })

  it('blocks a Russian gameplay fallback under an online PL URL', async () => {
    mockUseQuestServing.mockReturnValue({ projection, pending: false, offline: false, refetch: jest.fn() } as any)
    const screen = await render(<QuestScreen route={plRoute} />)
    await act(async () => { jest.advanceTimersByTime(500); await Promise.resolve() })
    expect(screen.getByTestId('quest-locale-unavailable')).toBeTruthy()
    expect(mockQuestWizard).not.toHaveBeenCalled()
    expect(mockTrackQuestView).not.toHaveBeenCalled()
    expect(document.querySelector('link[rel="canonical"]')).toBeNull()
  })

  it.each([{ questId: 'other-quest' }, { city: { id: 999 } }])('blocks a gameplay identity that drifted after E was served: %j', async (drift) => {
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'pl', ...drift } } as any)
    mockUseQuestServing.mockReturnValue({ projection, pending: false, offline: false, refetch: jest.fn() } as any)
    const screen = await render(<QuestScreen route={plRoute} />)
    await act(async () => { jest.advanceTimersByTime(500); await Promise.resolve() })
    expect(screen.getByTestId('quest-locale-unavailable')).toBeTruthy()
    expect(mockQuestWizard).not.toHaveBeenCalled()
    expect(mockTrackQuestView).not.toHaveBeenCalled()
    expect(document.querySelector('link[rel="canonical"]')).toBeNull()
    expect(mockPublishVersions).toHaveBeenCalledWith(null, true, 'pl')
  })

  it('keeps saved offline gameplay with its actual content language while clearing all SEO eligibility', async () => {
    window.localStorage.setItem(ACTION_CONSENT_KEY, JSON.stringify({
      [CONSENT_TYPES.QUEST_START]: { version: '1', date: '2026-10-10T00:00:00Z' },
    }))
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'ru' } } as any)
    mockUseQuestServing.mockReturnValue({ projection: null, pending: false, offline: true, refetch: jest.fn() })
    await render(<QuestScreen route={plRoute} />)
    await act(async () => { jest.advanceTimersByTime(500); await Promise.resolve() })
    expect(mockUseQuestBundle).toHaveBeenLastCalledWith('minsk-cmok', 'pl')
    expect(mockQuestWizard).toHaveBeenCalledWith(expect.objectContaining({
      publicQuestUrl: 'https://metravel.by/quests/4/minsk-cmok',
    }))
    expect(activeHelmetHeads.size).toBe(0)
    expect(document.querySelector('link[rel="canonical"]')).toBeNull()
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex, nofollow')
  })

  it('keeps print query separate from the prefix identity and gives its generator the translated canonical', async () => {
    const original = mockUseQuestBundle()
    mockUseLocalSearchParams.mockReturnValue({ city: '999', questId: 'unrelated-quest', print: '1' } as any)
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'pl', tags: [] } } as any)
    mockUseQuestServing.mockReturnValue({ projection, pending: false, offline: false, refetch: jest.fn() } as any)
    const generate = jest.spyOn(QuestPrintable, 'generatePrintableQuest').mockResolvedValue('unavailable')
    await render(<QuestScreen route={plRoute} />)
    await act(async () => { await Promise.resolve() })
    expect(mockUseQuestBundle).toHaveBeenLastCalledWith('minsk-cmok', 'pl')
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ questUrl: `https://metravel.by${plRoute.path}` }), expect.objectContaining({ inPlace: true }))
    expect(activeHelmetHeads.size).toBe(0)
  })

  it('an actual in-place print document survives already scheduled route patches after 3 seconds', async () => {
    await render(<QuestScreen />)
    await act(async () => { jest.advanceTimersByTime(0) })
    expect(document.title).toContain('Цмока')
    await beginPrint({ inPlace: true }).print('<!doctype html><html><head><title>Минск в кадре — Книга квеста</title></head><body><h1>Минск в кадре</h1></body></html>')
    expect(document.title).toBe('Минск в кадре — Книга квеста')
    for (const delay of [120, 280, 2600]) {
      await act(async () => { jest.advanceTimersByTime(delay) })
      expect(document.title).toBe('Минск в кадре — Книга квеста')
    }
    expect(document.querySelector('h1')?.textContent).toBe('Минск в кадре')
  })

  it('print bundle error recovers through the ordinary Retry consumer and writes exactly one print document', async () => {
    mockUseLocalSearchParams.mockReturnValue({ city: '4', questId: 'minsk-cmok', print: '1' } as any)
    const loaded = mockUseQuestBundle()
    const printTitle = `${loaded.bundle.title} — ${i18nT('quests:components.quests.QuestPrintable.bookTitle')}`
    const refetch = jest.fn()
    const generate = jest.spyOn(QuestPrintable, 'generatePrintableQuest').mockImplementation(async (props, options) =>
      beginPrint({ inPlace: options?.inPlace, signal: options?.signal }).print(
        `<!doctype html><html><head><title>${props.title} — ${i18nT('quests:components.quests.QuestPrintable.bookTitle')}</title></head><body><h1>${props.title}</h1></body></html>`,
      ),
    )
    mockUseQuestBundle.mockReturnValue({ ...loaded, bundle: null, failure: 'error', refetch } as any)
    const screen = await render(<QuestScreen />)
    expect(activeHelmetHeads.size).toBe(0)
    expect(generate).not.toHaveBeenCalled()
    await fireEvent.press(screen.getByText('Повторить'))
    expect(refetch).toHaveBeenCalledTimes(1)

    mockUseQuestBundle.mockReturnValue({ ...loaded, bundle: null, loading: true, refetch } as any)
    await screen.rerender(<QuestScreen />)
    expect(generate).not.toHaveBeenCalled()
    mockUseQuestBundle.mockReturnValue({ ...loaded, bundle: { ...loaded.bundle, tags: [] }, refetch } as any)
    await act(async () => { await screen.rerender(<QuestScreen />); await Promise.resolve() })
    expect(generate).toHaveBeenCalledTimes(1)
    expect(generate.mock.calls[0][1]?.inPlace).toBe(true)
    expect(activeHelmetHeads.size).toBe(0)
    await act(async () => { jest.advanceTimersByTime(3000) })
    expect(document.title).toBe(printTitle)
    expect(document.querySelector('h1')?.textContent).toBe(loaded.bundle.title)
  })

  it('updates document title and canonical when quest screen becomes active', async () => {

    await render(<QuestScreen />)

    await act(async () => {
      jest.advanceTimersByTime(500)
      await Promise.resolve()
    })

    expect(document.title).toBe(
      'Минск — Тайна Свислочского Цмока: Легенда оживает | MeTravel',
    )
    expect(
      document.querySelector('meta[property="og:title"]')?.getAttribute('content')
    ).toBe('Минск — Тайна Свислочского Цмока: Легенда оживает | MeTravel')
    // #69/#3891: сниппет называет населённый пункт без «Город», реальный вид
    // маршрута (пеший — квест без тега велосипеда) и название квеста целиком;
    // у фикстуры нет intro.story и точек, поэтому за лидом идёт только формат.
    const description = document.querySelector('meta[name="description"]')?.getAttribute('content')
    expect(description).toBe(
      'Минск: пеший маршрут «Тайна Свислочского Цмока: Легенда оживает». Проходите сами в любой день, без записи.',
    )
    expect(
      document.querySelector('meta[property="og:description"]')?.getAttribute('content')
    ).toBe(description)
    expect(
      document.querySelector('link[rel="canonical"]')?.getAttribute('href')
    ).toBe('https://metravel.by/quests/4/minsk-cmok')
    expect(document.querySelector('meta[name="robots"]')).toBeNull()
  })

  // #1938: SSG пишет во все варианты сегмента города один canonical
  // `/quests/<city_id>/<quest_id>`. Проба снимается ПОСЛЕ гидрации — когда
  // отработали все таймеры HEAD_PATCH_DELAYS_MS; ранний замер показал бы ещё
  // нетронутое SSG-значение и дефекта не увидел бы.
  it.each(['4', 'minsk', 'minsk-city'])(
    'canonicalizes the quest to its city id after hydration when opened as /quests/%s',
    async (citySegment) => {
      mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: false })
      const params = { city: citySegment, questId: 'minsk-cmok', step: '2' }
      mockUseLocalSearchParams.mockReturnValue(params)
      const current = mockUseQuestBundle()
      mockUseQuestBundle.mockReturnValue({
        ...current,
        bundle: { ...current.bundle, city: { ...current.bundle.city, id: 4 } },
      })
      const screen = await render(<QuestScreen />)

      await act(async () => {
        jest.advanceTimersByTime(500)
        await Promise.resolve()
      })

      expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href'))
        .toBe('https://metravel.by/quests/4/minsk-cmok')
      expect(document.querySelector('meta[property="og:url"]')?.getAttribute('content'))
        .toBe('https://metravel.by/quests/4/minsk-cmok')
      expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
      expect(mockQuestWizard).toHaveBeenCalledWith(expect.objectContaining({
        guestMode: true, publicQuestUrl: 'https://metravel.by/quests/4/minsk-cmok',
      }))
      const { jsonLd } = await readHelmetStructuredData(screen)
      expect(jsonLd['@graph']).toContainEqual(expect.objectContaining({
        '@type': ['TouristTrip', 'CreativeWork'],
        url: 'https://metravel.by/quests/4/minsk-cmok',
      }))
    },
  )

  it.each([
    ['https://metravel.by/quest-cover/quests/77/main/cover.webp', 'https://metravel.by/quest-cover/quests/77/main/cover.webp?w=800'],
    ['/quest-cover/quests/77/main/cover.webp', 'https://metravel.by/quest-cover/quests/77/main/cover.webp?w=800'],
    ['//metravel.by/quest-cover/quests/77/main/cover.webp', 'https://metravel.by/quest-cover/quests/77/main/cover.webp?w=800'],
    ['  http://metravel.by/quest-cover/quests/77/main/cover.webp  ', 'https://metravel.by/quest-cover/quests/77/main/cover.webp?w=800'],
    ['https://metravel.by/quest-cover/quests/77/main/cover.webp?w=400', 'https://metravel.by/quest-cover/quests/77/main/cover.webp?w=400'],
    ['https://example.com/quest.jpg', 'https://example.com/quest.jpg'],
    [undefined, 'https://metravel.by/og/default.png'],
    ['   ', 'https://metravel.by/og/default.png'],
  ])('keeps one normalized cover in declarative SEO, JSON-LD and every delayed head write: %s', async (coverUrl, expected) => {
    const current = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...current, bundle: { ...current.bundle, coverUrl } })
    const screen = await render(<QuestScreen />)

    await expectRenderedImage(screen, expected)
    // SSG already carries the correct image. None of the route's later writes
    // may replace it with the original master URL (#1877).
    appendImageHead(expected)
    for (const elapsed of [0, 120, 280]) {
      // Expo can append another head set during reconciliation. The route must
      // still own all three image tags after each of its 0/120/400 ms patches.
      appendImageHead('https://metravel.by/quest-cover/previous.webp')
      await act(async () => {
        jest.advanceTimersByTime(elapsed)
        await Promise.resolve()
      })
      expectSingleImageHead(expected)
      await expectRenderedImage(screen, expected)
    }
  })

  it('cancels stale image writes when the focused route changes to another quest', async () => {
    const current = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({
      ...current,
      bundle: { ...current.bundle, coverUrl: '/quest-cover/quests/77/main/cover.webp' },
    })
    const screen = await render(<QuestScreen />)
    const initialHelmetHtml = (await readHelmetStructuredData(screen)).html
    await act(async () => {
      document.head.insertAdjacentHTML('beforeend', initialHelmetHtml)
      jest.advanceTimersByTime(100)
      await Promise.resolve()
    })
    expectSingleQuestGraph('https://metravel.by/quest-cover/quests/77/main/cover.webp?w=800')

    mockUseLocalSearchParams.mockReturnValue({ city: '1', questId: 'krakow-dragon' })
    mockUseQuestBundle.mockReturnValue({
      ...current,
      bundle: {
        ...current.bundle,
        storageKey: 'krakow-dragon',
        questId: 'krakow-dragon',
        city: { ...current.bundle.city, id: 1, name: 'Краков', countryCode: 'PL' },
        coverUrl: '/quest-cover/quests/78/main/next.webp',
      },
    })
    await screen.rerender(<QuestScreen />)
    const expected = 'https://metravel.by/quest-cover/quests/78/main/next.webp?w=800'
    await expectRenderedImage(screen, expected)
    // Helmet replaces its own script on navigation.
    document.head.querySelector('script#quest-structured-data')?.remove()
    document.head.insertAdjacentHTML('beforeend', (await readHelmetStructuredData(screen)).html)

    // Inspect both old and new deadlines: 100, 120, 220, 400 and 500 ms.
    for (const elapsed of [0, 20, 100, 180, 100]) {
      await act(async () => {
        jest.advanceTimersByTime(elapsed)
        await Promise.resolve()
      })
      expectSingleImageHead(expected)
      expectSingleQuestGraph(expected)
      expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href'))
        .toBe('https://metravel.by/quests/1/krakow-dragon')
    }
  })

  // #2466: the managed graph is the page's only JSON-LD owner of the trail. The server
  // document's own graph lives in the React tree and leaves with it (#2766), so no
  // unowned copy is handed over here.
  it('carries one BreadcrumbList with the plain name and locale URL in the managed graph (#2466)', async () => {
    const original = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...original, bundle: { ...original.bundle, contentLocale: 'pl', city: { ...original.bundle.city, id: 4 } } } as any)
    mockUseQuestServing.mockReturnValue({ projection, pending: false, offline: false, refetch: jest.fn() } as any)
    const screen = await render(<QuestScreen route={plRoute} />)
    const { jsonLd } = await readHelmetStructuredData(screen)

    const lists = jsonLd['@graph'].filter((entry: { '@type': unknown }) => entry['@type'] === 'BreadcrumbList')
    expect(lists).toHaveLength(1)
    expect(lists[0].itemListElement.at(-1)).toEqual(expect.objectContaining({
      name: 'Тайна Свислочского Цмока: Легенда оживает',
      item: `https://metravel.by${plRoute.path}`,
    }))
  })

  it('passes real auth into progress sync after blur (#1973)', async () => {
    const screen = await render(<QuestScreen />)
    expect(mockUseQuestProgressSync).toHaveBeenCalledWith('minsk-cmok', true)

    mockUseIsFocused.mockReturnValue(false)
    await screen.rerender(<QuestScreen />)

    expect(mockUseQuestProgressSync).toHaveBeenLastCalledWith(undefined, true)
  })

  it('keeps untrusted cover text escaped in the script emitted by Helmet', async () => {
    const coverUrl = 'https://example.com/cover.webp?label=</script><script>bad</script>&caption=\u2028\u2029#photo'
    const current = mockUseQuestBundle()
    mockUseQuestBundle.mockReturnValue({ ...current, bundle: { ...current.bundle, coverUrl } })
    const screen = await render(<QuestScreen />)

    const { html, jsonLd } = await readHelmetStructuredData(screen)
    expect(html).not.toContain('</script><script>')
    expect(html).toContain('\\u003c/script\\u003e')
    expect(html).toContain('\\u0026caption=\\u2028\\u2029')
    expect(jsonLd['@graph']).toContainEqual(expect.objectContaining({
      '@type': ['TouristTrip', 'CreativeWork'],
      image: [coverUrl],
    }))
  })

  it.each(['blur', 'unmount'])('leaves the destination image alone after quest %s', async (transition) => {
    const screen = await render(<QuestScreen />)
    await act(async () => {
      jest.advanceTimersByTime(100)
      await Promise.resolve()
    })
    if (transition === 'blur') {
      mockUseIsFocused.mockReturnValue(false)
      await screen.rerender(<QuestScreen />)
    } else {
      await screen.unmount()
    }

    IMAGE_SELECTORS.forEach((selector) => document.querySelectorAll(selector).forEach((node) => node.remove()))
    const destinationImage = 'https://metravel.by/og-map.png'
    appendImageHead(destinationImage)
    await act(async () => {
      jest.runOnlyPendingTimers()
      await Promise.resolve()
    })
    expectSingleImageHead(destinationImage)
  })

  it('does not load quest data or progress while the quest screen is not focused', async () => {
    mockUseIsFocused.mockReturnValue(false)

    await render(<QuestScreen />)

    expect(mockUseQuestBundle).toHaveBeenCalledWith(undefined, undefined)
    // questId гасится фокусом, сессия — нет: иначе блюр выглядит как логаут (#1973).
    expect(mockUseQuestProgressSync).toHaveBeenCalledWith(undefined, true)
  })

  it('renders the quest wizard in guest mode for logged-out users without loading server progress', async () => {
    mockUseAuth.mockReturnValue({ authReady: true, isAuthenticated: false })
    mockUseQuestBundle.mockReturnValue({
      bundle: {
        id: 77,
        title: 'Тайна Свислочского Цмока: Легенда оживает',
        storageKey: 'minsk-cmok',
        coverUrl: undefined,
        steps: [
          {
            id: 'step-1',
            title: 'Площадь у реки',
            location: 'Набережная Свислочи',
            story: 'Цмок оставил первый след у воды.',
            task: 'Найдите знак на ограде.',
            lat: 53.9,
            lng: 27.56,
            answer: jest.fn(),
          },
        ],
        finale: null,
        intro: { story: 'Начало легенды', lat: 53.9, lng: 27.56 },
        city: { name: 'Минск', countryCode: 'BY', lat: 53.9, lng: 27.56 },
      },
      loading: false,
      failure: null,
      refetch: jest.fn(),
    })

    await render(<QuestScreen />)

    await act(async () => {
      jest.advanceTimersByTime(500)
      await Promise.resolve()
    })

    // Гость не грузит серверный прогресс (второй аргумент false).
    expect(mockUseQuestProgressSync).toHaveBeenCalledWith('minsk-cmok', false)
    // Визард смонтирован в гостевом режиме, а не login-wall preview.
    expect(mockQuestWizard).toHaveBeenCalled()
    const wizardProps = mockQuestWizard.mock.calls[0][0] as any
    expect(wizardProps.guestMode).toBe(true)
    expect(wizardProps.storageKey).toBe('guest_minsk-cmok')
    expect(typeof wizardProps.onGuestLogin).toBe('function')
    expect(typeof wizardProps.onGuestRegister).toBe('function')
    expect(document.title).toBe(
      'Минск — Тайна Свислочского Цмока: Легенда оживает | MeTravel',
    )
    expect(document.querySelector('meta[name="robots"]')).toBeNull()
  })

  it('removes the no-JS SSG heading and leaves the H1 to the wizard', async () => {
    // H1 страницы — это видимый заголовок самого визарда (`questWizardShell`:
    // RNW рендерит role=heading + aria-level настоящим тегом). Роут своего
    // заголовка не рисует: отдельный видимый блок дублировал заголовок панели и
    // лежал во всю ширину страницы мимо контейнера визарда.
    document.body.innerHTML = [
      '<section data-ssg-quest-intro="true"><h1>Static quest title</h1></section>',
      '<h1 data-ssg-travel-h1="true" style="position:absolute;width:1px;height:1px">Hidden fallback</h1>',
    ].join('')
    document.head.insertAdjacentHTML(
      'beforeend',
      '<style data-ssg-quest-intro-style="true">[data-ssg-quest-intro]{display:none}</style>',
    )

    const { container } = await render(<QuestScreen />)

    expect(container.queryAll((node) => node.type === 'h1')).toHaveLength(0)
    expect(document.querySelector('section[data-ssg-quest-intro="true"]')).toBeNull()
    expect(document.querySelector('h1[data-ssg-travel-h1="true"]')).toBeNull()
    expect(document.querySelector('style[data-ssg-quest-intro-style="true"]')).toBeNull()
  })
})
