import { render, fireEvent } from '@testing-library/react-native';
import { View, Text } from 'react-native';

// Переопределяем react-native для десктопного web-контекста
jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  return {
    ...RN,
    Platform: {
      ...RN.Platform,
      OS: 'web',
      select: (obj: any) => obj.web ?? obj.default,
    },
    useWindowDimensions: () => ({ width: 1024, height: 768 }),
  };
});

const mockAddressListItem = jest.fn((props: any) => {
  // Имитируем простую RN-карту с поддержкой testID и onPress
  return (
    <View testID={`address-item-${props.travel.id}`}>
      <Text onPress={props.onPress}>{props.travel.address}</Text>
    </View>
  );
});

const mockAddFavorite = jest.fn();
const mockRemoveFavorite = jest.fn();
const mockIsFavorite = jest.fn(() => false);
const mockRequireAuth = jest.fn(() => true);
const mockShowToast = jest.fn();
const mockUseRequireAuth = jest.fn(() => ({
  isAuthenticated: true,
  authReady: true,
  loginHref: '/login',
  requireAuth: mockRequireAuth,
}));

jest.mock('@/components/MapPage/AddressListItem', () => {
  return {
    __esModule: true,
    default: (props: any) => mockAddressListItem(props),
  };
});

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, authReady: true }),
}));

jest.mock('@/context/FavoritesContext', () => ({
  useFavorites: () => ({
    addFavorite: mockAddFavorite,
    removeFavorite: mockRemoveFavorite,
    isFavorite: mockIsFavorite,
    favorites: [],
  }),
}));

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: (params: any) => mockUseRequireAuth(params),
}));

jest.mock('@/utils/toast', () => ({
  showToast: (payload: any) => mockShowToast(payload),
}));

import TravelListPanel, {
  buildTravelListSummaryHint,
} from '@/components/MapPage/TravelListPanel';

const travelsData = [
  {
    id: 1,
    address: 'Place 1',
    coord: '50.0, 19.0',
  },
  {
    id: 2,
    address: 'Place 2',
    coord: '51.0, 20.0',
  },
];

describe('TravelListPanel (right list on map page)', () => {
  beforeEach(() => {
    mockAddressListItem.mockClear();
    mockAddFavorite.mockClear();
    mockRemoveFavorite.mockClear();
    mockIsFavorite.mockReset();
    mockIsFavorite.mockReturnValue(false);
    mockRequireAuth.mockClear();
    mockShowToast.mockClear();
    mockUseRequireAuth.mockClear();
    mockUseRequireAuth.mockReturnValue({
      isAuthenticated: true,
      authReady: true,
      loginHref: '/login',
      requireAuth: mockRequireAuth,
    });
  });

  it('renders the empty state through ui/EmptyState with all four map actions', async () => {
    const onExpandRadius = jest.fn();
    const onResetFilters = jest.fn();
    const onOpenFilters = jest.fn();
    const onClosePanel = jest.fn();

    const { getByTestId, getByText } = await render(
      <TravelListPanel
        travelsData={[]}
        buildRouteTo={() => {}}
        onExpandRadius={onExpandRadius}
        onResetFilters={onResetFilters}
        onOpenFilters={onOpenFilters}
        onClosePanel={onClosePanel}
      />
    );

    expect(getByTestId('travel-list-empty')).toBeTruthy();
    expect(getByText('Ничего не нашлось')).toBeTruthy();

    await fireEvent.press(getByTestId('empty-expand-radius'));
    await fireEvent.press(getByTestId('empty-reset-filters'));
    await fireEvent.press(getByTestId('empty-open-filters'));
    await fireEvent.press(getByTestId('empty-back-to-map'));

    expect(onExpandRadius).toHaveBeenCalledTimes(1);
    expect(onResetFilters).toHaveBeenCalledTimes(1);
    expect(onOpenFilters).toHaveBeenCalledTimes(1);
    expect(onClosePanel).toHaveBeenCalledTimes(1);
  });

  it('hides empty-state actions whose handlers are absent', async () => {
    const { getByTestId, queryByTestId } = await render(
      <TravelListPanel travelsData={[]} buildRouteTo={() => {}} onOpenFilters={() => {}} />
    );

    expect(getByTestId('empty-open-filters')).toBeTruthy();
    expect(queryByTestId('empty-expand-radius')).toBeNull();
    expect(queryByTestId('empty-reset-filters')).toBeNull();
    expect(queryByTestId('empty-back-to-map')).toBeNull();
  });

  it('names a failed category list instead of an empty area and retries it (#4820)', async () => {
    const retry = jest.fn()
    const panel = (start: { latitude: number; longitude: number } | null) => (
      <TravelListPanel travelsData={[]} buildRouteTo={jest.fn()} onExpandRadius={jest.fn()} routeStart={start} categoryDictionaryRetry={retry} />
    )
    const { getByText, getByTestId, queryByTestId, rerender } = await render(panel({ latitude: 53.9, longitude: 27.56 }))
    expect(getByTestId('travel-list-category-dictionary-error')).toBeTruthy()
    await rerender(panel(null))
    expect(getByText('Категории не загрузились, фильтр по ним пока не работает.')).toBeTruthy()
    expect(queryByTestId('travel-list-empty')).toBeNull()
    await fireEvent.press(getByTestId('travel-list-category-dictionary-retry'))
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('uses the route start on desktop and reports route search failures without a false empty state', async () => {
    const routeStart = { latitude: 50, longitude: 19 }
    const searchCenter = { latitude: 53.9, longitude: 27.56 }
    const retry = jest.fn()
    const { getByText, getByTestId, queryByTestId, rerender } = await render(
      <TravelListPanel travelsData={travelsData} buildRouteTo={jest.fn()} routeStart={routeStart}
        searchCenter={searchCenter} currentRadiusKm="50" />,
    )
    expect(getByText('Вдоль маршрута')).toBeTruthy()
    expect(getByText(/Коридор: 3 км/)).toBeTruthy()
    expect(mockAddressListItem.mock.calls[0][0].distanceOrigin).toEqual({ ...routeStart, kind: 'routeStart' })
    await rerender(<TravelListPanel travelsData={[]} buildRouteTo={jest.fn()} routeStart={routeStart} routeSearchRetry={retry} />)
    expect(queryByTestId('travel-list-empty')).toBeNull()
    await fireEvent.press(getByTestId('travel-list-route-search-retry'))
    expect(retry).toHaveBeenCalledTimes(1)
  });

  it('renders AddressListItem for each travel', async () => {
    const noop = () => {};

    const { getAllByTestId } = await render(
      <TravelListPanel
        travelsData={travelsData}
        buildRouteTo={noop}
        isMobile={false}
        isLoading={false}
      />
    );

    // Synchronous re-renders may repeat calls; every actual card must appear exactly once.
    expect(new Set(mockAddressListItem.mock.calls.map(([props]) => props.travel.id))).toEqual(new Set(travelsData.map(item => item.id)));

    // Проверяем, что карточки действительно отрисованы
    travelsData.forEach((item) => {
      expect(getAllByTestId(`address-item-${item.id}`)).toHaveLength(1);
    });
  });

  it('calls buildRouteTo when item is pressed', async () => {
    const buildRouteTo = jest.fn();

    const { getByTestId } = await render(
      <TravelListPanel
        travelsData={travelsData}
        buildRouteTo={buildRouteTo}
        isMobile={false}
        isLoading={false}
      />
    );

    const firstItem = getByTestId('address-item-1');
    await fireEvent.press(firstItem);

    expect(buildRouteTo).toHaveBeenCalledTimes(1);
    expect(buildRouteTo).toHaveBeenCalledWith(travelsData[0]);
  });

  // 08.11.2026: ♥ места сохраняет точку внутри карточки (PlaceListCard →
  // onAddPoint). Список больше не привязывает к точке ♥ статьи: раньше он слал
  // id ТОЧКИ как id статьи в «Хочу поехать», и точки одной статьи загорались разом.
  it('does not wire the article favorite to map points', async () => {
    await render(
      <TravelListPanel
        travelsData={travelsData}
        buildRouteTo={jest.fn()}
        isMobile={false}
        isLoading={false}
      />
    );

    const props = mockAddressListItem.mock.calls[0][0];
    expect(props).not.toHaveProperty('onToggleFavorite');
    expect(props).not.toHaveProperty('isFavorite');
    expect(mockIsFavorite).not.toHaveBeenCalled();
    expect(mockAddFavorite).not.toHaveBeenCalled();
  });

  it('keeps the mobile list header free of legacy filter and map buttons', async () => {
    const { getByText, queryByTestId } = await render(
      <TravelListPanel
        travelsData={travelsData}
        buildRouteTo={jest.fn()}
        isMobile={true}
        isLoading={false}
        onOpenFilters={jest.fn()}
        onClosePanel={jest.fn()}
        onExpandList={jest.fn()}
        compactPreview={true}
      />
    );

    expect(getByText('Place 1')).toBeTruthy();
    expect(queryByTestId('travel-list-mobile-summary')).toBeNull();
    expect(queryByTestId('travel-list-expand-all')).toBeNull();
    expect(queryByTestId('travel-list-open-filters')).toBeNull();
    expect(queryByTestId('travel-list-back-to-map')).toBeNull();
  });

  it('renders mobile filters as a compact icon beside the count and radius chip', async () => {
    const onOpenFilters = jest.fn();

    const { getByTestId, getByText, queryByText } = await render(
      <TravelListPanel
        travelsData={travelsData}
        buildRouteTo={jest.fn()}
        isMobile={true}
        isLoading={false}
        totalCount={9}
        currentRadiusKm={5}
        onOpenFilters={onOpenFilters}
      />
    );

    expect(getByTestId('travel-list-mobile-summary')).toBeTruthy();
    expect(getByText('Места рядом')).toBeTruthy();
    expect(getByText('9 точек · 5 км')).toBeTruthy();
    expect(queryByText('Фильтры')).toBeNull();

    await fireEvent.press(getByTestId('travel-list-open-filters'));
    expect(onOpenFilters).toHaveBeenCalledTimes(1);
  });

  it('can hide the mobile summary when the parent sheet renders it in the header', async () => {
    const { getByText, queryByTestId } = await render(
      <TravelListPanel
        travelsData={travelsData}
        buildRouteTo={jest.fn()}
        isMobile={true}
        isLoading={false}
        totalCount={9}
        currentRadiusKm={5}
        onOpenFilters={jest.fn()}
        showMobileSummary={false}
      />
    );

    expect(getByText('Place 1')).toBeTruthy();
    expect(queryByTestId('travel-list-mobile-summary')).toBeNull();
    expect(queryByTestId('travel-list-open-filters')).toBeNull();
  });

  it('builds explicit mobile results context with radius and user location', () => {
    expect(
      buildTravelListSummaryHint({
        travelsCount: 2,
        compactPreview: false,
        currentRadiusKm: 60,
        userLocation: { latitude: 53.9, longitude: 27.56 },
      })
    ).toBe(
      '2 точки в радиусе 60 км рядом с вами. Нажмите на карточку, чтобы сфокусировать карту.'
    );
  });
});

it('#4508 opt-in compact lists retain all three places, opener and distance/type labels, photos switch back', async () => {
  const { waitFor } = require('@testing-library/react-native') as typeof import('@testing-library/react-native')
  const selection = jest.fn()
  const rows = [
    { id: 1, address: 'Castle fixture', coord: '50.0,19.0', categoryName: 'Castle' },
    { id: 2, address: 'Park fixture', coord: '50.1,19.1', categoryName: 'Park' },
    { id: 3, address: 'Lake fixture', coord: '50.2,19.2', categoryName: 'Lake' },
  ]
  const view = await render(<TravelListPanel travelsData={rows} buildRouteTo={jest.fn()} onSelectPlace={selection}
    isMobile searchCenter={{ latitude: 50, longitude: 19 }} />)
  expect(view.getByTestId('address-item-1')).toBeTruthy()
  await fireEvent.press(view.getByTestId('nearby-density-toggle'))
  await waitFor(() => expect(view.getByTestId('nearby-compact-1')).toBeTruthy())
  for (const id of [1,2,3]) expect(view.getByTestId(`nearby-compact-${id}`)).toBeTruthy()
  expect(view.getByTestId('nearby-compact-1').props.accessibilityLabel).toContain('Castle')
  await fireEvent.press(view.getByTestId('nearby-compact-2'))
  expect(selection).toHaveBeenCalledWith(rows[1])
  await fireEvent.press(view.getByTestId('nearby-density-toggle'))
  expect(view.getByTestId('address-item-1')).toBeTruthy()
})
