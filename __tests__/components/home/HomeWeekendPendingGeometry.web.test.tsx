import type React from 'react'

let createElement: typeof import('react').createElement
let renderToString: typeof import('react-dom/server').renderToString
let Section: React.ComponentType<any>
let pending = true
let viewportWidth = 0
let liveWidth = 0
const push = jest.fn()

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('expo-router', () => ({ useRouter: () => ({ push }) }))
  jest.doMock('@expo/vector-icons/Feather', () => () => null)
  jest.doMock('@/hooks/useTheme', () => ({ useThemedColors: () => require('@/constants/designSystem').getThemedColors(false) }))
  jest.doMock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => null }))
  jest.doMock('@/hooks/useResponsive', () => ({ useResponsive: (options?: { clientOnly?: boolean }) => {
    const width = options?.clientOnly ? liveWidth || viewportWidth : viewportWidth
    return { isPhone: width >= 360 && width < 480, isLargePhone: width >= 480 && width < 768, width }
  } }))
  jest.doMock('@tanstack/react-query', () => ({ useQuery: () => ({
    data: pending ? undefined : { results: Array.from({ length: 6 }, (_, id) => ({ id: id + 1, name: `Card ${id + 1}` })) },
    isPending: pending, isLoading: pending, isError: false, refetch: jest.fn(),
  }) }))
  jest.doMock('@/utils/analytics', () => ({ sendAnalyticsEvent: jest.fn() }))
  jest.doMock('@/components/ui/CardRail', () => ({ children }: any) => require('react').createElement('div', { 'data-testid': 'actual-rail' }, children))
  jest.doMock('@/components/ui/SkeletonLoader', () => ({ SkeletonLoader: () => null }))
  jest.doMock('@/components/ui/ErrorDisplay', () => () => null)
  jest.doMock('@/components/ui/Button', () => ({ __esModule: true, default: ({ label, onPress, dataSet }: any) =>
    require('react').createElement('button', { 'data-home-inspiration-cta': dataSet?.homeInspirationCta, onClick: onPress }, label) }))
  jest.doMock('@/components/listTravel/TravelListItemSkeleton', () => ({ __esModule: true, default: ({ testID, reserveMetadata }: any) =>
    require('react').createElement('div', { 'data-testid': testID, 'data-reserved': String(reserveMetadata), 'aria-hidden': true }) }))
  jest.doMock('@/components/listTravel/RenderTravelItem', () => ({ __esModule: true, default: ({ item, reserveMetadata, mediaLoading }: any) =>
    require('react').createElement('div', { 'data-testid': 'actual-card', 'data-reserved': String(reserveMetadata), 'data-loading': mediaLoading }, item.name) }))
  createElement = require('react').createElement
  renderToString = require('react-dom/server').renderToString
  Section = require('@/components/home/HomeInspirationSection').HomeInspirationSection
})

function renderPhase(width: number, loading: boolean, surface = 'home', layout = 'editorial') {
  viewportWidth = width
  pending = loading
  const dom = document.createElement('div')
  dom.innerHTML = renderToString(createElement(Section, {
    title: 'Weekend ideas', subtitle: 'Real routes', queryKey: layout === 'rail' ? 'home-popular-travels' : 'home-travels-of-month', fetchFn: jest.fn(), surface, layout,
  }))
  return dom
}

it('renders identical truthful weekend header and real catalogue action around reserved pending cards', () => {
  const ssr = renderPhase(0, true)
  const loaded = renderPhase(390, false)
  const marker = (name: string) => `[data-home-${name}]`
  for (const dom of [ssr, loaded]) {
    expect(dom.querySelectorAll(marker('showcase-frame'))).toHaveLength(1)
    expect(dom.querySelectorAll(marker('inspiration-heading'))).toHaveLength(1)
    expect(dom.querySelector(marker('inspiration-title'))?.textContent).toBe('Weekend ideas')
    expect(dom.querySelector(marker('showcase-subtitle'))?.textContent).toBe('Real routes')
    expect(dom.querySelectorAll(marker('showcase-badge'))).toHaveLength(1)
    expect(dom.querySelectorAll('button')).toHaveLength(1)
  }
  expect(ssr.querySelector('button')?.textContent).toBe(loaded.querySelector('button')?.textContent)
  expect(ssr.querySelectorAll('[data-testid="home-showcase-skeleton-slot"][data-reserved="true"][aria-hidden="true"]')).toHaveLength(6)
  expect(ssr.querySelectorAll('[data-testid="actual-card"]')).toHaveLength(0)
  expect(loaded.querySelectorAll('[data-testid="actual-card"][data-reserved="true"][data-loading="lazy"]')).toHaveLength(3)
})

it('does not add the Home-only pending header/action or reserve policy to non-Home surfaces', () => {
  const ssr = renderPhase(0, true, 'search_empty')
  expect(ssr.querySelector('[data-home-showcase-frame]')).toBeNull()
  expect(ssr.querySelector('[data-home-inspiration-heading]')).toBeNull()
  expect(ssr.querySelector('button')).toBeNull()
  expect(ssr.querySelector('[data-reserved="true"]')).toBeNull()
})

it('reserves the actual horizontal rail, header and action on mobile and desktop', () => {
  const unknown = renderPhase(0, true, 'home', 'rail')
  const desktop = renderPhase(1280, false, 'home', 'rail')
  const mobile = renderPhase(390, false, 'home', 'rail')
  for (const dom of [unknown, desktop, mobile, renderPhase(320, true, 'home', 'rail')]) {
    expect(dom.querySelector('[data-home-rail-frame]')).not.toBeNull()
    expect(dom.querySelector('[data-home-inspiration-title]')?.textContent).toBe('Weekend ideas')
    expect(dom.querySelectorAll('button')).toHaveLength(1)
  }
  expect(unknown.querySelectorAll('[data-home-rail-skeleton] [data-testid="home-rail-skeleton-card"][data-reserved="true"][aria-hidden="true"]')).toHaveLength(4)
  expect(unknown.querySelectorAll('[data-home-inspiration-heading]')).toHaveLength(1)
  expect(unknown.querySelectorAll('[data-home-inspiration-actions]')).toHaveLength(1)
  expect(unknown.querySelector('[data-home-rail-mobile-only]')).toBeNull()
  expect(desktop.querySelectorAll('[data-testid="actual-rail"] [data-testid="actual-card"][data-reserved="true"]')).toHaveLength(6)
  expect(mobile.querySelectorAll('[data-testid="actual-rail"] [data-testid="actual-card"][data-reserved="true"]')).toHaveLength(5)
  const search = renderPhase(1280, true, 'search_empty', 'rail')
  expect(search.querySelector('[data-home-rail-frame]')).toBeNull()
  expect(search.querySelector('[data-home-rail-skeleton]')).toBeNull()
  expect(search.querySelector('button')).toBeNull()
})

it.each([[320, 240], [359, 257], [360, 242], [390, 272], [480, 320], [1280, 300]])(
  'matches the pending rail card at %ipx before its first onLayout',
  (width, expected) => {
    const rail = renderPhase(width, false, 'home', 'rail')
    expect(rail.querySelector('[data-testid="actual-card"]')?.parentElement?.style.width).toBe(`${expected}px`)
  },
)

it('uses the live width for warm client-only rails without changing weekend hydration', () => {
  liveWidth = 390
  try {
    const rail = renderPhase(0, false, 'home', 'rail')
    expect(rail.querySelector('[data-testid="actual-card"]')?.parentElement?.style.width).toBe('272px')
    expect(rail.querySelectorAll('[data-testid="actual-card"]')).toHaveLength(5)
    expect(renderPhase(0, false).querySelectorAll('[data-testid="actual-card"]')).toHaveLength(6)
    expect(renderPhase(0, false, 'search_empty', 'rail').querySelectorAll('[data-testid="actual-card"]')).toHaveLength(6)
  } finally {
    liveWidth = 0
  }
})
