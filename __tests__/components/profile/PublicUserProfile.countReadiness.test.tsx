import React from 'react';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';
import PublicUserProfileScreen from '@/app/(tabs)/user/[id]';
import { fetchTravels, fetchTravelFacets } from '@/api/travelListQueries';
import { queryKeys } from '@/api/queryKeys';
import type { Travel } from '@/types/types';
import { ProfileStatPills } from '@/components/profile/ProfileStatPills';
import { i18n } from '@/i18n';

let mockAuthorId = '7';
let mockBadges: number | null | undefined;
let mockSubscribers: number | null | undefined;
let mockProfileError: unknown = null;
let mockSearch: string | undefined;
const mockRouteListeners = new Set<() => void>();
const mockReadSearch = () => mockSearch;
const mockSubscribeSearch = (listener: () => void) => {
  mockRouteListeners.add(listener);
  return () => { mockRouteListeners.delete(listener); };
};
const mockCanGoBack = jest.fn(() => false);
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockSetParams = jest.fn(({ q }: { q?: string }) => {
  mockSearch = q;
  mockRouteListeners.forEach((listener) => listener());
});
jest.mock('expo-router', () => {
  const { useSyncExternalStore } = jest.requireActual('react');
  return {
    useLocalSearchParams: () => ({ id: mockAuthorId }),
    useRoute: () => ({
      key: `profile-${mockAuthorId}`,
      params: { q: useSyncExternalStore(mockSubscribeSearch, mockReadSearch) },
    }),
    useRouter: () => ({ push: jest.fn(), back: mockBack, canGoBack: mockCanGoBack, replace: mockReplace, setParams: mockSetParams }),
    useIsFocused: () => true,
  };
});
jest.mock('@/hooks/useTheme', () => ({
  useThemedColors: () => new Proxy({}, { get: () => '#334455' }),
}));
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => ({ width: 390, isPhone: true, isMobile: true }),
  useResponsiveWidth: () => 390,
}));
jest.mock('@/hooks/useHydrationReady', () => ({ useHydrationReady: () => true }));
jest.mock('@/hooks/useUserProfileCached', () => ({
  useUserProfileCached: () => ({ profile: mockProfileError ? null : {}, isLoading: false, error: mockProfileError, fullName: `Author ${mockAuthorId}` }),
}));
jest.mock('@/context/AuthContext', () => ({ useAuth: () => ({ userId: '1' }) }));
jest.mock('@/hooks/useAchievementsApi', () => ({ useUserAchievements: () => ({
  data: typeof mockBadges === 'number' ? { rank: { badgesCount: mockBadges } } : undefined,
  isError: mockBadges === null,
}) }));
jest.mock('@/hooks/useSubscriptionsData', () => ({
  useSubscriptionsData: () => ({ subscriptions: [], subscribers: [], authors: [], subscribersCount: mockSubscribers }),
}));
jest.mock('@/api/travelListQueries', () => ({ fetchTravels: jest.fn(), fetchTravelFacets: jest.fn() }));
jest.mock('@/api/miscOptimized', () => ({ fetchAllFiltersOptimized: jest.fn(async () => ({ countries: [{ country_id: 1, title_ru: 'Польша', country_code: 'PL' }, { country_id: 2, title_ru: 'Литва', country_code: 'LT' }] })) }));
jest.mock('@/utils/queryRetryPolicy', () => ({ readRetryTwice: () => false }));
jest.mock('@/api/user', () => ({ mapProfileRank: () => null }));
jest.mock('@/utils', () => ({ webTouchScrollStyle: {} }));
jest.mock('@/components/seo/LazyInstantSEO', () => () => null);
jest.mock('@/components/subscriptions/SubscriptionsTabContent', () => () => null);
jest.mock('@/components/screens/profile/PublicProfileOverviewTab', () => ({ PublicProfileOverviewTab: () => null }));
jest.mock('@/components/screens/profile/PublicProfileBlockedState', () => ({ PublicProfileBlockedState: () => null }));
jest.mock('@/components/ui/SubscribeButton', () => () => null);
jest.mock('@/components/ui/StarRating', () => () => null);
jest.mock('@/components/profile/UserSafetyMenu', () => () => null);
jest.mock('@/components/profile/ProtectedContacts', () => () => null);
jest.mock('@/components/ui/SafetyNotice', () => () => null);
jest.mock('@/components/achievements/PeerBadgeGiveButton', () => () => null);
jest.mock('@/components/ui/ImageCardMedia', () => () => null);
jest.mock('@/components/profile/CoverTopoTexture', () => ({ CoverTopoTexture: () => null }));
jest.mock('@/components/ui/UnifiedTravelCard', () => {
  const { Text } = jest.requireActual('react-native');
  return { __esModule: true, default: ({ title }: { title: string }) => <Text>{title}</Text> };
});

type TravelsResult = { data: Travel[]; total: number };
const mockFetchTravels = jest.mocked(fetchTravels);
const trip = { id: 70, name: 'Author seven route', slug: 'author-seven' } as Travel;
const loadError = 'Не удалось загрузить путешествия автора';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('public author route count readiness (#2335)', () => {
  let client: QueryClient;
  beforeEach(() => {
    mockAuthorId = '7';
    mockSubscribers = undefined;
    mockBadges = undefined;
    mockProfileError = null;
    mockSearch = undefined;
    mockSetParams.mockClear();
    mockFetchTravels.mockReset().mockResolvedValue({ data: [], total: 0 });
    jest.mocked(fetchTravelFacets).mockReset().mockResolvedValue({ total: 100, facets: { countries: [{ id: 1, name: 'Польша', count: 60 }, { id: 2, name: 'Литва', count: 40 }, { id: 3, name: 'Франция', count: 0 }] } });
    mockCanGoBack.mockReturnValue(false);
    mockBack.mockClear();
    mockReplace.mockClear();
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  });
  afterEach(() => client.clear());

  function screen() {
    return <QueryClientProvider client={client}><PublicUserProfileScreen /></QueryClientProvider>;
  }

  it.each([0, 7, null])('shows independent social and achievement counts on the own profile (%s)', async value => {
    mockAuthorId = '1';
    const view = await render(screen());
    expect(view.getByLabelText('Подписчики: загрузка')).toBeTruthy();
    expect(view.getByLabelText('Достижения: загрузка')).toBeTruthy();
    expect(view.queryByLabelText('Достижения: 0')).toBeNull();
    expect(view.queryByLabelText('Подписчики: 0')).toBeNull();
    mockSubscribers = value;
    await view.rerender(screen());
    const displayed = value ?? 'количество недоступно';
    expect(view.getAllByLabelText(`Подписчики: ${displayed}`).length).toBeGreaterThan(0);
    expect(view.getByLabelText('Достижения: загрузка')).toBeTruthy();
    mockBadges = value;
    await view.rerender(screen());
    expect(view.getByLabelText(`Достижения: ${displayed}`)).toBeTruthy();
    expect(view.queryByLabelText(/: загрузка/)).toBeNull();
  });

  it('keeps subscription counts private while another author loads', async () => {
    const view = await render(screen());
    expect(view.queryByLabelText(/Подписчики/)).toBeNull();
    expect(view.getByLabelText('Достижения: загрузка')).toBeTruthy();
  });

  it('updates unavailable pill accessibility text when the locale changes', async () => {
    const view = await render(<ProfileStatPills pills={[{ key: 'travels', label: 'Routes', value: null, icon: 'map', onPress: jest.fn() }]} />);
    expect(view.getByLabelText('Routes: количество недоступно')).toBeTruthy();
    try {
      await act(async () => { await i18n.changeLanguage('en'); });
      expect(view.getByLabelText('Routes: count unavailable')).toBeTruthy();
      expect(view.queryByLabelText('Routes: количество недоступно')).toBeNull();
    } finally {
      await view.unmount();
      await act(async () => { await i18n.changeLanguage('ru'); });
    }
  });

  it.each(['ru', 'be', 'uk', 'pl', 'en'])('localizes a missing public profile in %s without exposing server diagnostics', async locale => {
    mockProfileError = Object.assign(new Error('No User matches the given query.'), { status: 404 });
    await act(async () => { await i18n.changeLanguage(locale); });
    try {
      const view = await render(screen());
      expect(view.getByText(i18n.t('errors:utils.networkErrorHandler.zaprashivaemyy_resurs_ne_nayden_859798c3'))).toBeTruthy();
      expect(view.queryByText('No User matches the given query.')).toBeNull();
      expect(view.getByText(i18n.t('auth:app.tabs.user.id.nazad_84ede616'))).toBeTruthy();
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it.each([
    [Object.assign(new Error('fixture network diagnostic'), { status: 0 }), 'errors:utils.networkErrorHandler.net_podklyucheniya_k_internetu_proverte_vash_76b1a868'],
    [Object.assign(new Error('fixture server diagnostic'), { status: 503 }), 'errors:utils.networkErrorHandler.oshibka_servera_pozhaluysta_poprobuyte_pozzh_bec5b04f'],
  ])('distinguishes network/server failures without exposing diagnostics', async (error, key) => {
    mockProfileError = error;
    const view = await render(screen());
    expect(view.getByText(i18n.t(key))).toBeTruthy();
    expect(view.queryByText(error.message)).toBeNull();
  });

  it('leads directly opened missing profiles to the catalog, and otherwise back', async () => {
    mockProfileError = Object.assign(new Error('fixture'), { status: 404 });
    const view = await render(screen());
    await fireEvent.press(view.getByText('Назад'));
    expect(mockReplace).toHaveBeenCalledWith('/search');
    mockCanGoBack.mockReturnValue(true);
    await fireEvent.press(view.getByText('Назад'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it.each(['abc', '0', '-1', '1.5'])('treats %s as an invalid profile identifier', async id => {
    mockAuthorId = id;
    const view = await render(screen());
    expect(view.getByText(i18n.t('auth:app.tabs.user.id.nekorrektnyy_id_polzovatelya_ebab8a55'))).toBeTruthy();
  });

  it('keeps a ready profile navigable while its independent routes request is pending', async () => {
    mockFetchTravels.mockReturnValue(new Promise(() => {}));
    const view = await render(screen());
    expect(view.getByText('Author 7')).toBeTruthy();
    expect(view.queryByLabelText('Маршруты: 0')).toBeNull();
    expect(view.getAllByLabelText('Маршруты')).toHaveLength(2);
    await fireEvent.press(view.getAllByLabelText('Маршруты')[0]);
    expect(view.queryByText('У автора пока нет опубликованных путешествий')).toBeNull();
  });

  it('renders unavailable count in both real consumers after an initial error', async () => {
    mockFetchTravels.mockRejectedValue(new Error('routes failed'));
    const view = await render(screen());
    await waitFor(() => expect(view.getAllByLabelText('Маршруты: количество недоступно')).toHaveLength(2));
    expect(view.getAllByText('—')).toHaveLength(2);
    expect(view.queryByLabelText('Маршруты: 0')).toBeNull();
    expect(view.getByText(loadError)).toBeTruthy();
    await fireEvent.press(view.getAllByLabelText('Маршруты: количество недоступно')[0]);
  });

  it.each([0, 15])('renders confirmed total %i after success', async (total) => {
    const response = deferred<TravelsResult>();
    mockFetchTravels.mockReturnValue(response.promise);
    const view = await render(screen());
    await act(async () => response.resolve({ data: total ? [trip] : [], total }));
    await waitFor(() => expect(view.getAllByLabelText(`Маршруты: ${total}`)).toHaveLength(total ? 2 : 1));
    expect(view.queryByText('—')).toBeNull();
    if (total === 0) expect(within(view.getByLabelText('Маршруты: 0')).getByText('0')).toBeTruthy();
    else expect(view.getByText(trip.name)).toBeTruthy();
    expect(mockFetchTravels).toHaveBeenCalledWith(0, 12, '', { user_id: '7', publish: 1, moderation: 1 }, { signal: expect.anything() });
  });

  it('retains confirmed same-author count and cards when a refresh fails', async () => {
    mockFetchTravels.mockResolvedValue({ data: [trip], total: 15 });
    const view = await render(screen());
    await waitFor(() => expect(view.getAllByLabelText('Маршруты: 15')).toHaveLength(2));
    const refresh = deferred<TravelsResult>();
    mockFetchTravels.mockReturnValue(refresh.promise);
    await act(() => { void client.invalidateQueries({ queryKey: queryKeys.userTravels('7') }); });
    expect(view.getAllByLabelText('Маршруты: 15')).toHaveLength(2);
    await act(async () => refresh.reject(new Error('refresh failed')));
    await waitFor(() => expect(view.getByText(loadError)).toBeTruthy());
    expect(view.getAllByLabelText('Маршруты: 15')).toHaveLength(2);
    expect(view.getByText(trip.name)).toBeTruthy();
  });

  it('keeps the previous page during pagination and isolates authors', async () => {
    mockFetchTravels.mockResolvedValue({ data: [trip], total: 15 });
    const view = await render(screen());
    await waitFor(() => expect(view.getAllByLabelText('Маршруты: 15')).toHaveLength(2));
    const page = deferred<TravelsResult>();
    mockFetchTravels.mockReturnValue(page.promise);
    const pendingPress = fireEvent.press(view.getByText('Показать ещё'));
    await waitFor(() => expect(mockFetchTravels).toHaveBeenLastCalledWith(1, 12, '', { user_id: '7', publish: 1, moderation: 1 }, { signal: expect.anything() }));
    expect(view.getAllByLabelText('Маршруты: 15')).toHaveLength(2);
    expect(view.getByText(trip.name)).toBeTruthy();
    expect(mockFetchTravels).toHaveBeenLastCalledWith(1, 12, '', { user_id: '7', publish: 1, moderation: 1 }, { signal: expect.anything() });
    await act(async () => page.resolve({ data: [], total: 15 }));
    await pendingPress;
    const nextAuthor = deferred<TravelsResult>();
    mockFetchTravels.mockReturnValue(nextAuthor.promise);
    mockAuthorId = '8';
    await view.rerender(screen());
    expect(view.getByText('Author 8')).toBeTruthy();
    expect(view.queryAllByLabelText('Маршруты: 15')).toHaveLength(0);
    expect(view.queryByText(trip.name)).toBeNull();
    await act(async () => nextAuthor.reject(new Error('next author failed')));
    await waitFor(() => expect(view.getAllByLabelText('Маршруты: количество недоступно')).toHaveLength(2));
  });

  it('combines author country facets and server sort with text and resets pages without duplicate rows', async () => {
    const first = { id: 501, name: 'Polish first', slug: 'polish-first' } as Travel;
    const second = { id: 502, name: 'Polish second', slug: 'polish-second' } as Travel;
    mockFetchTravels.mockImplementation(async (page, _size, query, filters) => {
      if ((filters?.countries as number[] | undefined)?.includes(1)) {
        return { data: page ? [first, second] : [first], total: query ? 13 : 60 };
      }
      return { data: [trip], total: 100 };
    });
    const view = await render(screen());
    await view.findByText(trip.name);
    await waitFor(() => expect(fetchTravelFacets).toHaveBeenCalledWith('', { user_id: '7', publish: 1, moderation: 1 }, { signal: expect.anything() }));
    await fireEvent.press(await view.findByTestId('simple-multiselect.open-button'));
    await fireEvent.press(await view.findByText('Польша'));
    expect(view.queryByText('Франция')).toBeNull();
    await fireEvent.press(view.getByRole('button', { name: 'Готово' }));
    await view.findByText(first.name);
    expect(view.getByTestId('public-profile-loaded-count')).toHaveTextContent('Показано 1 из 60');
    expect(view.getAllByLabelText('Маршруты: 100')).toHaveLength(2);
    await fireEvent.changeText(view.getByLabelText('Поиск по маршрутам автора'), 'Krakow');
    await waitFor(() => expect(mockFetchTravels).toHaveBeenLastCalledWith(0, 12, 'Krakow', { user_id: '7', publish: 1, moderation: 1, countries: [1] }, { signal: expect.anything() }));
    await fireEvent.press(view.getByRole('radio', { name: i18n.t('travel:components.listTravel.sortings.popularDesc') }));
    await waitFor(() => expect(mockFetchTravels).toHaveBeenLastCalledWith(0, 12, 'Krakow', { user_id: '7', publish: 1, moderation: 1, countries: [1], sort: 'popular_desc' }, { signal: expect.anything() }));
    await fireEvent.press(view.getByText('Показать ещё'));
    await view.findByText(second.name);
    expect(view.getAllByText(first.name)).toHaveLength(1);
    expect(view.getByTestId('public-profile-loaded-count')).toHaveTextContent('Показано 2 из 13');
    await fireEvent.press(view.getByRole('radio', { name: i18n.t('travel:components.listTravel.sortings.nameAsc') }));
    await waitFor(() => expect(mockFetchTravels).toHaveBeenLastCalledWith(0, 12, 'Krakow', { user_id: '7', publish: 1, moderation: 1, countries: [1], sort: 'name_asc' }, { signal: expect.anything() }));
    expect(view.queryByText(second.name)).toBeNull();
    // Returning to a previously visited sort must not restore cached page two.
    await fireEvent.press(view.getByRole('radio', { name: i18n.t('travel:components.listTravel.sortings.popularDesc') }));
    await waitFor(() => expect(mockFetchTravels).toHaveBeenLastCalledWith(0, 12, 'Krakow', { user_id: '7', publish: 1, moderation: 1, countries: [1], sort: 'popular_desc' }, { signal: expect.anything() }));
    expect(view.queryByText(second.name)).toBeNull();
    await fireEvent.press(view.getByRole('radio', { name: i18n.t('travel:components.listTravel.sortings.nameAsc') }));
    await waitFor(() => expect(mockFetchTravels).toHaveBeenLastCalledWith(0, 12, 'Krakow', { user_id: '7', publish: 1, moderation: 1, countries: [1], sort: 'name_asc' }, { signal: expect.anything() }));
    await fireEvent.press(view.getByText('Сбросить страны'));
    await waitFor(() => expect(mockFetchTravels).toHaveBeenLastCalledWith(0, 12, 'Krakow', { user_id: '7', publish: 1, moderation: 1, sort: 'name_asc' }, { signal: expect.anything() }));
    expect(view.getByDisplayValue('Krakow')).toBeTruthy();
  });

  it.each(['ru', 'be', 'uk', 'pl', 'en'])('localizes author filter and sorting controls in %s', async locale => {
    await act(async () => { await i18n.changeLanguage(locale); });
    try {
      const view = await render(screen());
      const countryLabel = i18n.t('sharedStatic:publicProfileTravels.countryFilter');
      const sortLabel = i18n.t('sharedStatic:publicProfileTravels.sortLabel');
      expect(countryLabel).not.toContain('publicProfileTravels.');
      expect(sortLabel).not.toContain('publicProfileTravels.');
      expect(await view.findAllByText(countryLabel)).not.toHaveLength(0);
      expect(view.getByText(sortLabel)).toBeTruthy();
      await waitFor(() => expect(view.getByRole('radio', { name: i18n.t('travel:components.listTravel.sortings.newest') })).toBeTruthy());
      if (locale === 'en') {
        await fireEvent.press(view.getByTestId('simple-multiselect.open-button'));
        expect(await view.findByText('Poland')).toBeTruthy();
      }
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it('names the author country picker rather than an anonymous selection button (#4577)', async () => {
    mockFetchTravels.mockResolvedValue({ data: [trip], total: 1 });
    const view = await render(screen());
    expect(await view.findByRole('button', { name: 'Страны автора' })).toBeTruthy();
  });

  it('does not report zero matches when a new filtered author query is paused offline (#4577)', async () => {
    mockFetchTravels.mockResolvedValue({ data: [trip], total: 1 });
    const view = await render(screen());
    await view.findByText(trip.name);
    await view.findByTestId('simple-multiselect.open-button');
    try {
      await act(async () => { onlineManager.setOnline(false); });
      await fireEvent.press(view.getByTestId('simple-multiselect.open-button'));
      await fireEvent.press(await view.findByText('Польша'));
      await fireEvent.press(view.getByRole('button', { name: 'Готово' }));
      expect(await view.findByText('Нет подключения. Результаты этой подборки пока недоступны.')).toBeTruthy();
      expect(view.queryByText('Найдено маршрутов: 0')).toBeNull();
      expect(view.queryByText('Маршруты не найдены')).toBeNull();
    } finally { await act(async () => { onlineManager.setOnline(true); }); }
  });

  it('discards unusable old selection revisions but keeps the reusable unfiltered author cache (#4578)', async () => {
    mockFetchTravels.mockResolvedValue({ data: [trip], total: 1 });
    const view = await render(screen());
    await view.findByText(trip.name);
    await fireEvent.press(view.getByRole('radio', { name: i18n.t('travel:components.listTravel.sortings.popularDesc') }));
    await waitFor(() => expect(client.getQueryCache().getAll().some(query => query.queryKey[0] === 'user-travels' && query.queryKey[4] === 'popular_desc' && query.state.data)).toBe(true));
    await fireEvent.press(view.getByRole('radio', { name: i18n.t('travel:components.listTravel.sortings.nameAsc') }));
    await waitFor(() => expect(client.getQueryCache().getAll().some(query => query.queryKey[0] === 'user-travels' && query.queryKey[4] === 'popular_desc')).toBe(false));
    expect(client.getQueryCache().getAll().some(query => query.queryKey[0] === 'user-travels' && query.queryKey[2] === '' && query.queryKey[4] === '' && query.state.data)).toBe(true);
  });

  it('searches published routes across all pages and restores the search from the route', async () => {
    const matches = Array.from({ length: 12 }, (_, index) => ({
      id: 100 + index, name: `GR21 №${index + 1}`, slug: `gr21-${index + 1}`,
    }) as Travel);
    const lastMatch = { id: 200, name: 'GR21 №13', slug: 'gr21-13' } as Travel;
    const authorFilter = { user_id: '7', publish: 1, moderation: 1 };
    mockFetchTravels.mockImplementation(async (page, _size, query) => query
      ? { data: page === 0 ? matches : [lastMatch], total: 13 }
      : { data: [trip], total: 358 });

    const view = await render(screen());
    await view.findByText(trip.name);
    const search = view.getByLabelText('Поиск по маршрутам автора');
    await fireEvent.changeText(search, 'G');
    await fireEvent.changeText(search, 'GR21');
    expect(view.getByDisplayValue('GR21')).toBeTruthy();
    expect(mockSetParams).not.toHaveBeenCalled();
    expect(view.queryByText(trip.name)).toBeNull();
    expect(view.queryByText('Маршруты не найдены')).toBeNull();
    expect(mockFetchTravels).toHaveBeenCalledTimes(1);

    await view.findByText('GR21 №1');
    expect(mockSetParams.mock.calls).toEqual([[{ q: 'GR21' }]]);
    expect(mockFetchTravels).toHaveBeenLastCalledWith(0, 12, 'GR21', authorFilter, { signal: expect.anything() });
    expect(view.getByTestId('public-profile-loaded-count')).toHaveTextContent('Показано 12 из 13');
    expect(view.getAllByLabelText('Маршруты: 358')).toHaveLength(2);
    await fireEvent.press(view.getByText('Показать ещё'));
    await view.findByText(lastMatch.name);
    expect(mockFetchTravels).toHaveBeenLastCalledWith(1, 12, 'GR21', authorFilter, { signal: expect.anything() });
    expect(view.getByText('GR21 №1')).toBeTruthy();
    expect(view.getByTestId('public-profile-loaded-count')).toHaveTextContent('Показано 13 из 13');
    expect(view.queryByText('Показать ещё')).toBeNull();

    await view.unmount();
    const returnedView = await render(screen());
    expect(returnedView.getByDisplayValue('GR21')).toBeTruthy();
    expect(returnedView.getByText(lastMatch.name)).toBeTruthy();
  });

  it('clears a confirmed empty search and cancels an obsolete query', async () => {
    const obsoleteQuery = deferred<TravelsResult>();
    mockSearch = 'obsolete';
    mockFetchTravels.mockImplementation(async (_page, _size, query) => {
      if (query === 'obsolete') return obsoleteQuery.promise;
      return query ? { data: [], total: 0 } : { data: [trip], total: 358 };
    });
    const view = await render(screen());
    const initialRequest = mockFetchTravels.mock.calls.find((args) => args[2] === 'obsolete');
    expect(initialRequest?.[4]?.signal?.aborted).toBe(false);
    await fireEvent.changeText(view.getByLabelText('Поиск по маршрутам автора'), 'Missing');
    expect(initialRequest?.[4]?.signal?.aborted).toBe(true);
    await view.findByText('Маршруты не найдены');
    await act(async () => obsoleteQuery.resolve({ data: [trip], total: 1 }));
    expect(view.queryByText(trip.name)).toBeNull();

    await fireEvent.press(view.getByRole('button', { name: 'Сбросить поиск' }));
    expect(mockSetParams).toHaveBeenLastCalledWith({ q: undefined });
    expect(view.queryByText('Маршруты не найдены')).toBeNull();
    expect(view.getByText(trip.name)).toBeTruthy();
  });

  it('lets a new author route and its direct query replace an uncommitted edit', async () => {
    jest.useFakeTimers();
    try {
      mockFetchTravels.mockResolvedValue({ data: [], total: 0 });
      const view = await render(screen());
      await fireEvent.changeText(view.getByLabelText('Поиск по маршрутам автора'), 'uncommitted');
      mockAuthorId = '8';
      mockSearch = 'trail %20';
      await view.rerender(screen());
      await act(async () => { jest.advanceTimersByTime(310); });

      expect(view.getByDisplayValue('trail %20')).toBeTruthy();
      expect(mockSetParams).not.toHaveBeenCalled();
      expect(mockFetchTravels.mock.calls.map(([, , query, filter]) => [query, filter.user_id])).toEqual([
        ['', '7'], ['', '8'], ['trail %20', '8'],
      ]);
    } finally {
      jest.useRealTimers();
    }
  });
});
