import { within } from '@testing-library/react-native'
import { createRef } from 'react'
import type { ReactNode } from 'react'
import { render, screen, waitFor } from '@testing-library/react-native'
import { QueryClientProvider } from '@tanstack/react-query'

import { createTestQueryClient } from '@/__tests__/helpers/testQueryClient'
import type { Travel } from '@/types/types'
import { TravelDetailsContentSection } from '@/components/travel/details/sections/TravelDetailsContentSection'
import { TravelDetailsDeferredTransition, TravelDetailsMeasuredFlow } from '@/components/travel/details/TravelDetailsDeferredTransition'

let mockProgressiveShouldLoad = true
let mockTeaserMatches: unknown[] = []

jest.mock('@/hooks/useQuestForLocation', () => ({
  useQuestsForLocation: () => ({ matches: mockTeaserMatches, loading: false }),
}))

jest.mock('@/components/travel/details/TravelDetailsDeferredTransition', () => {
  const React = require('react')
  const actual = jest.requireActual('@/components/travel/details/TravelDetailsDeferredTransition')
  return {
    ...actual,
    TravelDetailsDeferredTransition: jest.fn((props) => React.createElement(actual.TravelDetailsDeferredTransition, props)),
    TravelDetailsMeasuredFlow: jest.fn((props) => React.createElement(actual.TravelDetailsMeasuredFlow, props)),
  }
})

jest.mock('@/hooks/useProgressiveLoading', () => ({
  useProgressiveLoad: () => ({
    shouldLoad: mockProgressiveShouldLoad,
    setElementRef: jest.fn(),
  }),
}))

jest.mock('@/components/travel/details/TravelDetailsStyles', () => ({
  useTravelDetailsStyles: () => ({
    descriptionContainer: {},
    descriptionIntroWrapper: {},
    descriptionIntroTitle: {},
    descriptionIntroText: {},
    sectionContainer: {},
    contentStable: {},
    sectionHeaderText: {},
    sectionSubtitle: {},
    mobileInsightTabsWrapper: {},
    mobileInsightLabel: {},
    mobileInsightTabs: {},
    mobileInsightChip: {},
    mobileInsightChipActive: {},
    mobileInsightChipText: {},
    mobileInsightChipTextActive: {},
  }),
}))

jest.mock('@/components/travel/TravelDescription', () => {
  const { Text } = require('react-native')
  return function MockTravelDescription(props: { title: string; htmlContent: string }) {
    return <Text testID={`travel-description-${props.title}`}>{props.htmlContent}</Text>
  }
})

jest.mock('@/components/travel/details/sections/TravelInTripPanel', () => {
  const { View } = require('react-native')
  return function MockTravelInTripPanel() {
    return <View testID="travel-in-trip-slot" />
  }
})

jest.mock('@/components/travel/details/sections/TravelRegisterCtaSection', () => {
  const { Text } = require('react-native')
  return function MockTravelRegisterCtaSection() {
    return <Text testID="travel-register-cta">Сохранить маршрут</Text>
  }
})

jest.mock('@/components/travel/details/sections/TravelArticleShareTripCta', () => {
  const { Text } = require('react-native')
  return function MockTravelArticleShareTripCta() {
    return <Text testID="travel-article-share-trip">Поделиться поездкой</Text>
  }
})

jest.mock('@/components/travel/details/sections/DeferredQuestForCitySection', () => {
  const { Text } = require('react-native')
  return function MockDeferredQuestForCitySection() {
    return <Text testID="travel-nearby-quests">Квесты рядом</Text>
  }
})

jest.mock('@/components/travel/details/sections/TravelPeerBadgePrompt', () => {
  const { Text } = require('react-native')
  return function MockTravelPeerBadgePrompt({ hasArticleText }: { hasArticleText: boolean }) {
    return hasArticleText ? <Text testID="travel-peer-badge-prompt">Наградить автора</Text> : null
  }
})

// This suite verifies the article shell, not the separate widgets' renderers.
// Mock the lazy barrel itself so untouched re-exports (e.g. author's medals)
// do not cold-load their dependency graph inside the first timed render.
jest.mock('@/components/travel/details/travelPageDeferredWidgets', () => ({
  TravelInTripPanel: require('@/components/travel/details/sections/TravelInTripPanel'),
  TravelPeerBadgePrompt: require('@/components/travel/details/sections/TravelPeerBadgePrompt'),
  TravelArticleNextAction: () => null,
  TravelRegisterCtaSection: require('@/components/travel/details/sections/TravelRegisterCtaSection'),
  TravelArticleShareTripCta: require('@/components/travel/details/sections/TravelArticleShareTripCta'),
}))

jest.mock('@/components/travel/details/sections/LazyYouTubeSection', () => ({
  LazyYouTube: ({ url }: { url: string }) => {
    const { Text } = require('react-native')
    return <Text testID="lazy-youtube">{url}</Text>
  },
}))

jest.mock('@/components/travel/details/sections/CollapsibleSection', () => {
  const React = require('react')
  const { View, Text, Pressable } = require('react-native')

  return {
    CollapsibleSection: ({ title, open, onToggle, children, coverImageUrl }: any) => (
      <View testID={`collapsible-${title}`} data-open={open} data-cover={coverImageUrl ?? null}>
        <Text>{title}</Text>
        {onToggle ? <Pressable testID={`toggle-${title}`} onPress={onToggle} /> : null}
        {children}
      </View>
    ),
  }
})

const createAnchors = () => ({
  gallery: createRef(),
  video: createRef(),
  description: createRef(),
  recommendation: createRef(),
  plus: createRef(),
  minus: createRef(),
  map: createRef(),
  points: createRef(),
  near: createRef(),
  popular: createRef(),
  excursions: createRef(),
  comments: createRef(),
})

const createTravel = (overrides: Partial<Travel> = {}) =>
  ({
    id: 1,
    slug: 'test-travel',
    name: 'Тестовый маршрут',
    description: '<p>Описание</p>',
    recommendation: '<p>Советы</p>',
    plus: '<p>Плюсы</p>',
    minus: '<p>Минусы</p>',
    youtube_link: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    number_days: 2,
    countryName: 'Беларусь',
    monthName: 'Июль',
    travel_image_thumb_url: '',
    travel_image_thumb_small_url: '',
    ...overrides,
  }) as Travel

const withQueryClient = () => {
  const queryClient = createTestQueryClient()
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  return Wrapper
}

describe('TravelDetailsContentSection', () => {
  beforeEach(() => {
    jest.mocked(TravelDetailsDeferredTransition).mockClear()
    mockProgressiveShouldLoad = true
    mockTeaserMatches = []
  })

  it.each(['Июль', null])('shows visit month %s as a date and keeps reading time (#3067)', async (monthName) => {
    await render(
      <TravelDetailsContentSection
        travel={createTravel({ monthName: monthName as Travel['monthName'] })}
        isMobile
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )
    expect(screen.queryByText(/лучший сезон/i)).toBeNull()
    expect(screen.getByText(monthName ? /Месяц поездки: Июль · .*мин/ : /\d+ мин/)).toBeTruthy()
    if (!monthName) expect(screen.queryByText(/Месяц поездки:/)).toBeNull()
  })

  it('shows the exact trip date before the text and the month with its year otherwise (#5308)', async () => {
    const view = await render(
      <TravelDetailsContentSection
        travel={createTravel({ trip_date: '2026-03-14', monthName: 'Март', year: '2026' })}
        isMobile
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )
    expect(screen.getByText('Дата поездки: 14 марта 2026 г. · ~1 мин чтения')).toBeTruthy()
    expect(screen.queryByText(/Месяц поездки/)).toBeNull()

    await view.rerender(
      <TravelDetailsContentSection
        travel={createTravel({ monthName: 'Март', year: '2026' })}
        isMobile
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
    )
    expect(screen.getByText('Месяц поездки: Март 2026 · ~1 мин чтения')).toBeTruthy()

    await view.rerender(
      <TravelDetailsContentSection
        travel={createTravel({ monthName: '', year: '2026', created_at: '2026-03-14T06:00:00Z' })}
        isMobile
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
    )
    expect(screen.getByText('2026 · ~1 мин чтения')).toBeTruthy()
    expect(screen.queryByText(/Дата поездки/)).toBeNull()
    expect(screen.queryByText(/Месяц поездки/)).toBeNull()
  })

  // #2904: the article card sits right under the h1 and the hero, so it must not
  // repeat the travel name or the cover image — its heading is «Описание маршрута».
  it('titles the article card «Описание маршрута» without repeating the h1 or the cover', async () => {
    await render(
      <TravelDetailsContentSection
        travel={createTravel({ travel_image_thumb_url: 'https://cdn.example/cover.jpg' })}
        isMobile
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )

    const card = screen.getByTestId('collapsible-Описание маршрута')
    expect(card.props['data-cover']).toBeNull()
    expect(screen.queryByTestId('collapsible-Тестовый маршрут')).toBeNull()
  })

  // #4275: блок «В дорогу» стоит сразу после текста статьи, перед призывами; отдельного
  // игрового блока над текстом больше нет.
  it('puts the «В дорогу» block right after the article text and nothing game-related above it', async () => {
    const view = await render(
      <TravelDetailsContentSection
        travel={createTravel({ activities_count: 2 })}
        isMobile
        forceOpenKey="description"
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )

    // Рамка блока приходит общим чанком отложенных виджетов статьи.
    expect(await screen.findAllByTestId('travel-in-trip-slot')).toHaveLength(1)
    const content = JSON.stringify(view.toJSON())
    expect(content.indexOf('travel-description-Тестовый маршрут')).toBeLessThan(content.indexOf('travel-in-trip-slot'))
    expect(content.indexOf('travel-in-trip-slot')).toBeLessThan(content.indexOf('travel-register-cta'))
    expect(within(screen.getByTestId('collapsible-Описание маршрута')).getByTestId('travel-in-trip-slot')).toBeTruthy()
  })

  it('keeps the «В дорогу» block out of an article that has no activities', async () => {
    await render(
      <TravelDetailsContentSection
        travel={createTravel()}
        isMobile
        forceOpenKey="description"
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )

    expect(await screen.findByTestId('travel-register-cta')).toBeTruthy()
    expect(screen.queryByTestId('travel-in-trip-slot')).toBeNull()
  })

  // #2774: the article body comes first; the save CTA with its adjacent share
  // invitation follows the text, and nearby quests close the content section.
  it('renders the article body before the save CTA, share invitation and nearby quests', async () => {
    const view = await render(
      <TravelDetailsContentSection
        travel={createTravel()}
        isMobile
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )

    expect(screen.getAllByTestId('travel-article-share-trip')).toHaveLength(1)
    const content = JSON.stringify(view.toJSON())
    expect(content.indexOf('travel-description-Тестовый маршрут')).toBeLessThan(content.indexOf('travel-register-cta'))
    expect(content.indexOf('travel-register-cta')).toBeLessThan(content.indexOf('travel-article-share-trip'))
    expect(content.indexOf('travel-article-share-trip')).toBeLessThan(content.indexOf('travel-peer-badge-prompt'))
    expect(content.indexOf('travel-peer-badge-prompt')).toBeLessThan(content.indexOf('lazy-youtube'))
    expect(content.indexOf('lazy-youtube')).toBeLessThan(content.indexOf('travel-nearby-quests'))
    expect(within(screen.getByTestId('travel-details-description')).queryAllByTestId('travel-peer-badge-prompt', { includeHiddenElements: true })).toHaveLength(0)
  })

  // #3221: короткая ссылка на квесты города стоит перед текстом статьи, а
  // призывы после текста (#2774) остаются на своих местах.
  it('puts the city quests teaser above the article body and keeps the order after the text', async () => {
    mockTeaserMatches = [
      { quest: { id: 'grodno-royal', cityId: '11', cityName: 'Гродно', cityAlias: 'grodno' }, score: 160, distanceKm: 0.4 },
      { quest: { id: 'grodno-castles', cityId: '11', cityName: 'Гродно', cityAlias: 'grodno' }, score: 160, distanceKm: 0.6 },
    ]
    const view = await render(
      <TravelDetailsContentSection travel={createTravel()} isMobile forceOpenKey={null} anchors={createAnchors()} />,
      { wrapper: withQueryClient() },
    )

    expect(screen.getAllByTestId('travel-quest-teaser')).toHaveLength(1)
    expect(screen.getByText('Гродно: 2 бесплатных квеста-прогулки')).toBeTruthy()
    const content = JSON.stringify(view.toJSON())
    expect(content.indexOf('travel-quest-teaser')).toBeGreaterThan(-1)
    expect(content.indexOf('travel-quest-teaser')).toBeLessThan(content.indexOf('travel-description-Тестовый маршрут'))
    expect(content.indexOf('travel-description-Тестовый маршрут')).toBeLessThan(content.indexOf('travel-register-cta'))
  })

  it('shows no teaser when there are no quests for the article', async () => {
    await render(
      <TravelDetailsContentSection travel={createTravel()} isMobile forceOpenKey={null} anchors={createAnchors()} />,
      { wrapper: withQueryClient() },
    )

    expect(screen.queryByTestId('travel-quest-teaser')).toBeNull()
  })

  it('retains the share invitation when the published article has no description section', async () => {
    await render(
      <TravelDetailsContentSection
        travel={createTravel({ description: '', publish: true, moderation: true })}
        isMobile={false}
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )

    expect(screen.queryByTestId('travel-details-description')).toBeNull()
    expect(screen.queryByTestId('travel-register-cta')).toBeNull()
    expect(screen.getAllByTestId('travel-article-share-trip')).toHaveLength(1)
    expect(screen.queryByTestId('travel-peer-badge-prompt')).toBeNull()
  })

  it('renders canonical-only article text before the award invitation', async () => {
    const view = await render(
      <TravelDetailsContentSection
        travel={createTravel({ description: '', rich_text: { description: { safe_html: '<p>Canonical article</p>', plain_text: 'Canonical article' } } })}
        isMobile={false}
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )
    expect(screen.getByTestId('travel-description-Тестовый маршрут').props.children).toBe('<p>Canonical article</p>')
    const content = JSON.stringify(view.toJSON())
    expect(content.indexOf('travel-description-Тестовый маршрут')).toBeLessThan(content.indexOf('travel-peer-badge-prompt'))
  })

  // The invitation arrives after the article text, often when a reader has
  // already jumped to the comments or footer; an unmeasured insertion there
  // pushed visible content down (nightly footer-transition, 20.12.2026).
  it('measures the late award invitation in the shared anchor geometry', async () => {
    jest.mocked(TravelDetailsMeasuredFlow).mockClear()
    await render(
      <TravelDetailsContentSection
        travel={createTravel({ description: '<p>Article text</p>' })}
        isMobile
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )
    const prompt = await screen.findByTestId('travel-peer-badge-prompt')
    const call = jest.mocked(TravelDetailsMeasuredFlow).mock.calls
      .map(([props]) => props)
      .findLast((props) => props.testID === 'travel-details-peer-badge-transition')
    expect(call).toMatchObject({ isMobile: true })
    expect(prompt).toBeTruthy()
  })

  it.each(['<p><br></p>', '<p>&nbsp; &#160;</p>', ''])('does not invite an award for empty article markup %s', async description => {
    await render(
      <TravelDetailsContentSection
        travel={createTravel({ description, publish: true, moderation: true })}
        isMobile={false}
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )
    if (description.trim()) expect(screen.getByTestId('travel-details-description')).toBeTruthy()
    else expect(screen.queryByTestId('travel-details-description')).toBeNull()
    expect(screen.queryByTestId('travel-peer-badge-prompt')).toBeNull()
  })

  it('preserves media-only article content without treating it as awardable article text', async () => {
    const description = '<p><img src="https://example.com/article-photo.jpg" alt="Trip" /></p>'
    await render(
      <TravelDetailsContentSection
        travel={createTravel({ description, publish: true, moderation: true })}
        isMobile={false}
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() },
    )
    expect(screen.getByTestId('travel-description-Тестовый маршрут').props.children).toBe(description)
    expect(screen.queryByTestId('travel-peer-badge-prompt')).toBeNull()
  })

  it('renders description section for draft travel even when description is empty', async () => {
    await render(
      <TravelDetailsContentSection
        travel={createTravel({ description: '', publish: false as any })}
        isMobile={false}
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() }
    )

    expect(screen.getByTestId('travel-details-description')).toBeTruthy()
    expect(jest.mocked(TravelDetailsDeferredTransition).mock.calls.at(-1)?.[0]).toMatchObject({
      testID: 'travel-details-quest-transition',
      allowEmptyRuntime: true,
      runtimeFrameReady: true,
      pending: false,
    })
  })

  it('opens the forced mobile insight tab', async () => {
    await render(
      <TravelDetailsContentSection
        travel={createTravel()}
        isMobile
        forceOpenKey="minus"
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() }
    )

    expect(screen.getByText('Впечатления автора')).toBeTruthy()
    expect(screen.getByTestId('collapsible-Рекомендации').props['data-open']).toBe(false)
    expect(screen.getByTestId('collapsible-Плюсы').props['data-open']).toBe(false)
    expect(screen.getByTestId('collapsible-Минусы').props['data-open']).toBe(true)
  })

  it('shows lazy youtube only when progressive video loading is ready', async () => {
    mockProgressiveShouldLoad = false
    const view = await render(
      <TravelDetailsContentSection
        travel={createTravel()}
        isMobile={false}
        forceOpenKey={null}
        anchors={createAnchors()}
      />,
      { wrapper: withQueryClient() }
    )

    expect(screen.queryByTestId('lazy-youtube')).toBeNull()

    mockProgressiveShouldLoad = true
    await view.rerender(
      <TravelDetailsContentSection
        travel={createTravel()}
        isMobile={false}
        forceOpenKey={null}
        anchors={createAnchors()}
      />
    )

    await waitFor(() => {
      expect(screen.getByTestId('lazy-youtube')).toBeTruthy()
    })
  })
})
