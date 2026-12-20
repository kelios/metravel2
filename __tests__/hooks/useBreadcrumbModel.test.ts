import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { Platform } from 'react-native';

import { useBreadcrumbModel } from '@/hooks/useBreadcrumbModel';
import { queryKeys } from '@/api/queryKeys';
import { questsListQueryOptions } from '@/hooks/questsListQuery';
import { i18n } from '@/i18n';
import { restoreWindowStubs, stubWindowProperty } from '../helpers/windowStubs';
import { resetScreenHeaderForTests, useScreenHeader } from '@/components/layout/ScreenHeaderContext';

jest.mock('expo-router', () => ({
  usePathname: jest.fn(),
  useLocalSearchParams: jest.fn(),
  // Экран объявляет шапку в фокусе (`useScreenHeader`); в тесте фокус — монтирование.
  useFocusEffect: (effect: () => void | (() => void)) => jest.requireActual('react').useEffect(effect, [effect]),
}));

jest.mock('@/api/travelDetailsQueries', () => ({
  fetchTravel: jest.fn(),
  fetchTravelBySlug: jest.fn(),
}));

// #1393: крошка ходит в `/quests/` напрямую и читает сырой ответ. Раньше она
// звала `useQuestsList`, и адаптеры вместе с таблицей контуров стран уезжали в
// стартовый граф каждого маршрута — крошкам из этого нужны только `city_id` и
// `city_name`.
jest.mock('@/api/quests', () => ({
  fetchQuestByQuestId: jest.fn(),
  fetchQuestsList: jest.fn(async () => []),
}));

jest.mock('@/api/plannedTrips', () => ({
  fetchPlannedTrip: jest.fn(),
}));

jest.mock('@/api/publicTrips', () => ({
  fetchPublicTrip: jest.fn(),
}));

describe('useBreadcrumbModel', () => {
  const { usePathname, useLocalSearchParams } = jest.requireMock('expo-router') as {
    usePathname: jest.Mock;
    useLocalSearchParams: jest.Mock;
  };

  const { fetchTravelBySlug } = jest.requireMock('@/api/travelDetailsQueries') as {
    fetchTravelBySlug: jest.Mock;
  };
  const { fetchPlannedTrip } = jest.requireMock('@/api/plannedTrips') as {
    fetchPlannedTrip: jest.Mock;
  };
  const { fetchPublicTrip } = jest.requireMock('@/api/publicTrips') as {
    fetchPublicTrip: jest.Mock;
  };

  // #1801: клиент обязан пережить перерендеры — крошки больше не владеют
  // загрузкой travel-ключа и читают то, что в кэш положил экран деталей.
  let queryClient: QueryClient;

  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);

  afterEach(() => {
    restoreWindowStubs();
    resetScreenHeaderForTests();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    (Platform.OS as any) = 'ios';
    // gcTime по умолчанию: у travel-ключа больше нет собственного наблюдателя от
    // крошек, а при `gcTime: 0` посеянные данные вычищались бы до чтения.
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
  });

  it('keeps canonical breadcrumb paths while returning to the filtered books catalogue (#3813)', async () => {
    (Platform.OS as any) = 'web';
    usePathname.mockReturnValue('/books/poland-castles');
    useLocalSearchParams.mockReturnValue({ theme: 'castles', country: 'PL', profile: 'album-a5' });
    const { result, rerender } = await renderHook(() => useBreadcrumbModel(), { wrapper });
    expect(result.current.items[0]).toMatchObject({ path: '/books', navigationPath: '/books?theme=castles&country=PL' });
    expect(result.current.backToPath).toBe('/books?theme=castles&country=PL');
    useLocalSearchParams.mockReturnValue({ theme: '//outside.invalid', country: ['PL','BY'] });
    await act(async () => { rerender({}); });
    expect(result.current.items[0].navigationPath).toBeUndefined();
    expect(result.current.backToPath).toBe('/books');
  });

  it('keeps the Places parent and localizes the campaign breadcrumb', async () => {
    const previousLocale = i18n.language;
    usePathname.mockReturnValue('/places/help');
    useLocalSearchParams.mockReturnValue({});

    try {
      await i18n.changeLanguage('ru');
      const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
      expect(result.current.items).toEqual([
        { label: 'Места', path: '/places' },
        { label: 'Допишем Беларусь вместе', path: '/places/help' },
      ]);
      expect(result.current.backToPath).toBe('/places');

      await act(async () => { await i18n.changeLanguage('en'); });
      expect(result.current.currentTitle).toBe('Help tell Belarus’s story');
    } finally {
      await act(async () => { await i18n.changeLanguage(previousLocale); });
    }
  });

  it('never guesses a book title from its slug on an edition page (#2948)', async () => {
    usePathname.mockReturnValue('/books/poland-castles');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.items.length).toBeGreaterThan(0);
    });
    expect(result.current.items).toHaveLength(2);
    expect(result.current.items[0].path).toBe('/books');
    expect(result.current.items[1].path).toBe('/books/poland-castles');
    expect(result.current.backToPath).toBe('/books');
    expect(JSON.stringify(result.current)).not.toContain('Poland Castles');
  });

  it('should build breadcrumbs and backToPath from returnTo on travel details', async () => {
    usePathname.mockReturnValue('/travels/test-slug');
    useLocalSearchParams.mockReturnValue({ returnTo: '/metravel' });

    // Данные ключа кладёт экран деталей; крошка их только читает.
    queryClient.setQueryData(queryKeys.travel('test-slug'), { name: 'Длинное описание' });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.items.length).toBeGreaterThan(0);
    });

    expect(result.current.backToPath).toBe('/metravel');
    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.items).toEqual([
      { label: 'Мои путешествия', path: '/metravel' },
      { label: 'Длинное описание', path: '/travels/test-slug' },
    ]);
    expect(fetchTravelBySlug).not.toHaveBeenCalled();
  });

  it('keeps the routes crumb on the catalog and the back target on the filtered listing (#3625)', async () => {
    usePathname.mockReturnValue('/travels/krakow-dog');
    const listing = '/search?countries=2&companions=4&search=%D0%BA%D1%80%D0%B0%D0%BA%D0%BE%D0%B2&sort=distance&from=Krak%C3%B3w&from_lat=50.06465&from_lng=19.94498';
    useLocalSearchParams.mockReturnValue({ returnTo: listing });
    queryClient.setQueryData(queryKeys.travel('krakow-dog'), { name: 'Куда поехать из Кракова с собакой' });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.items.length).toBeGreaterThan(0);
    });

    expect(result.current.items[0]).toEqual({ label: 'Маршруты', path: '/search' });
    expect(result.current.backToPath).toBe(listing);
  });

  it.each(['//evil.example/login', '/\\evil.example/login', '/\t/evil.example/login'])(
    'does not use the external return path %j in travel breadcrumbs',
    async (returnTo) => {
      usePathname.mockReturnValue('/travels/test-slug');
      useLocalSearchParams.mockReturnValue({ returnTo });
      queryClient.setQueryData(queryKeys.travel('test-slug'), { name: 'Маршрут' });

      const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

      expect(result.current.backToPath).toBe('/');
      expect(result.current.items.map((item) => item.path)).not.toContain(returnTo);
    },
  );

  it('uses text for a return path that matches an inherited object key', async () => {
    usePathname.mockReturnValue('/travels/test-slug');
    useLocalSearchParams.mockReturnValue({ returnTo: '/__proto__' });
    queryClient.setQueryData(queryKeys.travel('test-slug'), { name: 'Маршрут' });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    expect(result.current.items[0]).toEqual({ path: '/__proto__', label: '__proto__' });
  });

  it('uses static travel preload for travel breadcrumbs without fetching by slug', async () => {
    (Platform.OS as any) = 'web';
    stubWindowProperty('__metravelTravelPreload', {
      data: {
        id: 566,
        slug: 'test-slug',
        name: 'Статический маршрут',
        description: '<p>Описание маршрута</p>',
        gallery: [],
        travelAddress: [{ id: 1, name: 'Точка' }],
        coordsMeTravel: [],
      },
      slug: 'test-slug',
      isId: false,
    });
    usePathname.mockReturnValue('/travels/test-slug');
    useLocalSearchParams.mockReturnValue({ returnTo: '/travelsby' });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('Статический маршрут');
    });

    expect(fetchTravelBySlug).not.toHaveBeenCalled();
    expect((window as any).__metravelTravelPreload?.data?.id).toBe(566);
  });

  it('should not show Belarus return context for non-Belarus travel from travelsby', async () => {
    usePathname.mockReturnValue('/travels/croatia-slug');
    useLocalSearchParams.mockReturnValue({ returnTo: '/travelsby' });

    queryClient.setQueryData(queryKeys.travel('croatia-slug'), {
      name: 'Маршрут по Велебиту',
      countryName: 'Хорватия',
    });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.items.length).toBeGreaterThan(0);
    });

    expect(result.current.backToPath).toBe('/search');
    expect(result.current.pageContextTitle).toBe('Хорватия');
    expect(result.current.items).toEqual([
      { label: 'Хорватия', path: '/search' },
      { label: 'Маршрут по Велебиту', path: '/travels/croatia-slug' },
    ]);
    expect(fetchTravelBySlug).not.toHaveBeenCalled();
  });

  it.each([
    ['/travel/new', 'Новое путешествие'],
    ['/travel/42', 'Редактировать путешествие'],
  ])('builds a stable create/edit breadcrumb trail for %s', async (pathname, currentLabel) => {
    usePathname.mockReturnValue(pathname);
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.showBreadcrumbs).toBe(true);
    });

    expect(result.current.backToPath).toBe('/metravel');
    expect(result.current.currentTitle).toBe(currentLabel);
    expect(result.current.items).toEqual([
      { label: 'Мои путешествия', path: '/metravel' },
      { label: currentLabel, path: pathname },
    ]);
  });

  it('should build breadcrumbs for single-level profile page', async () => {
    usePathname.mockReturnValue('/profile');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/');
    expect(result.current.items).toEqual([{ label: 'Профиль', path: '/profile' }]);
    expect(result.current.currentTitle).toBe('Профиль');
  });

  it('should build nested breadcrumbs for subscriptions under profile', async () => {
    usePathname.mockReturnValue('/subscriptions');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/profile');
    expect(result.current.items).toEqual([
      { label: 'Профиль', path: '/profile' },
      { label: 'Подписки', path: '/subscriptions' },
    ]);
    expect(result.current.currentTitle).toBe('Подписки');
  });

  it.each([
    ['/community-rules', 'Правила сообщества'],
    ['/trip-rules', 'Правила участия в поездках'],
    ['/terms', 'Пользовательское соглашение'],
    ['/disclaimer', 'Отказ от ответственности'],
  ])('localizes the header title for legal route %s', async (pathname, expectedTitle) => {
    usePathname.mockReturnValue(pathname);
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.currentTitle).toBe(expectedTitle);
  });

  it('builds nested breadcrumbs for export under profile', async () => {
    usePathname.mockReturnValue('/export');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/profile');
    expect(result.current.items).toEqual([
      { label: 'Профиль', path: '/profile' },
      { label: 'Экспорт', path: '/export' },
    ]);
    expect(result.current.currentTitle).toBe('Экспорт');
  });

  it('does not build a breadcrumb trail for cabinet collections and sends back to the profile', async () => {
    // /favorites, /history, /calendar: on desktop ProfileCollectionHeader owns the
    // trail, on a phone the bar shows «←» to the profile (#2099).
    for (const path of ['/favorites', '/history', '/calendar']) {
      usePathname.mockReturnValue(path);
      useLocalSearchParams.mockReturnValue({});
      const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
      await waitFor(() => expect(result.current).toBeTruthy());
      expect(result.current.showBreadcrumbs).toBe(false);
      expect(result.current.items).toEqual([]);
      expect(result.current.backToPath).toBe('/profile');
    }
  });

  // #1725: экран, которого нет в навигации, — результат перехода, и крошка
  // «Главная › …» на нём обязана быть.
  it('names password recovery in the login crumb trail and keeps auth params (#4007)', async () => {
    ;(Platform.OS as string) = 'web'
    usePathname.mockReturnValue('/login')
    useLocalSearchParams.mockReturnValue({ mode: 'recover', redirect: '/map', intent: 'favorite' })

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper })

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('Восстановление пароля')
    })
    expect(result.current.showBreadcrumbs).toBe(true)
    expect(result.current.items).toEqual([
      { label: 'Вход', path: '/login?redirect=%2Fmap&intent=favorite' },
      {
        label: 'Восстановление пароля',
        path: '/login?redirect=%2Fmap&intent=favorite&mode=recover',
      },
    ])
    expect(result.current.backToPath).toBe('/login?redirect=%2Fmap&intent=favorite')
  })

  it('keeps a nested redirect and choose from the browser login URL over decoded router params', async () => {
    ;(Platform.OS as string) = 'web'
    const before = window.location.href
    try {
      const expected = '/login?redirect=%2Ftravels%2Fexample%3FreturnTo%3D%252Fsearch&intent=favorite&subject=Test&choose=1'
      window.history.replaceState(null, '', expected + '&mode=recover')
      usePathname.mockReturnValue('/login')
      useLocalSearchParams.mockReturnValue({
        mode: 'recover', redirect: '/travels/example?returnTo=/search', intent: 'favorite', subject: 'Test', choose: '1',
      })
      const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper })
      await waitFor(() => expect(result.current.backToPath).toBe(expected))
      expect(result.current.items.map(item => item.path)).toEqual([expected, expected + '&mode=recover'])
    } finally { window.history.replaceState(null, '', before) }
  })

  it('keeps the native login crumb when a recovery query is present', async () => {
    usePathname.mockReturnValue('/login')
    useLocalSearchParams.mockReturnValue({ mode: 'recover' })

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper })

    await waitFor(() => expect(result.current).toBeTruthy())
    expect(result.current.items).toEqual([{ label: 'Вход', path: '/login' }])
    expect(result.current.currentTitle).toBe('Вход')
    expect(result.current.backToPath).toBe('/')
  })

  it.each(['/metravel', '/login', '/articles'])(
    'builds a single crumb under Home for entered-only page %s',
    async (path) => {
      usePathname.mockReturnValue(path);
      useLocalSearchParams.mockReturnValue({});

      const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

      await waitFor(() => expect(result.current).toBeTruthy());
      expect(result.current.showBreadcrumbs).toBe(true);
      expect(result.current.items).toHaveLength(1);
      expect(result.current.items[0].path).toBe(path);
      expect(result.current.backToPath).toBe('/');
    },
  );

  it('keeps a navigation section without a trail, but adds one once it is filtered', async () => {
    usePathname.mockReturnValue('/search');
    useLocalSearchParams.mockReturnValue({});

    const plain = await renderHook(() => useBreadcrumbModel(), { wrapper });
    await waitFor(() => expect(plain.result.current).toBeTruthy());
    expect(plain.result.current.showBreadcrumbs).toBe(false);

    // «Замки» с главной: /search?categoryTravelAddress=33,43
    useLocalSearchParams.mockReturnValue({ categoryTravelAddress: '33,43' });

    const filtered = await renderHook(() => useBreadcrumbModel(), { wrapper });
    await waitFor(() => expect(filtered.result.current).toBeTruthy());
    expect(filtered.result.current.showBreadcrumbs).toBe(true);
    expect(filtered.result.current.items).toEqual([
      { label: filtered.result.current.currentTitle, path: '/search' },
    ]);
    expect(filtered.result.current.backToPath).toBe('/');
  });

  it('builds breadcrumbs for /userpoints under profile (own header removed)', async () => {
    usePathname.mockReturnValue('/userpoints');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => expect(result.current).toBeTruthy());
    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.items).toEqual([
      { label: 'Профиль', path: '/profile' },
      { label: 'Мои точки', path: '/userpoints' },
    ]);
    expect(result.current.currentTitle).toBe('Мои точки');
  });

  it('uses the localized city name, not the raw URL segment, for /quests city landing', async () => {
    const { fetchQuestsList } = jest.requireMock('@/api/quests') as { fetchQuestsList: jest.Mock };
    // Сырой ответ `/quests/`: алиас («minsk») выводится из `quest_id`, имя города
    // берётся из `city_name` — адаптер крошке не нужен.
    fetchQuestsList.mockResolvedValue([
      { quest_id: 'minsk-center-dragon', city_id: '4', city_name: 'Минск', title: 'Квест по центру Минска' },
    ]);
    usePathname.mockReturnValue('/quests/minsk');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('Минск');
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/quests');
    expect(result.current.items).toEqual([
      { label: 'Квесты', path: '/quests' },
      { label: 'Минск', path: '/quests/minsk' },
    ]);
  });

  it('#4148: adds a grammatical Polish catalog label on the Krakow hub without changing the route', async () => {
    await i18n.changeLanguage('pl');
    try {
      const { fetchQuestsList } = jest.requireMock('@/api/quests') as { fetchQuestsList: jest.Mock };
      fetchQuestsList.mockResolvedValue([
        { quest_id: 'krakow-black-ladies', city_id: '1', city_name: 'Kraków', title: 'Czarne damy' },
      ]);
      usePathname.mockReturnValue('/quests/krakow');
      useLocalSearchParams.mockReturnValue({});

      const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
      await waitFor(() => expect(result.current.currentTitle).toBe('Kraków'));

      expect(result.current.items[0]).toEqual({
        label: 'Questy', path: '/quests', navigationAccessibilityLabel: 'Przejdź do listy questów',
      });
      expect(result.current.backToPath).toBe('/quests');
    } finally {
      await i18n.changeLanguage('ru');
    }
  });

  // #3217: with the locale hubs published, «Quests» and «Back» of a translated
  // detail lead to its hub; the Russian detail keeps /quests.
  it('leads «Quests» and «Back» of a translated detail to its locale hub when the hubs are on', async () => {
    const originalFlag = process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS;
    (Platform.OS as any) = 'web';
    process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS = 'true';
    try {
      useLocalSearchParams.mockReturnValue({});
      usePathname.mockReturnValue('/pl/quests/12/brest-fortress');
      const translated = await renderHook(() => useBreadcrumbModel(), { wrapper });
      expect(translated.result.current.items[0]).toEqual({ label: 'Квесты', path: '/pl/quests' });
      expect(translated.result.current.backToPath).toBe('/pl/quests');

      usePathname.mockReturnValue('/quests/12/brest-fortress');
      const russian = await renderHook(() => useBreadcrumbModel(), { wrapper });
      expect(russian.result.current.items[0]).toEqual({ label: 'Квесты', path: '/quests' });
    } finally {
      if (originalFlag === undefined) delete process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS;
      else process.env.EXPO_PUBLIC_QUEST_LOCALE_HUBS = originalFlag;
    }
  });

  // #2466: the prefixed detail is the same quest crumb, never URL segments.
  it.each(['be', 'uk', 'pl', 'en'])('builds the quest crumb for the /%s/quests detail from the cached route bundle', async (locale) => {
    const { fetchQuestByQuestId } = jest.requireMock('@/api/quests') as { fetchQuestByQuestId: jest.Mock };
    const path = `/${locale}/quests/12/brest-fortress`;
    usePathname.mockReturnValue(path);
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
    // Before the screen's `?lang=` bundle: no slug guess and no own request.
    expect(result.current.items).toEqual([{ label: 'Квесты', path: '/quests' }]);
    expect(result.current.structuredDataOwnedByScreen).toBe(true);
    expect(fetchQuestByQuestId).not.toHaveBeenCalled();

    await act(() => {
      queryClient.setQueryData(queryKeys.questBundle('brest-fortress', locale), {
        title: 'Rozkaz nr 1: trzy dni Twierdzy Brzeskiej', content_locale: locale,
      });
    });
    await waitFor(() => {
      expect(result.current.items).toEqual([
        { label: 'Квесты', path: '/quests' },
        { label: 'Rozkaz nr 1: trzy dni Twierdzy Brzeskiej', path },
      ]);
    });
    expect(result.current.currentTitle).toBe('Rozkaz nr 1: trzy dni Twierdzy Brzeskiej');
    expect(result.current.backToPath).toBe('/quests');
  });

  it('does not name a prefixed detail after a bundle the screen rejects (RU fallback)', async () => {
    usePathname.mockReturnValue('/pl/quests/12/brest-fortress');
    useLocalSearchParams.mockReturnValue({});
    queryClient.setQueryData(queryKeys.questBundle('brest-fortress', 'pl'), {
      title: 'Приказ № 1: три дня Брестской крепости', content_locale: 'ru',
    });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.items).toEqual([{ label: 'Квесты', path: '/quests' }]);
  });

  it('does not titleize the RU quest slug while its bundle is pending', async () => {
    usePathname.mockReturnValue('/quests/4/minsk-cmok');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
    expect(result.current.items).toEqual([{ label: 'Квесты', path: '/quests' }]);
    expect(result.current.items.map((item) => item.label)).not.toContain('Minsk Cmok');
    expect(result.current.structuredDataOwnedByScreen).toBe(true);
  });

  it('labels the /quests/scenario DIY landing instead of titleizing the segment', async () => {
    usePathname.mockReturnValue('/quests/scenario');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('Сценарий квеста');
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/quests');
    expect(result.current.items).toEqual([
      { label: 'Квесты', path: '/quests' },
      { label: 'Сценарий квеста', path: '/quests/scenario' },
    ]);
  });

  it('uses a localized country crumb without resolving the alias as a quest id', async () => {
    const { fetchQuestByQuestId, fetchQuestsList } = jest.requireMock('@/api/quests') as {
      fetchQuestByQuestId: jest.Mock;
      fetchQuestsList: jest.Mock;
    };
    fetchQuestsList.mockResolvedValue([
      {
        quest_id: 'minsk-center-dragon',
        city_id: '4',
        city_name: 'Минск',
        country_code: 'BY',
        country_name: 'Беларусь',
        title: 'Квест по центру Минска',
      },
    ]);
    usePathname.mockReturnValue('/quests/country/belarus');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('Беларусь');
    });

    expect(fetchQuestByQuestId).not.toHaveBeenCalled();
    expect(result.current.items).toEqual([
      { label: 'Квесты', path: '/quests' },
      { label: 'Беларусь', path: '/quests/country/belarus' },
    ]);
    expect(result.current.backToPath).toBe('/quests');
  });

  it('does not titleize the URL segment while the quest catalog is in flight (#2167)', async () => {
    const { fetchQuestsList } = jest.requireMock('@/api/quests') as { fetchQuestsList: jest.Mock };
    let resolveCatalog!: (quests: unknown[]) => void;
    fetchQuestsList.mockImplementationOnce(() => new Promise((resolve) => { resolveCatalog = resolve; }));
    usePathname.mockReturnValue('/quests/paphos');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
    const seen: string[] = [result.current.currentTitle];
    await waitFor(() => expect(fetchQuestsList).toHaveBeenCalled());
    seen.push(result.current.currentTitle);
    expect(result.current.items).toEqual([
      { label: 'Квесты', path: '/quests' },
    ]);
    expect(result.current.currentTitle).toBe('Квесты');

    await act(async () => {
      resolveCatalog([{ quest_id: 'paphos-ktima', city_id: '170', city_name: 'Пафос', title: 'Квест' }]);
    });
    await waitFor(() => expect(result.current.currentTitle).toBe('Пафос'));
    expect(seen).not.toContain('Paphos');
  });

  it('omits an unknown city instead of exposing a slug or an empty segment', async () => {
    const { fetchQuestsList } = jest.requireMock('@/api/quests') as { fetchQuestsList: jest.Mock };
    fetchQuestsList.mockResolvedValue([]);
    usePathname.mockReturnValue('/quests/minsk');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('Квесты');
    });
    expect(result.current.items).toEqual([{ label: 'Квесты', path: '/quests' }]);
    expect(result.current.items.every(item => item.label.trim().length > 0)).toBe(true);
  });

  it('offline without cache omits the city; real cached names survive a rejected refresh', async () => {
    const { fetchQuestsList } = jest.requireMock('@/api/quests') as { fetchQuestsList: jest.Mock };
    fetchQuestsList.mockRejectedValue(new Error('offline'));
    queryClient.setDefaultOptions({ queries: { retry: false } });
    usePathname.mockReturnValue('/quests/minsk');
    useLocalSearchParams.mockReturnValue({});
    const screen = await renderHook(() => useBreadcrumbModel(), { wrapper });
    await waitFor(() => expect(queryClient.getQueryState(questsListQueryOptions().queryKey)?.status).toBe('error'));
    expect(screen.result.current.items).toEqual([{ label: 'Квесты', path: '/quests' }]);

    await act(() => queryClient.setQueryData(questsListQueryOptions().queryKey, [
      { quest_id: 'minsk-center', city_id: '4', city_name: 'Мінск', title: 'Квест' },
    ]));
    await waitFor(() => expect(screen.result.current.currentTitle).toBe('Мінск'));
    await act(async () => { await queryClient.refetchQueries({ queryKey: questsListQueryOptions().queryKey }) });
    expect(screen.result.current.items.at(-1)).toEqual({ label: 'Мінск', path: '/quests/minsk' });
    expect(screen.result.current.items.every(item => item.label.trim().length > 0)).toBe(true);
  });

  it.each([
    ['ru', 'Минск'], ['be', 'Мінск'], ['uk', 'Мінськ'], ['pl', 'Mińsk'], ['en', 'Minsk'],
  ])('preserves the actual %s catalog city name without slug fallback', async (locale, name) => {
    const previousLocale = i18n.language;
    const { fetchQuestsList } = jest.requireMock('@/api/quests') as { fetchQuestsList: jest.Mock };
    let unmount: (() => void) | undefined;
    try {
      await i18n.changeLanguage(locale);
      fetchQuestsList.mockResolvedValue([{ quest_id: 'minsk-center', city_id: '4', city_name: name, title: 'Quest' }]);
      usePathname.mockReturnValue('/quests/minsk');
      useLocalSearchParams.mockReturnValue({});
      const screen = await renderHook(() => useBreadcrumbModel(), { wrapper });
      unmount = screen.unmount;
      await waitFor(() => expect(screen.result.current.currentTitle).toBe(name));
      expect(screen.result.current.items.at(-1)).toEqual({ label: name, path: '/quests/minsk' });
      expect(fetchQuestsList).toHaveBeenCalledWith(expect.objectContaining({ locale }));
    } finally {
      unmount?.();
      await i18n.changeLanguage(previousLocale);
    }
  });

  it('uses planned trip title for /trips/plan detail breadcrumbs', async () => {
    usePathname.mockReturnValue('/trips/plan/3');
    useLocalSearchParams.mockReturnValue({});
    fetchPlannedTrip.mockResolvedValue({ title: 'GR131 Ла-Пальма' });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('GR131 Ла-Пальма');
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/trips/my');
    expect(result.current.items).toEqual([
      { label: 'Профиль', path: '/profile' },
      { label: 'Мои поездки', path: '/trips/my' },
      { label: 'GR131 Ла-Пальма', path: '/trips/plan/3' },
    ]);
  });

  it('names the actual My Trips destination in the trip creation breadcrumb', async () => {
    usePathname.mockReturnValue('/trips/plan/create');
    useLocalSearchParams.mockReturnValue({ planner_source: 'navigation' });
    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
    expect(result.current.backToPath).toBe('/trips/my');
    expect(result.current.items).toEqual([
      { label: 'Поездки', path: '/trips' },
      { label: 'Мои поездки', path: '/trips/my' },
      { label: 'Новая поездка', path: '/trips/plan/create' },
    ]);
  });

  it('uses public trip title for /trips detail breadcrumbs', async () => {
    usePathname.mockReturnValue('/trips/1');
    useLocalSearchParams.mockReturnValue({});
    fetchPublicTrip.mockResolvedValue({ title: 'QA: Поездка на Браславские озёра' });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('QA: Поездка на Браславские озёра');
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/trips');
    expect(result.current.items).toEqual([
      { label: 'Поездки', path: '/trips' },
      { label: 'QA: Поездка на Браславские озёра', path: '/trips/1' },
    ]);
  });

  it('uses Russian breadcrumbs for my trips page', async () => {
    usePathname.mockReturnValue('/trips/my');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.showBreadcrumbs).toBe(true);
    });

    expect(result.current.backToPath).toBe('/trips');
    expect(result.current.currentTitle).toBe('Мои поездки');
    expect(result.current.items).toEqual([
      { label: 'Поездки', path: '/trips' },
      { label: 'Мои поездки', path: '/trips/my' },
    ]);
  });

  it('builds three-level breadcrumbs for security-journal under profile › settings', async () => {
    usePathname.mockReturnValue('/security-journal');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.backToPath).toBe('/settings');
    expect(result.current.items).toEqual([
      { label: 'Профиль', path: '/profile' },
      { label: 'Настройки', path: '/settings' },
      { label: 'Журнал безопасности', path: '/security-journal' },
    ]);
    expect(result.current.currentTitle).toBe('Журнал безопасности');
  });

  it('builds a single breadcrumb under home for info pages', async () => {
    usePathname.mockReturnValue('/about');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.showBreadcrumbs).toBe(true);
    expect(result.current.pageContextTitle).toBe('Главная');
    expect(result.current.backToPath).toBe('/');
    expect(result.current.items).toEqual([{ label: 'О сайте', path: '/about' }]);
  });

  // #2121: /subscribe/* вложены по файлу, но промежуточного /subscribe нет —
  // одна переведённая крошка под «Главной», «←» на главную, а не в тупик.
  it.each([
    ['/subscribe/confirm', 'Подтверждение подписки'],
    ['/subscribe/unsubscribe', 'Отписка от рассылки'],
  ])('builds one translated crumb under home for standalone nested route %s', async (path, label) => {
    usePathname.mockReturnValue(path);
    useLocalSearchParams.mockReturnValue({ token: 'abc' });

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.items).toEqual([{ label, path }]);
    expect(result.current.items.some((item) => item.path === '/subscribe')).toBe(false);
    expect(result.current.currentTitle).toBe(label);
    expect(result.current.pageContextTitle).toBe('Главная');
    expect(result.current.backToPath).toBe('/');
  });

  it.each(['ru', 'be', 'uk', 'pl', 'en'])('localizes book-job navigation in %s without a dead parent or UUID label', async (locale) => {
    const previousLocale = i18n.language;
    const path = '/book-exports/00000000-0000-4000-8000-000000000000';
    usePathname.mockReturnValue(path);
    useLocalSearchParams.mockReturnValue({});
    let unmount: (() => void) | undefined;
    try {
      await i18n.changeLanguage(locale);
      const screen = await renderHook(() => useBreadcrumbModel(), { wrapper });
      unmount = screen.unmount;
      const { result } = screen;
      expect(result.current.items).toEqual([
        { label: i18n.t('sharedStatic:hooks.useBreadcrumbModel.profil_6d96d80b'), path: '/profile' },
        { label: i18n.t('sharedStatic:hooks.useBreadcrumbModel.eksport_33d30a64'), path: '/export' },
        { label: i18n.t('export:components.export.BookJob.title'), path },
      ]);
      expect(result.current.backToPath).toBe('/export');
      expect(result.current.items.some((item) => item.path === '/book-exports')).toBe(false);
      expect(result.current.currentTitle).not.toContain('00000000');
    } finally {
      unmount?.();
      await i18n.changeLanguage(previousLocale);
    }
  });

  it('updates book-job labels after a language change without remounting the hook', async () => {
    const previousLocale = i18n.language;
    usePathname.mockReturnValue('/book-exports/00000000-0000-4000-8000-000000000000');
    useLocalSearchParams.mockReturnValue({});
    let unmount: (() => void) | undefined;
    try {
      await i18n.changeLanguage('ru');
      const screen = await renderHook(() => useBreadcrumbModel(), { wrapper });
      unmount = screen.unmount;
      expect(screen.result.current.currentTitle).toBe('Книга путешествий');
      await act(async () => { await i18n.changeLanguage('en'); });
      await waitFor(() => expect(screen.result.current.currentTitle).toBe('Travel book'));
      expect(screen.result.current.items.map(item => item.label)).toEqual(['Profile', 'Export', 'Travel book']);
      expect(screen.result.current.backToPath).toBe('/export');
    } finally {
      unmount?.();
      await i18n.changeLanguage(previousLocale);
    }
  });

  it('keeps book-job navigation valid with a trailing route slash', async () => {
    const path = '/book-exports/00000000-0000-4000-8000-000000000000/';
    usePathname.mockReturnValue(path);
    useLocalSearchParams.mockReturnValue({});
    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });
    expect(result.current.items.map(item => item.path)).toEqual(['/profile', '/export', path]);
    expect(result.current.backToPath).toBe('/export');
    expect(result.current.currentTitle).toBe(i18n.t('export:components.export.BookJob.title'));
  });

  it('does not show breadcrumbs on top-level navigation pages', async () => {
    usePathname.mockReturnValue('/map');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current).toBeTruthy();
    });

    expect(result.current.showBreadcrumbs).toBe(false);
    expect(result.current.items).toEqual([]);
    expect(result.current.currentTitle).toBe('Карта');
  });

  it('localizes the offline library route instead of titleizing the URL segment', async () => {
    usePathname.mockReturnValue('/offline');
    useLocalSearchParams.mockReturnValue({});

    const { result } = await renderHook(() => useBreadcrumbModel(), { wrapper });

    await waitFor(() => {
      expect(result.current.currentTitle).toBe('Офлайн');
    });

    expect(result.current.currentTitle).not.toBe('Offline');
  });

  // #4392: крошка страницы занятия — название, которое объявил экран занятия, а не slug по словам.
  it('names a game page after the title its screen declares and stays on the neutral games crumb until then', async () => {
    const games = i18n.t('gamesStatic:title');
    usePathname.mockReturnValue('/games/quiz-belarus');
    useLocalSearchParams.mockReturnValue({ slug: 'quiz-belarus' });
    // Загрузка, серверный HTML и первый клиентский рендер: шапку ещё никто не объявил.
    const before = await renderHook(() => useBreadcrumbModel(), { wrapper });
    expect(before.result.current.items).toEqual([{ label: games, path: '/games' }]);
    expect(before.result.current.currentTitle).toBe(games);
    expect(before.result.current.backToPath).toBe('/games');
    expect(JSON.stringify(before.result.current)).not.toMatch(/Quiz Belarus/i);
    await before.unmount();

    const { result } = await renderHook(() => {
      useScreenHeader({ title: 'Беларусь', titleInContent: true });
      return useBreadcrumbModel();
    }, { wrapper });
    await waitFor(() => {
      expect(result.current.items).toEqual([
        { label: games, path: '/games' },
        { label: 'Беларусь', path: '/games/quiz-belarus' },
      ]);
    });
    expect(result.current.currentTitle).toBe('Беларусь');
    expect(result.current.backToPath).toBe('/games');
  });

  it('keeps one neutral games crumb on a game page that is not found', async () => {
    const games = i18n.t('gamesStatic:title');
    usePathname.mockReturnValue('/games/QUIZ-BELARUS');
    useLocalSearchParams.mockReturnValue({ slug: 'QUIZ-BELARUS' });
    const { result } = await renderHook(() => {
      // «Не найдено» объявляет шапкой название раздела.
      useScreenHeader({ title: games, titleInContent: true });
      return useBreadcrumbModel();
    }, { wrapper });

    await waitFor(() => expect(result.current.currentTitle).toBe(games));
    expect(result.current.items).toEqual([{ label: games, path: '/games' }]);
    expect(JSON.stringify(result.current)).not.toMatch(/QUIZ|Quiz/);
  });

  it('exports default hook alias for module interop stability', () => {
    const mod = require('@/hooks/useBreadcrumbModel');
    expect(mod.default).toBe(mod.useBreadcrumbModel);
  });
});
