import { act as domAct, useLayoutEffect } from 'react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server.node'
import { IsRestoringProvider, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { usePlacesCatalogController } from '@/screens/tabs/usePlacesCatalogController'
import { render, within } from '@testing-library/react-native'
import { createRootRegistry } from '../helpers/rawRootLifecycle'
import { Platform, StyleSheet } from 'react-native'

import { createQueryWrapper } from '../helpers/testQueryClient'
import PlacesScreen from '@/screens/tabs/PlacesScreen'
import { fetchPlacesCatalog } from '@/api/places'
import { buildCriticalCSS } from '@/utils/criticalCSSBuilder'
import type { PlacesCatalogPage } from '@/utils/placesCatalog'

// Порог берём из самого критического CSS, а не из литерала в тесте: только так
// расхождение React-раскладки с media-query падает в CI. Разъезд даёт
// кадр, где видны обе шапки каталога или ни одной.
const COMPACT_BREAKPOINT = Number(
  buildCriticalCSS().match(
    /@media \(min-width:(\d+(?:\.\d+)?)px\)\{\n\s*\[data-testid="places-compact-bar"\]/,
  )?.[1],
)

let mockWidth = 0
let mockParams: Record<string, string> = {}

jest.mock('expo-router', () => ({
  Link: require('../helpers/expoRouterMock').mockExpoRouterLink,
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: jest.fn(), setParams: jest.fn() }),
  useIsFocused: () => true,
  usePathname: () => '/places',
  useFocusEffect: () => undefined,
}))

jest.mock('@/hooks/useResponsive', () => ({
  useResponsiveWidth: () => mockWidth,
  useResponsive: () => ({ width: mockWidth, isPhone: false, isLargePhone: false }),
}))

jest.mock('@/api/places', () => ({ fetchPlacesCatalogCategoryGroups: jest.fn(async () => ({})),
  fetchPlacesCatalog: jest.fn() }))

jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: () => null }))
jest.mock('@/components/common/ContributionBanner', () => ({ __esModule: true, default: () => null }))
jest.mock('@/utils/externalLinks', () => ({ openExternalUrlInNewTab: jest.fn() }))

jest.mock('@/ui/paper', () => {
  const React = require('react')
  const { View, Text, Pressable } = require('react-native')
  const Menu = ({ children, anchor }: any) => (
    <View>
      {anchor}
      {children}
    </View>
  )
  Menu.Item = ({ title, onPress }: any) => (
    <Pressable accessibilityRole="button" onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  )
  return { Menu }
})

const catalogPage: PlacesCatalogPage = {
  count: 0,
  places: [],
  categoryFacets: [],
  countryFacets: [],
}

const webRoots = createRootRegistry()
const webQueryClients: ReturnType<typeof createQueryWrapper>['queryClient'][] = []
const renderWebScreen = async () => {
  const root = webRoots.createRoot()
  const { Wrapper, queryClient } = createQueryWrapper()
  webQueryClients.push(queryClient)
  await domAct(() => root.render(<Wrapper><PlacesScreen /></Wrapper>))
  return root
}
afterEach(async () => {
  await webRoots.cleanup()
  webQueryClients.splice(0).forEach((client) => client.clear())
})

// #1334: статический HTML `/places` не знает ширину окна (SSR-снимок даёт 0) и
// раньше рисовал только desktop-шапку. На мобильном компактная панель поиска
// появлялась после гидратации и опускала ScrollView каталога с y=64 на y=179 —
// CLS 0,537 в 5 прогонах из 5. Контракт: до измерения на web в разметке есть ОБЕ
// шапки, а выбирает между ними критический CSS (см. criticalCSSBuilder.test.ts).
describe('PlacesScreen pre-hydration chrome', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(fetchPlacesCatalog as jest.Mock).mockResolvedValue(catalogPage)
    ;(Platform as unknown as { OS: string }).OS = 'web'
    mockWidth = 0
    mockParams = {}
  })

  it('renders both catalog headers while the width is unknown', async () => {
    // act flushes the catalog query. An already resolved empty page replaces
    // the skeleton grid; the pre-hydration shell is the in-flight loading tree.
    let releaseCatalog!: (page: PlacesCatalogPage) => void
    const pendingCatalog = new Promise<PlacesCatalogPage>((resolve) => {
      releaseCatalog = resolve
    })
    ;(fetchPlacesCatalog as jest.Mock).mockImplementation(() => pendingCatalog)
    try {
      const root = await renderWebScreen()
      const { getByTestId } = within(root.container)

      expect(getByTestId('places-compact-bar')).toBeTruthy()
      expect(getByTestId('places-topbar')).toBeTruthy()
      expect(getByTestId('places-sidebar')).toBeTruthy()
      expect(getByTestId('places-main')).toBeTruthy()
      expect(getByTestId('places-cards-grid')).toBeTruthy()
      const layout = getByTestId('places-layout')
      expect(layout.props.dataSet).toMatchObject({ placesPrehydration: 'true' })
      expect(StyleSheet.flatten(layout.props.style)).toMatchObject({
        minHeight: 'calc(100vh - 168px)',
      })
    } finally {
      await domAct(async () => {
        releaseCatalog(catalogPage)
      })
    }
  })

  // #3387: route intent can commit while persistence still blocks fetching.
  // This is a real pending/idle query, not a settled empty catalog.
  it.each([{}, { category: '' }, { category: 'Замок' }])(
    'keeps the pending catalog grid mounted through restoration for %j',
    async (params) => {
      mockParams = params
      let releaseCatalog!: (page: PlacesCatalogPage) => void
      const pendingCatalog = new Promise<PlacesCatalogPage>((resolve) => { releaseCatalog = resolve })
      jest.mocked(fetchPlacesCatalog).mockImplementation(() => pendingCatalog)
      const queryClient = new QueryClient()
      webQueryClients.push(queryClient)
      const root = webRoots.createRoot()
      const tree = (restoring: boolean) => (
        <QueryClientProvider client={queryClient}>
          <IsRestoringProvider value={restoring}><PlacesScreen /></IsRestoringProvider>
        </QueryClientProvider>
      )
      try {
        await domAct(() => root.render(tree(true)))
        const screen = within(root.container)
        const query = queryClient.getQueryCache().findAll({ queryKey: ['places-catalog', 'list'] }).at(-1)
        expect(query?.state).toMatchObject({ status: 'pending', fetchStatus: 'idle', data: undefined })
        expect(fetchPlacesCatalog).not.toHaveBeenCalled()
        const grid = screen.getByTestId('places-cards-grid')
        const geometry = StyleSheet.flatten(grid.props.style)
        expect(screen.queryByTestId('empty-state')).toBeNull()
        expect(screen.getByTestId('places-results-meta').props.children).toBe('Загружаем подборку...')

        await domAct(() => root.render(tree(false)))
        expect(fetchPlacesCatalog).toHaveBeenCalledTimes(1)
        expect(screen.getByTestId('places-cards-grid')).toBe(grid)
        expect(StyleSheet.flatten(screen.getByTestId('places-cards-grid').props.style)).toEqual(geometry)

        mockWidth = 390
        await domAct(() => root.render(tree(false)))
        expect(screen.getByTestId('places-cards-grid')).toBe(grid)
        await domAct(() => { releaseCatalog(catalogPage) })
        await screen.findByTestId('empty-state')
        expect(screen.queryByTestId('places-cards-grid')).toBeNull()
      } finally {
        await domAct(() => { releaseCatalog(catalogPage) })
      }
    },
  )

  it('keeps only the compact bar once a phone width is measured', async () => {
    mockWidth = 412
    const root = await renderWebScreen()
    const { getByTestId, queryByTestId } = within(root.container)

    expect(getByTestId('places-compact-bar')).toBeTruthy()
    expect(queryByTestId('places-topbar')).toBeNull()
    expect(queryByTestId('places-sidebar')).toBeNull()
    const layout = getByTestId('places-layout')
    expect(layout.props.dataSet).not.toHaveProperty('placesPrehydration')
    expect(StyleSheet.flatten(layout.props.style)).toMatchObject({
      minHeight: 'calc(100vh - 179px)',
    })
  })

  it('keeps only the desktop top bar once a wide width is measured', async () => {
    mockWidth = 1280
    const root = await renderWebScreen()
    const { getByTestId, queryByTestId } = within(root.container)

    expect(getByTestId('places-topbar')).toBeTruthy()
    expect(queryByTestId('places-compact-bar')).toBeNull()
  })

  // Критический CSS и React переключают шапку на одном пороге. Тогда кадр до
  // и после гидратации совпадает; иначе возвращается прыжок каталога на 115 px.
  it('switches headers exactly at the breakpoint declared in the critical CSS', async () => {
    expect(Number.isFinite(COMPACT_BREAKPOINT)).toBe(true)
    expect(buildCriticalCSS()).toContain(`@media (width < ${COMPACT_BREAKPOINT}px){`)

    mockWidth = COMPACT_BREAKPOINT - 1
    const compactRoot = await renderWebScreen()
    const compact = within(compactRoot.container)
    expect(compact.getByTestId('places-compact-bar')).toBeTruthy()
    expect(compact.queryByTestId('places-topbar')).toBeNull()
    await domAct(() => compactRoot.unmount())

    mockWidth = COMPACT_BREAKPOINT
    const wideRoot = await renderWebScreen()
    const wide = within(wideRoot.container)
    expect(wide.getByTestId('places-topbar')).toBeTruthy()
    expect(wide.queryByTestId('places-compact-bar')).toBeNull()
  })

  // На native ширина известна с первого кадра, гидратации нет — второй шапки
  // там быть не должно, иначе экран получит лишний дубль поиска.
  it('never doubles the header on native', async () => {
    ;(Platform as unknown as { OS: string }).OS = 'android'
    mockWidth = 0
    mockParams = {}
    const { queryByTestId } = await render(<PlacesScreen />, { wrapper: createQueryWrapper().Wrapper })

    expect(queryByTestId('places-compact-bar')).toBeNull()
  })
})


describe('Places URL state hydration parity (#2240)', () => {
  it.each<Record<string, string>>([
    { category: 'Замок' }, { category: '' }, { q: 'замок' }, { country: 'by' },
    { q: 'замок', category: 'Замок', country: 'by' }, { q: 'библиотека', category: '', country: 'by' },
  ])('hydrates a neutral SSG frame before committing %j', async (params) => {
    Platform.OS = 'web'
    jest.useFakeTimers()
    const requests = jest.mocked(fetchPlacesCatalog)
    requests.mockReset().mockResolvedValue(catalogPage)
    const frames: string[] = []
    const client = new QueryClient()
    function Probe() {
      const state = usePlacesCatalogController({ isCompact: true, isWide: false, hasMeasuredWidth: true })
      const frame = JSON.stringify([state.query, state.selectedCategories, state.selectedCountry, state.activeCategoryTitle, state.showCategoryScope, state.isInitialLoading, state.scopeStatus])
      useLayoutEffect(() => { frames.push(frame) }, [frame])
      return <span>{frame}</span>
    }
    const tree = () => <QueryClientProvider client={client}><Probe /></QueryClientProvider>
    mockParams = {}
    const html = renderToString(tree())
    expect(requests).not.toHaveBeenCalled()
    mockParams = params
    const container = document.createElement('div')
    container.innerHTML = html
    const neutralText = container.textContent
    const errors: unknown[] = []
    let root: Root | undefined
    try {
      await domAct(async () => { root = hydrateRoot(container, tree(), { onRecoverableError: (error) => errors.push(error) }) })
      expect(frames[0]).toBe(neutralText)
      expect(errors).toEqual([])
      if (params.q) expect(requests).not.toHaveBeenCalled()
      await domAct(async () => { await jest.advanceTimersByTimeAsync(400) })
      await domAct(async () => { await jest.advanceTimersByTimeAsync(1) })
      expect(requests.mock.calls[0][0]).toMatchObject({
        ...(params.q ? { q: params.q } : {}),
        ...(params.category ? { categories: ['43'] } : {}),
        ...(params.country ? { country: params.country } : {}),
      })
      expect(requests.mock.calls[0][0].perPage).toBe(20)
      if (params.q && !params.category) expect(requests.mock.calls[0][0].categories).toBeUndefined()
      expect(errors).toEqual([])
    } finally {
      await domAct(async () => { root?.unmount() })
      client.clear()
      jest.useRealTimers()
      mockParams = {}
    }
  })
})
