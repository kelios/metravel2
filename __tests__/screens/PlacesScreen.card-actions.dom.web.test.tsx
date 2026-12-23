import type { PlacesStyles } from '@/screens/tabs/PlacesScreen.styles'
import type { CatalogPlaceMapSource } from '@/utils/catalogPlaceNavigation'
import type { CatalogPlace } from '@/utils/placesCatalog'

// This standalone DOM harness reloads the full RNW graph; this is a semantics test, not a startup budget.
it('names the catalog map button for its place and keeps the article action independent', async () => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('react-native-reanimated', () => ({
    __esModule: true,
    default: { View: require('react-native').View },
    useSharedValue: (value: number) => require('react').useRef({ value }).current,
    useAnimatedStyle: (read: () => unknown) => read(),
    withSpring: (value: number) => value,
  }))
  jest.doMock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('@/hooks/useTheme', () => ({
    useThemedColors: () => require('@/constants/designSystem').getThemedColors(false),
  }))
  jest.doMock('@/hooks/map/useSavedPointToggle', () => ({
    useSavedPointToggle: () => ({ isSaved: false, isReady: true }),
  }))
  jest.doMock('@/components/books/ReadyBookRelatedLink', () => ({
    useReadyBookAction: () => null,
    ReadyBookRelatedLink: () => null,
  }))
  jest.doMock('@/components/travel/RelatedTravelActionStack', () => ({ __esModule: true, default: () => null }))
  jest.doMock('@/hooks/usePlaceRating', () => ({
    usePlaceRating: ({ initialRating, initialCount }: { initialRating: number, initialCount: number }) => ({
      rating: initialRating, ratingCount: initialCount, canRate: false, handleRate: jest.fn(),
    }),
  }))
  jest.doMock('@/components/places/PlaceDiscussionButton', () => ({
    __esModule: true,
    default: ({ requestedFromUrl }: { requestedFromUrl: boolean }) => requestedFromUrl
      ? require('react').createElement('div', {'data-testid': 'requested-place-discussion'}) : null,
  }))
  jest.doMock('@/components/ui/ImageCardMedia', () => ({ __esModule: true, default: () => null }))

  const ReactActual: typeof import('react') = require('react')
  const { createRoot }: typeof import('react-dom/client') = require('react-dom/client')
  const { QueryClient, QueryClientProvider }: typeof import('@tanstack/react-query') = require('@tanstack/react-query')
  const { PlaceCard }: typeof import('@/screens/tabs/PlacesScreen.parts') = require('@/screens/tabs/PlacesScreen.parts')
  const { PlacesCompactRow }: typeof import('@/screens/tabs/PlacesCompactRow') = require('@/screens/tabs/PlacesCompactRow')
  const { default: UnifiedTravelCard }: typeof import('@/components/ui/UnifiedTravelCard') = require('@/components/ui/UnifiedTravelCard')
  const { mapPlacesCatalogResponse }: typeof import('@/utils/placesCatalog') = require('@/utils/placesCatalog')
  const { buildCatalogPlaceMapParams }: typeof import('@/utils/catalogPlaceNavigation') = require('@/utils/catalogPlaceNavigation')

  const { places } = mapPlacesCatalogResponse({ results: [
    {
      id: 356,
      place_id: 'ba3fe777-39bf-4f82-8e06-eecbc06cbe36',
      primary_source: { point_id: 356, travel_id: 42, article_url: '/travels/poliana?returnTo=%2Fplaces%3Fsort%3Drating' },
      title: 'Туристическая Поляна',
      address: 'Туристическая Поляна, Беларусь',
      lat: 53.9,
      lng: 27.5,
      rating: { value: 4.7, count: 28, sources: [{ provider: 'google', value: 4.7, count: 28 }] },
    },
    {
      id: 15661,
      place_id: '7d099e6a-2151-41c5-8601-ef48ade57b95',
      title: 'Плотина Букувка',
      address: 'Плотина Букувка, Польша',
      lat: 50,
      lng: 16,
      rating: { value: 4.2, count: 17, sources: [{ provider: '2gis', value: 4.2, count: 17 }] },
    },
  ] })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const openMap = jest.fn((place: CatalogPlace, source?: CatalogPlaceMapSource) => buildCatalogPlaceMapParams(place, source))
  const openTravel = jest.fn()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const click = (element: HTMLElement) => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

  try {
    await ReactActual.act(async () => root.render(ReactActual.createElement(QueryClientProvider, { client },
      ...places.map((place) => ReactActual.createElement(PlaceCard, {
        key: place.id, place, styles: {} as PlacesStyles, onOpenMap: openMap, onOpenTravel: openTravel,
      })),
      ReactActual.createElement(UnifiedTravelCard, {
        title: 'Контрольный маршрут', onPress: jest.fn(), testID: 'standalone-travel',
      }),
    )))

    const poliana = container.querySelector<HTMLElement>('[data-testid="places-card-356"]')!
    const bukowka = container.querySelector<HTMLElement>('[data-testid="places-card-15661"]')!
    const mapButton = poliana.querySelector<HTMLElement>('[role="button"][tabindex="0"][aria-label="Открыть на карте: Туристическая Поляна"]')!
    const article = poliana.querySelector<HTMLElement>('a[aria-label="Открыть статью: Туристическая Поляна"]')!
    expect(article.getAttribute('href')).toBe('/travels/poliana?returnTo=%2Fplaces%3Fsort%3Drating')
    expect(article.hasAttribute('target')).toBe(false)
    expect(mapButton.hasAttribute('href')).toBe(false)
    expect(bukowka.querySelector('[role="button"][aria-label="Открыть на карте: Плотина Букувка"]')).not.toBeNull()
    expect(bukowka.querySelector('[aria-label^="Открыть статью"]')).toBeNull()
    expect(poliana.querySelector('[aria-label="Навигация и действия: Туристическая Поляна"]')).not.toBeNull()
    expect(bukowka.querySelector('[aria-label="Навигация и действия: Плотина Букувка"]')).not.toBeNull()
    for (const [card, id, score, provider, count] of [
      [poliana, 356, '4,7', 'Google', '28'],
      [bukowka, 15661, '4,2', '2GIS', '17'],
    ] as const) {
      const badge = card.querySelector('[data-testid="place-rating-badge"]')
      expect(badge?.getAttribute('role')).toBe('img')
      expect(badge?.getAttribute('aria-label')).toEqual(expect.stringContaining(`${score} из 5, источник ${provider}, ${count}`))
      expect(badge?.textContent).toContain(score)
      expect(badge?.textContent).toContain(provider)
      expect(badge?.children.length).toBeGreaterThan(0)
      expect(Array.from(badge?.children ?? []).every((child) => child.getAttribute('aria-hidden') === 'true')).toBe(true)
      const readOnlyStars = card.querySelector(`[data-testid="places-rating-${id}"]`)
      expect(readOnlyStars?.getAttribute('aria-hidden')).toBe('true')
      expect(readOnlyStars?.textContent).toContain(score)
      expect(readOnlyStars?.textContent).toContain(count)
    }
    expect(container.querySelector('[data-testid="standalone-travel"] [role="button"]')?.getAttribute('aria-label'))
      .toBe('Открыть маршрут «Контрольный маршрут»')

    await ReactActual.act(async () => {
      mapButton.focus()
      mapButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      click(bukowka)
    })
    expect(document.activeElement).toBe(mapButton)
    expect(openMap).toHaveNthReturnedWith(1, expect.objectContaining({ placeId: '356', placeSourcePointId: '356', focusPlace: '1' }))
    expect(openMap).toHaveNthReturnedWith(2, expect.objectContaining({ placeId: '15661', placeSourcePointId: '15661', focusPlace: '1' }))
    expect(openTravel).not.toHaveBeenCalled()

    await ReactActual.act(async () => {
      const originalHref = article.getAttribute('href')!
      article.setAttribute('href', '#article-default') // permit native navigation in jsdom
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { button: 1 }]) {
        const event = new MouseEvent('click', { ...init, bubbles: true, cancelable: true })
        article.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(false)
      }
      article.setAttribute('href', originalHref)
    })
    expect(openTravel).not.toHaveBeenCalled()
    await ReactActual.act(async () => { click(article) })
    expect(openTravel).toHaveBeenCalledTimes(1)
    expect(openTravel).toHaveBeenCalledWith('/travels/poliana?returnTo=%2Fplaces%3Fsort%3Drating')
    expect(openMap).toHaveBeenCalledTimes(2)
    await ReactActual.act(async () => root.render(ReactActual.createElement(QueryClientProvider, { client },
      ...places.map(place => ReactActual.createElement(PlacesCompactRow, {
        key: place.id, place, styles: {} as PlacesStyles, onOpenMap: openMap, onOpenTravel: openTravel,
      })),
    )))
    const compact = container.querySelector<HTMLElement>('[data-testid="places-compact-356"]')!
    expect(compact.textContent).toContain('Туристическая Поляна')
    expect(compact.querySelector('[data-testid="place-rating-badge"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="places-card-356"]')).toBeNull()
    await ReactActual.act(async () => click(compact.querySelector<HTMLElement>('[aria-label="Открыть на карте: Туристическая Поляна"]')!))
    expect(openMap).toHaveBeenCalledTimes(3)
    await ReactActual.act(async () => click(compact.querySelector<HTMLElement>('[aria-label="Подробнее: Туристическая Поляна"]')!))
    expect(compact.querySelector('a[aria-label="Открыть статью: Туристическая Поляна"]')?.getAttribute('href')).toBe('/travels/poliana?returnTo=%2Fplaces%3Fsort%3Drating')
    await ReactActual.act(async () => root.render(ReactActual.createElement(QueryClientProvider, { client },
      ...places.map(place => ReactActual.createElement(PlacesCompactRow, {
        key: place.id, place, styles: {} as PlacesStyles, onOpenMap: openMap, onOpenTravel: openTravel,
        requestedDiscussionId: 15661,
      })),
    )))
    expect(container.querySelector('[data-testid="places-compact-15661"] [data-testid="requested-place-discussion"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="places-compact-356"] [data-testid="requested-place-discussion"]')).toBeNull()
  } finally {
    await ReactActual.act(async () => root.unmount())
    container.remove()
    client.clear()
  }
}, 15_000)
