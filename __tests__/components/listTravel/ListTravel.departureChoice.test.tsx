import { useContext } from 'react';
import { Pressable, Text } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ListTravel from '@/components/listTravel/ListTravelBase';
import { DepartureOriginChoiceContext } from '@/components/listTravel/departureOriginChoiceContext';
import { FavoritesProvider } from '@/context/FavoritesProvider';
import { fetchTravels } from '@/api/travelListQueries';

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    authReady: true,
    username: '',
    isSuperuser: false,
    userId: null,
  }),
}));

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  usePathname: () => '/search',
  useRoute: () => ({ params: {} }),
}));

jest.mock('@/api/travelListQueries', () => ({
  fetchTravels: jest.fn(() => Promise.resolve({ data: [], total: 0, hasMore: false })),
  fetchRandomTravels: jest.fn(() => Promise.resolve({ data: [], total: 0, hasMore: false })),
  fetchTravelFacets: jest.fn(() => Promise.resolve({ total: 0, facets: {} })),
}));

jest.mock('@/api/miscOptimized', () => ({
  fetchAllFiltersOptimized: jest.fn(() => Promise.resolve({
    countries: [],
    categories: [],
    transports: [],
    categoryTravelAddress: [],
    companions: [],
    complexity: [],
    month: [],
    over_nights_stay: [],
    sortings: [],
  })),
  fetchAllCountries: jest.fn(() => Promise.resolve([])),
}));

/** Стоит на месте `DepartureOriginPicker`: тот же контекст, без геокодера. */
function ChoiceProbe() {
  const onChoice = useContext(DepartureOriginChoiceContext);
  return (
    <Pressable testID="departure-choice-probe" onPress={() => onChoice?.()}>
      <Text>{onChoice ? 'catalog' : 'none'}</Text>
    </Pressable>
  );
}

const lastSort = () => {
  const calls = (fetchTravels as jest.Mock).mock.calls;
  return calls.length ? calls[calls.length - 1][3]?.sort : undefined;
};

describe('ListTravelBase: выбор города «Расстояния от» (#3918)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('в публичном каталоге выбор города включает сортировку «Ближе»', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    await render(
      <QueryClientProvider client={queryClient}>
        <FavoritesProvider>
          <ListTravel catalogIntro={<ChoiceProbe />} />
        </FavoritesProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(fetchTravels).toHaveBeenCalled());
    expect(lastSort()).toBeUndefined();
    expect(screen.getByText('catalog')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('departure-choice-probe'));
    await waitFor(() => expect(lastSort()).toBe('distance'));
  });
});
