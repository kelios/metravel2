import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import RouletteScreen from '@/app/(tabs)/roulette';
import { useRandomTravelData } from '@/components/listTravel/hooks/useListTravelData';
import { useListTravelFilters } from '@/components/listTravel/hooks/useListTravelFilters';
import { useAuthStore } from '@/stores/authStore';

jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () =>
    (global as any).__mockResponsive ?? {
      width: 1400,
      height: 900,
      isSmallPhone: false,
      isPhone: false,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: true,
      isMobile: false,
      isPortrait: false,
      isLandscape: true,
      orientation: 'landscape',
      breakpoints: {},
      isAtLeast: () => true,
      isAtMost: () => false,
      isBetween: () => false,
    },
}));

jest.mock('@/components/listTravel/hooks/useListTravelFilters');
jest.mock('@/components/listTravel/hooks/useListTravelData');

jest.mock('@tanstack/react-query', () => {
  const actual = jest.requireActual('@tanstack/react-query')
  return {
    ...actual,
    useQuery: jest.fn(() => ({ data: { total: 3, facets: {} }, isLoading: false })),
  }
})

jest.mock('expo-router', () => ({
  usePathname: () => '/roulette',
  useIsFocused: () => true,
  // Шапка экрана (`useScreenHeader`, #2099) регистрируется на фокусе.
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
}));

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  const useWindowDimensions = jest.fn(() => ({
    width: 1024,
    height: 800,
    scale: 1,
    fontScale: 1,
  }));
  const mockReactNative = {}
  Object.defineProperties(mockReactNative, Object.getOwnPropertyDescriptors(RN))
  Object.defineProperty(mockReactNative, 'useWindowDimensions', {
    value: useWindowDimensions,
    configurable: true,
    enumerable: true,
    writable: true,
  })

  return mockReactNative;
});

jest.mock('@/components/listTravel/ModernFilters', () => {
  const React = require('react')
  const { Text, Pressable, View } = require('react-native')
  return {
    __esModule: true,
    default: ({ onFilterChange, onYearChange }: {
      onFilterChange: (key: string, id: string) => void;
      onYearChange: (year: string) => void;
    }) => (
      <View>
        <Text>ModernFilters</Text>
        <Pressable testID="select-germany" onPress={() => onFilterChange('countries', '65')}>
          <Text>Германия</Text>
        </Pressable>
        <Pressable testID="select-year" onPress={() => onYearChange('2026')}>
          <Text>2026</Text>
        </Pressable>
      </View>
    ),
  }
});
jest.mock('@/components/listTravel/RenderTravelItem', () => {
  const { View, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ index, item }: { index: number; item: { name: string } }) => (
      <View testID="roulette-card">
        <Text>{`card-${index}`}</Text>
        <Text>{item.name}</Text>
      </View>
    ),
  };
});

jest.mock('@/api/miscOptimized', () => ({
  fetchAllFiltersOptimized: jest.fn().mockResolvedValue({
    countries: [],
    categories: [],
    categoryTravelAddress: [],
    transports: [],
    companions: [],
    complexity: [],
    month: [],
    over_nights_stay: [],
  }),
}));

const mockedUseQuery = jest.requireMock('@tanstack/react-query').useQuery as jest.Mock;
const mockedUseRandomTravelData = useRandomTravelData as jest.MockedFunction<typeof useRandomTravelData>;
const mockedUseListTravelFilters = useListTravelFilters as jest.MockedFunction<typeof useListTravelFilters>;

const createTravel = (id: number) => ({
  id,
  name: `Travel ${id}`,
} as any);

async function setupWeb(dataOverrides: Record<string, unknown> = {}, facetTotal = 3, facetFetching = false) {
  (Platform as any).OS = 'web';
  mockedUseQuery.mockImplementation(() => ({ data: { total: facetTotal, facets: {} }, isLoading: false, isFetching: facetFetching }));

  (global as any).__mockResponsive = {
    width: 1400,
    height: 900,
    isSmallPhone: false,
    isPhone: false,
    isLargePhone: false,
    isTablet: false,
    isLargeTablet: false,
    isDesktop: true,
    isMobile: false,
    isPortrait: false,
    isLandscape: true,
    orientation: 'landscape',
    breakpoints: {},
    isAtLeast: () => true,
    isAtMost: () => false,
    isBetween: () => false,
  };

  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  mockedUseListTravelFilters.mockReturnValue({
    filter: {},
    queryParams: {},
    setFilter: jest.fn(),
    resetFilters: jest.fn(),
    onSelect: jest.fn(),
    applyFilter: jest.fn(),
    handleToggleCategory: jest.fn(),
  } as any);

  const refetch = jest.fn().mockResolvedValue({ data: { pages: [{ data: [createTravel(1), createTravel(2), createTravel(3)], total: 3 }] } });

  mockedUseRandomTravelData.mockReturnValue({
    data: [createTravel(1), createTravel(2), createTravel(3)],
    total: 3,
    hasMore: false,
    isLoading: false,
    isFetching: false,
    isError: false,
    status: 'success',
    isInitialLoading: false,
    isNextPageLoading: false,
    isEmpty: false,
    refetch,
    handleEndReached: jest.fn(),
    handleRefresh: jest.fn(),
    isRefreshing: false,
    ...dataOverrides,
  } as any);

  const utils = await render(
    <QueryClientProvider client={client}>
      <RouletteScreen />
    </QueryClientProvider>,
  );

  return { ...utils, refetch };
}

// Словарь стран в форме `/countriesforsearch/`: из него рулетка берёт страны
// по умолчанию (Беларусь и Польша) и подпись строки фильтров.
const COUNTRY_DICTIONARY = [
  { country_id: 3, title_ru: 'Беларусь' },
  { country_id: 160, title_ru: 'Польша' },
  { country_id: 65, title_ru: 'Германия' },
];

async function setupMobile(
  platform: 'web' | 'android' | 'ios' = 'web',
  dataOverrides: Record<string, unknown> = {},
  facetTotal = 1,
) {
  (Platform as any).OS = platform;
  mockedUseQuery.mockImplementation(({ queryKey }: { queryKey: readonly unknown[] }) =>
    queryKey[0] === 'filter-options'
      ? { data: { countries: COUNTRY_DICTIONARY }, isLoading: false }
      : { data: { total: facetTotal, facets: {} }, isLoading: false },
  );

  (global as any).__mockResponsive = {
    width: 390,
    height: 844,
    isSmallPhone: false,
    isPhone: true,
    isLargePhone: false,
    isTablet: false,
    isLargeTablet: false,
    isDesktop: false,
    isMobile: true,
    isPortrait: true,
    isLandscape: false,
    orientation: 'portrait',
    breakpoints: {},
    isAtLeast: () => false,
    isAtMost: () => true,
    isBetween: () => false,
  };

  // Эмулируем мобильную ширину экрана
  const RN = require('react-native');
  if (RN && RN.useWindowDimensions && typeof RN.useWindowDimensions.mockReturnValue === 'function') {
    RN.useWindowDimensions.mockReturnValue({
      width: 375,
      height: 800,
      scale: 1,
      fontScale: 1,
    });
  }

  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  mockedUseListTravelFilters.mockImplementation(
    jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters,
  );

  const refetch = jest.fn().mockResolvedValue({ data: { pages: [{ data: [createTravel(1)], total: 1 }] } });

  mockedUseRandomTravelData.mockReturnValue({
    data: [createTravel(1)],
    total: 1,
    hasMore: false,
    isLoading: false,
    isFetching: false,
    isError: false,
    status: 'success',
    isInitialLoading: false,
    isNextPageLoading: false,
    isEmpty: false,
    refetch,
    handleEndReached: jest.fn(),
    handleRefresh: jest.fn(),
    isRefreshing: false,
    ...dataOverrides,
  } as any);

  const utils = await render(
    <QueryClientProvider client={client}>
      <RouletteScreen />
    </QueryClientProvider>,
  );

  return utils;
}

describe('RouletteScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    (Platform as any).OS = 'web';
  });

  it.each(['desktop', 'mobile'] as const)('leaves default normal guest roll enabled on %s web without unseen lease (#4584)', async layout => {
    const priorAuth = useAuthStore.getState();
    useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null });
    const refetch = jest.fn().mockResolvedValue({ data: { pages: [{ data: [createTravel(1)], total: 1 }] } });
    const view = layout === 'desktop'
      ? await setupWeb({ data: [createTravel(1)], total: 1, refetch }, 1)
      : await setupMobile('web', { data: [createTravel(1)], total: 1, refetch }, 1);
    try {
      const spin = view.getByLabelText('Крутить рулетку');
      expect(spin.props.accessibilityState?.disabled).toBe(false);
      await fireEvent.press(spin);
      await waitFor(() => expect(refetch).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(view.getByTestId('roulette-card')).toBeTruthy(), { timeout: 2_500 });
    } finally {
      await view.unmount();
      useAuthStore.setState(priorAuth);
    }
  });

  it('calls refetch when roulette center is pressed on desktop web', async () => {
    const { getByLabelText, refetch, unmount } = await setupWeb();

    await fireEvent.press(getByLabelText('Крутить рулетку'));

    await waitFor(() => {
      expect(refetch).toHaveBeenCalled();
    });

    await unmount();
  });

  // #2375: пустая выдача под фильтрами — плитка «Ничего не нашли»; ошибка запроса
  // пустым состоянием не считается.
  it('keeps the roll available while a previous zero count is being refreshed', async () => {
    const { queryByTestId, getByLabelText, getByText, unmount } = await setupWeb({}, 0, true);
    expect(queryByTestId('roulette-confirmed-zero')).toBeNull();
    expect(getByLabelText('Крутить рулетку')).toBeTruthy();
    expect(getByText('Нажми на компас: покажем до трёх маршрутов.')).toBeTruthy();
    await unmount();
  });

  it('shows just the two predicted slots for a settled two-route pool', async () => {
    const { getByText, queryByText, unmount } = await setupWeb({}, 2);
    expect(getByText('Нажми на компас: покажем 2 маршрута.')).toBeTruthy();
    expect(getByText('Идея 1')).toBeTruthy();
    expect(getByText('Идея 2')).toBeTruthy();
    expect(queryByText('Идея 3')).toBeNull();
    await unmount();
  });

  it('actually rolls a settled single-route pool and shows just that route', async () => {
    const route = createTravel(1);
    const refetch = jest.fn().mockResolvedValue({ data: { pages: [{ data: [route, route], total: 1 }] } });
    const { getByLabelText, getByText, queryByText, getAllByTestId, unmount } = await setupWeb(
      { data: [route], total: 1, refetch }, 1,
    );

    expect(getByText('Нажми на компас: покажем 1 маршрут.')).toBeTruthy();
    expect(queryByText('Идея 2')).toBeNull();
    await fireEvent.press(getByLabelText('Крутить рулетку'));

    await waitFor(() => expect(getByText('Travel 1')).toBeTruthy(), { timeout: 2_500 });
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(getAllByTestId('roulette-card')).toHaveLength(1);
    await unmount();
  });

  it('discards an in-flight web roll when the country filter changes', async () => {
    const oldRoute = createTravel(1);
    const newRoute = createTravel(2);
    // Keep the old route available in the second scope: stale selection must be
    // suppressed by the scope guard, not incidentally hidden by the result lookup.
    const responseFor = (route: ReturnType<typeof createTravel>) => ({
      data: { pages: [{ data: [route], total: 1 }] },
    });
    let resolveOld!: (value: ReturnType<typeof responseFor>) => void;
    const oldResponse = new Promise<ReturnType<typeof responseFor>>((resolve) => {
      resolveOld = resolve;
    });
    const refetch = jest.fn().mockReturnValueOnce(oldResponse).mockResolvedValueOnce(responseFor(newRoute));
    const { getByTestId, getByLabelText, getByText, queryByText, queryAllByTestId, unmount } = await setupMobile(
      'web', { data: [oldRoute, newRoute], total: 1, refetch },
    );

    const oldPress = fireEvent.press(getByLabelText('Крутить рулетку'));
    try {
      // The async event helper awaits the handler; wait only for the request
      // to start until the simulated network response is explicitly released.
      await waitFor(() => expect(refetch).toHaveBeenCalledTimes(1));
      await fireEvent.press(getByTestId('mobile-filters-button'));
      await fireEvent.press(getByTestId('select-germany'));
      expect(mockedUseRandomTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
        queryParams: expect.objectContaining({ countries: [3, 65, 160] }),
      }));

      await act(async () => {
        resolveOld(responseFor(oldRoute));
        await oldResponse;
      });
      await oldPress;
      // The discarded response must never appear, including after the 900 ms
      // animation window in which a valid response becomes visible.
      await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 1_000));
      });
      expect(queryAllByTestId('roulette-card')).toHaveLength(0);

      await fireEvent.press(getByLabelText('Крутить рулетку'));
      expect(refetch).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(getByText('Travel 2')).toBeTruthy(), { timeout: 2_500 });
      expect(queryByText('Travel 1')).toBeNull();
    } finally {
      resolveOld(responseFor(oldRoute));
      await oldPress;
      await unmount();
    }
  });

  it('offers reset and removes the roll when the facets confirm zero', async () => {
    const { getByTestId, queryByLabelText, unmount } = await setupWeb({ data: [], total: 0, isEmpty: true }, 0);

    await waitFor(() => {
      expect(getByTestId('roulette-confirmed-zero')).toBeTruthy();
      expect(queryByLabelText('Крутить рулетку')).toBeNull();
    });

    await unmount();
  });

  it('does not show roulette-empty on a failed request', async () => {
    const { queryByTestId, unmount } = await setupWeb({ data: [], total: 0, isEmpty: false, isError: true, status: 'error' });

    await waitFor(() => {
      expect(queryByTestId('roulette-empty')).toBeNull();
    });

    await unmount();
  });

  it('shows hint when there are travels but no selection yet', async () => {
    const { getByText, unmount } = await setupWeb();

    await waitFor(() => {
      expect(getByText('Не знаешь, куда поехать?')).toBeTruthy();
    });

    await unmount();
  });

  it.each(['android', 'ios'] as const)('keeps the original empty-roll and default country contract on %s', async (platform) => {
    const refetch = jest.fn().mockResolvedValue({ data: { pages: [{ data: [], total: 0 }] } });
    const { getByLabelText, queryByTestId, queryByText, unmount } = await setupMobile(
      platform, { data: [], total: 0, isEmpty: false, refetch }, 0,
    );
    expect(mockedUseRandomTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      queryParams: expect.objectContaining({ countries: [3, 160] }),
    }));

    await fireEvent.press(getByLabelText('Крутить рулетку'));

    await waitFor(() => expect(refetch).toHaveBeenCalledTimes(1));
    expect(getByLabelText('Крутить рулетку')).toBeTruthy();
    expect(queryByTestId('roulette-confirmed-zero')).toBeNull();
    expect(queryByText('Не удалось подобрать маршрут. Попробуй ещё раз или измени фильтры.')).toBeNull();
    expect(queryByTestId('roulette-empty')).toBeNull();
    expect(queryByTestId('roulette-all-countries')).toBeNull();
    await unmount();
  });

  // #2431: подставленные страны по умолчанию — не выбор пользователя.
  it('hides the mobile reset at default countries and names them in the summary', async () => {
    const { queryByTestId, getByText, unmount } = await setupMobile();

    await waitFor(() => {
      expect(getByText('Фильтры: Беларусь и ещё 1')).toBeTruthy();
    });
    expect(queryByTestId('mobile-reset-filters')).toBeNull();

    await unmount();
  });

  it.each(['web', 'android', 'ios'] as const)('restores default countries after selecting and resetting on %s', async (platform) => {
    const { getByTestId, getByText, queryByTestId, unmount } = await setupMobile(platform);

    await waitFor(() => {
      expect(getByText('Фильтры: Беларусь и ещё 1')).toBeTruthy();
    });
    expect(queryByTestId('mobile-reset-filters')).toBeNull();

    await fireEvent.press(getByTestId('mobile-filters-button'));
    await fireEvent.press(getByTestId('select-germany'));

    await waitFor(() => {
      expect(getByText('Фильтры: Беларусь и ещё 2')).toBeTruthy();
    });
    expect(mockedUseRandomTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      queryParams: expect.objectContaining({ countries: [3, 65, 160] }),
    }));
    await fireEvent.press(getByTestId('mobile-reset-filters'));

    await waitFor(() => {
      expect(getByText('Фильтры: Беларусь и ещё 1')).toBeTruthy();
      expect(queryByTestId('mobile-reset-filters')).toBeNull();
    });
    expect(mockedUseRandomTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      queryParams: expect.objectContaining({ countries: [3, 160] }),
    }));

    await unmount();
  });

  it('offers mobile reset for a year alone and removes it after clearing', async () => {
    const { getByTestId, queryByTestId, unmount } = await setupMobile();

    expect(queryByTestId('mobile-reset-filters')).toBeNull();
    await fireEvent.press(getByTestId('mobile-filters-button'));
    await fireEvent.press(getByTestId('select-year'));
    expect(mockedUseRandomTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      queryParams: expect.objectContaining({ countries: [3, 160], year: '2026' }),
    }));

    await fireEvent.press(getByTestId('mobile-reset-filters'));

    expect(queryByTestId('mobile-reset-filters')).toBeNull();
    const lastCall = mockedUseRandomTravelData.mock.calls.at(-1)![0];
    expect(lastCall.queryParams).not.toHaveProperty('year');
    expect(lastCall.queryParams.countries).toEqual([3, 160]);
    await unmount();
  });

  it('toggles filters modal on mobile web', async () => {
    const { getByTestId, queryByText, unmount } = await setupMobile();

    expect(queryByText('ModernFilters')).toBeNull();
    await fireEvent.press(getByTestId('mobile-filters-button'));

    await waitFor(() => {
      expect(queryByText('ModernFilters')).toBeTruthy();
    });

    await unmount();
  });
});
