import { useContext } from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ListTravel from '@/components/listTravel/ListTravelBase';
import { DepartureOriginChoiceContext } from '@/components/listTravel/departureOriginChoiceContext';
import { FavoritesProvider } from '@/context/FavoritesProvider';
import { fetchTravels } from '@/api/travelListQueries';
import { rememberCatalogSort, readRememberedCatalogSort, resetRememberedCatalogSortForTests } from '@/components/listTravel/utils/catalogSort';
import { useDepartureOriginStore } from '@/stores/departureOriginStore';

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

/** Стоит на месте DepartureOriginPicker, без геокодера. */
function ChoiceProbe() {
  const onChoice = useContext(DepartureOriginChoiceContext);
  const city = { name: 'Kraków', lat: 50.0614, lng: 19.9366 };
  const emit = (action: 'choose' | 'clear') => {
    useDepartureOriginStore.getState().setOrigin(action === 'choose' ? city : null);
    onChoice?.(action);
  };
  return (
    <>
      <Pressable testID="departure-choice-probe" onPress={() => emit('choose')}>
        <Text>{onChoice ? 'catalog' : 'none'}</Text>
      </Pressable>
      <Pressable testID="departure-clear-probe" onPress={() => emit('clear')} />
    </>
  );
}

const lastParams = () => {
  const calls = (fetchTravels as jest.Mock).mock.calls;
  return calls.length ? calls[calls.length - 1][3] : undefined;
};

async function renderCatalog() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await render(
    <QueryClientProvider client={queryClient}>
      <FavoritesProvider>
        <ListTravel catalogIntro={<ChoiceProbe />} />
      </FavoritesProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

async function actOnCity(action: 'choice' | 'clear') {
  await fireEvent.press(screen.getByTestId(`departure-${action}-probe`));
}

describe('ListTravelBase: departure city and catalog sorting', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    resetRememberedCatalogSortForTests();
    await act(() => useDepartureOriginStore.getState().setOrigin(null));
  });

  it('uses the newly chosen city for distance without remembering an automatic sort (#3918)', async () => {
    const queryClient = await renderCatalog();
    await waitFor(() => expect(fetchTravels).toHaveBeenCalled());
    expect(lastParams()?.sort).toBeUndefined();
    expect(screen.getByText('catalog')).toBeTruthy();

    await actOnCity('choice');
    await waitFor(() => expect(lastParams()).toMatchObject({ sort: 'distance', lat: 50.06, lng: 19.94 }));
    expect(readRememberedCatalogSort()).toBeNull();

    // Force a fresh request instead of reusing the default query's cached result.
    queryClient.removeQueries({ type: 'inactive' });
    (fetchTravels as jest.Mock).mockClear();
    await actOnCity('clear');
    await waitFor(() => {
      expect(fetchTravels).toHaveBeenCalled();
      expect(lastParams()?.sort).toBeUndefined();
      expect(lastParams()?.lat).toBeUndefined();
      expect(lastParams()?.lng).toBeUndefined();
    });
    expect((fetchTravels as jest.Mock).mock.calls.map(call => call[3]?.sort)).not.toContain('distance');
  });

  it('preserves the session’s explicit popular sort on both changing and clearing a city (#3995)', async () => {
    rememberCatalogSort('popular_desc');
    await renderCatalog();
    await waitFor(() => expect(lastParams()?.sort).toBe('popular_desc'));
    (fetchTravels as jest.Mock).mockClear();

    await actOnCity('choice');
    await actOnCity('clear');
    expect((fetchTravels as jest.Mock).mock.calls.map(call => call[3]?.sort)).not.toContain('distance');
    expect(readRememberedCatalogSort()).toBe('popular_desc');
  });

  it('keeps explicit relevance when choosing a city (#3995)', async () => {
    rememberCatalogSort('relevance');
    await renderCatalog();
    await waitFor(() => expect(fetchTravels).toHaveBeenCalled());

    await actOnCity('choice');
    expect(lastParams()?.sort).toBeUndefined();
    expect(readRememberedCatalogSort()).toBe('');
  });

  it('clears previously remembered distance so it does not return on a reload (#3996)', async () => {
    rememberCatalogSort('distance');
    await renderCatalog();
    await waitFor(() => expect(lastParams()?.sort).toBe('distance'));
    await actOnCity('clear');
    await waitFor(() => expect(lastParams()?.sort).toBeUndefined());
    expect(readRememberedCatalogSort()).toBeNull();
  });
});
