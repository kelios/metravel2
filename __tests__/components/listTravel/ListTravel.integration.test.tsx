import React from 'react';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react-native';
import { ThemeProvider } from '@/hooks/useTheme';
import { AUTH_PROVIDER_PRESENT, AuthContext } from '@/context/authContextBase';
import { useAuthStore } from '@/stores/authStore';
import { resetAuthTransitionForTests } from '@/utils/authTransition';
import ListTravel from '@/components/listTravel/ListTravelBase';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Platform } from 'react-native';
import { fetchAllFiltersOptimized } from '@/api/miscOptimized';
import * as filterDataHooks from '@/components/listTravel/hooks/useListTravelFilterData';
import * as travelListQueries from '@/api/travelListQueries';
import * as siteSearchExtras from '@/api/siteSearchExtras';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSearchHistoryStore } from '@/stores/searchHistoryStore';
import { RECOMMENDATIONS_VISIBLE_KEY } from '@/components/listTravel/utils/listTravelConstants';

// Mock all necessary dependencies
jest.mock('@/hooks/useDebouncedValue', () => ({
  useDebouncedValue: (...args: any[]) => (global as any).__realCatalogDebounce
    ? jest.requireActual('@/hooks/useDebouncedValue').useDebouncedValue(...args) : args[0],
}));

jest.mock('@/hooks/useResponsive', () => ({
  useResponsiveWidth: () => (global as any).__mockResponsive?.width ?? 1440,
  useResponsive: () =>
    (global as any).__mockResponsive ?? {
      width: 1440,
      height: 800,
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

jest.mock('@/hooks/useHydrationReady', () => ({
  useHydrationReady: () => true,
  markSsgFirstScreenReady: jest.fn(),
}));

jest.mock('@/context/FavoritesContext', () => ({
  useFavorites: () => ({
    favorites: [],
    viewHistory: [],
    addFavorite: jest.fn(),
    removeFavorite: jest.fn(),
    isFavorite: jest.fn(() => false),
    addToHistory: jest.fn(),
    clearHistory: jest.fn(),
    getRecommendations: jest.fn(() => []),
  }),
}));

jest.mock('@/components/ui/SkeletonLoader', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    SkeletonLoader: () => React.createElement(Text, { testID: 'skeleton-loader-mock' }, 'SkeletonLoader'),
    TravelListSkeleton: () =>
      React.createElement(Text, { testID: 'travel-list-skeleton-mock' }, 'TravelListSkeleton'),
  };
});

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  router: { push: jest.fn() },
  useLocalSearchParams: () => ((global as any).__mockLocalSearchParams ?? {}),
  usePathname: () => ((global as any).__mockPathname ?? '/travels'),
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
  }),
  useRoute: () => ({
    name: (global as any).__mockRouteName ?? 'travels',
  }),
  useNavigation: () => ({
    navigate: jest.fn(),
  }),
}));

jest.mock('@/components/listTravel/RenderTravelItem', () => {
  const React = require('react');
  const { Pressable, Text, View } = require('react-native');

  return function MockRenderTravelItem({
    item,
    selectable,
    onDeletePress,
    onToggle,
    authorFeedbackSlots,
  }: any) {
    return (
      <View>
        <Text>{item?.name ?? 'Travel'}</Text>
        <Text testID={`mock-feedback-slots-${String(item?.id)}`}>{String(authorFeedbackSlots)}</Text>
        <Pressable
          testID={`mock-delete-${String(item?.id)}`}
          onPress={() => onDeletePress?.(item?.id)}
        >
          <Text>delete</Text>
        </Pressable>
        {selectable && (
          <Pressable testID={`mock-toggle-${String(item?.id)}`} onPress={() => onToggle?.()}>
            <Text>toggle</Text>
          </Pressable>
        )}
      </View>
    );
  };
});

jest.mock('@/api/miscOptimized', () => ({
  fetchAllFiltersOptimized: jest.fn(() => Promise.resolve({
    countries: [
      { country_id: '1', title_ru: 'Россия', name: 'Russia' },
    ],
    categories: [
      { id: '1', name: 'Горы' },
      { id: '2', name: 'Море' },
    ],
    transports: [],
    categoryTravelAddress: [],
    companions: [],
    complexity: [],
    month: [],
    over_nights_stay: [],
  })),
}));


const mockUseListTravelFilters = jest.fn();
const mockUseListTravelData = jest.fn();
const mockUseListTravelExport = jest.fn();

jest.mock('@/components/listTravel/hooks/useListTravelFilters', () => ({
  __esModule: true,
  useListTravelFilters: (...args: any[]) => mockUseListTravelFilters(...args),
}));

jest.mock('@/components/listTravel/hooks/useListTravelData', () => ({
  __esModule: true,
  useListTravelData: (...args: any[]) => mockUseListTravelData(...args),
}));

jest.mock('@/components/listTravel/hooks/useListTravelExport', () => ({
  __esModule: true,
  useListTravelExport: (...args: any[]) => mockUseListTravelExport(...args),
}));

const renderWithProviders = async (component: React.ReactElement) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return await render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
        <ThemeProvider>{component}</ThemeProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
};

describe('ListTravel Integration Tests', () => {
  const mockTravels = [
    {
      id: 1,
      slug: 'travel-1',
      name: 'Mountain Trip',
      travel_image_thumb_url: '',
      travel_image_thumb_small_url: '',
      url: '/travels/travel-1',
      youtube_link: '',
      userName: 'User 1',
      description: 'Amazing mountains',
      recommendation: '',
      plus: '',
      minus: '',
      cityName: 'Alps',
      countryName: 'Швейцария',
      countUnicIpView: '150',
      gallery: [],
      travelAddress: [],
      userIds: '1',
      year: '2024',
      monthName: 'Июль',
      number_days: 5,
      companions: ['Друзья'],
      countryCode: 'CH',
      created_at: '2024-07-01T00:00:00Z',
    },
    {
      id: 2,
      slug: 'travel-2',
      name: 'Beach Vacation',
      travel_image_thumb_url: '',
      travel_image_thumb_small_url: '',
      url: '/travels/travel-2',
      youtube_link: '',
      userName: 'User 2',
      description: 'Beautiful beach',
      recommendation: '',
      plus: '',
      minus: '',
      cityName: 'Miami',
      countryName: 'США',
      countUnicIpView: '200',
      gallery: [],
      travelAddress: [],
      userIds: '2',
      year: '2024',
      monthName: 'Август',
      number_days: 7,
      companions: ['Семья'],
      countryCode: 'US',
      created_at: '2024-08-01T00:00:00Z',
    },
  ];

  const priorAuth = useAuthStore.getState();
  beforeEach(() => {
    resetAuthTransitionForTests();
    jest.clearAllMocks();
    useAuthStore.setState({
      // The scoped DELETE API requires a canonical positive decimal owner ID.
      userId: '1',
      isSuperuser: false,
      isAuthenticated: true,
      authReady: true,
      userAvatar: null,
    });

    (global as any).__mockRouteName = 'travels';
    (global as any).__mockPathname = '/travels';
    (global as any).__mockLocalSearchParams = {};

    Platform.OS = 'web';
    window.history.replaceState(null, '', '/');

    const store = new Map<string, string>();
    Object.defineProperty(window, 'sessionStorage', {
      value: {
        getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
        setItem: (key: string, value: string) => {
          store.set(key, String(value));
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
        clear: () => {
          store.clear();
        },
      },
      configurable: true,
    });

    (global as any).__mockResponsive = {
      width: 1440,
      height: 800,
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

    // Setup default mocks
    mockUseListTravelFilters.mockReturnValue({ initialFilterApplied: true,
      filter: {},
      queryParams: {},
      resetFilters: jest.fn(),
      onSelect: jest.fn(),
      applyFilter: jest.fn(),
      handleToggleCategory: jest.fn(),
    });

    mockUseListTravelData.mockReturnValue({
      data: mockTravels,
      total: 2,
      hasMore: false,
      isLoading: false,
      isFetching: false,
      isError: false,
      status: 'success',
      isInitialLoading: false,
      isNextPageLoading: false,
      isEmpty: false,
      refetch: jest.fn(),
      handleEndReached: jest.fn(),
      handleRefresh: jest.fn(),
      isRefreshing: false,
    });

    mockUseListTravelExport.mockReturnValue({
      selected: [],
      toggleSelect: jest.fn(),
      toggleSelectAll: jest.fn(),
      clearSelection: jest.fn(),
      moveSelected: jest.fn(),
      moveSelectedTo: jest.fn(),
      isSelected: jest.fn(() => false),
      hasSelection: false,
      selectionCount: 0,
      baseSettings: { sortOrder: 'manual', template: 'minimal' },
      lastSettings: null,
      handleSaveWithSettings: jest.fn(),
      handlePreviewWithSettings: jest.fn(),
      settingsSummary: '',
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    resetAuthTransitionForTests();
    useAuthStore.setState(priorAuth);
  });

  it.each([200, 330, 350])('issues one article-first wave across four loaders with %dms typing', async (interval) => {
    (global as any).__mockPathname = '/search';
    (global as any).__realCatalogDebounce = true;
    const fetchCatalog = jest.spyOn(travelListQueries, 'fetchTravels');
    const fetchFacets = jest.spyOn(travelListQueries, 'fetchTravelFacets').mockResolvedValue({ total: 0, facets: {} });
    const fetchQuest = jest.spyOn(siteSearchExtras, 'fetchSiteSearchQuestPreview').mockResolvedValue({
      cityName: '', citySegment: null, quests: [], total: 0,
    });
    const fetchPlaces = jest.spyOn(siteSearchExtras, 'fetchSiteSearchPlaces').mockResolvedValue({ places: [], total: 0 });
    let resolveArticle!: () => void;
    const empty = { data: [], total: 0, relaxation: { stage: 'none' as const, strictCount: 0, removedFilterKeys: [] } };
    fetchCatalog.mockImplementation((_page, _perPage, text) => text
      ? new Promise(resolve => { resolveArticle = () => resolve(empty); }) : Promise.resolve(empty));
    mockUseListTravelData.mockImplementation(jest.requireActual('@/components/listTravel/hooks/useListTravelData').useListTravelData);
    jest.useFakeTimers();
    const typed = 'С детьми 5 и 8 лет';
    const pump = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
    const queries = () => fetchCatalog.mock.calls.filter(call => Boolean(call[2]));
    const facets = () => fetchFacets.mock.calls.filter(call => Boolean(call[0]));
    let view: Awaited<ReturnType<typeof renderWithProviders>> | undefined;
    try {
      view = await renderWithProviders(<ListTravel />);
      await pump(50);
      for (let i = 1; i <= typed.length; i++) {
        await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), typed.slice(0, i));
        await pump(interval);
        expect(queries()).toHaveLength(0);
        expect(facets()).toHaveLength(0);
      }
      await pump(400 - interval + 50);
      expect(queries()).toHaveLength(1);
      expect(queries()[0][2]).toBe(typed);
      expect(facets()).toHaveLength(0);
      expect(fetchQuest).not.toHaveBeenCalled();
      expect(fetchPlaces).not.toHaveBeenCalled();
      await act(async () => resolveArticle());
      await pump(50);
      expect(facets()).toHaveLength(1);
      expect(fetchQuest).toHaveBeenCalledTimes(1);
      expect(fetchPlaces).toHaveBeenCalledTimes(1);
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), typed + ' ');
      await pump(800);
      expect(queries()).toHaveLength(1);
      expect(facets()).toHaveLength(1);
      expect(fetchQuest).toHaveBeenCalledTimes(1);
      expect(fetchPlaces).toHaveBeenCalledTimes(1);
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Ми');
      await pump(800);
      expect(queries()).toHaveLength(1);
      expect(screen.getByTestId('site-search-short-draft')).toBeTruthy();
    } finally {
      if (view) await view.unmount();
      fetchCatalog.mockRestore(); fetchFacets.mockRestore(); fetchQuest.mockRestore(); fetchPlaces.mockRestore();
      (global as any).__realCatalogDebounce = false;
      jest.useRealTimers();
    }
  });

  it('aborts superseded article text and never fans out its late result, while Enter applies immediately', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__realCatalogDebounce = true;
    const fetchCatalog = jest.spyOn(travelListQueries, 'fetchTravels');
    const fetchFacets = jest.spyOn(travelListQueries, 'fetchTravelFacets').mockResolvedValue({ total: 0, facets: {} });
    const fetchQuest = jest.spyOn(siteSearchExtras, 'fetchSiteSearchQuestPreview').mockResolvedValue({
      cityName: '', citySegment: null, quests: [], total: 0,
    });
    const fetchPlaces = jest.spyOn(siteSearchExtras, 'fetchSiteSearchPlaces').mockResolvedValue({ places: [], total: 0 });
    const empty = { data: [], total: 0, relaxation: { stage: 'none' as const, strictCount: 0, removedFilterKeys: [] } };
    let lateA!: () => void;
    let resolveB!: () => void;
    fetchCatalog.mockImplementation((_page, _perPage, text) => text === 'Минск'
      ? new Promise(resolve => { lateA = () => resolve(empty); })
      : text === 'Краков' ? new Promise(resolve => { resolveB = () => resolve(empty); }) : Promise.resolve(empty));
    mockUseListTravelData.mockImplementation(jest.requireActual('@/components/listTravel/hooks/useListTravelData').useListTravelData);
    jest.useFakeTimers();
    const pump = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
    let view: Awaited<ReturnType<typeof renderWithProviders>> | undefined;
    try {
      view = await renderWithProviders(<ListTravel />);
      await pump(50);
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Минск');
      await pump(450);
      const old = fetchCatalog.mock.calls.find(call => call[2] === 'Минск');
      expect(old?.[4]?.signal?.aborted).toBe(false);
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Краков');
      await fireEvent(screen.getByPlaceholderText('Найти маршрут…'), 'submitEditing');
      await pump(50);
      expect(old?.[4]?.signal?.aborted).toBe(true);
      expect(fetchCatalog.mock.calls.filter(call => call[2] === 'Краков')).toHaveLength(1);
      await act(async () => lateA());
      await pump(50);
      expect(fetchFacets.mock.calls.some(call => call[0] === 'Минск')).toBe(false);
      expect(fetchQuest).not.toHaveBeenCalled();
      expect(fetchPlaces).not.toHaveBeenCalled();
      await act(async () => resolveB());
      await pump(50);
      expect(fetchFacets.mock.calls.filter(call => call[0] === 'Краков')).toHaveLength(1);
      expect(fetchQuest).toHaveBeenCalledTimes(1);
      expect(fetchPlaces).toHaveBeenCalledTimes(1);
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), '');
      await pump(50);
      expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('');
      expect(fetchCatalog.mock.calls.filter(call => Boolean(call[2]))).toHaveLength(2);
    } finally {
      if (view) await view.unmount();
      fetchCatalog.mockRestore(); fetchFacets.mockRestore(); fetchQuest.mockRestore(); fetchPlaces.mockRestore();
      (global as any).__realCatalogDebounce = false;
      jest.useRealTimers();
    }
  });

  it('does not fan out cached article success while the initial owner verification is still blocked', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = { search: 'Минск' };
    useAuthStore.setState({ authReady: false, isAuthenticated: false, userId: null });
    const cachedPage = { data: [mockTravels[0]], total: 1, relaxation: { stage: 'none' as const, strictCount: 1, removedFilterKeys: [] } };
    const fetchCatalog = jest.spyOn(travelListQueries, 'fetchTravels');
    let complete!: () => void;
    fetchCatalog.mockImplementation(() => new Promise(resolve => { complete = () => resolve(cachedPage); }));
    const fetchFacets = jest.spyOn(travelListQueries, 'fetchTravelFacets').mockResolvedValue({ total: 1, facets: {} });
    const facetHook = jest.spyOn(filterDataHooks, 'useCatalogFacets');
    const catalogFacets = () => facetHook.mock.calls.at(-1);
    const fetchQuest = jest.spyOn(siteSearchExtras, 'fetchSiteSearchQuestPreview').mockResolvedValue({
      cityName: '', citySegment: null, quests: [], total: 0,
    });
    const fetchPlaces = jest.spyOn(siteSearchExtras, 'fetchSiteSearchPlaces').mockResolvedValue({ places: [], total: 0 });
    mockUseListTravelData.mockImplementation(jest.requireActual('@/components/listTravel/hooks/useListTravelData').useListTravelData);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['travels', { perPage: 20, search: 'Минск', params: '{}', owner: null, relaxation: 'auto' }],
      { pages: [cachedPage], pageParams: [0] });
    jest.useFakeTimers();
    const pump = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
    let view: Awaited<ReturnType<typeof render>> | undefined;
    try {
      view = await render(<QueryClientProvider client={client}><AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
        <ThemeProvider><ListTravel /></ThemeProvider></AuthContext.Provider></QueryClientProvider>);
      await pump(50);
      expect(screen.getByText('Mountain Trip')).toBeTruthy();
      expect(fetchCatalog).not.toHaveBeenCalled();
      expect(fetchFacets).not.toHaveBeenCalled();
      expect(fetchQuest).not.toHaveBeenCalled();
      expect(fetchPlaces).not.toHaveBeenCalled();
      await act(async () => useAuthStore.setState({ authReady: true }));
      await pump(50);
      expect(fetchCatalog).toHaveBeenCalledTimes(1);
      expect(fetchFacets).not.toHaveBeenCalled();
      expect(fetchQuest).not.toHaveBeenCalled();
      expect(fetchPlaces).not.toHaveBeenCalled();
      // The counts are due after the article answer: the column must not show uncounted options meanwhile.
      expect(catalogFacets()?.[0]).toMatchObject({ enabled: false, deferred: true, countReady: false });
      await act(async () => complete());
      await pump(50);
      expect(catalogFacets()?.[0]).toMatchObject({ enabled: true, deferred: false });
      expect(fetchFacets).toHaveBeenCalledTimes(1);
      expect(fetchQuest).toHaveBeenCalledTimes(1);
      expect(fetchPlaces).toHaveBeenCalledTimes(1);
    } finally {
      if (view) await view.unmount();
      client.clear();
      facetHook.mockRestore();
      fetchCatalog.mockRestore(); fetchFacets.mockRestore(); fetchQuest.mockRestore(); fetchPlaces.mockRestore();
      jest.useRealTimers();
    }
  });

  it('does not hold the filter column when the text becomes too short before the articles answer (#5448)', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__realCatalogDebounce = true;
    const empty = { data: [], total: 0, relaxation: { stage: 'none' as const, strictCount: 0, removedFilterKeys: [] } };
    let complete!: () => void;
    const fetchCatalog = jest.spyOn(travelListQueries, 'fetchTravels').mockImplementation((_page, _perPage, text) => text
      ? new Promise(resolve => { complete = () => resolve(empty); }) : Promise.resolve(empty));
    const fetchFacets = jest.spyOn(travelListQueries, 'fetchTravelFacets').mockImplementation(() => new Promise(() => {}));
    const facetHook = jest.spyOn(filterDataHooks, 'useCatalogFacets');
    const catalogFacets = () => facetHook.mock.calls.at(-1)?.[0];
    mockUseListTravelData.mockImplementation(jest.requireActual('@/components/listTravel/hooks/useListTravelData').useListTravelData);
    (global as any).__mockLocalSearchParams = { search: 'Минск' };
    jest.useFakeTimers();
    const pump = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
    let view: Awaited<ReturnType<typeof renderWithProviders>> | undefined;
    try {
      view = await renderWithProviders(<ListTravel />);
      await pump(50);
      expect(catalogFacets()).toMatchObject({ enabled: false, deferred: true, countReady: false });
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Ми');
      await pump(800);
      await act(async () => complete());
      await pump(50);
      expect(screen.getByTestId('site-search-short-draft')).toBeTruthy();
      expect(catalogFacets()).toMatchObject({ enabled: false, deferred: false });
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Минск');
      await pump(800);
      expect(catalogFacets()).toMatchObject({ enabled: true, deferred: false });
    } finally {
      if (view) await view.unmount();
      facetHook.mockRestore(); fetchCatalog.mockRestore(); fetchFacets.mockRestore();
      (global as any).__realCatalogDebounce = false;
      jest.useRealTimers();
    }
  });

  it('acknowledges external text and filter together, preserves short draft on own URL echo, and immediately applies history and preset', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__realCatalogDebounce = true;
    (global as any).__mockLocalSearchParams = { search: 'Минск', categories: '1' };
    window.history.replaceState(null, '', '/search?search=Минск&categories=1');
    const storageKey = 'catalog-presets:v1:user:1';
    const oldPreset = await AsyncStorage.getItem(storageKey);
    await AsyncStorage.setItem(storageKey, JSON.stringify({ version: 1, presets: [
      { id: 'fixture', name: 'Fixture preset', search: 'Варшава', filters: { categories: [1] } },
    ] }));
    const oldHistory = useSearchHistoryStore.getState();
    const oldHistoryStored = await AsyncStorage.getItem('metravel_search_history');
    useSearchHistoryStore.setState({ history: ['гданьск'], _loaded: true });
    const empty = { data: [], total: 0, relaxation: { stage: 'none' as const, strictCount: 0, removedFilterKeys: [] } };
    const fetchCatalog = jest.spyOn(travelListQueries, 'fetchTravels').mockResolvedValue(empty);
    const fetchFacets = jest.spyOn(travelListQueries, 'fetchTravelFacets').mockResolvedValue({ total: 0, facets: {} });
    const fetchQuest = jest.spyOn(siteSearchExtras, 'fetchSiteSearchQuestPreview').mockResolvedValue({
      cityName: '', citySegment: null, quests: [], total: 0,
    });
    const fetchPlaces = jest.spyOn(siteSearchExtras, 'fetchSiteSearchPlaces').mockResolvedValue({ places: [], total: 0 });
    const realFilters = jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters;
    let selectFilter!: (field: string, value: unknown) => void;
    mockUseListTravelFilters.mockImplementation(args => {
      const result = realFilters(args);
      selectFilter = result.onSelect;
      return result;
    });
    mockUseListTravelData.mockImplementation(jest.requireActual('@/components/listTravel/hooks/useListTravelData').useListTravelData);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Expo's live params hook subscribes to router state. This fixture uses a
    // plain global mock, so force a same-breakpoint render for each route update.
    let renderWidth = 1440;
    const tree = () => <QueryClientProvider client={client}><AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
      <ThemeProvider><ListTravel initialViewportWidth={renderWidth++} /></ThemeProvider></AuthContext.Provider></QueryClientProvider>;
    const inputs = () => fetchCatalog.mock.calls.map(call => ({ search: call[2], categories: call[3]?.categories }));
    const requested = (search: string) => inputs().filter(call => call.search === search);
    jest.useFakeTimers();
    const pump = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
    let view: Awaited<ReturnType<typeof render>> | undefined;
    try {
      view = await render(tree());
      await pump(80);
      expect(requested('Минск')).toEqual([{ search: 'Минск', categories: [1] }]);
      (global as any).__mockLocalSearchParams = { search: 'Краков', categories: '2' };
      window.history.pushState(null, '', '/search?search=Краков&categories=2');
      await view.rerender(tree());
      await pump(80);
      expect(requested('Минск')).toEqual([{ search: 'Минск', categories: [1] }]);
      expect(requested('Краков')).toEqual([{ search: 'Краков', categories: [2] }]);
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Гродно');
      await fireEvent(screen.getByPlaceholderText('Найти маршрут…'), 'submitEditing');
      await pump(80);
      expect(requested('Гродно')).toEqual([{ search: 'Гродно', categories: [2] }]);
      expect(new URL(window.location.href).searchParams.get('search')).toBe('Гродно');
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Гр');
      // Observe the exact router echo of our own replaceState, with a newer raw draft.
      (global as any).__mockLocalSearchParams = { search: 'Гродно', categories: '2' };
      await view.rerender(tree());
      await pump(800);
      expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('Гр');
      expect(requested('Гродно')).toHaveLength(1);
      expect(requested('Гр')).toHaveLength(0);

      // Leave another own replace unacknowledged, then navigate to another
      // already-correct URL and back to the exact former own URL by a link.
      // pushState does not dispatch popstate; the receipt must retire on departure.
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), 'Люблин');
      await fireEvent(screen.getByPlaceholderText('Найти маршрут…'), 'submitEditing');
      await pump(80);
      expect(requested('Люблин')).toEqual([{ search: 'Люблин', categories: [2] }]);
      const previouslyOwn = window.location.href;
      (global as any).__mockLocalSearchParams = { search: 'Вроцлав', categories: '1' };
      window.history.pushState(null, '', '/search?search=Вроцлав&categories=1');
      await view.rerender(tree());
      await pump(80);
      expect(requested('Вроцлав')).toEqual([{ search: 'Вроцлав', categories: [1] }]);
      expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('Вроцлав');
      (global as any).__mockLocalSearchParams = { search: 'Люблин', categories: '2' };
      window.history.pushState(null, '', previouslyOwn);
      await view.rerender(tree());
      await pump(80);
      expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('Люблин');
      expect(window.location.href).toBe(previouslyOwn);
      expect(mockUseListTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
        search: 'Люблин', isQueryEnabled: true, queryParams: expect.objectContaining({ categories: [2] }),
      }));
      expect(requested('Люблин').every(call => JSON.stringify(call.categories) === '[2]')).toBe(true);
      expect(requested('Вроцлав')).toEqual([{ search: 'Вроцлав', categories: [1] }]);
      await fireEvent.changeText(screen.getByPlaceholderText('Найти маршрут…'), '');
      await pump(80);
      await fireEvent(screen.getByPlaceholderText('Найти маршрут…'), 'focus');
      await fireEvent.press(screen.getByTestId('search-history-item-гданьск'));
      await pump(80);
      expect(requested('гданьск')).toEqual([{ search: 'гданьск', categories: [2] }]);
      await fireEvent.press(screen.getByRole('button', { name: 'Сохранённые условия' }));
      await pump(80);
      await fireEvent.press(screen.getByRole('button', { name: 'Применить: Fixture preset' }));
      await pump(80);
      expect(requested('Варшава')).toEqual([{ search: 'Варшава', categories: [1] }]);
      expect(inputs()).not.toContainEqual({ search: 'гданьск', categories: [1] });
      expect(inputs()).not.toContainEqual({ search: 'Варшава', categories: [2] });
      expect(fetchFacets.mock.calls.filter(call => call[0] === 'Минск').every(call => JSON.stringify(call[1].categories) === '[1]')).toBe(true);
      expect(fetchFacets.mock.calls.filter(call => call[0] === 'Краков').every(call => JSON.stringify(call[1].categories) === '[2]')).toBe(true);
      const secondaryCounts = [fetchFacets.mock.calls.length, fetchQuest.mock.calls.length, fetchPlaces.mock.calls.length];
      await act(async () => selectFilter('sort', 'popular_desc'));
      await pump(80);
      expect(requested('Варшава').length).toBeGreaterThan(1);
      expect([fetchFacets.mock.calls.length, fetchQuest.mock.calls.length, fetchPlaces.mock.calls.length]).toEqual(secondaryCounts);
    } finally {
      if (view) await view.unmount();
      client.clear();
      fetchCatalog.mockRestore(); fetchFacets.mockRestore(); fetchQuest.mockRestore(); fetchPlaces.mockRestore();
      (global as any).__realCatalogDebounce = false;
      useSearchHistoryStore.setState(oldHistory);
      jest.useRealTimers();
      if (oldPreset === null) await AsyncStorage.removeItem(storageKey); else await AsyncStorage.setItem(storageKey, oldPreset);
      if (oldHistoryStored === null) await AsyncStorage.removeItem('metravel_search_history');
      else await AsyncStorage.setItem('metravel_search_history', oldHistoryStored);
    }
  });

  it('shows the same count in the mobile search toolbar and filter panel with text and filters selected', async () => {
    (global as any).__mockResponsive = {
      ...(global as any).__mockResponsive,
      width: 390,
      isPhone: true,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
    };
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = { search: 'Варшава' };
    mockUseListTravelFilters.mockReturnValue({ initialFilterApplied: true,
      filter: { countries: [160], sort: 'new' },
      queryParams: { countries: [160], sort: 'new' },
      resetFilters: jest.fn(),
      onSelect: jest.fn(),
    });

    await renderWithProviders(<ListTravel initialViewportWidth={390} />);

    const toolbarButton = screen.getByTestId('filters-button');
    expect(toolbarButton.props.accessibilityHint).toBe('Активно фильтров: 2');
    expect(within(toolbarButton).getByText('2')).toBeTruthy();
    await fireEvent.press(toolbarButton);

    expect(screen.getByRole('button', { name: 'Очистить все фильтры (2)' })).toBeTruthy();
    expect(screen.getByText('Показать результаты · 2')).toBeTruthy();
  });

  it('does not show recommendations by default on web when no stored preference', async () => {
    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(screen.getByTestId('toggle-recommendations-button')).toBeTruthy();
    });

    expect(screen.getByRole('button', { name: 'Подборки', expanded: false })).toBeTruthy();
  });

  it.each(['search', 'travelsby'])('keeps /%s results during a failed continuation and resumes after retry', async route => {
    Object.assign(global, { __mockRouteName: route, __mockPathname: '/' + route });
    window.history.replaceState(null, '', '/' + route);
    const catalog = { ...mockUseListTravelData.getMockImplementation()!(), hasMore: true, total: 100 };
    mockUseListTravelData.mockReturnValue({ ...catalog, isError: true, nextPageFailed: true });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (width: number) => (
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
          <ThemeProvider><ListTravel initialViewportWidth={width} /></ThemeProvider>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
    const view = await render(tree(1440));
    expect(mockUseListTravelData).toHaveBeenLastCalledWith(expect.objectContaining({ continuousCatalog: true }));
    expect(screen.getByText('Mountain Trip')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('catalog-show-more-routes'));
    expect(catalog.handleEndReached).toHaveBeenCalledTimes(1);

    mockUseListTravelData.mockReturnValue(catalog);
    await view.rerender(tree(1441));
    expect(screen.queryByTestId('catalog-show-more-routes')).toBeNull();
    expect(screen.getByTestId('catalog-auto-footer-placeholder')).toBeTruthy();
  });

  it('names the guest Belarus monthly selection and points at the same panel before and after toggling', async () => {
    useAuthStore.setState({ isAuthenticated: false, userId: null });
    (global as any).__mockRouteName = 'travelsby';
    (global as any).__mockPathname = '/travelsby';
    window.history.replaceState(null, '', '/travelsby');

    await renderWithProviders(<ListTravel />);
    const button = screen.getByRole('button', { name: 'Подборка месяца', expanded: false });
    const panel = () => screen.getByTestId('recommendations-list-header', { includeHiddenElements: true });
    const target = button.props['aria-controls'];
    expect(target).toMatch(/^belarus-monthly-/);
    expect(panel().props.nativeID).toBe(target);
    expect(panel().props['aria-hidden']).toBe(true);

    await fireEvent.press(button);
    const expanded = screen.getByRole('button', { name: 'Подборка месяца', expanded: true });
    expect(expanded.props['aria-controls']).toBe(target);
    expect(panel().props.nativeID).toBe(target);
    expect(panel().props['aria-hidden']).toBeUndefined();
  });

  it('keeps recommendations hidden on web when stored preference is false', async () => {
    (window as any).sessionStorage.setItem(RECOMMENDATIONS_VISIBLE_KEY, 'false');

    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(screen.getByTestId('toggle-recommendations-button')).toBeTruthy();
    });

    expect(screen.getByRole('button', { name: 'Подборки', expanded: false })).toBeTruthy();
  });

  it('renders export mode UI and allows selecting all items', async () => {
    (global as any).__mockRouteName = 'export';
    (global as any).__mockPathname = '/export';

    const toggleSelect = jest.fn();
    const isSelected = jest.fn(() => false);

    mockUseListTravelExport.mockReturnValue({
      selected: [],
      toggleSelect,
      toggleSelectAll: jest.fn(),
      clearSelection: jest.fn(),
      moveSelected: jest.fn(),
      moveSelectedTo: jest.fn(),
      isSelected,
      hasSelection: false,
      selectionCount: 0,
      baseSettings: { sortOrder: 'manual', template: 'minimal' },
      lastSettings: { template: 'minimal', colorTheme: 'blue' },
      handleSaveWithSettings: jest.fn(),
      handlePreviewWithSettings: jest.fn(),
      settingsSummary: 'minimal • тема: blue',
    });

    await renderWithProviders(<ListTravel />);

    // In export mode, travel cards become selectable (RenderTravelItem receives selectable=true)
    const toggleButton = await screen.findByTestId('mock-toggle-1');
    await fireEvent.press(toggleButton);
    expect(toggleSelect).toHaveBeenCalledTimes(1);
  });

  it('handles web delete confirm flow (confirm true calls DELETE, confirm false cancels)', async () => {
    if (!(globalThis as any).fetch) {
      (globalThis as any).fetch = jest.fn();
    }
    const fetchMock = jest
      .mocked((globalThis as any).fetch)
      .mockImplementation((_url: RequestInfo | URL, init?: RequestInit) => Promise.resolve(init?.method === 'DELETE'
        ? { ok: true, status: 204, statusText: 'No Content' } as Response
        : { ok: true, statusText: 'OK' } as Response));
    const deleteCalls = () => (fetchMock as jest.MockedFunction<typeof fetch>).mock.calls.filter(([url, opts]) =>
      String(url).includes('/api/travels/') && opts?.method === 'DELETE');

    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(screen.getByText('Mountain Trip')).toBeTruthy();
    });

    // First: open dialog and confirm -> should call delete
    await fireEvent.press(screen.getByTestId('mock-delete-1'));

    await waitFor(() => {
      expect(screen.getByTestId('confirm-delete-button')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('confirm-delete-button'));

    await waitFor(() => {
      expect(deleteCalls()).toHaveLength(1);
      expect(String(deleteCalls()[0][0])).toContain('/api/travels/1/');
      expect(deleteCalls()[0][1]).toEqual(expect.objectContaining({
        method: 'DELETE', credentials: 'include',
        headers: expect.objectContaining({ 'X-MeTravel-Expected-Owner': '1' }),
      }));
      expect(screen.queryByTestId('confirm-delete-button')).toBeNull();
    });

    // Second: open dialog and cancel -> should not call delete again
    await fireEvent.press(screen.getByTestId('mock-delete-2'));

    await waitFor(() => {
      expect(screen.getByTestId('cancel-delete-button')).toBeTruthy();
    });

    await fireEvent.press(screen.getByTestId('cancel-delete-button'));

    // Other hooks may fetch; the cancelled confirmation must never issue a
    // second destructive command.
    expect(screen.queryByTestId('cancel-delete-button')).toBeNull();
    expect(deleteCalls()).toHaveLength(1);
  });

  it('displays search bar, filters, and travel cards correctly', async () => {
    await renderWithProviders(<ListTravel />);

    // Check that main components are rendered
    await waitFor(() => {
      expect(within(screen.getByTestId('results-count-wrapper')).getByText('2 маршрута')).toBeTruthy();
    });

    expect(screen.getByText('Mountain Trip')).toBeTruthy();
    expect(screen.getByText('Beach Vacation')).toBeTruthy();
  });

  it('shows filters in sidebar on desktop', async () => {
    await renderWithProviders(<ListTravel />);

    // Wait for filters to load
    await waitFor(() => {
      expect(screen.getByText('Категории')).toBeTruthy();
    });

    // Expand all groups to render category options
    await fireEvent.press(screen.getByTestId('toggle-all-groups'));

    await waitFor(() => {
      expect(screen.getByText('Горы')).toBeTruthy();
      expect(screen.getByText('Море')).toBeTruthy();
    });
  });

  it('uses the parent viewport hint on the first lazy web render', async () => {
    (global as any).__mockResponsive = {
      width: 0,
      height: 0,
      isSmallPhone: true,
      isPhone: false,
      isLargePhone: false,
      isTablet: false,
      isLargeTablet: false,
      isDesktop: false,
      isMobile: true,
      isPortrait: false,
      isLandscape: true,
      orientation: 'landscape',
      breakpoints: {},
      isAtLeast: () => false,
      isAtMost: () => true,
      isBetween: () => false,
    };

    await renderWithProviders(<ListTravel initialViewportWidth={1440} />);

    await waitFor(() => {
      expect(screen.getByTestId('filter-scrollview')).toBeTruthy();
    });
  });

  it('hides sidebar filters on mobile', async () => {
    (global as any).__mockResponsive = {
      width: 375,
      height: 667,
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

    await renderWithProviders(<ListTravel />);

    await fireEvent.press(screen.getByLabelText('Открыть фильтры'));
    expect(screen.getByLabelText('Закрыть фильтры')).toBeTruthy();
    expect(screen.getByText('Показать результаты')).toBeTruthy();
  });

  it('updates results count when filters change', async () => {
    const mockOnSelect = jest.fn();
    mockUseListTravelFilters.mockReturnValue({ initialFilterApplied: true,
      filter: { categories: ['1'] },
      queryParams: { categories: ['1'] },
      resetFilters: jest.fn(),
      onSelect: mockOnSelect,
      applyFilter: jest.fn(),
      handleToggleCategory: jest.fn(),
    });

    mockUseListTravelData.mockReturnValue({
      data: [mockTravels[0]], // Only one travel after filtering
      total: 1,
      hasMore: false,
      isLoading: false,
      isFetching: false,
      isError: false,
      status: 'success',
      isInitialLoading: false,
      isNextPageLoading: false,
      isEmpty: false,
      refetch: jest.fn(),
      handleEndReached: jest.fn(),
      handleRefresh: jest.fn(),
      isRefreshing: false,
    });

    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(within(screen.getByTestId('results-count-wrapper')).getByText('1 маршрут')).toBeTruthy();
    });

    expect(screen.getByText('Mountain Trip')).toBeTruthy();
    expect(screen.queryByText('Beach Vacation')).toBeNull();
  });

  it('waits for named deep-link filters and requests the resolved catalog once', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = { categoryTravelAddress: 'Озеро' };
    const filterOptions = jest.mocked(fetchAllFiltersOptimized);
    const defaultOptions = await fetchAllFiltersOptimized();
    let resolveOptions!: (options: typeof defaultOptions) => void;
    filterOptions.mockReturnValueOnce(new Promise((resolve) => { resolveOptions = resolve; }));
    const fetchCatalog = jest.spyOn(travelListQueries, 'fetchTravels').mockResolvedValue({
      data: [], total: 0, relaxation: { stage: 'none', strictCount: 0, removedFilterKeys: [] },
    });

    mockUseListTravelFilters.mockImplementation(
      jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters,
    );
    mockUseListTravelData.mockImplementation(
      jest.requireActual('@/components/listTravel/hooks/useListTravelData').useListTravelData,
    );

    try {
      await renderWithProviders(<ListTravel />);
      expect(fetchCatalog).not.toHaveBeenCalled();

      await act(async () => resolveOptions({
        ...defaultOptions,
        categoryTravelAddress: [{ id: 84, name: 'Озеро' }],
      }));
      await screen.findByText('Ничего не найдено');

      expect(fetchCatalog).toHaveBeenCalledTimes(1);
      expect(fetchCatalog).toHaveBeenCalledWith(
        0, expect.any(Number), '',
        { publish: 1, moderation: 1, categoryTravelAddress: [84] },
        expect.objectContaining({ relaxCatalog: true }),
      );
    } finally {
      fetchCatalog.mockRestore();
    }
  });

  it('separates the strict and alternative totals and removes only the requested month', async () => {
    (global as any).__mockRouteName = 'travelsby';
    (global as any).__mockPathname = '/travelsby';
    (global as any).__mockLocalSearchParams = { search: 'Витебск', month: '12', transports: '2' };
    window.history.replaceState(null, '', '/travelsby?search=Витебск&month=12&transports=2');
    const filterOptions = jest.mocked(fetchAllFiltersOptimized);
    const defaultOptions = await filterOptions();
    filterOptions.mockResolvedValueOnce({ ...defaultOptions, month: [{ id: 12, name: 'Декабрь' }] });
    mockUseListTravelFilters.mockImplementation(
      jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters,
    );
    mockUseListTravelData.mockImplementation(({ queryParams }) => ({
      data: [mockTravels[0]], total: queryParams.month ? 20 : 2, hasMore: false, isLoading: false, isFetching: false,
      isError: false, status: 'success', isInitialLoading: false, isNextPageLoading: false,
      isEmpty: false, refetch: jest.fn(), handleEndReached: jest.fn(), handleRefresh: jest.fn(),
      isRefreshing: false,
      relaxation: queryParams.month
        ? { stage: 'light', strictCount: 0, removedFilterKeys: ['month'] }
        : { stage: 'strict', strictCount: 2, removedFilterKeys: [] },
    }));

    await renderWithProviders(<ListTravel />);

    const notice = await screen.findByTestId('travel-results-fallback-notice');
    expect(within(notice).getByText('Точных совпадений нет')).toBeTruthy();
    expect(await within(notice).findByRole('header', { name: 'Альтернативы без фильтра «Декабрь» · 20' })).toBeTruthy();
    expect(within(screen.getByTestId('results-count-wrapper')).queryByText('20 маршрутов')).toBeNull();
    expect(screen.getByTestId('active-condition-chip-month')).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get('month')).toBe('12');
    expect(mockUseListTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      relaxCatalog: true, search: 'Витебск',
      queryParams: expect.objectContaining({ countries: [3], month: [12], transports: [2] }),
    }));

    await fireEvent.press(within(notice).getByRole('button', { name: 'Снять фильтр месяца' }));

    await waitFor(() => expect(screen.queryByTestId('travel-results-fallback-notice')).toBeNull());
    expect(screen.queryByTestId('active-condition-chip-month')).toBeNull();
    expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('Витебск');
    const params = new URLSearchParams(window.location.search);
    expect(params.has('month')).toBe(false);
    expect(params.get('transports')).toBe('2');
    expect(params.get('search')).toBe('Витебск');
    expect(mockUseListTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      relaxCatalog: true, search: 'Витебск', queryParams: { countries: [3], moderation: 1, publish: 1, transports: [2] },
    }));
  });

  it('labels every relaxed condition when the month and another filter were removed', async () => {
    (global as any).__mockPathname = '/search';
    mockUseListTravelFilters.mockReturnValue({ initialFilterApplied: true, filter: { month: [12], categories: [1] }, queryParams: {} });
    mockUseListTravelData.mockReturnValue({
      data: [mockTravels[0]], total: 20, status: 'success', isLoading: false, isInitialLoading: false, isFetching: false, relaxation: { stage: 'broad', strictCount: 0, removedFilterKeys: ['month', 'categories'] },
    });

    await renderWithProviders(<ListTravel />);

    const notice = await screen.findByTestId('travel-results-fallback-notice');
    expect(within(notice).getByRole('header', { name: 'Альтернативы · 20' })).toBeTruthy();
    expect(await within(notice).findByText(/Месяц.*Категории: Горы/)).toBeTruthy();
    expect(within(notice).getByRole('button', { name: 'Снять фильтр месяца' })).toBeTruthy();
  });

  it('labels the actual Belarus scope when a broader result removes it and keeps reset available', async () => {
    (global as any).__mockRouteName = 'travelsby';
    (global as any).__mockPathname = '/travelsby';
    (global as any).__mockLocalSearchParams = { search: 'Витебск', countries: '1' };
    window.history.replaceState(null, '', '/travelsby?search=Витебск&countries=1');
    const filterOptions = jest.mocked(fetchAllFiltersOptimized);
    const defaultOptions = await filterOptions();
    filterOptions.mockResolvedValueOnce({
      ...defaultOptions,
      countries: [{ country_id: 1, title_ru: 'Россия', name: 'Russia' }],
    });
    mockUseListTravelFilters.mockImplementation(
      jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters,
    );
    mockUseListTravelData.mockImplementation(({ search }) => ({
      data: [mockTravels[0]], total: 4,
      relaxation: search ? { stage: 'broad', strictCount: 0, removedFilterKeys: ['countries'] } : undefined,
    }));

    await renderWithProviders(<ListTravel />);

    const notice = await screen.findByTestId('travel-results-fallback-notice');
    expect(await screen.findByTestId('active-condition-chip-countries')).toBeTruthy();
    expect(within(notice).getByText(/Оставили только самые общие условия.*Беларусь/)).toBeTruthy();
    expect(within(notice).queryByText(/Россия/)).toBeNull();
    expect(mockUseListTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      search: 'Витебск', queryParams: { countries: [3], moderation: 1, publish: 1 },
    }));

    await fireEvent.press(within(notice).getByRole('button', { name: 'Сбросить условия и показать все маршруты' }));
    await waitFor(() => expect(screen.queryByTestId('travel-results-fallback-notice')).toBeNull());
    expect(mockUseListTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      search: '', queryParams: { countries: [3], moderation: 1, publish: 1 },
    }));
  });

  it('renders the normal reset action when strict and alternative searches have no matches', async () => {
    (global as any).__mockRouteName = 'travelsby';
    (global as any).__mockPathname = '/travelsby';
    (global as any).__mockLocalSearchParams = { search: 'zzqbelarusnonexistent', month: '12' };
    window.history.replaceState(null, '', '/travelsby?search=zzqbelarusnonexistent&month=12');
    mockUseListTravelFilters.mockImplementation(
      jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters,
    );
    mockUseListTravelData.mockImplementation(({ search }) => ({
      data: search ? [] : [mockTravels[0]], total: search ? 0 : 1, isEmpty: !!search,
      status: 'success', isLoading: false, isInitialLoading: false, isFetching: false,
      relaxation: search ? { stage: 'none', strictCount: 0, removedFilterKeys: [] } : undefined,
    }));

    await renderWithProviders(<ListTravel />);

    const empty = await screen.findByTestId('empty-state');
    expect(within(empty).getByText('Проверьте написание')).toBeTruthy();
    expect(within(empty).getByText('Попробуйте другие ключевые слова')).toBeTruthy();
    expect(within(empty).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByTestId('travel-results-fallback-notice')).toBeNull();
    await fireEvent.press(within(empty).getByRole('button', { name: 'Сбросить условия' }));

    expect(await screen.findByText('Mountain Trip')).toBeTruthy();
    expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('');
    expect(mockUseListTravelData).toHaveBeenLastCalledWith(expect.objectContaining({
      search: '', queryParams: { countries: [3], moderation: 1, publish: 1 },
    }));
  });

  it('keeps the /metravel scope and sizes moderation footers from the displayed list (#2815)', async () => {
    (global as any).__mockRouteName = 'metravel';
    (global as any).__mockPathname = '/metravel';
    mockUseListTravelFilters.mockReturnValue({ initialFilterApplied: true,
      filter: { year: '2026' },
      queryParams: { year: '2026' },
      resetFilters: jest.fn(),
      onSelect: jest.fn(),
      applyFilter: jest.fn(),
      handleToggleCategory: jest.fn(),
    });
    const rejectedTravel = {
      ...mockTravels[0],
      id: 515,
      name: 'Rejected Owner Trip',
      publication_status: 'draft',
      moderation_decision: 'rejected',
      moderation_decision_reason: 'Fix photos.',
      moderation_decided_at: '2026-10-21T09:15:00Z',
    };
    const result = (data: unknown[]) => ({
      data, total: data.length, hasMore: false, isLoading: false, isFetching: false, isError: false,
      status: 'success', isInitialLoading: false, isNextPageLoading: false, isEmpty: data.length === 0,
      refetch: jest.fn(), handleEndReached: jest.fn(), handleRefresh: jest.fn(), isRefreshing: false,
    });
    mockUseListTravelData.mockImplementation(({ queryParams, isQueryEnabled, relaxCatalog }) =>
      isQueryEnabled && !relaxCatalog && queryParams.year === '2026' ? result([rejectedTravel]) : result([]),
    );

    await renderWithProviders(<ListTravel />);

    await waitFor(() => expect(screen.getByText('Rejected Owner Trip')).toBeTruthy());
    expect(screen.getByTestId('mock-feedback-slots-515').props.children).toBe('7');
  });

  it('passes categoryTravelAddress from URL params into initialFilter', async () => {
    (global as any).__mockLocalSearchParams = {
      categories: '2,21',
      over_nights_stay: '1',
      categoryTravelAddress: '84',
    };

    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(mockUseListTravelFilters).toHaveBeenCalled();
    });

    const lastCallArgs = mockUseListTravelFilters.mock.calls.at(-1)?.[0];
    expect(lastCallArgs?.initialFilter).toEqual({
      categories: [2, 21],
      over_nights_stay: [1],
      categoryTravelAddress: [84],
    });
  });

  it('handles search input correctly', async () => {
    const mockOnSelect = jest.fn();
    const mockResetFilters = jest.fn();

    mockUseListTravelFilters.mockReturnValue({ initialFilterApplied: true,
      filter: {},
      queryParams: {},
      resetFilters: mockResetFilters,
      onSelect: mockOnSelect,
      applyFilter: jest.fn(),
      handleToggleCategory: jest.fn(),
    });

    await renderWithProviders(<ListTravel />);

    // Search input should be present
    const searchInput = screen.getByPlaceholderText('Найти маршрут…');
    expect(searchInput).toBeTruthy();

    // Type in search
    await fireEvent.changeText(searchInput, 'mountain');

    // Should accept user input (search text is updated)
    expect((searchInput as any).props.value).toBe('mountain');
  });

  it('does not render the catalog for profile-only auth changes', async () => {
    const view = await renderWithProviders(<ListTravel />);
    await waitFor(() => expect(mockUseListTravelFilters).toHaveBeenLastCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({ categories: expect.any(Array) }),
      }),
    ));
    mockUseListTravelFilters.mockClear();

    await act(async () => {
      useAuthStore.getState().setUserAvatar('https://example.test/avatar.png');
      useAuthStore.getState().triggerProfileRefresh();
    });
    expect(mockUseListTravelFilters).not.toHaveBeenCalled();

    await act(async () => {
      useAuthStore.setState({ userId: 'another-user', isSuperuser: true });
    });
    expect(mockUseListTravelFilters).toHaveBeenLastCalledWith(expect.objectContaining({
      userId: 'another-user',
      isSuperuser: true,
    }));

    await act(async () => {
      useAuthStore.setState({ isAuthenticated: false, userId: null });
    });
    expect(mockUseListTravelFilters).toHaveBeenLastCalledWith(expect.objectContaining({
      userId: null,
      isSuperuser: false,
    }));
    await view.unmount();
  });

  it('syncs search input with updated URL search params without remount', async () => {
    (global as any).__mockLocalSearchParams = { search: 'mountain' };

    const view = await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Найти маршрут…')).toBeTruthy();
    });

    expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('mountain');
    expect(mockUseListTravelData).toHaveBeenCalledWith(
      expect.objectContaining({
        search: 'mountain',
      })
    );

    (global as any).__mockLocalSearchParams = { search: 'beach' };

    await view.rerender(
      <QueryClientProvider client={new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      })}>
        <AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
          <ThemeProvider><ListTravel /></ThemeProvider>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('beach');
    });

    expect(mockUseListTravelData).toHaveBeenCalledWith(
      expect.objectContaining({
        search: 'beach',
      })
    );
  });

  it('uses q as a search alias and canonicalizes the URL without losing params or hash', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = {
      q: '  Минск  ',
      categories: '2',
    };
    window.history.replaceState(
      { source: 'integration-test' },
      '',
      '/search?q=%20%20%D0%9C%D0%B8%D0%BD%D1%81%D0%BA%20%20&categories=2&utm_source=e2e#results',
    );
    // #3569: адрес — зеркало фильтра, поэтому `categories=2` держит настоящий хук фильтров.
    mockUseListTravelFilters.mockImplementation(
      jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters,
    );

    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('Минск');
    });
    expect(mockUseListTravelData).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'Минск', isQueryEnabled: true }),
    );

    await waitFor(() => {
      expect(window.location.search).not.toContain('q=');
    });
    expect(window.location.pathname).toBe('/search');
    expect(window.location.search).toContain('search=%D0%9C%D0%B8%D0%BD%D1%81%D0%BA');
    expect(window.location.search).toContain('categories=2');
    expect(window.location.search).toContain('utm_source=e2e');
    expect(window.location.hash).toBe('#results');
    expect(window.history.state).toEqual({ source: 'integration-test' });
  });

  it('removes unknown sort from a public deep link without inheriting remembered distance or claiming a filter', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = { sort: 'INVALID_SORT' };
    window.history.replaceState({ from: 'fixture' }, '', '/search?sort=INVALID_SORT&utm_source=test#results');
    const { rememberCatalogSort, clearRememberedCatalogSort } = jest.requireActual('@/components/listTravel/utils/catalogSort');
    rememberCatalogSort('distance');
    try {
      let latestFilter: Record<string, unknown> = {};
      const realHook = jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters;
      mockUseListTravelFilters.mockImplementation((...args: any[]) => {
        const result = realHook(...args);
        latestFilter = result.filter;
        return result;
      });
      await renderWithProviders(<ListTravel />);
      await waitFor(() => expect(window.location.search).toBe('?utm_source=test'));
      expect(window.location.hash).toBe('#results');
      expect(window.history.state).toEqual({ from: 'fixture' });
      expect(latestFilter.sort).toBe('');
      const { getModernFiltersActiveCount } = jest.requireActual('@/components/listTravel/filters/filterSelectionDefaults');
      expect(getModernFiltersActiveCount(latestFilter)).toBe(0);
    } finally { clearRememberedCatalogSort(); }
  });

  it('«Сбросить» после чипа главной стирает фильтр из адреса, оставляя чужие параметры (#3569)', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = {
      categoryTravelAddress: '84,110,113,193',
      sort: 'distance',
    };
    window.history.replaceState(
      null,
      '',
      '/search?categoryTravelAddress=84,110,113,193&sort=distance&utm_source=home#results',
    );
    let latestReset: () => void = () => {};
    const realHook = jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters;
    mockUseListTravelFilters.mockImplementation((...args: any[]) => {
      const result = realHook(...args);
      latestReset = result.resetFilters;
      return result;
    });

    await renderWithProviders(<ListTravel />);
    expect(new URLSearchParams(window.location.search).get('categoryTravelAddress')).toBe('84,110,113,193');

    await act(async () => latestReset());

    await waitFor(() => {
      expect(window.location.search).toBe('?utm_source=home');
    });
    expect(window.location.pathname).toBe('/search');
    expect(window.location.hash).toBe('#results');
  });

  it('«Сбросить» на /travelsby после чипа категории в статье стирает фильтр из адреса (#3569)', async () => {
    (global as any).__mockPathname = '/travelsby';
    (global as any).__mockLocalSearchParams = { categoryTravelAddress: 'Озеро' };
    window.history.replaceState(null, '', '/travelsby?categoryTravelAddress=%D0%9E%D0%B7%D0%B5%D1%80%D0%BE&utm_source=x');
    let latestReset: () => void = () => {};
    const realHook = jest.requireActual('@/components/listTravel/hooks/useListTravelFilters').useListTravelFilters;
    mockUseListTravelFilters.mockImplementation((...args: any[]) => {
      const result = realHook(...args);
      latestReset = result.resetFilters;
      return result;
    });

    await renderWithProviders(<ListTravel />);
    await act(async () => latestReset());

    await waitFor(() => {
      expect(window.location.search).toBe('?utm_source=x');
    });
    expect(window.location.pathname).toBe('/travelsby');
  });

  it('prefers canonical search over q and removes only the alias', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = {
      search: '  Брест  ',
      q: 'Минск',
    };
    window.history.replaceState(
      null,
      '',
      '/search?search=%20%20%D0%91%D1%80%D0%B5%D1%81%D1%82%20%20&q=%D0%9C%D0%B8%D0%BD%D1%81%D0%BA&campaign=summer#catalog',
    );

    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('Брест');
    });
    expect(mockUseListTravelData).toHaveBeenCalledWith(
      expect.objectContaining({ search: 'Брест', isQueryEnabled: true }),
    );

    await waitFor(() => {
      expect(window.location.search).toBe(
        '?search=%D0%91%D1%80%D0%B5%D1%81%D1%82&campaign=summer',
      );
    });
    expect(window.location.hash).toBe('#catalog');
  });

  it('uses one pending state for both desktop counts until a search response settles', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = { search: 'Кракова' };
    const catalog = mockUseListTravelData.getMockImplementation()!();
    mockUseListTravelData.mockReturnValue({
      ...catalog, data: [], total: 0, isFetching: true, isInitialLoading: true,
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (renderWidth: number) => (
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
          <ThemeProvider><ListTravel initialViewportWidth={renderWidth} /></ThemeProvider>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
    const view = await render(tree(1440));
    expect(screen.getByTestId('search-pending-status')).toBeTruthy();
    expect(screen.getByTestId('filters-results-status')).toBeTruthy();
    expect(screen.queryByText('0 маршрутов')).toBeNull();

    mockUseListTravelData.mockReturnValue(catalog);
    await view.rerender(tree(1441));
    expect(within(screen.getByTestId('filters-results-chip')).getByText('2 маршрута')).toBeTruthy();
    expect(screen.getByTestId('results-count-text')).toHaveTextContent('2 маршрута');

    mockUseListTravelData.mockReturnValue({ ...catalog, data: [], total: 0, isEmpty: true });
    await view.rerender(tree(1442));
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
    expect(within(screen.getByTestId('filters-results-chip')).getByText('0 маршрутов')).toBeTruthy();
    expect(screen.getByTestId('results-count-text')).toHaveTextContent('0 маршрутов');
  });

  it('uses the same mobile toolbar row for pending and confirmed search counts', async () => {
    (global as any).__mockResponsive = {
      ...(global as any).__mockResponsive,
      width: 390,
      isPhone: true,
      isDesktop: false,
      isMobile: true,
      isPortrait: true,
    };
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = { search: 'Кракова' };
    const catalog = mockUseListTravelData.getMockImplementation()!();
    mockUseListTravelData.mockReturnValue({
      ...catalog, data: [], total: 0, isFetching: true, isInitialLoading: true,
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (renderWidth: number) => (
      <QueryClientProvider client={queryClient}>
        <AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
          <ThemeProvider><ListTravel initialViewportWidth={renderWidth} /></ThemeProvider>
        </AuthContext.Provider>
      </QueryClientProvider>
    );
    const view = await render(tree(390));
    const header = screen.getByTestId('travel-catalog-search-header');
    expect(screen.getByTestId('search-pending-status')).toBeTruthy();
    expect(within(header).queryByTestId('search-pending-status')).toBeNull();
    expect(within(header).queryByText('Ищем...')).toBeNull();
    expect(screen.queryByText('0 маршрутов')).toBeNull();

    mockUseListTravelData.mockReturnValue({ ...catalog, data: [], total: 0, isEmpty: true });
    await view.rerender(tree(391));
    expect(screen.getByTestId('toolbar-results-count')).toHaveTextContent('0 маршрутов');
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
  });

  it('keeps a text-only zero result empty instead of enabling a searchless fallback', async () => {
    (global as any).__mockPathname = '/search';
    (global as any).__mockLocalSearchParams = { search: 'no-match-query' };
    window.history.replaceState(null, '', '/search?search=no-match-query');
    mockUseListTravelData.mockReturnValue({
      data: [],
      total: 0,
      hasMore: false,
      isLoading: false,
      isFetching: false,
      isError: false,
      status: 'success',
      isInitialLoading: false,
      isNextPageLoading: false,
      isEmpty: true,
      refetch: jest.fn(),
      handleEndReached: jest.fn(),
      handleRefresh: jest.fn(),
      isRefreshing: false,
    });

    await renderWithProviders(<ListTravel />);

    await waitFor(() => {
      expect(screen.getByText('Ничего не найдено')).toBeTruthy();
    });
    expect(screen.getByPlaceholderText('Найти маршрут…').props.value).toBe('no-match-query');

    const enabledCalls = mockUseListTravelData.mock.calls
      .map(([props]) => props)
      .filter((props) => props.isQueryEnabled);
    expect(enabledCalls.length).toBeGreaterThan(0);
    expect(enabledCalls.every((props) => props.search === 'no-match-query')).toBe(true);
  });

  it('handles filter clearing correctly', async () => {
    const mockResetFilters = jest.fn();

    mockUseListTravelFilters.mockReturnValue({ initialFilterApplied: true,
      filter: { categories: ['1'], search: 'test' },
      queryParams: { categories: ['1'] },
      resetFilters: mockResetFilters,
      onSelect: jest.fn(),
      applyFilter: jest.fn(),
      handleToggleCategory: jest.fn(),
    });

    await renderWithProviders(<ListTravel />);

    // Clear button should be available when there are active filters
    const clearButton = await screen.findByTestId('clear-all-button');
    await fireEvent.press(clearButton);

    expect(mockResetFilters).toHaveBeenCalled();
  });

  it('handles responsive layout changes', async () => {
    const { rerender } = await renderWithProviders(<ListTravel />);

    // Should show sidebar on desktop. Filter groups mount once the first
    // catalog load completes (#2765), so wait for them instead of reading sync.
    expect(await screen.findByText('Категории')).toBeTruthy();

    (global as any).__mockResponsive = {
      width: 375,
      height: 667,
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

    // Re-render component
    await rerender(
      <QueryClientProvider client={new QueryClient()}>
        <AuthContext.Provider value={AUTH_PROVIDER_PRESENT}>
          <ThemeProvider><ListTravel /></ThemeProvider>
        </AuthContext.Provider>
      </QueryClientProvider>
    );

    await fireEvent.press(screen.getByLabelText('Открыть фильтры'));
    expect(screen.getByLabelText('Закрыть фильтры')).toBeTruthy();
    expect(screen.getByText('Показать результаты')).toBeTruthy();
  });

  it('handles loading states correctly', async () => {
    jest.useFakeTimers();
    try {
      mockUseListTravelData.mockReturnValue({
        data: [],
        total: 0,
        hasMore: false,
        isLoading: true,
        isFetching: false,
        isError: false,
        status: 'pending',
        isInitialLoading: true,
        isNextPageLoading: false,
        isEmpty: false,
        refetch: jest.fn(),
        handleEndReached: jest.fn(),
        handleRefresh: jest.fn(),
        isRefreshing: false,
      });

      await renderWithProviders(<ListTravel />);

      // Skeleton is delayed to prevent flicker.
      await act(async () => {
        jest.advanceTimersByTime(300);
      });

      // Current implementation shows an ActivityIndicator container on web mobile during initial loading
      expect(screen.getByTestId('cards-scroll-container')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('handles error states correctly', async () => {
    mockUseListTravelData.mockReturnValue({
      data: [],
      total: 0,
      hasMore: false,
      isLoading: false,
      isFetching: false,
      isError: true,
      status: 'error',
      isInitialLoading: false,
      isNextPageLoading: false,
      isEmpty: false,
      refetch: jest.fn(),
      handleEndReached: jest.fn(),
      handleRefresh: jest.fn(),
      isRefreshing: false,
    });

    await renderWithProviders(<ListTravel />);

    // Should show error message
    expect(screen.getByText('Ошибка загрузки')).toBeTruthy();
    expect(screen.getByText('Не удалось загрузить маршруты.')).toBeTruthy();
  });

  it('handles empty state correctly', async () => {
    mockUseListTravelData.mockReturnValue({
      data: [],
      total: 0,
      hasMore: false,
      isLoading: false,
      isFetching: false,
      isError: false,
      status: 'success',
      isInitialLoading: false,
      isNextPageLoading: false,
      isEmpty: true,
      refetch: jest.fn(),
      handleEndReached: jest.fn(),
      handleRefresh: jest.fn(),
      isRefreshing: false,
    });

    await renderWithProviders(<ListTravel />);

    // Should show empty state: нет карточек путешествий
    expect(screen.queryByText('Mountain Trip')).toBeNull();
    expect(screen.queryByText('Beach Vacation')).toBeNull();
  });
});
