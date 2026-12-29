/**
 * #2184: что видит человек, когда каталог мест не ответил. Повтор запроса —
 * только ручная кнопка: молчаливые повторы после таймаута множили нагрузку на
 * бэкенд, который брошенный запрос всё равно досчитывает.
 */
import { act } from 'react'
import { waitFor, within } from '@testing-library/react-native'
import { createRootRegistry } from '../helpers/rawRootLifecycle'
import { StyleSheet, Platform } from 'react-native'
import { createQueryWrapper } from '../helpers/testQueryClient'
import PlacesScreen from '@/screens/tabs/PlacesScreen'
import { fetchPlacesCatalog } from '@/api/places'
import type { PlacesCatalogPage } from '@/utils/placesCatalog'
import { i18n } from '@/i18n'

let mockParams: Record<string, string> = {}
const mockSetParams = jest.fn()
const mockReplace = jest.fn()

jest.mock('expo-router', () => ({
  Link: require('../helpers/expoRouterMock').mockExpoRouterLink,
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: jest.fn(), setParams: mockSetParams, replace: mockReplace }),
  useIsFocused: () => true,
  useFocusEffect: () => undefined,
}))

jest.mock('@/components/places/CatalogSpatialMap', () => {
  const { Text } = require('react-native') as typeof import('react-native')
  return { __esModule:true, default: ({ filters }: {filters:unknown}) =>
    <Text testID="spatial-map-filters">{JSON.stringify(filters)}</Text> }
})

jest.mock('@/api/places', () => ({
  fetchPlacesCatalogCategoryGroups: jest.fn(async () => ({})),
  fetchPlacesCatalog: jest.fn(),
}))
jest.mock('@/utils/pointCategoryDictionaryQuery', () => ({
  fetchPointCategoryDictionary: jest.fn(async () => [
    { id: '43', name: 'Замок' }, { id: '84', name: 'Озеро' }, { id: '33', name: 'Дворец' },
  ]),
}))

jest.mock('@/components/seo/LazyInstantSEO', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/components/common/ContributionBanner', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('@/utils/externalLinks', () => ({
  ...jest.requireActual('@/utils/externalLinks'),
  openExternalUrlInNewTab: jest.fn(() => Promise.resolve(true)),
}))

jest.mock('@/ui/paper', () => {
  const React = require('react')
  const { View, Text, Pressable } = require('react-native')

  const Menu = ({ children, anchor, visible }: any) => (
    <View>
      {anchor}
      {visible && children}
    </View>
  )

  Menu.Item = ({ title, onPress, accessibilityState }: any) => (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={accessibilityState} onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  )

  return { Menu }
})

const mockedFetch = fetchPlacesCatalog as jest.MockedFunction<typeof fetchPlacesCatalog>

const makePlace = (index: number): PlacesCatalogPage['places'][number] => ({
  id: `place-${index}`,
  travelId: null,
  relatedTravelId: null,
  title: `Место ${index}`,
  category: 'Замок',
  categoryId: 43,
  country: 'Беларусь',
  countryCode: 'by',
  latNumber: 53.9,
  lngNumber: 27.56,
  coord: '53.9,27.56',
  lat: '53.9',
  lng: '27.56',
  address: `Минск ${index}, Беларусь`,
  categoryName: 'Замок',
  travelImageThumbUrl: '',
  urlTravel: '/travels/x',
  searchText: 'место',
  rating: null,
  placeholderColor: null,
  placeholderBlurhash: null,
})

const makePage = (from: number, size: number): PlacesCatalogPage => ({
  count: 4,
  places: Array.from({ length: size }, (_, index) => makePlace(from + index)),
  categoryFacets: [{ id: 43, name: 'Замок', count: 4 }],
  countryFacets: [{ id: null, name: 'Беларусь', count: 4 }],
})

const timeoutError = () =>
  Object.assign(new Error('Превышено время ожидания (15000ms). Попробуйте позже.'), { name: 'TimeoutError' })

const webRoots = createRootRegistry()
const queryClients: ReturnType<typeof createQueryWrapper>['queryClient'][] = []
const renderWebScreen = async () => {
  const root = webRoots.createRoot()
  const { Wrapper, queryClient } = createQueryWrapper()
  queryClients.push(queryClient)
  await act(() => root.render(<Wrapper><PlacesScreen /></Wrapper>))
  return root
}
afterEach(async () => {
  await webRoots.cleanup()
  queryClients.splice(0).forEach((client) => client.clear())
})

describe('PlacesScreen — состояния загрузки каталога (#2184)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockParams = { category: '' }
    ;(Platform as any).OS = 'web'
    window.history.replaceState(null, '', '/places')
  })

  it('shows all server sort choices and updates the selected label when the locale changes', async () => {
    mockedFetch.mockResolvedValue(makePage(1, 4))
    const root = await renderWebScreen()
    const screen = within(root.container)
    const trigger = () => screen.getByTestId('places-sort-select')
    try {
      await screen.findByTestId('places-card-place-1')
      expect(trigger().props['aria-haspopup']).toBe('menu')
      await act(() => trigger().props.onPress())
      for (const label of ['По умолчанию', 'По рейтингу', 'По названию', 'По числу оценок', 'По числу статей']) {
        expect(screen.getByRole('button', { name: label })).toBeTruthy()
      }
      await act(() => screen.getByRole('button', { name: 'По числу оценок' }).props.onPress())
      await waitFor(() => expect(mockedFetch).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, sort: 'rating_count' }), expect.any(AbortSignal),
      ))
      expect(trigger().props.accessibilityLabel).toBe('Выбрать сортировку · По числу оценок')
      expect(trigger().props.accessibilityState.expanded).toBe(false)
      await act(() => i18n.changeLanguage('en'))
      expect(trigger().props.accessibilityLabel).toBe('Choose sort order · By number of ratings')
      await act(() => trigger().props.onPress())
      expect(screen.getByRole('button', { name: 'By number of ratings' }).props.accessibilityState.checked).toBe(true)
    } finally {
      await act(() => i18n.changeLanguage('ru'))
    }
  })

  it('offers category expansion and general reset only for a settled filtered result', async () => {
    mockParams = { category: 'Замок,Озеро,Дворец', q: 'Библиотека', country: 'by' }
    mockedFetch.mockImplementation(async ({ categories }) =>
      categories ? { ...makePage(1, 0), count: 0 } : makePage(1, 4),
    )
    const root = await renderWebScreen()
    const screen = within(root.container)
    const expand = { name: 'Искать во всех категориях' }
    await screen.findByRole('button', expand)
    await waitFor(() => expect(screen.getByTestId('places-results-title').props.children).toMatch(/Замок.*Озеро.*Дворец/))
    expect(screen.getByTestId('empty-state-secondary-action').props.accessibilityLabel).toBe('Сбросить фильтры')

    const search = screen.getAllByLabelText('Найти место')[0]
    await act(() => search.props.onChangeText('Национальная библиотека'))
    expect(screen.queryByRole('button', expand)).toBeNull()
    expect(screen.queryByTestId('empty-state')).toBeNull()

    const expandAction = await screen.findByRole('button', expand)
    await act(() => expandAction.props.onPress())
    expect(await screen.findByTestId('places-card-place-1')).toBeTruthy()
    expect(screen.getByTestId('places-results-title').props.children).toBe('Все категории')
    expect(mockSetParams.mock.calls).toEqual([[{ q: 'Национальная библиотека' }], [{ category: '' }]])
  })

  it('offers to clear only the country from an empty search result', async () => {
    mockParams = { q: 'Криницы', category: '', country: 'pl', sort: 'name' }
    window.history.replaceState(null, '', '/places?q=Криницы&category=&country=pl&sort=name')
    mockedFetch.mockImplementation(async ({ country }) =>
      country === 'pl' ? { ...makePage(1, 0), count: 0 } : makePage(1, 4),
    )
    const root = await renderWebScreen()
    const screen = within(root.container)
    const action = await screen.findByRole('button', { name: 'Искать во всех странах' })
    expect(screen.getByTestId('empty-state-secondary-action').props.accessibilityLabel).toBe('Сбросить фильтры')

    await act(() => action.props.onPress())

    expect(await screen.findByTestId('places-card-place-1')).toBeTruthy()
    expect(mockReplace).toHaveBeenLastCalledWith('/places?q=%D0%9A%D1%80%D0%B8%D0%BD%D0%B8%D1%86%D1%8B&category=&sort=name')
    expect(mockedFetch.mock.calls.some(([params]) =>
      params.perPage === 20 && params.q === 'Криницы' && params.country === undefined && params.sort === 'name',
    )).toBe(true)
  })

  it('таймаут первой загрузки: блок ошибки с честным текстом и ручным «Повторить»', async () => {
    mockedFetch.mockRejectedValueOnce(timeoutError())
    mockedFetch.mockResolvedValue(makePage(1, 4))

    const root = await renderWebScreen()
    const { findByText, findByTestId, getByText } = within(root.container)

    expect(await findByText('Не удалось загрузить места')).toBeTruthy()
    expect(getByText(/Сервер не отвечает/)).toBeTruthy()
    expect(mockedFetch).toHaveBeenCalledTimes(1)
    const meta = await findByTestId('places-results-meta')
    expect(meta.props.children).toBe('\u00a0')
    expect(meta.props.numberOfLines).toBe(1)
    const metaStyle = StyleSheet.flatten(meta.props.style)
    expect(metaStyle.minHeight).toBe(metaStyle.lineHeight)

    const retry = await findByTestId('empty-state-action')
    await act(() => retry.props.onPress())

    expect(await findByTestId('places-card-place-1')).toBeTruthy()
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect((await findByTestId('places-results-meta')).props.children).toBe('4 места')
    expect(StyleSheet.flatten((await findByTestId('places-results-meta')).props.style)).toEqual(metaStyle)
  })

  it('сбой дозагрузки: карточки остаются, подвал показывает ошибку и «Повторить»', async () => {
    mockedFetch.mockImplementation(async (params) => {
      if (params.page === 1) return makePage(1, 2)
      throw timeoutError()
    })

    const root = await renderWebScreen()
    const { findByText, findByTestId, getByTestId, getByRole, queryByTestId, queryByText } = within(root.container)

    expect(await findByTestId('places-card-place-2')).toBeTruthy()
    // #5531: пока каталог догружается сам, под списком нет ни кнопки, ни подвала.
    expect(queryByTestId('places-load-more')).toBeNull()
    expect(getByTestId('places-next-page')).toBeTruthy()
    await act(() => getByTestId('places-cards-grid').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 1200, height: 550 } } }))

    expect(await findByText('Повторить')).toBeTruthy()
    expect(getByTestId('places-load-more')).toBeTruthy()
    expect(queryByText('Не удалось загрузить места')).toBeTruthy()
    // Загруженные карточки не заменяются блоком ошибки на весь список.
    expect(getByTestId('places-card-place-1')).toBeTruthy()
    expect(mockedFetch).toHaveBeenCalledTimes(2)

    mockedFetch.mockImplementation(async () => makePage(3, 2))
    expect(await findByText('Повторить')).toBeTruthy()
    await act(() => getByRole('button', { name: 'Повторить' }).props.onPress())

    expect(await findByTestId('places-card-place-4')).toBeTruthy()
    // Повторилась одна несостоявшаяся страница, первая заново не запрашивалась.
    expect(mockedFetch).toHaveBeenCalledTimes(3)
    expect(mockedFetch.mock.calls[2][0]).toMatchObject({ page: 2 })
    // #3687: после последней страницы подвал остаётся итогом «показано N из N»
    // — цель фокуса вместо исчезнувшей кнопки, — но кнопки в нём больше нет.
    await waitFor(() => expect(queryByText('Повторить')).toBeNull())
    expect(queryByText('Показать ещё')).toBeNull()
    expect(getByTestId('places-load-more-status').props.children).toBe('Показано 4 из 4')
    expect(queryByTestId('places-load-more')).toBeTruthy()
  })
})


it('loading, legitimate empty success and refreshing keep the same reserved meta line without stale counts', async () => {
  mockedFetch.mockReset()
  ;(Platform as any).OS = 'web'
  jest.useFakeTimers()
  let resolveInitial!: (page: PlacesCatalogPage) => void
  let resolveRefresh!: (page: PlacesCatalogPage) => void
  const initialRequest = new Promise<PlacesCatalogPage>((resolve) => { resolveInitial = resolve })
  const refreshRequest = new Promise<PlacesCatalogPage>((resolve) => { resolveRefresh = resolve })
  mockedFetch.mockReturnValueOnce(initialRequest).mockReturnValueOnce(refreshRequest)
  let root: Awaited<ReturnType<typeof renderWebScreen>> | undefined
  try {
    root = await renderWebScreen()
    const screen = within(root.container)
    const initial = screen.getByTestId('places-results-meta')
    const geometry = StyleSheet.flatten(initial.props.style)
    expect(initial.props.children).toBe('Загружаем подборку...')
    await act(async () => { resolveInitial({ ...makePage(1, 0), count: 0 }); await jest.advanceTimersByTimeAsync(1) })
    await act(async () => { await jest.advanceTimersByTimeAsync(1) })
    expect(screen.getByTestId('places-results-meta').props.children).toBe('0 мест')
    const searchInput = screen.getAllByLabelText('Найти место')[0]
    await act(() => searchInput.props.onChangeText('замок'))
    expect(screen.getByTestId('places-results-meta').props.children).toBe('Загружаем подборку...')
    expect(screen.getByTestId('places-results-meta').props.numberOfLines).toBe(1)
    expect(StyleSheet.flatten(screen.getByTestId('places-results-meta').props.style)).toEqual(geometry)
    expect(geometry.minHeight).toBe(geometry.lineHeight)
    await act(async () => { await jest.advanceTimersByTimeAsync(400) })
    expect(mockedFetch).toHaveBeenCalledTimes(2)
    expect(mockedFetch.mock.calls[1][0]).toMatchObject({ q: 'замок' })
    await act(async () => { resolveRefresh({ ...makePage(1, 0), count: 0 }); await jest.advanceTimersByTimeAsync(1) })
    await act(async () => { await jest.advanceTimersByTimeAsync(1) })
    expect(screen.getByTestId('places-results-meta').props.children).toBe('0 мест')
  } finally {
    // Settle both controlled requests even after a failed loading assertion.
    resolveInitial({ ...makePage(1, 0), count: 0 })
    resolveRefresh({ ...makePage(1, 0), count: 0 })
    await act(async () => { await Promise.resolve() })
    await webRoots.cleanup()
    queryClients.splice(0).forEach((client) => client.clear())
    jest.useRealTimers()
  }
})

describe('Places map uses dedicated bounded spatial transport (#4633)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(Platform as {OS: string}).OS = 'web'
    mockParams = { view: 'map', q: 'Криницы %2F', country: 'by', category: '43,Лес%20парк', sort: 'rating' }
    window.history.replaceState(null, '', '/places?view=map')
  })
  it('uses the exact committed scope without requesting catalog card pages', async () => {
    const root = await renderWebScreen()
    const screen = within(root.container)
    await waitFor(() => expect(screen.getByTestId('spatial-map-filters')).toHaveTextContent(JSON.stringify({q:'Криницы %2F',country:'by',categories:['43','Лес парк']})))
    expect(mockedFetch).not.toHaveBeenCalled()
    expect(screen.queryByTestId('places-category-search-input')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Показать ещё' })).toBeNull()
  })
  it('direct map entry has full catalog scope, not implicit starter categories', async () => {
    mockParams={view:'map'}
    const root=await renderWebScreen()
    await waitFor(()=>expect(within(root.container).getByTestId('spatial-map-filters')).toHaveTextContent(JSON.stringify({q:'',country:null,categories:[]})))
    expect(mockedFetch).not.toHaveBeenCalled()
  })

  it('rejects comma category shared URL instead of issuing a broadened read', async () => {
    mockParams={...mockParams,category:'Лес%2C%20парк'}
    const root=await renderWebScreen()
    await waitFor(()=>expect(within(root.container).getByText('Не удалось восстановить фильтры карты')).toBeTruthy())
    expect(mockedFetch).not.toHaveBeenCalled()
    expect(within(root.container).queryByTestId('spatial-map-filters')).toBeNull()
  })
  it('shows a real invalid state and does not broaden malformed shared filters', async () => {
    mockParams = { ...mockParams, q: 'x'.repeat(257) }
    const root = await renderWebScreen()
    const screen = within(root.container)
    await waitFor(() => expect(screen.getByText('Не удалось восстановить фильтры карты')).toBeTruthy())
    expect(mockedFetch).not.toHaveBeenCalled()
  })
})
