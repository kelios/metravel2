import React from 'react'
import { act, render, fireEvent, waitFor, within } from '@testing-library/react-native'
import FiltersPanel, { FiltersProvider as PanelFiltersProvider } from '@/components/MapPage/FiltersPanel'
import { FiltersPanelComponent, FiltersProviderComponent } from '@/hooks/map/mapFiltersPanelLoader.web'
import { MapMobileLayersPopover } from '@/components/MapPage/MapMobile/MapMobileLayersPopover'
import { getThemedColors, ThemeProvider } from '@/hooks/useTheme'
import { FiltersProvider } from '@/context/MapFiltersContext'
import type { RoutePoint } from '@/types/route'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAddressSearchQuery } from '@/api/addressSearch'
import { useDepartureOriginStore } from '@/stores/departureOriginStore'
import * as webFocusRecovery from '@/utils/webFocusRecovery'

jest.mock('expo-router', () => {
  const mocks = require('@/__tests__/helpers/expoRouterMock')
  return {
    Link: mocks.mockExpoRouterLink,
    router: mocks.mockExpoRouterSingleton,
    useRouter: mocks.mockUseRouter,
    usePathname: () => '/map',
    useLocalSearchParams: () => ({}),
    useIsFocused: () => true,
  }
})

// #4449: поиск города в панели идёт в свой шлюз адресного поиска.
jest.mock('@/api/addressSearch', () => ({
  ...jest.requireActual('@/api/addressSearch'),
  useAddressSearchQuery: jest.fn(),
}))
const mockGeocode = jest.mocked(useAddressSearchQuery)
const gatewayCity = (name: string, label: string, lat: number, lng: number, category = 'place=town') => ({
  id: '0', label, name, street: null, locality: null, countryCode: null, layer: 'city', category, lat, lng,
})

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native')
  return {
    ...RN,
    useWindowDimensions: () => ({ width: 1024, height: 768 }),
    Platform: { OS: 'web', select: jest.fn((obj) => obj.web || obj.default) },
  }
})

const mockFilters = {
  categories: [
    { id: 1, name: 'Музеи' },
    { id: 2, name: 'Парки' },
  ],
  categoryTravelAddress: [
    { id: 1, name: 'Музеи' },
    { id: 2, name: 'Парки' },
  ],
  radius: [
    { id: '60', name: '60' },
    { id: '100', name: '100' },
  ],
  address: '',
}

const mockFilterValue = {
  categories: [],
  categoryTravelAddress: [],
  radius: '60',
  address: '',
  searchQuery: '',
}

const makePoint = (
  id: string,
  lat: number,
  lng: number,
  type: RoutePoint['type']
): RoutePoint => ({
  id,
  coordinates: { lat, lng },
  address: '',
  type,
  timestamp: Date.now(),
})

const defaultProps = {
  filters: mockFilters,
  filterValue: mockFilterValue,
  onFilterChange: jest.fn(),
  onTextFilterChange: jest.fn(),
  resetFilters: jest.fn(),
  travelsData: [],
  filteredTravelsData: [],
  isMobile: false,
  closeMenu: jest.fn(),
  mode: 'radius' as const,
  setMode: jest.fn(),
  transportMode: 'car' as const,
  setTransportMode: jest.fn(),
  startAddress: '',
  endAddress: '',
  routeDistance: null,
  routePoints: [],
  onBuildRoute: jest.fn(),
  routeHintDismissed: false,
  onRouteHintDismiss: jest.fn(),
  onAddressSelect: jest.fn(),
  onAddressClear: jest.fn(),
  routingLoading: false,
  routingError: null,
  mapUiApi: null,
  userLocation: null,
  onPlaceSelect: jest.fn(),
  onOpenList: jest.fn(),
}

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

const renderWithTheme = async (ui: React.ReactNode, contextProps: any = defaultProps) => {
  const queryClient = createQueryClient()
  return await render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <FiltersProvider {...contextProps}>{ui}</FiltersProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

describe('FiltersPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGeocode.mockReturnValue({ data: [], isFetching: false, isPending: false, isError: false, refetch: jest.fn() } as any)
  })

  it('resolves both deferred controls against the original provider identity', async () => {
    expect(PanelFiltersProvider).toBe(FiltersProvider)
    const queryClient = createQueryClient()
    const view = await render(
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <React.Suspense fallback={null}>
            <FiltersProviderComponent {...defaultProps} routeDuration={null}>
              <FiltersPanelComponent />
            </FiltersProviderComponent>
          </React.Suspense>
        </ThemeProvider>
      </QueryClientProvider>
    )
    await waitFor(() => expect(view.getByTestId('filters-panel')).toBeTruthy())
    expect(view.getByText('Радиус')).toBeTruthy()
    expect(view.getByText('Маршрут')).toBeTruthy()
    view.unmount()
    queryClient.clear()
  })

  it('renders correctly', async () => {
    const { getByTestId, getByText } = await renderWithTheme(<FiltersPanel />)
    expect(getByTestId('filters-panel')).toBeTruthy()
    expect(getByText('Радиус')).toBeTruthy()
    expect(getByText('Маршрут')).toBeTruthy()
  })

  it('shows the search scope and expands a settled empty search without clearing its text', async () => {
    const { getByText, getByTestId } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      filterValue: { ...mockFilterValue, searchQuery: 'Мирский замок' },
      placeSearch: { scope: '60 км от Минска', status: 'empty', retry: jest.fn() },
    })
    expect(getByText('Область поиска · 60 км от Минска')).toBeTruthy()
    expect(getByText('В этой области совпадений нет.')).toBeTruthy()
    await fireEvent.press(getByTestId('map-place-search-expand-radius'))
    expect(defaultProps.onFilterChange).toHaveBeenCalledTimes(1)
    expect(defaultProps.onFilterChange).toHaveBeenCalledWith('radius', '100')
    expect(getByTestId('map-search-input').props.value).toBe('Мирский замок')
  })

  // #3567: панель отдаёт город целиком (с подписью геокодера); снять текст
  // «Что ищем» и сделать город точкой отсчёта — дело экрана (selectCity).
  it('recovers web focus when a city search starts and after a verified result is selected', async () => {
    const select = jest.fn()
    const recoverFocus = jest.spyOn(webFocusRecovery, 'recoverWebFocus')
    mockGeocode.mockReturnValue({
      data: [gatewayCity('Несвиж', 'Несвиж, Беларусь', 53.218, 26.677)],
      isFetching: false, isPending: false, isError: false, refetch: jest.fn(),
    } as any)
    const { getByTestId, queryByTestId } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      filterValue: { ...mockFilterValue, searchQuery: 'Несвиж' },
      placeSearch: {
        scope: '50 км от Минска', status: 'empty', retry: jest.fn(),
        selectCity: select,
      },
    })
    const frames: FrameRequestCallback[] = []
    const animationFrame = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return 1
    })
    const runFrames = async () => act(() => frames.splice(0).forEach((callback) => callback(0)))
    try {
      expect(select).not.toHaveBeenCalled()
      await fireEvent.press(getByTestId('map-city-search-start'))
      expect(queryByTestId('map-city-search-start')).toBeNull()
      await runFrames()
      expect(recoverFocus).toHaveBeenCalledTimes(1)

      await fireEvent.press(getByTestId('map-city-search-result-0'))
      expect(select).toHaveBeenCalledWith({ lat: 53.218, lng: 26.677, label: 'Несвиж, Беларусь' })
      await runFrames()
      expect(recoverFocus).toHaveBeenCalledTimes(2)
    } finally {
      animationFrame.mockRestore()
      recoverFocus.mockRestore()
    }
  })

  it('shows the departure city as its own condition and clears it on request', async () => {
    useDepartureOriginStore.getState().setOrigin({ name: 'Kraków', lat: 50.06143, lng: 19.93658 })
    try {
      const { getByTestId, queryByTestId } = await renderWithTheme(<FiltersPanel />)
      await waitFor(() => expect(getByTestId('departure-origin-name').props.children).toBe('Kraków'))
      // «Что ищем» не наследует имя города.
      expect(getByTestId('map-search-input').props.value).toBe('')
      await fireEvent.press(getByTestId('departure-origin-clear'))
      expect(useDepartureOriginStore.getState().origin).toBeNull()
      await waitFor(() => expect(queryByTestId('departure-origin-name')).toBeNull())
      expect(getByTestId('departure-origin-choose')).toBeTruthy()
    } finally {
      useDepartureOriginStore.getState().setOrigin(null)
    }
  })

  it('hands a city chosen in «Откуда едем» to the screen, not to the text filter', async () => {
    const select = jest.fn()
    mockGeocode.mockReturnValue({
      data: [gatewayCity('Kraków', 'Kraków, Polska', 50.06, 19.94, 'place=city')],
      isFetching: false, isPending: false, isError: false, refetch: jest.fn(),
    } as any)
    const { getByTestId } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      selectDepartureCity: select,
    })
    // Геокодер ограничен одним запросом в интервал на весь модуль: прошлые тесты его заняли.
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60 * 60 * 1000)
    try {
      await fireEvent.press(getByTestId('departure-origin-choose'))
      await fireEvent.changeText(getByTestId('departure-origin-input'), 'Kraków')
      await fireEvent.press(getByTestId('departure-origin-search'))
      await fireEvent.press(getByTestId('departure-origin-result-0'))
    } finally {
      now.mockRestore()
    }
    expect(select).toHaveBeenCalledWith(expect.objectContaining({ lat: 50.06, lng: 19.94, label: 'Kraków, Polska' }))
    expect(useDepartureOriginStore.getState().origin).toBeNull()
  })

  // Регрессия: упавший поиск мест вдоль маршрута выглядел пустой картой без сообщения.
  it('shows a failed search along the route with a retry in the route panel', async () => {
    const retry = jest.fn()
    const { getByTestId, getByText } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      mode: 'route',
      routeSearch: { retry },
    })
    expect(getByTestId('route-places-search-error')).toBeTruthy()
    expect(getByText('Не удалось загрузить результаты.')).toBeTruthy()
    await fireEvent.press(getByTestId('route-places-search-retry'))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('exposes the existing quest map as an internal discovery link', async () => {
    const { getByTestId } = await renderWithTheme(<FiltersPanel />)
    const link = getByTestId('map-quests-map-link')
    expect(link.props.href).toBe('/quests/map')
    expect(link.props.accessibilityRole).toBe('link')
  })

  it.each([
    ['pending', 'Ищем места…'],
    ['error', 'Не удалось загрузить результаты.'],
  ])('does not show a zero-result message during %s', async (status, message) => {
    const retry = jest.fn()
    const { getByText, queryByText } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      filterValue: { ...mockFilterValue, searchQuery: 'Мирский замок' },
      placeSearch: { scope: '60 км от Минска', status, retry },
    })
    expect(getByText(message)).toBeTruthy()
    expect(queryByText('В этой области совпадений нет.')).toBeNull()
    expect(queryByText('Ничего не нашлось')).toBeNull()
    if (status === 'error') {
      await fireEvent.press(getByText('Повторить поиск'))
      expect(retry).toHaveBeenCalledTimes(1)
    }
  })

  it('shows reset button when filters are active', async () => {
    const propsWithFilters = {
      ...defaultProps,
      filterValue: {
        ...mockFilterValue,
        categoryTravelAddress: ['Музеи'],
      },
    }
    const { getByTestId } = await renderWithTheme(<FiltersPanel />, propsWithFilters)
    // Radius mode: the footer reset is named for what it resets — on the
    // desktop branch it is the panel's only reset (#2217). The empty state
    // carries a second reset with the same name, hence the footer scope.
    expect(within(getByTestId('filters-panel-footer')).getByLabelText('Сбросить фильтры')).toBeTruthy()
  })

  it('calls resetFilters when reset button is pressed', async () => {
    const propsWithFilters = {
      ...defaultProps,
      filterValue: {
        ...mockFilterValue,
        categoryTravelAddress: ['Музеи'],
      },
    }
    const { getByTestId } = await renderWithTheme(<FiltersPanel />, propsWithFilters)
    const resetButton = within(getByTestId('filters-panel-footer')).getByLabelText('Сбросить фильтры')
    await fireEvent.press(resetButton)
    expect(defaultProps.resetFilters).toHaveBeenCalled()
  })

  it('switches between radius and route modes', async () => {
    const { getByText } = await renderWithTheme(<FiltersPanel />)
    const routeTab = getByText('Маршрут')
    await fireEvent.press(routeTab)
    expect(defaultProps.setMode).toHaveBeenCalledWith('route')
  })

  it('shows the sightseeing section when data is available', async () => {
    const propsWithData = {
      ...defaultProps,
      filterValue: {
        ...mockFilterValue,
        categoryTravelAddress: ['Музеи'],
      },
      travelsData: [
        { categoryName: 'Музеи' },
        { categoryName: 'Музеи' },
        { categoryName: 'Парки' },
      ],
    }
    const { getByText } = await renderWithTheme(<FiltersPanel />, propsWithData)
    expect(getByText('Что посмотреть')).toBeTruthy()
  })

  it('keeps the sightseeing filter visible even when current results are empty', async () => {
    const { getByText } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      travelsData: [],
      filteredTravelsData: [],
    })

    expect(getByText('Что посмотреть')).toBeTruthy()
  })

  it('shows available sightseeing options in the multi-select instead of an empty modal', async () => {
    const { getByText, queryByText } = await renderWithTheme(
      <FiltersPanel />,
      {
        ...defaultProps,
        travelsData: [
          { categoryName: 'Музеи', name: 'Несвижский замок', address: 'Несвиж' },
          { categoryName: 'Музеи, Парки', name: 'Лошицкий парк', address: 'Минск' },
        ],
      },
    )

    await waitFor(() => {
      expect(getByText('Что посмотреть')).toBeTruthy()
      expect(getByText('Музеи')).toBeTruthy()
      expect(getByText('Парки')).toBeTruthy()
    })

    expect(queryByText('Ничего не найдено')).toBeNull()
  })

  it('falls back to categories from visible map points when filterformap categories are empty', async () => {
    const { getByText, queryByText } = await renderWithTheme(
      <FiltersPanel />,
      {
        ...defaultProps,
        filters: {
          ...mockFilters,
          categoryTravelAddress: [],
        },
        travelsData: [
          { categoryName: 'Замок', name: 'Несвижский замок', address: 'Несвиж' },
          { categoryName: 'Болото, Замок', name: 'Ельня', address: 'Миоры' },
        ],
      },
    )

    await waitFor(() => {
      expect(getByText('Что посмотреть')).toBeTruthy()
      expect(getByText('Замок')).toBeTruthy()
      expect(getByText('Болото')).toBeTruthy()
    })

    expect(queryByText('Ничего не найдено')).toBeNull()
  })

  it('shows the compact mobile header summary and keeps the radius footer actions available', async () => {
    const onOpenList = jest.fn()
    const { getByTestId, getByLabelText, queryByTestId } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      isMobile: true,
      travelsData: [{ categoryName: 'Музеи' }, { categoryName: 'Парки' }, { categoryName: 'Парки' }],
      filteredTravelsData: [{ categoryName: 'Музеи' }, { categoryName: 'Парки' }, { categoryName: 'Парки' }],
      onOpenList,
    })

    expect(getByTestId('filters-panel-header')).toBeTruthy()
    expect(within(getByTestId('filters-panel-header')).getByText(/3 точки/i)).toBeTruthy()
    expect(queryByTestId('filters-mobile-quick-row')).toBeNull()
    expect(queryByTestId('filters-mobile-context')).toBeNull()
    expect(getByTestId('filters-panel-footer')).toBeTruthy()
    expect(getByTestId('filters-open-list-button')).toBeTruthy()
    expect(getByLabelText('Открыть список мест')).toBeTruthy()
    expect(onOpenList).not.toHaveBeenCalled()
  })

  it('no longer renders radius presets in the panel (radius moved to the on-map control)', async () => {
    const { queryByTestId } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      filters: {
        ...mockFilters,
        radius: [
          { id: '30', name: '30' },
          { id: '60', name: '60' },
          { id: '100', name: '100' },
        ],
      },
    })

    expect(queryByTestId('radius-presets')).toBeNull()
    expect(queryByTestId('radius-option-100')).toBeNull()
  })

  it('does not render the old radius summary block after choosing categories', async () => {
    const { queryByTestId } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      travelsData: [
        { categoryName: 'Музеи', name: 'Несвижский замок', address: 'Несвиж' },
        { categoryName: 'Парки', name: 'Лошицкий парк', address: 'Минск' },
      ],
      filterValue: {
        ...mockFilterValue,
        radius: '100',
        categoryTravelAddress: ['Музеи', 'Парки'],
      } as any,
    })

    expect(queryByTestId('radius-selection-summary')).toBeNull()
    expect(queryByTestId('radius-presets')).toBeNull()
  })

  it('makes the empty-state CTA explicit about increasing radius', async () => {
    const { getByText, queryByText } = await renderWithTheme(<FiltersPanel />, {
      ...defaultProps,
      filters: {
        ...mockFilters,
        radius: [
          { id: '60', name: '60' },
          { id: '100', name: '100' },
          { id: '200', name: '200' },
        ],
      },
      travelsData: [],
      filteredTravelsData: [],
      filterValue: {
        ...mockFilterValue,
        radius: '100',
      },
    })

    expect(getByText('Увеличить до 200 км')).toBeTruthy()
    expect(queryByText('Радиус 200 км')).toBeNull()
  })

  it('keeps build button disabled until start and finish are set', async () => {
    const propsRouteMode = {
      ...defaultProps,
      mode: 'route' as const,
    }
    const { getByLabelText } = await renderWithTheme(<FiltersPanel />, propsRouteMode)
    const buildButton = getByLabelText('Построить маршрут')
    expect(buildButton.props.accessibilityState?.disabled).toBe(true)
    expect(buildButton.props.children).toBeTruthy()

    const startOnly: RoutePoint[] = [makePoint('s', 53.9, 27.5, 'start')]
    const { getByLabelText: getByLabelTextStartOnly } = await renderWithTheme(<FiltersPanel />, {
      ...propsRouteMode,
      routePoints: startOnly,
    })
    expect(getByLabelTextStartOnly('Построить маршрут').props.accessibilityState?.disabled).toBe(true)

    const startFinish: RoutePoint[] = [
      makePoint('s', 53.9, 27.5, 'start'),
      makePoint('f', 53.95, 27.6, 'end'),
    ]
    const { getByLabelText: getByLabelTextStartFinish } = await renderWithTheme(<FiltersPanel />, {
      ...propsRouteMode,
      routePoints: startFinish,
    })
    const enabledButton = getByLabelTextStartFinish('Построить маршрут')
    expect(enabledButton.props.accessibilityState?.disabled).not.toBe(true)
    expect(enabledButton.props.children).toBeTruthy()

    const { getByLabelText: getByLabelTextWithDistance } = await renderWithTheme(<FiltersPanel />, {
      ...propsRouteMode,
      routePoints: startFinish,
      routeDistance: 12000,
    })
    expect(getByLabelTextWithDistance('Построить маршрут').props.children).toBeTruthy()
  })

  it('shows inline step hints for start/end', async () => {
    const propsRouteMode = {
      ...defaultProps,
      mode: 'route' as const,
    }
    const { getAllByText, getByTestId, getByPlaceholderText, queryByPlaceholderText } =
      await renderWithTheme(<FiltersPanel />, propsRouteMode)

    expect(getAllByText(/добавьте старт и финиш/i).length).toBeGreaterThan(0)
    expect(getByTestId('route-hint-start')).toBeTruthy()
    expect(getByPlaceholderText('Старт')).toBeTruthy()
    expect(queryByPlaceholderText('Финиш')).toBeNull()

    const startOnly = await renderWithTheme(<FiltersPanel />, {
      ...propsRouteMode,
      routePoints: [makePoint('s', 53.9, 27.5, 'start')],
    })
    expect(startOnly.getAllByText(/добавьте старт и финиш/i).length).toBeGreaterThan(0)
    expect(startOnly.getByPlaceholderText('Финиш')).toBeTruthy()
    expect(startOnly.getByTestId('route-hint-end')).toBeTruthy()

    const { queryAllByText: queryAllByTextStartFinish } = await renderWithTheme(<FiltersPanel />, {
      ...propsRouteMode,
      routePoints: [
        makePoint('s', 53.9, 27.5, 'start'),
        makePoint('f', 53.95, 27.6, 'end'),
      ],
    })
    expect(queryAllByTextStartFinish(/добавьте старт и финиш/i)).toHaveLength(0)
  })

  it('keeps transport selection enabled before and after choosing points', async () => {
    const propsRouteMode = {
      ...defaultProps,
      mode: 'route' as const,
    }
    const { getByTestId } = await renderWithTheme(<FiltersPanel />, propsRouteMode)
    const carTabPressable: any = getByTestId('segmented-car')
    expect(carTabPressable?.props.accessibilityState?.disabled).toBe(false)

    const { getByTestId: getByTestIdEnabled } = await renderWithTheme(<FiltersPanel />, {
      ...propsRouteMode,
      routePoints: [
        makePoint('s', 53.9, 27.5, 'start'),
        makePoint('f', 53.95, 27.6, 'end'),
      ],
    })
    const carTabEnabledPressable: any = getByTestIdEnabled('segmented-car')
    expect(carTabEnabledPressable?.props.accessibilityState?.disabled).toBe(false)
  })

})

// Слои/настройки карты вынесены из левой панели в плавающую иконку «Слои» на
// карте (десктоп) и в верхний тулбар (мобиле). Единый хост контролов слоёв —
// MapMobileLayersPopover, поэтому wiring оверлеев/mapUiApi проверяем на нём.
describe('Map layers controls (MapMobileLayersPopover)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  const makeMapUiApi = () => ({
    zoomIn: jest.fn(),
    zoomOut: jest.fn(),
    centerOnUser: jest.fn(),
    fitToResults: jest.fn(),
    exportGpx: jest.fn(),
    exportKml: jest.fn(),
    setBaseLayer: jest.fn(),
    setOverlayEnabled: jest.fn(),
    capabilities: { canCenterOnUser: true, canFitToResults: true, canExportRoute: false },
  })

  const renderLayersPopover = async (mapUiApi: any) =>
    await render(
      <ThemeProvider>
        <MapMobileLayersPopover
          colors={getThemedColors(false)}
          top={68}
          mapUiApi={mapUiApi}
          onRequestClose={jest.fn()}
        />
      </ThemeProvider>,
    )

  it('keeps only fit-to-results action in map settings to avoid duplicated map controls', async () => {
    const mapUiApi = makeMapUiApi()
    const { getByLabelText, queryByLabelText } = await renderLayersPopover(mapUiApi)

    await waitFor(() => {
      expect(getByLabelText('Показать все результаты на карте')).toBeTruthy()
    })

    expect(queryByLabelText('Увеличить масштаб')).toBeNull()
    expect(queryByLabelText('Моё местоположение')).toBeNull()

    await fireEvent.press(getByLabelText('Показать все результаты на карте'))
    expect(mapUiApi.fitToResults).toHaveBeenCalledTimes(1)
  })

  it('finds localized layers across groups and clears without changing existing switches', async () => {
    const mapUiApi = makeMapUiApi()
    const { getByTestId, queryByTestId, getByText } = await render(
      <ThemeProvider>
        <MapMobileLayersPopover colors={getThemedColors(false)} top={68}
          mapUiApi={mapUiApi} onRequestClose={jest.fn()}
          overlayOptions={[
            { id: 'service-aid', title: 'Аптеки и медпомощь', category: 'services' },
            { id: 'weather-precip', title: 'Осадки', category: 'weather' },
            { id: 'waymarked-cycling', title: 'Веломаршруты', category: 'routes' },
          ]} enabledOverlays={{ 'service-aid': true }} onOverlayToggle={jest.fn()} />
      </ThemeProvider>
    )
    const search = getByTestId('map-layers-search')
    for (const [query, id] of [['аптека', 'service-aid'], ['осадки', 'weather-precip'], ['веломаршрут', 'waymarked-cycling']]) {
      await fireEvent.changeText(search, query)
      expect(getByTestId('map-overlay-' + id)).toBeTruthy()
      expect(queryByTestId('map-overlay-' + (id === 'service-aid' ? 'weather-precip' : 'service-aid'))).toBeNull()
    }
    await fireEvent.press(getByText('Очистить поиск'))
    expect(getByTestId('map-overlay-service-aid').props.accessibilityState.checked).toBe(true)
    expect(getByTestId('map-overlay-weather-precip').props.accessibilityState.checked).toBe(false)
    expect(mapUiApi.setOverlayEnabled).not.toHaveBeenCalled()
  })

  it('renders Waymarked Trails overlays and toggles them via mapUiApi', async () => {
    const mapUiApi = makeMapUiApi()
    const { getByTestId } = await renderLayersPopover(mapUiApi)

    await waitFor(() => {
      expect(getByTestId('map-overlay-waymarked-hiking')).toBeTruthy()
    })

    await fireEvent.press(getByTestId('map-overlay-waymarked-hiking'))
    expect(mapUiApi.setOverlayEnabled).toHaveBeenCalledWith('waymarked-hiking', true)

    await fireEvent.press(getByTestId('map-overlay-waymarked-cycling'))
    expect(mapUiApi.setOverlayEnabled).toHaveBeenCalledWith('waymarked-cycling', true)
  })
})

// #3864 (MAP-FILTER-CATEGORY-LABELS-001): `localized_name` словаря карты — только
// подпись и поиск; выбор, счётчики и URL остаются на русском ключе `name`.
describe('FiltersPanel — localized point-type labels', () => {
  const dictionary = [
    { id: '76', name: 'Музей', localizedName: 'Muzeum' },
    { id: '136', name: 'Усадьба', localizedName: 'Dwór' },
    { id: '43', name: 'Замок', localizedName: 'Zamek' },
    { id: '20', name: 'Водопад', localizedName: 'Wodospad' },
    { id: '26', name: 'Гора', localizedName: 'Góra' },
    { id: '84', name: 'Озеро', localizedName: 'Jezioro' },
    { id: '33', name: 'Дворец', localizedName: 'Pałac' },
    { id: '35', name: 'Церковь', localizedName: 'Cerkiew' },
    { id: '46', name: 'Костёл', localizedName: 'Kościół' },
    { id: '200', name: 'Граффити' },
  ]
  const travelsData = [
    { categoryName: 'Музей' },
    { categoryName: 'Музей, Усадьба' },
    { categoryName: 'Граффити' },
  ]
  const localizedProps = (overrides: Record<string, unknown> = {}) => ({
    ...defaultProps,
    filters: { ...mockFilters, categories: [], categoryTravelAddress: dictionary },
    travelsData,
    onFilterChange: jest.fn(),
    ...overrides,
  })

  beforeEach(() => {
    mockGeocode.mockReturnValue({ data: [], isFetching: false, isPending: false, isError: false, refetch: jest.fn() } as any)
  })

  it('shows localized labels with counts keyed by the Russian name and keeps untranslated names', async () => {
    const { getByText, queryByText, getByLabelText } = await renderWithTheme(<FiltersPanel />, localizedProps())

    expect(getByText('Muzeum')).toBeTruthy()
    expect(getByText('Dwór')).toBeTruthy()
    expect(getByText('Граффити')).toBeTruthy()
    expect(queryByText('Музей')).toBeNull()
    expect(getByLabelText(/Muzeum/)).toBeTruthy()
  })

  it('toggles a localized chip with the Russian filter key', async () => {
    const props = localizedProps()
    const { getByText } = await renderWithTheme(<FiltersPanel />, props)

    await act(async () => { fireEvent.press(getByText('Muzeum')) })

    expect(props.onFilterChange).toHaveBeenCalledWith('categoryTravelAddress', ['Музей'])
  })

  it('finds categories by the localized label and by the original name', async () => {
    const { getByTestId, queryByText, getByText } = await renderWithTheme(<FiltersPanel />, localizedProps())

    await act(async () => { fireEvent.changeText(getByTestId('category-search-input'), 'wodo') })
    expect(getByText('Wodospad')).toBeTruthy()
    expect(queryByText('Muzeum')).toBeNull()

    await act(async () => { fireEvent.changeText(getByTestId('category-search-input'), 'музей') })
    expect(getByText('Muzeum')).toBeTruthy()
  })

  it('keeps a selected Russian key resolvable and labels it in the selected list', async () => {
    const { getByText, queryByText } = await renderWithTheme(<FiltersPanel />, localizedProps({
      filterValue: { ...mockFilterValue, categoryTravelAddress: ['76'] },
    }))

    expect(getByText('Muzeum')).toBeTruthy()
    expect(queryByText('76')).toBeNull()
  })

  it('labels the mobile selected-type summary in the interface language', async () => {
    const { getByTestId } = await renderWithTheme(<FiltersPanel />, localizedProps({
      isMobile: true,
      filterValue: { ...mockFilterValue, categoryTravelAddress: ['Музей'] },
    }))

    expect(within(getByTestId('filters-mobile-context')).getByText('Muzeum')).toBeTruthy()
  })

  it('falls back to the Russian name for a dictionary without localized_name', async () => {
    const legacy = dictionary.map(({ id, name }) => ({ id, name }))
    const props = localizedProps({ filters: { ...mockFilters, categories: [], categoryTravelAddress: legacy } })
    const { getByText, queryByText } = await renderWithTheme(<FiltersPanel />, props)

    expect(getByText('Музей')).toBeTruthy()
    expect(queryByText('Muzeum')).toBeNull()
    await act(async () => { fireEvent.press(getByText('Музей')) })
    expect(props.onFilterChange).toHaveBeenCalledWith('categoryTravelAddress', ['Музей'])
  })
})
