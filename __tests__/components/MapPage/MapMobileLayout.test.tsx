import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native'
import { Platform, StyleSheet, View } from 'react-native'

import { mockAndroidBack } from '@/__tests__/helpers/androidBack'
import { MapMobileLayout } from '@/components/MapPage/MapMobileLayout'
import {
  getSearchAreaButtonBottom,
} from '@/components/MapPage/MapMobileLayout.styles'
import { useMapPanelStore } from '@/stores/mapPanelStore'
import { useBottomSheetStore } from '@/stores/bottomSheetStore'
import { useRouteStore } from '@/stores/routeStore'

const mockTravelListPanel = jest.fn((props: any) => {
  const React = require('react')
  const { Pressable, View, Text } = require('react-native')
  return (
    <View testID="mock-travel-list-panel">
      <Text>{props.isLoading ? 'Travel list loading' : 'Travel list'}</Text>
      {props.onOpenFilters ? (
        <Pressable testID="mock-list-open-filters" onPress={props.onOpenFilters}>
          <Text>Open filters</Text>
        </Pressable>
      ) : null}
    </View>
  )
})
const mockMapPlaceBottomCard = jest.fn()

const mockMapBottomSheet = jest.fn()
const mockSnapToCollapsed = jest.fn()
const mockSnapToQuarter = jest.fn()
const mockSnapToHalf = jest.fn()
const mockSnapToSeventy = jest.fn()
const mockSnapToFull = jest.fn()
const mockClose = jest.fn()

jest.mock('expo-router', () => ({
  usePathname: () => '/map',
  useRouter: require('@/__tests__/helpers/expoRouterMock').mockUseRouter,
  useFocusEffect: require('@/__tests__/helpers/androidBack').useMockFocusEffect,
}))

jest.mock('react-native-gesture-handler', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    GestureHandlerRootView: ({ children, ...props }: any) =>
      React.createElement(View, props, children),
  }
})

jest.mock('@/components/MapPage/MapBottomSheet', () => {
  const React = require('react')
  const { View } = require('react-native')

  return {
    __esModule: true,
    default: React.forwardRef(({ children, ...props }: any, ref) => {
      React.useImperativeHandle(ref, () => ({
        snapToCollapsed: mockSnapToCollapsed,
        snapToQuarter: mockSnapToQuarter,
        snapToHalf: mockSnapToHalf,
        snapToSeventy: mockSnapToSeventy,
        snapToFull: mockSnapToFull,
        close: mockClose,
      }))
      mockMapBottomSheet(props)
      return React.createElement(View, { testID: 'mock-map-bottom-sheet' }, children)
    }),
  }
})

jest.mock('@/components/MapPage/MapPlaceBottomCard', () => {
  const React = require('react')
  const { View } = require('react-native')

  return function MockMapPlaceBottomCard(props: any) {
    mockMapPlaceBottomCard(props)
    const { point } = props
    return point
      ? React.createElement(View, { testID: 'map-place-bottom-card' })
      : null
  }
})

jest.mock('@/components/MapPage/TravelListPanel', () => {
  return (props: any) => mockTravelListPanel(props)
})

jest.mock('@/components/MapPage/SegmentedControl', () => {
  const { View, Text } = require('react-native')
  return function MockSegmentedControl({ options, value }: any) {
    return (
      <View testID="mock-segmented-control">
        <Text>{value}</Text>
        {options.map((option: any) => (
          <Text key={option.key}>{option.label}</Text>
        ))}
      </View>
    )
  }
})

describe('MapMobileLayout', () => {
  beforeEach(() => {
    mockTravelListPanel.mockClear()
    mockMapBottomSheet.mockClear()
    mockMapPlaceBottomCard.mockClear()
    mockSnapToCollapsed.mockClear()
    mockSnapToQuarter.mockClear()
    mockSnapToHalf.mockClear()
    mockSnapToSeventy.mockClear()
    mockSnapToFull.mockClear()
    mockClose.mockClear()
    useMapPanelStore.setState({
      commandNonce: 0,
      command: { kind: 'open', tab: 'filters' },
      openNonce: 0,
      requestedTab: 'filters',
      toggleNonce: 0,
    } as any)
  })

  it('shows a loading state instead of an empty panel when filters content is not ready', async () => {
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[]}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={null}
      />,
    )

    await act(async () => {
      useMapPanelStore.setState((s) => ({
        commandNonce: s.commandNonce + 1,
        command: { kind: 'open', tab: 'filters' },
      }))
    })

    expect(screen.getByTestId('map-mobile-filters-loading')).toBeTruthy()
    expect(screen.getByText('Загружаем фильтры')).toBeTruthy()
  })

  it('opens ready filters from the expanded list and keeps them above late map selections', async () => {
    const clearSelectedPlace = jest.fn()
    const Provider = ({ children }: { children: React.ReactNode }) => <View>{children}</View>
    const Panel = () => <View testID="filters-block-main" />
    const filtersPanelProps = {
      Component: Provider,
      Panel,
      contextValue: { mode: 'radius', setMode: jest.fn(), filterValue: {} },
    }
    const baseProps = {
      mapComponent: <View testID="mock-map" />,
      travelsData: [{ id: 1 }],
      coordinates: { latitude: 53.9, longitude: 27.56 },
      transportMode: 'car' as const,
      buildRouteTo: jest.fn(),
      onCenterOnUser: jest.fn(),
      onOpenFilters: jest.fn(),
      filtersPanelProps,
      clearSelectedPlace,
    }
    const screen = await render(<MapMobileLayout {...baseProps} />)

    await act(async () => {
      useMapPanelStore.setState((state) => ({
        commandNonce: state.commandNonce + 1,
        command: { kind: 'open', tab: 'list' },
      }))
    })
    await fireEvent.press(screen.getByTestId('mock-list-open-filters'))

    await waitFor(() => expect(screen.getByTestId('filters-block-main')).toBeTruthy())
    expect(mockSnapToSeventy).toHaveBeenCalled()

    mockSnapToCollapsed.mockClear()
    clearSelectedPlace.mockClear()
    await screen.rerender(
      <MapMobileLayout
        {...baseProps}
        selectedPlace={{ id: 10, coord: '53.9,27.56', address: 'Late marker' }}
      />,
    )

    await waitFor(() => expect(clearSelectedPlace).toHaveBeenCalled())
    expect(screen.getByTestId('filters-block-main')).toBeTruthy()
    expect(mockSnapToCollapsed).not.toHaveBeenCalled()

    const close = screen.getByTestId('map-mobile-sheet-close')
    expect(close.props.accessibilityRole).toBe('button')
    await fireEvent.press(close)
    expect(mockSnapToCollapsed).toHaveBeenCalledTimes(1)
  })

  it('passes loading state to the mobile places tab while map results refresh', async () => {
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[]}
        isLoading
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={null}
      />,
    )

    expect(screen.getByTestId('mock-travel-list-panel')).toBeTruthy()
    expect(screen.getByText('Travel list loading')).toBeTruthy()
    expect(mockTravelListPanel).toHaveBeenCalledWith(
      expect.objectContaining({
        travelsData: [],
        isLoading: true,
      }),
    )
  })

  it('reserves native bottom dock space for the map bottom sheet', async () => {
    await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[]}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={null}
      />,
    )

    expect(mockMapBottomSheet).toHaveBeenCalledWith(
      expect.objectContaining({
        bottomInset: expect.any(Number),
      }),
    )
    expect(mockMapBottomSheet.mock.calls[0]?.[0]?.bottomInset).toBeGreaterThan(56)
  })

  it('renders the places summary in the sheet header and hides the body summary', async () => {
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[{ id: 1 }]}
        totalCount={9}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={null}
      />,
    )

    expect(screen.getByText('Travel list')).toBeTruthy()
    expect(screen.getByText('Места рядом')).toBeTruthy()
    expect(screen.getByText('9 точек')).toBeTruthy()
    expect(mockTravelListPanel).toHaveBeenCalledWith(
      expect.objectContaining({
        showMobileSummary: false,
      }),
    )
  })

  it('opens the places list at the seventy percent snap point', async () => {
    await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[{ id: 1 }]}
        totalCount={9}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={null}
      />,
    )

    await act(async () => {
      useMapPanelStore.setState((s) => ({
        commandNonce: s.commandNonce + 1,
        command: { kind: 'open', tab: 'list' },
      }))
    })

    expect(mockSnapToSeventy).toHaveBeenCalledTimes(1)
    expect(mockSnapToHalf).not.toHaveBeenCalled()
  })

  it('collapses the open places list before opening the mobile radius popover', async () => {
    const onFilterChange = jest.fn()
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[{ id: 1 }]}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={{
          Component: View,
          props: {
            mode: 'radius',
            filterValue: { radius: '50' },
            filters: { radius: [{ id: '10', name: '10' }, { id: '50', name: '50' }] },
            onFilterChange,
          },
        } as any}
      />,
    )
    mockSnapToCollapsed.mockClear()

    await fireEvent.press(screen.getByTestId('map-mobile-open-list'))
    expect(useBottomSheetStore.getState().state).toBe('seventy')
    await fireEvent.press(screen.getByTestId('map-mobile-radius-button'))
    expect(mockSnapToCollapsed).toHaveBeenCalledTimes(1)
    expect(useBottomSheetStore.getState().state).toBe('collapsed')
    await fireEvent.press(screen.getByTestId('map-mobile-radius-option-10'))
    expect(onFilterChange).toHaveBeenCalledWith('radius', '10')
    expect(screen.queryByTestId('map-mobile-radius-popover-card')).toBeNull()

    await fireEvent.press(screen.getByTestId('map-mobile-radius-button'))
    expect(screen.getByTestId('map-mobile-radius-popover-card')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('map-mobile-radius-button'))
    expect(screen.queryByTestId('map-mobile-radius-popover-card')).toBeNull()
    expect(mockSnapToCollapsed).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByTestId('map-mobile-radius-button'))
    expect(screen.getByTestId('map-mobile-radius-popover-card')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('map-mobile-open-list'))
    expect(useBottomSheetStore.getState().state).toBe('seventy')
    expect(screen.queryByTestId('map-mobile-radius-popover-card')).toBeNull()
  })

  // Регрессия: упавший поиск мест вдоль маршрута выглядел пустой картой без сообщения.
  it('shows a retry toast on the map when the search along the route failed', async () => {
    const retry = jest.fn()
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[]}
        totalCount={0}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={{
          Component: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
          Panel: () => <View />,
          contextValue: { mode: 'route', setMode: jest.fn(), filterValue: {}, routeSearch: { retry } },
        } as any}
      />,
    )

    expect(screen.getByText('Не удалось загрузить результаты.')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('map-route-search-retry'))
    expect(retry).toHaveBeenCalledTimes(1)

    // Открытая шторка маршрута показывает сбой сама — плашка над ней не висит.
    await act(async () => {
      mockMapBottomSheet.mock.calls.at(-1)?.[0]?.onStateChange('half')
    })
    expect(screen.queryByTestId('map-route-search-error-toast')).toBeNull()
  })

  it('names the category list failure instead of an empty area and retries it (#4820)', async () => {
    const retry = jest.fn()
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[]}
        totalCount={0}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={{
          Component: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
          Panel: () => <View />,
          contextValue: {
            mode: 'radius', setMode: jest.fn(), filterValue: { radius: '50' },
            filters: { radius: [{ id: '100', name: '100' }], retryCategoryDictionary: retry },
          },
        } as any}
      />,
    )

    expect(screen.getByText('Категории не загрузились, фильтр по ним пока не работает.')).toBeTruthy()
    expect(screen.queryByTestId('map-empty-state-toast')).toBeNull()
    expect(screen.queryByTestId('map-empty-state-expand-radius')).toBeNull()
    await fireEvent.press(screen.getByTestId('map-category-dictionary-retry'))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('hides search-this-area when the map sheet is open', async () => {
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[{ id: 1 }]}
        totalCount={9}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        canSearchThisArea
        onSearchThisArea={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={null}
      />,
    )

    expect(screen.getByTestId('map-search-this-area')).toBeTruthy()

    await act(async () => {
      mockMapBottomSheet.mock.calls.at(-1)?.[0]?.onStateChange('half')
    })

    expect(screen.queryByTestId('map-search-this-area')).toBeNull()
  })

  const placeProps = {
    mapComponent: <View testID="mock-map" />, travelsData: [], transportMode: 'car' as const,
    coordinates: { latitude: 53.9, longitude: 27.56 },
    buildRouteTo: jest.fn(), onCenterOnUser: jest.fn(), onOpenFilters: jest.fn(), filtersPanelProps: null,
    selectedPlace: { id: 'place-1', coord: '53.9,27.56', address: 'Test place' },
  }

  it('closes the place and sheet on Android Back only when the map is focused', async () => {
    const originalPlatform = Platform.OS
    ;(Platform as { OS: string }).OS = 'android'
    const clearSelectedPlace = jest.fn()
    const back = mockAndroidBack()
    try {
      const screen = await render(<MapMobileLayout {...placeProps} clearSelectedPlace={clearSelectedPlace} />)
      expect(screen.getByTestId('map-place-bottom-card')).toBeTruthy()
      expect(
        StyleSheet.flatten(screen.getByTestId('map-mobile-layout').props.style).elevation,
      ).toBe(32)
      expect(mockMapPlaceBottomCard.mock.calls.at(-1)?.[0]?.userLocation).toBeNull()
      await back.focus(false)
      expect(await back.press()).toBe(false)
      expect(clearSelectedPlace).not.toHaveBeenCalled()
      await back.focus(true)
      expect(await back.press()).toBe(true)
      expect(clearSelectedPlace).toHaveBeenCalledTimes(1)

      await screen.rerender(<MapMobileLayout {...placeProps} selectedPlace={null} />)
      await fireEvent.press(screen.getByTestId('map-mobile-layers-button'))
      await back.focus(false)
      expect(await back.press()).toBe(false)
      expect(screen.getByTestId('map-mobile-layers-popover-card')).toBeTruthy()
      await back.focus(true)
      expect(await back.press()).toBe(true)
      expect(screen.queryByTestId('map-mobile-layers-popover-card')).toBeNull()

      await fireEvent.press(screen.getByTestId('map-mobile-open-list'))
      mockSnapToCollapsed.mockClear()
      await back.focus(false)
      expect(await back.press()).toBe(false)
      expect(mockSnapToCollapsed).not.toHaveBeenCalled()
      await back.focus(true)
      expect(await back.press()).toBe(true)
      expect(mockSnapToCollapsed).toHaveBeenCalledTimes(1)
    } finally {
      back.restore()
      ;(Platform as { OS: string }).OS = originalPlatform
    }
  })

  it('passes only trusted user location to the selected place bottom card', async () => {
    await render(<MapMobileLayout {...placeProps} selectedPlaceUserLocation={{ latitude: 52.2, longitude: 20.98 }} />)

    expect(mockMapPlaceBottomCard.mock.calls.at(-1)?.[0]?.userLocation).toEqual({
      latitude: 52.2,
      longitude: 20.98,
    })
  })

  it('keeps search-this-area above both baseline attribution and the measured control stack', () => {
    expect(getSearchAreaButtonBottom(true, true)).toBe(
      'max(calc(max(0px, var(--mt-consent-h, 0px) - var(--mt-dock-h, 0px)) + 44px), var(--mt-map-bottom-controls-reserve, 0px))',
    )
    expect(getSearchAreaButtonBottom(false, true)).toBe(96)
    expect(getSearchAreaButtonBottom(false, false)).toBe(104)
  })

  // Ровно ОДИН явный способ сброса на экране: пока виден ряд чипов активных
  // фильтров, безымянный круглый FAB «Показать всё» скрыт — и наоборот.
  describe('active filter chips over the map vs the reset FAB', () => {
    const filtersPanelProps = {
      props: {
        mode: 'radius',
        transportMode: 'car',
        setMode: jest.fn(),
        filterValue: { radius: '50' },
        onFilterChange: jest.fn(),
      },
    }

    const renderWith = async (extra: any) =>
      await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          onShowAllPlaces={jest.fn()}
          onRemoveActiveFilter={jest.fn()}
          filtersPanelProps={filtersPanelProps}
          {...extra}
        />,
      )

    beforeEach(async () => {
      await cleanup()
      useRouteStore.getState().clearRouteAndSetMode('radius')
    })
    afterEach(cleanup)

    it('shows the chips row and hides the reset FAB when a category is active', async () => {
      const screen = await renderWith({
        hasActiveFilters: true,
        activeFilterItems: [{ key: 'cat:Церковь', label: 'Церковь' }],
      })

      expect(screen.getByTestId('map-mobile-active-filters')).toBeTruthy()
      expect(screen.getByText('Церковь')).toBeTruthy()
      expect(screen.getByTestId('map-active-filters-clear-all')).toBeTruthy()
      expect(screen.queryByTestId('map-mobile-show-all')).toBeNull()
    })

    // #2777: сбрасывать нечего (радиус по умолчанию, без фильтров) — кнопки нет.
    it('hides the reset FAB when there is nothing to reset', async () => {
      const screen = await renderWith({ hasActiveFilters: false, activeFilterItems: [] })

      expect(screen.queryByTestId('map-mobile-active-filters')).toBeNull()
      expect(screen.queryByTestId('map-mobile-show-all')).toBeNull()
    })

    // Радиус чипа не даёт, но не-дефолтный радиус («Карта до 60 км») — то, что
    // сброс снимает: FAB есть, ряда чипов нет.
    it('shows the reset FAB for a non-default radius without a chips row', async () => {
      const screen = await renderWith({
        hasActiveFilters: false,
        activeFilterItems: [{ key: 'radius', label: '60 км' }],
        filtersPanelProps: {
          props: { ...filtersPanelProps.props, filterValue: { radius: '60' } },
        },
      })

      expect(screen.queryByTestId('map-mobile-active-filters')).toBeNull()
      expect(screen.getByTestId('map-mobile-show-all')).toBeTruthy()
    })

    // Текстовый поиск делает hasActiveFilters=true, но чипа не даёт: спрятать FAB
    // здесь означало бы оставить экран вообще без способа сброса.
    it('keeps the reset FAB when only a text query is active (no chips rendered)', async () => {
      const screen = await renderWith({ hasActiveFilters: true, activeFilterItems: [] })

      expect(screen.queryByTestId('map-mobile-active-filters')).toBeNull()
      expect(screen.getByTestId('map-mobile-show-all')).toBeTruthy()
    })
  })

  describe('route building toolbar (#597)', () => {
    const buildFiltersProps = (overrides: any = {}) => {
      const setMode = jest.fn()
      const props = {
        mode: 'radius',
        transportMode: 'car',
        setMode,
        filterValue: { radius: '50' },
        onFilterChange: jest.fn(),
        ...overrides,
      }
      return { filtersPanelProps: { props }, setMode }
    }

    beforeEach(async () => {
      // The toolbar reads/writes route state straight from the store, so reset
      // it to radius before each scenario. Unmount any leaked tree first so a
      // pending store-driven re-render from a prior test can't crash render().
      await cleanup()
      useRouteStore.getState().clearRouteAndSetMode('radius')
      useRouteStore.getState().setTransportMode('car')
    })

    afterEach(async () => {
      await cleanup()
      useRouteStore.getState().clearRouteAndSetMode('radius')
    })

    it('enters route mode without faking a start when current location is unavailable', async () => {
      const centerOnUser = jest.fn()
      const { filtersPanelProps } = buildFiltersProps()
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={centerOnUser}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      // Radius mode: no contextual route icons yet, just the entry in the top
      // toolbar — с короткой подписью «Маршрут» внутри самой кнопки (#2777).
      expect(screen.queryByTestId('map-mobile-route-toolbar')).toBeNull()
      expect(within(screen.getByTestId('map-mobile-route-button')).getByText('Маршрут')).toBeTruthy()
      expect(screen.queryByTestId('map-mobile-transport-button')).toBeNull()
      expect(screen.queryByTestId('map-mobile-route-clear-button')).toBeNull()

      await fireEvent.press(screen.getByTestId('map-mobile-route-button'))
      // Store flipped to 'route' → contextual icons + hint now render.
      expect(useRouteStore.getState().mode).toBe('route')
      expect(screen.getByTestId('map-mobile-route-toolbar')).toBeTruthy()
      expect(screen.getByTestId('map-mobile-transport-button')).toBeTruthy()
      expect(screen.getByTestId('map-mobile-route-clear-button')).toBeTruthy()
      expect(screen.getByTestId('map-mobile-route-start-selector')).toBeTruthy()
      expect(screen.getByText('Старт')).toBeTruthy()
      expect(screen.getByText('Моё местоположение')).toBeTruthy()
      expect(screen.getByText('На карте')).toBeTruthy()
      expect(screen.getByTestId('map-mobile-route-hint')).toBeTruthy()
      expect(screen.getByText('0/2')).toBeTruthy()
      expect(screen.getByText('Старт не определён — выберите «На карте» выше.')).toBeTruthy()
      expect(useRouteStore.getState().points).toHaveLength(0)
      await fireEvent.press(screen.getByTestId('map-mobile-route-request-location'))
      expect(centerOnUser).toHaveBeenCalledTimes(1)
      // Ручной старт живёт ТОЛЬКО в ряду «Старт» (опция «На карте»); дубля
      // «Указать старт вручную» внутри подсказки больше нет.
      expect(screen.queryByTestId('map-mobile-route-manual-start')).toBeNull()
      await fireEvent.press(screen.getByTestId('map-mobile-route-start-map'))
      expect(screen.getByText('Коснитесь карты, чтобы выбрать новый старт маршрута.')).toBeTruthy()
      expect(mockSnapToHalf).not.toHaveBeenCalled()
    })

    it('enters manual tap-start directly when route mode is requested by the location banner', async () => {
      const { filtersPanelProps } = buildFiltersProps()
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      await act(async () => {
        useRouteStore.getState().clearRouteAndSetMode('route')
      })

      expect(screen.getByText('Коснитесь карты, чтобы выбрать новый старт маршрута.')).toBeTruthy()
      expect(screen.queryByTestId('map-mobile-route-request-location')).toBeNull()
      expect(useRouteStore.getState().points).toHaveLength(0)
    })

    it('seeds route mode with trusted current location as 1/2 start', async () => {
      const { filtersPanelProps } = buildFiltersProps()
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          userLocation={{ latitude: 52.2, longitude: 20.98 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      // Вход в маршрут — иконка верхнего тулбара; подписи у неё нет, старт
      // задаётся уже внутри режима.
      expect(screen.getByTestId('map-mobile-route-button')).toBeTruthy()

      await fireEvent.press(screen.getByTestId('map-mobile-route-button'))

      const points = useRouteStore.getState().points
      expect(useRouteStore.getState().mode).toBe('route')
      expect(points).toHaveLength(1)
      expect(points[0]).toEqual(
        expect.objectContaining({
          coordinates: { lat: 52.2, lng: 20.98 },
          address: 'Моё местоположение',
          type: 'start',
        }),
      )
      expect(screen.getByText('1/2')).toBeTruthy()
      expect(
        screen.getByText(
          'Старт задан: Моё местоположение. Выберите место назначения на карте.',
        ),
      ).toBeTruthy()
      expect(screen.queryByTestId('map-mobile-route-request-location')).toBeNull()
      expect(mockSnapToHalf).not.toHaveBeenCalled()
    })

    it('switches the route start directly between current location and the map', async () => {
      const { filtersPanelProps } = buildFiltersProps()
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          userLocation={{ latitude: 52.2, longitude: 20.98 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      await fireEvent.press(screen.getByTestId('map-mobile-route-button'))
      expect(useRouteStore.getState().points).toEqual([
        expect.objectContaining({
          coordinates: { lat: 52.2, lng: 20.98 },
          address: 'Моё местоположение',
          type: 'start',
        }),
      ])

      expect(screen.getByTestId('map-mobile-route-start-user').props.accessibilityState).toEqual({
        selected: true,
      })

      await fireEvent.press(screen.getByTestId('map-mobile-route-start-map'))

      expect(useRouteStore.getState().mode).toBe('route')
      expect(useRouteStore.getState().points).toHaveLength(0)
      expect(screen.getByText('0/2')).toBeTruthy()
      expect(screen.getByText('Коснитесь карты, чтобы выбрать новый старт маршрута.')).toBeTruthy()
      expect(screen.queryByTestId('map-mobile-route-request-location')).toBeNull()
      expect(screen.getByTestId('map-mobile-route-start-map').props.accessibilityState).toEqual({
        selected: true,
      })

      await fireEvent.press(screen.getByTestId('map-mobile-route-start-user'))

      expect(useRouteStore.getState().points).toEqual([
        expect.objectContaining({
          coordinates: { lat: 52.2, lng: 20.98 },
          address: 'Моё местоположение',
          type: 'start',
        }),
      ])
      expect(screen.getByText('1/2')).toBeTruthy()
      expect(screen.getByTestId('map-mobile-route-start-user').props.accessibilityState).toEqual({
        selected: true,
      })
    })

    it('auto-seeds the pending route start when current location arrives later', async () => {
      const { filtersPanelProps } = buildFiltersProps()
      const baseProps = {
        mapComponent: <View testID="mock-map" />,
        travelsData: [],
        coordinates: { latitude: 53.9, longitude: 27.56 },
        transportMode: 'car' as const,
        buildRouteTo: jest.fn(),
        onCenterOnUser: jest.fn(),
        onOpenFilters: jest.fn(),
        filtersPanelProps,
      }
      const screen = await render(<MapMobileLayout {...baseProps} />)

      await fireEvent.press(screen.getByTestId('map-mobile-route-button'))
      expect(useRouteStore.getState().points).toHaveLength(0)

      await screen.rerender(
        <MapMobileLayout
          {...baseProps}
          userLocation={{ latitude: 52.2, longitude: 20.98 }}
        />,
      )

      await waitFor(() => {
        expect(useRouteStore.getState().points).toEqual([
          expect.objectContaining({
            coordinates: { lat: 52.2, lng: 20.98 },
            address: 'Моё местоположение',
            type: 'start',
          }),
        ])
      })
      expect(screen.getByText('1/2')).toBeTruthy()
    })

    it('shows transport selector + clear + hint when already in route mode', async () => {
      useRouteStore.getState().setMode('route')
      useRouteStore.getState().addPoint({ lat: 53.9, lng: 27.56 }, 'Старт')
      const { filtersPanelProps } = buildFiltersProps({ mode: 'route' })
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      expect(screen.getByTestId('map-mobile-transport-button')).toBeTruthy()
      expect(screen.getByTestId('map-mobile-route-clear-button')).toBeTruthy()
      expect(screen.getByTestId('map-mobile-route-hint')).toBeTruthy()
      expect(screen.getByText('1/2')).toBeTruthy()
      // Radius button hidden in route mode to keep the row short.
      expect(screen.queryByTestId('map-mobile-radius-button')).toBeNull()
    })

    it('keeps built route metrics visible on the map until the summary close is pressed', async () => {
      jest.useFakeTimers()
      try {
        useRouteStore.getState().setMode('route')
        useRouteStore.getState().addPoint({ lat: 53.9, lng: 27.56 }, 'Старт')
        useRouteStore.getState().addPoint({ lat: 53.95, lng: 27.62 }, 'Финиш')
        useRouteStore.getState().setRoute({
          coordinates: [
            { lat: 53.9, lng: 27.56 },
            { lat: 53.95, lng: 27.62 },
          ],
          distance: 12500,
          duration: 1800,
          isOptimal: true,
        })

        const { filtersPanelProps } = buildFiltersProps({ mode: 'route' })
        const screen = await render(
          <MapMobileLayout
            mapComponent={<View testID="mock-map" />}
            travelsData={[]}
            coordinates={{ latitude: 53.9, longitude: 27.56 }}
            transportMode="car"
            buildRouteTo={jest.fn()}
            onCenterOnUser={jest.fn()}
            onOpenFilters={jest.fn()}
            filtersPanelProps={filtersPanelProps}
          />,
        )

        expect(screen.getByTestId('map-mobile-route-summary')).toBeTruthy()
        // #1699: подпись нормального состояния на экране не рисуется — рядом с
        // цифрами она ничего не добавляла, а ряд на узком экране усекала. Для
        // скринридера состояние осталось в accessibilityLabel строки.
        expect(screen.queryByText('Маршрут готов')).toBeNull()
        expect(
          screen.getByTestId('map-mobile-route-summary').props.accessibilityLabel,
        ).toBe('Маршрут готов, 12,5 км, 30 мин')
        // #1440/#1449: расстояние печатает канонический форматтер — в RU-локали
        // разделитель дроби запятая, а не английская точка.
        expect(screen.getByText('12,5 км')).toBeTruthy()
        expect(screen.getByText('30 мин')).toBeTruthy()

        await act(() => {
          jest.advanceTimersByTime(10000)
        })

        expect(screen.getByTestId('map-mobile-route-summary')).toBeTruthy()

        await fireEvent.press(screen.getByTestId('map-mobile-route-summary-close'))
        expect(screen.queryByTestId('map-mobile-route-summary')).toBeNull()

        await act(() => {
          useRouteStore.getState().setRoute({
            coordinates: [
              { lat: 53.9, lng: 27.56 },
              { lat: 54.01, lng: 27.7 },
            ],
            distance: 16000,
            duration: 2400,
            isOptimal: true,
          })
        })

        expect(screen.getByTestId('map-mobile-route-summary')).toBeTruthy()
        expect(screen.getByText('16,0 км')).toBeTruthy()
        expect(screen.getByText('40 мин')).toBeTruthy()
      } finally {
        jest.useRealTimers()
      }
    })

    it('opens the transport popover and applies a profile via the store', async () => {
      useRouteStore.getState().setMode('route')
      const { filtersPanelProps } = buildFiltersProps({ mode: 'route' })
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      await fireEvent.press(screen.getByTestId('map-mobile-transport-button'))
      await fireEvent.press(screen.getByTestId('map-mobile-transport-option-bike'))
      expect(useRouteStore.getState().transportMode).toBe('bike')
    })

    it('anchors compact popovers under their toolbar icons', async () => {
      const { filtersPanelProps } = buildFiltersProps()
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      await fireEvent.press(screen.getByTestId('map-mobile-radius-button'))
      // 10 (отступ от края) + 2 × 48 (шаг между центрами кнопок = ширина
      // тач-таргета). Шаг вырос с 44 до 48 вместе с тач-таргетами тулбара
      // (#1271), поэтому якорь сместился с 98 на 106 — попап по-прежнему
      // ровно под своей иконкой.
      expect(
        StyleSheet.flatten(screen.getByTestId('map-mobile-radius-popover-card').props.style).right,
      ).toBe(106)

      await fireEvent.press(screen.getByTestId('map-mobile-layers-button'))
      const layersCardStyle = StyleSheet.flatten(
        screen.getByTestId('map-mobile-layers-popover-card').props.style,
      )
      // 10 + 1 × 48 (см. комментарий к якорю радиуса выше).
      expect(layersCardStyle.right).toBe(58)
      expect(layersCardStyle.width).toBe(360)

      await fireEvent.press(screen.getByTestId('map-mobile-layers-popover-backdrop', { includeHiddenElements: true }))
      await fireEvent.press(screen.getByTestId('map-mobile-route-button'))
      await fireEvent.press(screen.getByTestId('map-mobile-transport-button'))
      const transportCardStyle = StyleSheet.flatten(
        screen.getByTestId('map-mobile-transport-popover-card').props.style,
      )
      expect(transportCardStyle.right).toBe(58)
      expect(transportCardStyle.width).toBe(204)
    })

    // Регрессия (Android, телефон 412dp): в route-режиме иконка «Слои» уезжает
    // на 4 шага влево, и карточка 272dp с якорем right=186 вылезала за ЛЕВЫЙ
    // край — «Слои карты» были обрезаны.
    it('keeps the layers popover fully on screen in route mode on a phone', async () => {
      const PHONE_WIDTH = 412
      // `useWindowDimensions` глобально подменён в __tests__/setup.ts на jest.fn
      // (desktop 1024). Меняем только реализацию и возвращаем прежнюю: spyOn +
      // mockRestore обнулил бы сам мок и сломал соседние тесты.
      const dimensionsMock = require('react-native').useWindowDimensions as jest.Mock
      const previousDimensionsImpl = dimensionsMock.getMockImplementation()
      dimensionsMock.mockImplementation(() => ({ width: PHONE_WIDTH, height: 892 }))

      try {
        useRouteStore.getState().setMode('route')
        const { filtersPanelProps } = buildFiltersProps({ mode: 'route' })
        const screen = await render(
          <MapMobileLayout
            mapComponent={<View testID="mock-map" />}
            travelsData={[]}
            coordinates={{ latitude: 53.9, longitude: 27.56 }}
            transportMode="car"
            buildRouteTo={jest.fn()}
            onCenterOnUser={jest.fn()}
            onOpenFilters={jest.fn()}
            filtersPanelProps={filtersPanelProps}
          />,
        )

        await fireEvent.press(screen.getByTestId('map-mobile-layers-button'))
        const layersCardStyle = StyleSheet.flatten(
          screen.getByTestId('map-mobile-layers-popover-card').props.style,
        )

        expect(layersCardStyle.right).toBeGreaterThanOrEqual(10)
        expect(layersCardStyle.right + layersCardStyle.width).toBeLessThanOrEqual(PHONE_WIDTH)
      } finally {
        dimensionsMock.mockImplementation(previousDimensionsImpl)
      }
    })

    it('clears the route and returns to radius mode (contextual icons hidden)', async () => {
      useRouteStore.getState().setMode('route')
      const { filtersPanelProps } = buildFiltersProps({ mode: 'route' })
      const screen = await render(
        <MapMobileLayout
          mapComponent={<View testID="mock-map" />}
          travelsData={[]}
          coordinates={{ latitude: 53.9, longitude: 27.56 }}
          transportMode="car"
          buildRouteTo={jest.fn()}
          onCenterOnUser={jest.fn()}
          onOpenFilters={jest.fn()}
          filtersPanelProps={filtersPanelProps}
        />,
      )

      await fireEvent.press(screen.getByTestId('map-mobile-route-clear-button'))
      expect(useRouteStore.getState().mode).toBe('radius')
      // Back in radius: contextual icons gone, radius button restored.
      expect(screen.queryByTestId('map-mobile-transport-button')).toBeNull()
      expect(screen.queryByTestId('map-mobile-route-clear-button')).toBeNull()
      expect(screen.getByTestId('map-mobile-radius-button')).toBeTruthy()
    })
  })

  it('keeps native list and filters free of an outer scroll wrapper', async () => {
    const screen = await render(
      <MapMobileLayout
        mapComponent={<View testID="mock-map" />}
        travelsData={[]}
        coordinates={{ latitude: 53.9, longitude: 27.56 }}
        transportMode="car"
        buildRouteTo={jest.fn()}
        onCenterOnUser={jest.fn()}
        onOpenFilters={jest.fn()}
        filtersPanelProps={null}
      />,
    )

    expect(mockMapBottomSheet.mock.calls.at(-1)?.[0]?.scrollableContent).toBe(false)

    await act(async () => {
      useMapPanelStore.setState((s) => ({
        commandNonce: s.commandNonce + 1,
        command: { kind: 'open', tab: 'filters' },
      }))
    })

    await waitFor(() => {
      expect(screen.getByTestId('map-mobile-filters-loading')).toBeTruthy()
      // Native filters own their Gorhom scroll through nativeFiltersPanelAdapter;
      // a second sheet wrapper would nest scrolling and steal its gestures.
      expect(mockMapBottomSheet.mock.calls.at(-1)?.[0]?.scrollableContent).toBe(false)
    })
  })
})
