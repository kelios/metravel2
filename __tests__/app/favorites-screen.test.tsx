import React from 'react';
import { render, act, fireEvent } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { i18n, translate } from '@/i18n';

import FavoritesScreen from '@/app/(tabs)/favorites';
import { resetScreenHeaderForTests, useActiveScreenHeader } from '@/components/layout/ScreenHeaderContext';

// Observe the public list boundary while retaining the shared mock's rendering.
const mockFlashList = jest.spyOn(require('@shopify/flash-list'), 'FlashList');
const latestListProps = () => mockFlashList.mock.calls.at(-1)![0] as Record<string, any>;

const mockUseAuth = jest.fn();
const mockUseFavorites = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockRefreshFavoritesFromServer = jest.fn();
const mockCollectionStatus = jest.fn();

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('@/context/FavoritesContext', () => ({
  useFavorites: () => mockUseFavorites(),
}));

jest.mock('@/hooks/useRequireAuth', () => ({
  useRequireAuth: () => ({ requireAuth: jest.fn() }),
}));

jest.mock('@/hooks/useFavoritesData', () => ({
  useFavoritesCollection: () => ({ data: mockUseFavorites().favorites, refetch: mockRefreshFavoritesFromServer, ...mockCollectionStatus() }),
}));

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    replace: mockReplace,
    canGoBack: mockCanGoBack,
  }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const React = require('react');
    React.useEffect(effect, [effect]);
  },
}));

// Ширина реальная: от неё зависит не только сетка, но и владелец «Назад» —
// мобильную ветку HeaderContextBar выбирает isPhone/isLargePhone (#1726).
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => {
    const override = (global as any).__mockResponsive ?? { width: 390 };
    const width = override.width ?? 390;
    return {
      isPhone: width >= 360 && width < 480,
      isLargePhone: width >= 480 && width < 768,
      ...override,
    };
  },
}));

jest.mock('@/utils/authNavigation', () => ({
  buildLoginHref: jest.fn(() => '/login'),
  buildExplicitLoginHref: jest.fn(() => '/login?redirect=%2Ffavorites&intent=favorites'),
}));

jest.mock('@/utils/confirmAction', () => ({
  confirmAction: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('@/components/seo/LazyInstantSEO', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: () => React.createElement(React.Fragment, null),
  };
});

jest.mock('@/components/listTravel/TabTravelCard', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: any) => React.createElement(View, { testID: `tab-travel-card-${String(props?.item?.id ?? 'unknown')}` }),
  };
});

const ActiveHeaderProbe = () => {
  const { Text, View } = require('react-native');
  const header = useActiveScreenHeader();
  return (
    <View>
      <Text testID="active-header-title">{header?.title ?? ''}</Text>
      {(header?.overflow ?? []).map((item) => (
        <Text key={item.key} testID={`active-header-overflow-${item.key}`}>{item.label}</Text>
      ))}
    </View>
  );
};

const DESKTOP_WIDTH = 1200;

describe('FavoritesScreen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockPush.mockClear();
    mockBack.mockClear();
    mockRefreshFavoritesFromServer.mockReset();
    mockCollectionStatus.mockReturnValue({ isComplete: true, isFetching: false });

    mockUseAuth.mockReturnValue({ isAuthenticated: true, authReady: true, userId: '104' });
    mockUseFavorites.mockReturnValue({
      favorites: [],
      removeFavorite: jest.fn(),
      clearFavorites: jest.fn(),
    });
  });

  const prevOS = Platform.OS;
  const setPlatform = (os: string) => {
    (Platform.OS as any) = os;
  };

  afterEach(() => {
    (Platform.OS as any) = prevOS;
    jest.useRealTimers();
    jest.clearAllMocks();
    delete (global as any).__mockResponsive;
    resetScreenHeaderForTests();
  });

  // #2898: гость видит, зачем аккаунт, и две кнопки — регистрация первичная.
  it('shows the guest account prompt with create-account and sign-in when not authenticated', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, authReady: true });

    const { getByTestId, getByText } = await render(<FavoritesScreen />);

    expect(getByTestId('guest-account-prompt')).toBeTruthy();
    expect(getByText('Аккаунт бесплатный. С ним у вас будет:')).toBeTruthy();
    expect(getByText('Создать аккаунт')).toBeTruthy();
    expect(getByText('Войти')).toBeTruthy();
  });

  it('keeps one transfer action below the header across loading, failure, empty and filled states', async () => {
    setPlatform('web');
    const transfer = require('@/hooks/guestTravelTransfer') as typeof import('@/hooks/guestTravelTransfer');
    const offer = { kind: 'confirm' as const, accept: jest.fn() };
    const getNotice = jest.spyOn(transfer, 'guestTransferNotice').mockReturnValue(offer);
    const label = 'Добавить в «Хочу поехать»';
    try {
      mockCollectionStatus.mockReturnValue({ isComplete: false, isFetching: true });
      const view = await render(<FavoritesScreen />);
      expect(view.getAllByLabelText(label)).toHaveLength(1);
      mockCollectionStatus.mockReturnValue({ isComplete: false, isFetching: false });
      await view.rerender(<FavoritesScreen />);
      expect(view.getAllByLabelText(label)).toHaveLength(1);
      mockCollectionStatus.mockReturnValue({ isComplete: true, isFetching: false });
      await view.rerender(<FavoritesScreen />);
      expect(view.getAllByLabelText(label)).toHaveLength(1);
      mockUseFavorites.mockReturnValue({ favorites: [{ id: 7, type: 'travel', title: 'Гродно', url: '/travels/grodno' }] });
      await view.rerender(<FavoritesScreen />);
      expect(view.getAllByLabelText(label)).toHaveLength(1);
      await fireEvent.press(view.getByLabelText(label));
      expect(offer.accept).toHaveBeenCalledTimes(1);
      expect(getNotice).toHaveBeenCalledWith('104');
      mockUseAuth.mockReturnValue({ isAuthenticated: false, authReady: true });
      await view.rerender(<FavoritesScreen />);
      expect(view.queryByLabelText(label)).toBeNull();
    } finally { getNotice.mockRestore(); }
  });

  it('shows locally saved travel cards and search to a web guest without private actions', async () => {
    setPlatform('web');
    mockUseAuth.mockReturnValue({ isAuthenticated: false, authReady: true });
    mockCollectionStatus.mockReturnValue({ isComplete: false, isFetching: false });
    mockUseFavorites.mockReturnValue({ favorites: [{ id: 7, type: 'travel', title: 'Гродно', url: '/travels/grodno' }], clearFavorites: jest.fn() });
    const view = await render(<><FavoritesScreen /><ActiveHeaderProbe /></>);
    expect(view.getByTestId('tab-travel-card-7')).toBeTruthy();
    expect(view.getByText(/Сохранено на этом устройстве/)).toBeTruthy();
    expect(view.getByText('Войти')).toBeTruthy();
    expect(view.queryByTestId('active-header-overflow-clear')).toBeNull();
    expect(view.queryByTestId('guest-account-prompt')).toBeNull();
    await fireEvent.changeText(view.getByPlaceholderText(translate('sharedStatic:favorites.searchPlaceholder')), 'Минск');
    expect(view.queryByTestId('tab-travel-card-7')).toBeNull();
  });

  it.each([390, 1440])('guest favorites has exactly one route heading owner at %ipx (#4461)', async width => {
    setPlatform('web');
    (global as any).__mockResponsive = { width };
    mockUseAuth.mockReturnValue({ isAuthenticated: false, authReady: true });
    const view = await render(<><FavoritesScreen /><ActiveHeaderProbe /></>);
    const contentHeadings = view.queryAllByRole('header').filter(node => node.props['aria-level'] === 1);
    // Mobile's active-header probe is the real header's config, not an actual h1.
    if (width === 390) {
      expect(contentHeadings).toHaveLength(0);
      expect(view.getByTestId('active-header-title').props.children).toBe('Хочу поехать');
    } else {
      expect(contentHeadings).toHaveLength(1);
    }
    expect(view.getAllByRole('header').some(node => node.props['aria-level'] === 2)).toBe(true);
  });

  it.each(['ru', 'be', 'uk', 'pl', 'en'])('localizes saved search in %s', async locale => {
    await act(async () => { await i18n.changeLanguage(locale); });
    try {
      mockUseFavorites.mockReturnValue({ favorites: [{ id: 1, title: 'Fixture', type: 'travel', url: '/travels/fixture' }] });
      const screen = await render(<FavoritesScreen />);
      await act(async () => { jest.advanceTimersByTime(350); });
      const label = translate('sharedStatic:favorites.searchPlaceholder');
      expect(label).not.toContain('favorites.searchPlaceholder');
      await fireEvent.changeText(screen.getByLabelText(label), 'missing');
      expect(screen.getByText(translate('shared:components.forms.SimpleMultiSelect.nichego_ne_naydeno_488dcd8f'))).toBeTruthy();
      await screen.unmount();
    } finally { await act(async () => { await i18n.changeLanguage('ru'); }); }
  });

  it('searches all 50 saved fixtures by Cyrillic title and diacritic-insensitive country, then resets without mutation', async () => {
    setPlatform('web');
    const clearFavorites = jest.fn();
    const fixtures = Array.from({ length: 50 }, (_, index) => ({ id: index + 1, type: 'travel', title: `Fixture ${index + 1}`, country: 'Belarus', url: `/travels/fixture-${index + 1}` }));
    fixtures[48] = { ...fixtures[48], title: 'Белавежская пушча', country: 'Belarus' };
    fixtures[49] = { ...fixtures[49], title: 'Łódź fixture', country: 'Polska' };
    mockUseFavorites.mockReturnValue({ favorites: fixtures, clearFavorites });
    const screen = await render(<FavoritesScreen />);
    await act(async () => { jest.advanceTimersByTime(350); });
    const input = screen.getByLabelText('Поиск по названию и стране');
    expect(screen.getAllByTestId(/tab-travel-card-/)).toHaveLength(50);
    await fireEvent.changeText(input, 'БЕЛАВЕЖСКАЯ');
    expect(screen.getAllByTestId(/tab-travel-card-/)).toHaveLength(1);
    expect(screen.getByTestId('tab-travel-card-49')).toBeTruthy();
    await fireEvent.changeText(input, 'lodz');
    expect(screen.getAllByTestId(/tab-travel-card-/)).toHaveLength(1);
    expect(screen.getByTestId('tab-travel-card-50')).toBeTruthy();
    await fireEvent.changeText(input, 'POLSKA');
    expect(screen.getByTestId('tab-travel-card-50')).toBeTruthy();
    await fireEvent.changeText(input, 'missing-fixture');
    expect(screen.getByText('Ничего не найдено')).toBeTruthy();
    expect(screen.queryAllByTestId(/tab-travel-card-/)).toHaveLength(0);
    await fireEvent.press(screen.getByLabelText('Очистить поиск'));
    expect(screen.getAllByTestId(/tab-travel-card-/)).toHaveLength(50);
    expect(clearFavorites).not.toHaveBeenCalled();
    expect(fixtures).toHaveLength(50);
  });

  it('never calls an unverified empty cache an empty collection; shows retry after failure', async () => {
    mockCollectionStatus.mockReturnValue({ isComplete: false, isFetching: true });
    const view = await render(<FavoritesScreen />);
    await act(async () => { jest.advanceTimersByTime(600); });
    expect(view.queryByText('В «Хочу поехать» пока пусто')).toBeNull();
    mockCollectionStatus.mockReturnValue({ isComplete: false, isFetching: false });
    await view.rerender(<FavoritesScreen />);
    expect(view.getByText('Не удалось загрузить весь список')).toBeTruthy();
    await fireEvent.press(view.getByText('Повторить'));
    expect(mockRefreshFavoritesFromServer).toHaveBeenCalledTimes(1);
    expect(view.queryByText('В «Хочу поехать» пока пусто')).toBeNull();
    mockCollectionStatus.mockReturnValue({ isComplete: true, isFetching: false });
    await view.rerender(<FavoritesScreen />);
    expect(view.getByText('В «Хочу поехать» пока пусто')).toBeTruthy();
  });

  it('labels cached results and withholds definitive search misses until all pages arrive', async () => {
    mockUseFavorites.mockReturnValue({ favorites: [{ id: 1, title: 'Cached', type: 'travel', url: '/travels/1' }] });
    mockCollectionStatus.mockReturnValue({ isComplete: false, isFetching: true });
    const view = await render(<FavoritesScreen />);
    expect(view.getByText('Показаны только ранее загруженные маршруты. Результаты поиска могут быть неполными.')).toBeTruthy();
    await fireEvent.changeText(view.getByLabelText('Поиск по названию и стране'), 'no cached match');
    expect(view.queryByText('Ничего не найдено')).toBeNull();
    mockCollectionStatus.mockReturnValue({ isComplete: false, isFetching: false });
    await view.rerender(<FavoritesScreen />);
    expect(view.queryByText('Ничего не найдено')).toBeNull();
    expect(view.getByText('Повторить')).toBeTruthy();
    mockCollectionStatus.mockReturnValue({ isComplete: true, isFetching: false });
    await view.rerender(<FavoritesScreen />);
    expect(view.getByText('Ничего не найдено')).toBeTruthy();
  });

  it('shows empty state when favorites are empty', async () => {
    const utils = await render(<FavoritesScreen />);

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    expect(utils.getByText('В «Хочу поехать» пока пусто')).toBeTruthy();
    expect(utils.getByText('Нажмите ♥ на карточке маршрута, чтобы добавить место, куда хотите поехать.')).toBeTruthy();
  });

  it.each(['web', 'ios'])('names each favorite removal button after its own card on %s', async (os) => {
    setPlatform(os);
    (global as any).__mockResponsive = { width: DESKTOP_WIDTH };
    mockUseFavorites.mockReturnValue({
      favorites: [
        { id: 1, type: 'travel', title: 'Польша. Краков', url: '/travels/1', country: 'Польша' },
        { id: 2, type: 'travel', title: 'Польша. Гданьск', url: '/travels/2', country: 'Польша' },
      ],
      toggleFavorite: jest.fn(), clearFavorites: jest.fn(),
    });
    const view = await render(<FavoritesScreen />);
    await act(async () => { jest.advanceTimersByTime(350); });
    expect(view.getByRole('button', { name: 'Удалить из «Хочу поехать»: Краков' })).toBeTruthy();
    expect(view.getByRole('button', { name: 'Удалить из «Хочу поехать»: Гданьск' })).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Удалить из «Хочу поехать»' })).toBeNull();
  }, 15000);

  it('goes back when "Назад" is pressed', async () => {
    setPlatform('web');
    (global as any).__mockResponsive = { width: DESKTOP_WIDTH };
    mockUseFavorites.mockReturnValue({
      favorites: [
        { id: 1, type: 'travel', title: 'T1', url: '/travels/1', imageUrl: null, city: null, countryName: 'Belarus' },
      ],
      removeFavorite: jest.fn(),
      clearFavorites: jest.fn(),
    });

    const utils = await render(<FavoritesScreen />);

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    await fireEvent.press(utils.getByText('Назад'));

    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  // #1725: на прямом входе по ссылке истории нет, и голый router.back() на web
  // уводит с сайта — «Назад» обязан привести на /profile.
  it('falls back to the profile screen when there is no history to pop', async () => {
    setPlatform('web');
    (global as any).__mockResponsive = { width: DESKTOP_WIDTH };
    mockCanGoBack.mockReturnValueOnce(false);
    mockUseFavorites.mockReturnValue({
      favorites: [
        { id: 1, type: 'travel', title: 'T1', url: '/travels/1', imageUrl: null, city: null, countryName: 'Belarus' },
      ],
      removeFavorite: jest.fn(),
      clearFavorites: jest.fn(),
    });

    const utils = await render(<FavoritesScreen />);

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    await fireEvent.press(utils.getByText('Назад'));

    expect(mockBack).not.toHaveBeenCalled();
    expect(mockReplace).toHaveBeenCalledWith('/profile');
  });

  // #2099 / NATIVE-DUP-BACK-AFFORDANCE-001: на телефоне (web и native) «←», заголовок
  // и «Очистить» («⋯») рисует HeaderContextBar по декларации useScreenHeader, а
  // шапка экрана молчит во ВСЕХ состояниях — ровно один владелец «Назад».
  it.each(['android', 'ios', 'web'])('%s: на телефоне тело без «Назад», шапку и «Очистить» объявляет экран', async (os) => {
    setPlatform(os);
    mockUseFavorites.mockReturnValue({
      favorites: [
        { id: 1, type: 'travel', title: 'T1', url: '/travels/1', imageUrl: null, city: null, countryName: 'Belarus' },
      ],
      removeFavorite: jest.fn(),
      clearFavorites: jest.fn(),
    });

    const utils = await render(<><FavoritesScreen /><ActiveHeaderProbe /></>);
    expect(utils.queryByText('Назад')).toBeNull();
    expect(utils.getByTestId('active-header-title').props.children).toBe('Хочу поехать');

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    expect(utils.queryByText('Назад')).toBeNull();
    expect(utils.getByTestId('active-header-overflow-clear')).toBeTruthy();
  });

  // Обратная сторона того же инварианта: на планшете, в ландшафте телефона и на
  // desktop строки «←» нет, поэтому шапка экрана остаётся единственной навигацией.
  it.each(['android', 'web'])('%s: на широком экране своя шапка единственная, с «Назад» и «Очистить»', async (os) => {
    setPlatform(os);
    (global as any).__mockResponsive = { width: 900 };
    mockUseFavorites.mockReturnValue({
      favorites: [
        { id: 1, type: 'travel', title: 'T1', url: '/travels/1', imageUrl: null, city: null, countryName: 'Belarus' },
      ],
      removeFavorite: jest.fn(),
      clearFavorites: jest.fn(),
    });

    const utils = await render(<FavoritesScreen />);
    expect(utils.getAllByText('Назад')).toHaveLength(1);

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    expect(utils.getAllByText('Назад')).toHaveLength(1);
    expect(utils.getByLabelText('Очистить «Хочу поехать»')).toBeTruthy();
  });

  it('runs the real server refresh for native pull-to-refresh', async () => {
    mockUseFavorites.mockReturnValue({
      favorites: [
        { id: 1, type: 'travel', title: 'T1', url: '/travels/1', imageUrl: null, city: null, countryName: 'Belarus' },
      ],
      removeFavorite: jest.fn(),
      clearFavorites: jest.fn(),
    });
    mockRefreshFavoritesFromServer.mockRejectedValueOnce(new Error('offline'));

    await render(<FavoritesScreen />);
    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    const list = latestListProps();
    await act(async () => {
      await list.onRefresh();
    });

    expect(mockRefreshFavoritesFromServer).toHaveBeenCalledTimes(1);
    expect(latestListProps().refreshing).toBe(false);
  });
});
