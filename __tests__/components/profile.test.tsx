import type { ComponentProps, ComponentType, ReactElement } from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { PaperProvider } from 'react-native-paper';
import { NativeMenuAccessibilityProvider, NativeMenuBackground } from '@/components/ui/NativeMenuAccessibilityScope';
import { useAuth } from '@/context/AuthContext';
import { useAuthStore } from '@/stores/authStore';
import { resetAuthTransitionForTests } from '@/utils/authTransition';
import { useFavorites } from '@/context/FavoritesContext';
import InstantSEO from '@/components/seo/LazyInstantSEO';
import type { MyAchievements, UserRank } from '@/api/achievements';
import type { MyTravelsPayload } from '@/api/travelsApi';
import { mockPush, mockReplace, mockUseRouter, resetExpoRouterMocks } from '../helpers/expoRouterMock';
import { createQueryWrapper } from '../helpers/testQueryClient';
import { mockFetchMyTravels, mockMyTravelsPayload, mockUnwrapMyTravelsPayload, resetTravelsApiMocks } from '../helpers/mockTravelsApi';
import {
  createAuthValue,
  createFavoriteItem,
  createFavoritesValue,
  createHistoryItem,
} from '../helpers/mockContextValues';
import {
  SUBSCRIBER_FIXTURE,
  SUBSCRIPTION_AUTHOR_FIXTURE,
} from '../fixtures/travelFixtures';

jest.mock('@/context/AuthContext');
jest.mock('@/components/seo/LazyInstantSEO', () => ({ __esModule: true, default: jest.fn(() => null) }));
jest.mock('react-native-paper', () => jest.requireActual('react-native-paper'));

jest.setTimeout(15000);

let mockMyAchievementsData: MyAchievements | null = null;

jest.mock('@/hooks/useAchievementsApi', () => ({
  useOwnPeerAchievements: () => ({ data: { peerReceived: [] } }),
  useMyAchievements: jest.fn(() => ({
    data: mockMyAchievementsData,
    scopeId: 'profile-fixture',
    isCurrentScope: () => true,
    isFetching: false,
    isSuccess: Boolean(mockMyAchievementsData),
  })),
  // useGamification.ts теперь подписывается на публичный ответ для засева кэшей —
  // на своём профиле user-хуки не активны, но модуль импортирует функцию, поэтому
  // она обязана существовать в моке.
  useUserAchievements: jest.fn(() => ({
    data: undefined,
    isFetching: false,
    isSuccess: false,
  })),
}));

jest.mock('expo-router', () => ({
  useRouter: mockUseRouter,
  useLocalSearchParams: jest.fn().mockReturnValue({}),
  usePathname: jest.fn().mockReturnValue('/profile'),
  useIsFocused: jest.fn().mockReturnValue(true),
}));

const mockFetchUserCountryProgress = jest.fn();

jest.mock('@/api/user', () => ({
  mapProfileRank: jest.fn().mockReturnValue(null),
  normalizeProfileName: (raw: unknown) => {
    const value = String(raw ?? '').trim();
    return value === 'null' || value === 'undefined' ? '' : value;
  },
  resolveProfileFullName: (profile: { first_name?: unknown; last_name?: unknown }) =>
    [profile.first_name, profile.last_name]
      .map((part) => String(part ?? '').trim())
      .filter((part) => part && part !== 'null' && part !== 'undefined')
      .join(' '),
  fetchUserProfile: jest.fn().mockResolvedValue({
    id: '123',
    first_name: 'Test',
    last_name: 'User',
    avatar: null,
  }),
  uploadUserProfileAvatarFile: jest.fn(),
  fetchUserTravelStatuses: jest.fn().mockResolvedValue([]),
  fetchUserCountryProgress: mockFetchUserCountryProgress,
  fetchMySubscriptions: jest.fn().mockResolvedValue([]),
  fetchMySubscribers: jest.fn().mockResolvedValue([]),
  fetchSubscriptionStatus: jest.fn().mockResolvedValue(false),
  subscribeToUser: jest.fn().mockResolvedValue(null),
  unsubscribeFromUser: jest.fn().mockResolvedValue(null),
  normalizeAvatar: (raw: unknown) => {
    const str = String(raw ?? '').trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (lower === 'null' || lower === 'undefined') return null;
    return str;
  },
}));

const mockLoadTravelStatuses = jest.fn(() => Promise.resolve());
const mockFetchAllCountries = jest.fn();
let mockTravelStatusEntries: Array<{
  id: number;
  type: 'travel';
  title: string;
  url: string;
  country?: string;
  status: 'visited' | 'planned' | 'wishlist';
  addedAt: number;
}> = [];

jest.mock('@/stores/travelStatusStore', () => ({
  // #994: travelStatus на React Query — сохраняем чистые хелперы, подменяем данные.
  ...jest.requireActual('@/stores/travelStatusStore'),
  useTravelStatus: jest.fn(() => mockTravelStatusEntries),
  loadTravelStatus: mockLoadTravelStatuses,
  setTravelStatus: jest.fn(() => Promise.resolve()),
  removeTravelStatus: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/api/misc', () => ({
  fetchAllCountries: mockFetchAllCountries,
}));

jest.mock('@/hooks/useUserProfile', () => ({
  useUserProfile: () => ({
    profileDataUpdatedAt: 0,
    profile: {
      id: '123',
      first_name: 'Test',
      last_name: 'User',
      avatar: null,
      youtube: '',
      instagram: '',
      twitter: '',
      vk: '',
      user: 123,
    },
    setProfile: jest.fn(),
    isLoading: false,
    loadProfile: jest.fn(),
    syncAvatar: jest.fn(),
    fullName: 'Test User',
  }),
}));

jest.mock('@/hooks/useAvatarUpload', () => ({
  useAvatarUpload: () => ({
    avatarFile: null,
    avatarPreviewUrl: '',
    setAvatarPreviewUrl: jest.fn(),
    isUploading: false,
    pickAvatar: jest.fn(),
    uploadAvatar: jest.fn(),
    pickAndUpload: jest.fn(),
    handleWebFileSelected: jest.fn(),
    webFileInputRef: { current: null },
  }),
}));

jest.mock('@/api/travelsApi', () => ({
  fetchMyTravels: mockFetchMyTravels,
  unwrapMyTravelsPayload: mockUnwrapMyTravelsPayload,
}));

jest.mock('@/utils/storageBatch', () => ({
  getStorageBatch: jest.fn().mockResolvedValue({
    userName: 'Test User',
    userId: '123',
    userEmail: 'user@example.com',
  }),
  setStorageBatch: jest.fn().mockResolvedValue(undefined),
  removeStorageBatch: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-image-picker', () => ({
    launchImageLibraryAsync: jest.fn(),
    MediaTypeOptions: { Images: 'Images' },
}));

// Профиль тянет подписки и непрочитанные сообщения через React Query — мокаем,
// чтобы не требовать сетевых queryFn в тесте.
const mockUseSubscriptionsData = jest.fn();

jest.mock('@/hooks/useSubscriptionsData', () => ({
  useSubscriptionsData: (...args: unknown[]) => mockUseSubscriptionsData(...args),
}));

jest.mock('@/hooks/useMessages', () => ({
  useUnreadCount: () => ({ count: 0 }),
}));

jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { FlatList } = require('react-native');

  type MockFlashListProps = ComponentProps<typeof FlatList> & {
    ListHeaderComponent?: ComponentType<unknown> | ReactElement | null;
  };

  const FlashList = ({ ListHeaderComponent, ...props }: MockFlashListProps) => {
    const header = ListHeaderComponent
      ? React.isValidElement(ListHeaderComponent)
        ? ListHeaderComponent
        : React.createElement(ListHeaderComponent)
      : null;

    return React.createElement(FlatList, {
      ...props,
      ListHeaderComponent: header,
    });
  };

  return { FlashList };
});

const ProfileScreen = require('@/app/(tabs)/profile').default;

const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockUseFavorites = useFavorites as jest.MockedFunction<typeof useFavorites>;

const makeRank = (overrides: Partial<UserRank> = {}): UserRank => ({
  level: 1,
  title: 'Новичок',
  totalPoints: 0,
  badgesCount: 0,
  currentLevelMinPoints: 0,
  nextLevelMinPoints: 100,
  nextLevelTitle: 'Путешественник',
  isMaxLevel: false,
  progressRatio: 0,
  remainingPoints: 100,
  recomputedAt: null,
  ...overrides,
});

const makeAchievements = (rankOverrides: Partial<UserRank> = {}): MyAchievements => ({
  rank: makeRank(rankOverrides),
  earned: [],
  locked: [],
  recentlyEarned: [],
  activityTypes: [],
});

const setupAuth = (overrides?: Partial<ReturnType<typeof useAuth>>) => {
  const auth = createAuthValue(overrides);
  // The actual author query reads the verified store, not only the mocked
  // AuthContext. Give both the same synthetic settled identity.
  const owner = auth.isAuthenticated ? auth.userId : null;
  mockUseAuth.mockReturnValue({ ...auth, userId: owner });
  useAuthStore.setState({
    authReady: auth.authReady, isAuthenticated: auth.isAuthenticated, userId: owner,
    username: auth.isAuthenticated ? auth.username : '', isSuperuser: auth.isAuthenticated && auth.isSuperuser,
  });
};

const setupFavorites = (favoritesLen = 2, historyLen = 5) => {
  mockUseFavorites.mockReturnValue(
    createFavoritesValue({
      favorites: Array.from({ length: favoritesLen }, (_, i) => createFavoriteItem(i + 1)),
      viewHistory: Array.from({ length: historyLen }, (_, i) => createHistoryItem(i + 1)),
    })
  );
};

describe('ProfileScreen', () => {
  const priorAuth = useAuthStore.getState();
  beforeEach(() => {
    resetAuthTransitionForTests();
    jest.clearAllMocks();
    resetExpoRouterMocks();
    resetTravelsApiMocks();
    mockFetchMyTravels.mockResolvedValue(require('../fixtures/travelFixtures').MY_TRAVELS_FIXTURE);
    mockUseSubscriptionsData.mockReturnValue({
      subscriptions: [],
      subscribers: [],
      subscriptionsCount: 0,
      subscribersCount: 0,
      subscriptionsDataUpdatedAt: 0,
      subscribersDataUpdatedAt: 0,
      authors: [],
      subscriptionsLoading: false,
      subscribersLoading: false,
      subscriptionsPage: { canLoadMore: false, hasError: false },
      subscribersPage: { canLoadMore: false, hasError: false },
      handleUnsubscribe: jest.fn(),
    });
    mockFetchAllCountries.mockResolvedValue([
      { country_id: '1', title_ru: 'Польша', title_en: 'Poland', country_code: 'PL' },
      { country_id: '2', title_ru: 'Литва', title_en: 'Lithuania', country_code: 'LT' },
      { country_id: '3', title_ru: 'Беларусь', title_en: 'Belarus', country_code: 'BY' },
      { country_id: '4', title_ru: 'Германия', title_en: 'Germany', country_code: 'DE' },
    ]);
    mockFetchUserCountryProgress.mockResolvedValue({
      total_count: 4,
      visited_count: 3,
      remaining_count: 1,
      countries: [
        {
          country_id: 1,
          country_code: 'PL',
          region: 'europe',
          title_ru: 'Польша',
          title_en: 'Poland',
          visited: true,
          visited_travels_count: 2,
          first_visited_date: '2024-05-12',
        },
        {
          country_id: 2,
          country_code: 'LT',
          region: 'europe',
          title_ru: 'Литва',
          title_en: 'Lithuania',
          visited: true,
          visited_travels_count: 1,
          first_visited_date: '2024-05-12',
        },
        {
          country_id: 3,
          country_code: 'BY',
          region: 'europe',
          title_ru: 'Беларусь',
          title_en: 'Belarus',
          visited: true,
          visited_travels_count: 1,
          first_visited_date: '2024-05-12',
        },
        {
          country_id: 4,
          country_code: 'DE',
          region: 'europe',
          title_ru: 'Германия',
          title_en: 'Germany',
          visited: false,
          visited_travels_count: 0,
          first_visited_date: null,
        },
      ],
    });
    mockMyAchievementsData = null;
    mockTravelStatusEntries = [];
  });

  afterEach(() => {
    resetAuthTransitionForTests();
    useAuthStore.setState(priorAuth);
  });

  const renderProfile = async () => {
    return await render(
      <NativeMenuAccessibilityProvider>
        <PaperProvider>
          <NativeMenuBackground><ProfileScreen /></NativeMenuBackground>
        </PaperProvider>
      </NativeMenuAccessibilityProvider>,
      { wrapper: createQueryWrapper().Wrapper },
    );
  };

  // #2898: гость видит выгоды аккаунта и две кнопки вместо «Войдите» + «Войти».
  it('shows the guest account prompt when user is not authenticated', async () => {
    setupAuth({ isAuthenticated: false });
    setupFavorites(0, 0);

    const { findByText, findByTestId } = await renderProfile();

    expect(await findByText('Ваш профиль')).toBeTruthy();
    expect(await findByTestId('guest-account-prompt-register')).toBeTruthy();
    expect(await findByTestId('guest-account-prompt-login')).toBeTruthy();
    expect(jest.mocked(InstantSEO).mock.calls.at(-1)?.[0]).toMatchObject({
      title: 'Профиль | MeTravel',
      canonical: 'https://metravel.by/profile',
      robots: 'noindex, nofollow',
    });
  });

  it('shows profile info, quick actions and stats', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(2, 5);

    const { findByText, findByLabelText, findAllByLabelText, findAllByText, getByLabelText, getAllByLabelText, queryByText } = await renderProfile();

    expect(await findByText('Test User')).toBeTruthy();
    // Компактная шапка: быстрые действия — icon-only чипы поверх баннера,
    // подпись живёт в accessibilityLabel (правило «шапка ≤20% на мобильном»).
    expect(await findByLabelText('Чаты')).toBeTruthy();
    expect(await findByLabelText('Поездки')).toBeTruthy();
    expect(await findByLabelText('Меню профиля')).toBeTruthy();
    expect(await findByLabelText('Календарь')).toBeTruthy();
    expect(queryByText('user@example.com')).toBeNull();

    // Счётчики во вкладках
    await waitFor(() => {
      expect(getByLabelText('Маршруты: 3')).toBeTruthy();
      expect(getByLabelText('Подписчики')).toBeTruthy();
      expect(getByLabelText('Подписки')).toBeTruthy();
      expect(getByLabelText('Хочу поехать: 2')).toBeTruthy();
      expect(getByLabelText('Недавно смотрел: 5')).toBeTruthy();
    });
    expect(getAllByLabelText('Маршруты: 3')).toHaveLength(1);
    expect(getAllByLabelText('Хочу поехать: 2')).toHaveLength(1);
    expect(getAllByLabelText('Недавно смотрел: 5')).toHaveLength(1);

    // Статистика автора и личный календарь живут во вкладке "Статистика"
    await fireEvent.press(getByLabelText('Статистика профиля'));
    expect(await findByText('Личный календарь')).toBeTruthy();
    expect(await findByText('Мои статусы поездок')).toBeTruthy();
    expect((await findAllByText('Были')).length).toBeGreaterThan(0);
    expect(await findByText('Планируют')).toBeTruthy();
    expect(queryByText('По каждому путешествию')).toBeNull();
    expect(queryByText(/Когда backend начнёт отдавать/i)).toBeNull();

    expect(await findByLabelText('Сохранили: 8')).toBeTruthy();
    expect((await findAllByLabelText('Были: 3')).length).toBeGreaterThan(0);
    expect((await findAllByLabelText('Планируют: 7')).length).toBeGreaterThan(0);
    expect(mockFetchMyTravels).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: '123', includeDrafts: true, beforeFetch: expect.any(Function) })
    );
    expect(useAuthStore.getState()).toMatchObject({ authReady: true, isAuthenticated: true, userId: '123' });
  });

  it('exposes explicit expansion and active state on the compact profile filter host', async () => {
    const { OwnTravelFilterToggle } = require('@/components/screens/profile/OwnTravelFilters');
    const onPress = jest.fn();
    const ui = await render(<OwnTravelFilterToggle expanded={false} active={true} onPress={onPress} />);
    const toggle = () => ui.getByTestId('profile-travel-filter-toggle');
    expect(toggle().props.accessibilityState.expanded).toBe(false);
    expect(toggle().props['aria-expanded']).toBe(false);
    expect(toggle().props['aria-pressed']).toBe(true);
    await fireEvent.press(toggle());
    expect(onPress).toHaveBeenCalledTimes(1);
    await ui.rerender(<OwnTravelFilterToggle expanded={true} active={true} onPress={onPress} />);
    expect(toggle().props.accessibilityState.expanded).toBe(true);
    expect(toggle().props['aria-expanded']).toBe(true);
    expect(toggle().props['aria-pressed']).toBe(true);
  });

  it('keeps the active draft tab and counters through title search, sort, empty and reset', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockMyTravelsPayload([
      { id: 21, title: 'Волга', publication_status: 'draft' },
      { id: 22, title: 'Сочи', publication_status: 'published' },
    ] as never);
    const view = await renderProfile();
    await fireEvent.press(await view.findByLabelText('Черновики маршрутов: 1'));
    expect(await view.findByText('Волга')).toBeTruthy();
    // Native/desktop test viewports may expose the full panel, while compact
    // phones now disclose it via the adjacent tab-rail action.
    const compactFilter = view.queryByTestId('profile-travel-filter-toggle');
    if (compactFilter) await fireEvent.press(compactFilter);
    jest.useFakeTimers();
    try {
      await fireEvent.changeText(view.getByLabelText('Поиск по названию'), 'Сочи');
      await act(async () => { jest.advanceTimersByTime(310); });
    } finally {
      jest.useRealTimers();
    }
    expect(await view.findByText('Маршруты не найдены')).toBeTruthy();
    await fireEvent.press(view.getByText('Недавно изменённые'));
    await waitFor(() => expect(mockFetchMyTravels).toHaveBeenCalledWith(expect.objectContaining({
      query: 'Сочи', sort: 'updated_desc', publicationStatus: ['draft', 'pending_review'],
    })));
    await fireEvent.press(view.getByText('Сбросить'));
    expect(await view.findByText('Волга')).toBeTruthy();
    expect(view.queryByText('Сочи')).toBeNull();
    expect(view.getByLabelText('Маршруты: 2')).toBeTruthy();
  });

  it('shows draft travels as regular cards in profile routes', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockMyTravelsPayload([
      {
        id: 776,
        title: 'Опубликованный Алтай',
        countryName: 'Россия',
        publish: 1,
        moderation: 1,
        publication_status: 'published',
      },
      {
        id: 777,
        title: 'Черновик Кавказа',
        countryName: 'Грузия',
        publish: 0,
        moderation: 0,
        updated_at: '2026-07-10T12:00:00Z',
      },
    ] as never);

    const { findByLabelText, findByText, queryByText } = await renderProfile();

    await fireEvent.press(await findByLabelText('Маршруты: 2'));

    expect(await findByText('Опубликованный Алтай')).toBeTruthy();
    expect(await findByText('Черновик Кавказа')).toBeTruthy();
    expect(await findByText('Черновик')).toBeTruthy();

    await fireEvent.press(await findByLabelText('Черновики маршрутов: 1'));
    expect(await findByText('Черновик Кавказа')).toBeTruthy();
    await waitFor(() => {
      expect(queryByText('Опубликованный Алтай')).toBeNull();
    });

    await fireEvent.press(await findByLabelText('Опубликованные маршруты: 1'));
    expect(await findByText('Опубликованный Алтай')).toBeTruthy();
    await waitFor(() => {
      expect(queryByText('Черновик Кавказа')).toBeNull();
    });

    await fireEvent.press(await findByLabelText('Маршруты: 2'));
    expect(
      await findByLabelText(/Путешествие: Черновик Кавказа\./),
    ).toBeTruthy();
  });

  // #1865: сбой общего списка автора обнуляет travelsCount и publicationCounts,
  // и вкладки рисовали ноль — сбой был неотличим от пустого профиля.
  it('shows unavailable tab counters when the author list request fails', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockFetchMyTravels.mockRejectedValue(new Error('502 Bad Gateway'));

    const { findByLabelText, queryByLabelText, queryByTestId, queryByText } = await renderProfile();

    expect(await findByLabelText('Маршруты: количество недоступно')).toBeTruthy();
    expect(await findByLabelText('Опубликованные маршруты: количество недоступно')).toBeTruthy();
    expect(await findByLabelText('Черновики маршрутов: количество недоступно')).toBeTruthy();
    // Голая подпись без числа = бейджа нет вовсе, то есть «честный ноль».
    expect(queryByLabelText('Маршруты')).toBeNull();

    await fireEvent.press(await findByLabelText('Уровень, значки и достижения'));
    expect(queryByTestId('profile-first-steps-card')).toBeNull();
    expect(queryByText('Маршрут')).toBeNull();

    await fireEvent.press(await findByLabelText('Статистика профиля'));
    expect(queryByText(/Маршрутов:/)).toBeNull();
  });

  // #1865: счётчики считает общий список, а «Повторить» на вкладке-срезе
  // перечитывало только сам срез — цифры оставались недоступными.
  it('retries the author list behind the counters from a status tab', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockFetchMyTravels.mockRejectedValue(new Error('502 Bad Gateway'));

    const { findByLabelText } = await renderProfile();

    await fireEvent.press(await findByLabelText('Черновики маршрутов: количество недоступно'));

    const authorListCalls = () => mockFetchMyTravels.mock.calls.filter(
      ([params]) => !(params as { publicationStatus?: readonly string[] })?.publicationStatus,
    ).length;
    const retry = await findByLabelText('Повторить');
    const callsBeforeRetry = authorListCalls();

    await fireEvent.press(retry);

    await waitFor(() => {
      expect(authorListCalls()).toBeGreaterThan(callsBeforeRetry);
    });
  });

  it('opens calendar from profile header quick action', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(2, 5);

    const { findByLabelText } = await renderProfile();

    await fireEvent.press(await findByLabelText('Календарь'));

    expect(mockPush).toHaveBeenCalledWith('/calendar');
  });

  it('opens my trips from profile header quick action', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(2, 5);

    const { findByLabelText } = await renderProfile();

    await fireEvent.press(await findByLabelText('Поездки'));

    expect(mockPush).toHaveBeenCalledWith('/trips/my');
  });

  it.each([true, false])('redirects after logout only when it succeeds (%s)', async (completed) => {
    const logoutMock = jest.fn().mockResolvedValue(completed);
    setupAuth({ isAuthenticated: true, logout: logoutMock });
    setupFavorites(0, 0);

    const { getByLabelText, getByText, queryByTestId } = await renderProfile();

    // Открываем меню профиля
    await waitFor(() => getByLabelText('Меню профиля'));
    await fireEvent.press(getByLabelText('Меню профиля'));
    expect(queryByTestId('native-menu-overlay')).toBeTruthy();

    // Ждем появления кнопки выхода (ищем по тексту)
    await waitFor(() => getByText('Выйти'));
    await fireEvent.press(getByText('Выйти'));

    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalled();
      if (completed) expect(mockReplace).toHaveBeenCalledWith('/login');
      else expect(mockReplace).not.toHaveBeenCalledWith('/login');
      expect(queryByTestId('native-menu-overlay')).toBeNull();
    });
  });

  it('switches tabs and shows content', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(1, 1);

    const { getByLabelText, findByLabelText } = await renderProfile();

    // По умолчанию активна вкладка "Уровень"; переключаемся на "Маршруты"
    await fireEvent.press(await findByLabelText('Маршруты: 3'));
    expect(await findByLabelText('Путешествие: My Travel 1. Страны: Польша')).toBeTruthy();
    // Карточка и её отдельная кнопка имеют разные доступные имена.
    expect(getByLabelText('Добавить в «Хочу поехать»: My Travel 1')).toBeTruthy();

    await fireEvent.press(getByLabelText('Хочу поехать: 1'));
    expect(await findByLabelText(/Fav 1/)).toBeTruthy();

    await fireEvent.press(getByLabelText('Недавно смотрел: 1'));
    expect(await findByLabelText(/History 1/)).toBeTruthy();
  });

  it('opens subscriptions and subscribers inside the profile tab area', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockUseSubscriptionsData.mockImplementation((options?: { readSubscriptions?: boolean }) => ({
      subscriptions: [SUBSCRIPTION_AUTHOR_FIXTURE],
      subscribers: [{ profile: { user: SUBSCRIBER_FIXTURE.user, display_name: 'Мария Сидорова', avatar_url: null }, travels: [], travelsTotal: 0 }],
      subscriptionsCount: 1,
      subscribersCount: 1,
      subscriptionsDataUpdatedAt: 0,
      subscribersDataUpdatedAt: 0,
      authors: options?.readSubscriptions
        ? [{
            profile: { user: SUBSCRIPTION_AUTHOR_FIXTURE.user, display_name: 'Иван Петров', avatar_url: null },
            travels: [],
            travelsTotal: 0,
          }]
        : [],
      subscriptionsLoading: false,
      subscribersLoading: false,
      subscriptionsPage: { canLoadMore: false, hasError: false },
      subscribersPage: { canLoadMore: false, hasError: false },
      handleUnsubscribe: jest.fn(),
    }));

    const { findByLabelText, findByText } = await renderProfile();

    await fireEvent.press(await findByLabelText('Подписки: 1'));
    expect(await findByText('Иван Петров')).toBeTruthy();
    expect(await findByText('1 автор')).toBeTruthy();

    await fireEvent.press(await findByLabelText('Подписчики: 1'));
    expect(await findByText('Мария Сидорова')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows countries progress with visited and remaining countries', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockTravelStatusEntries = [
      {
        id: 501,
        type: 'travel',
        title: 'Минск',
        url: '/travels/minsk',
        country: 'Беларусь',
        status: 'visited',
        addedAt: 1,
      },
      {
        id: 502,
        type: 'travel',
        title: 'Берлин',
        url: '/travels/berlin',
        country: 'Германия',
        status: 'wishlist',
        addedAt: 2,
      },
    ];

    const { findByLabelText, findByText, findAllByText, getAllByText } = await renderProfile();

    const requestsBeforeCountryTabs = mockFetchMyTravels.mock.calls.length;
    expect(mockFetchUserCountryProgress).not.toHaveBeenCalled();
    await fireEvent.press(await findByLabelText('Страны профиля'));

    expect((await findAllByText('Посетили')).length).toBeGreaterThan(0);
    expect(await findByText('Статистика по странам')).toBeTruthy();
    expect((await findAllByText('12 мая 2024 г.')).length).toBeGreaterThan(0);
    expect(getAllByText('2 раза').length).toBeGreaterThan(0);
    expect(await findByText('Прогресс по регионам')).toBeTruthy();
    expect(getAllByText('Европа').length).toBeGreaterThan(0);
    expect(await findByText('75%')).toBeTruthy();
    expect(await findByLabelText('Польша: посещена')).toBeTruthy();
    expect(await findByLabelText('Литва: посещена')).toBeTruthy();
    expect(await findByLabelText('Беларусь: посещена')).toBeTruthy();
    expect(await findByLabelText('Германия: не посещена')).toBeTruthy();
    await fireEvent.press(await findByLabelText('Карта мира'));
    expect(await findByText('Карта мира')).toBeTruthy();
    await fireEvent.press(await findByLabelText('Страны профиля'));

    expect(mockFetchUserCountryProgress).toHaveBeenCalledTimes(1);
    expect(mockFetchUserCountryProgress).toHaveBeenCalledWith('123');
    expect(mockFetchMyTravels).toHaveBeenCalledTimes(requestsBeforeCountryTabs);
    expect(mockLoadTravelStatuses).not.toHaveBeenCalled();
    expect(mockFetchAllCountries).not.toHaveBeenCalled();
  });

  it('filters profile list by clicked author engagement metric', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);

    const { getByLabelText, findAllByLabelText, findByLabelText, queryByLabelText } = await renderProfile();

    // Метрики статистики автора живут во вкладке "Статистика".
    // Клик по метрике — drill-down: переключает на "Маршруты" с фильтром.
    await fireEvent.press(await findByLabelText('Статистика профиля'));
    await fireEvent.press((await findAllByLabelText('Были: 3'))[0]);

    expect(await findByLabelText('Путешествие: My Travel 1. Страны: Польша')).toBeTruthy();
    expect(queryByLabelText('Путешествие: My Travel 2. Страны: Литва')).toBeNull();
    expect(queryByLabelText('Путешествие: My Travel 3')).toBeNull();

    // Смена метрики — возврат на "Статистика" и выбор другой метрики.
    await fireEvent.press(getByLabelText('Статистика профиля'));
    await fireEvent.press((await findAllByLabelText('Планируют: 7'))[0]);

    expect(await findByLabelText('Путешествие: My Travel 1. Страны: Польша')).toBeTruthy();
    expect(await findByLabelText('Путешествие: My Travel 2. Страны: Литва')).toBeTruthy();
    expect(queryByLabelText('Путешествие: My Travel 3')).toBeNull();
  });

  it('shows first-step CTAs for a zero-progress profile and navigates from them', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockFetchMyTravels.mockResolvedValue({ total: 0, count: 0, data: [], results: [] });
    mockMyAchievementsData = makeAchievements();

    const { findByLabelText, findByText } = await renderProfile();

    await fireEvent.press(await findByLabelText('Уровень, значки и достижения'));
    expect(await findByText('С чего начать')).toBeTruthy();

    await fireEvent.press(await findByLabelText('Создать первый маршрут'));
    expect(mockPush).toHaveBeenCalledWith('/travel/new');

    await fireEvent.press(await findByLabelText('Начать первый квест'));
    expect(mockPush).toHaveBeenCalledWith('/quests');
  });

  it.each([0, 3])('hides unconfirmed route facts until the author list resolves with %i routes', async (total) => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockMyAchievementsData = null;
    let resolveResponse!: (payload: MyTravelsPayload) => void;
    const response = new Promise<MyTravelsPayload>((resolve) => { resolveResponse = resolve; });
    mockFetchMyTravels.mockReturnValue(response);

    const { findByLabelText, getByLabelText, getByText, queryByTestId, queryByText, queryByLabelText } = await renderProfile();

    expect(await findByLabelText('Маршруты')).toBeTruthy();
    expect(queryByLabelText('Маршруты: количество недоступно')).toBeNull();
    await fireEvent.press(getByLabelText('Уровень, значки и достижения'));
    expect(queryByTestId('profile-first-steps-card')).toBeNull();
    expect(queryByText('Маршрут')).toBeNull();
    expect(getByLabelText('Заполненность профиля')).toHaveProp(
      'accessibilityValue', expect.objectContaining({ now: 33 }),
    );

    await fireEvent.press(getByLabelText('Статистика профиля'));
    expect(queryByText(/Маршрутов:/)).toBeNull();
    expect(getByText('Собираем сводную статистику по вашим опубликованным маршрутам.')).toBeTruthy();

    await act(async () => {
      resolveResponse({ count: total, results: [] });
      await response;
    });

    expect(getByText(new RegExp(`Маршрутов:\\s*${total}`))).toBeTruthy();
    expect(getByLabelText(total ? `Маршруты: ${total}` : 'Маршруты')).toBeTruthy();
    await fireEvent.press(getByLabelText('Уровень, значки и достижения'));
    expect(Boolean(queryByTestId('profile-first-steps-card'))).toBe(total === 0);
    expect(getByText('Маршрут')).toBeTruthy();
    expect(getByLabelText('Заполненность профиля')).toHaveProp(
      'accessibilityValue', expect.objectContaining({ now: total === 0 ? 25 : 50 }),
    );
  });

  it('hides first-step CTAs when achievements already have progress', async () => {
    setupAuth({ isAuthenticated: true });
    setupFavorites(0, 0);
    mockFetchMyTravels.mockResolvedValue({ total: 0, count: 0, data: [], results: [] });
    mockMyAchievementsData = makeAchievements({ totalPoints: 25, badgesCount: 1 });

    const { queryByText } = await renderProfile();

    await waitFor(() => {
      expect(queryByText('С чего начать')).toBeNull();
    });
  });
});
