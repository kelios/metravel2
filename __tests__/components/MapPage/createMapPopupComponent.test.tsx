jest.mock('@/hooks/useQuestContentLocale', () => ({ useQuestContentLocale: () => 'en' }));
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { createRootRegistry } from '@/__tests__/helpers/rawRootLifecycle';
import { resources } from '@/i18n/resources';

const registry = createRootRegistry();
const renderer = {
  cleanup: registry.cleanup,
  createRoot() {
    const root = registry.createRoot();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return {
      container: root.container,
      render(node: React.ReactNode) {
        root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
      },
    };
  },
};

afterEach(renderer.cleanup);

const mockPlacePopupCard = jest.fn((props: any) =>
  React.createElement('mock-place-popup-card', props),
);
const mockUseSavedPointToggle = jest.fn();
const mockFetchExactMapPointSource = jest.fn();

jest.mock('@/api/map/placeSources', () => ({
  fetchExactMapPointSource: (...args: unknown[]) => mockFetchExactMapPointSource(...args),
}));
let mockSourceCardFields: { articleUrl: string | null; imageUrl: string | null; articleTitle: string | null } = {
  articleUrl: null,
  imageUrl: null,
  articleTitle: null,
};

jest.mock('@/components/MapPage/Map/PlacePopupCard', () => ({
  __esModule: true,
  default: (props: any) => mockPlacePopupCard(props),
}));

jest.mock('@/components/MapPage/Map/PlacePopupCard/usePlaceSourcePagerState', () => ({
  usePlaceSourcePagerState: () => ({
    sourceCount: 1,
    activeSourceIndex: 0,
    goPrev: jest.fn(),
    goNext: jest.fn(),
  }),
  resolvePlaceSourceCardFields: () => mockSourceCardFields,
}));

jest.mock('@/hooks/map/useSavedPointToggle', () => ({
  useSavedPointToggle: (...args: any[]) => mockUseSavedPointToggle(...args),
}));

jest.mock('@/stores/authStore', () => ({
  useAuthStore: (selector: (state: { isAuthenticated: boolean; authReady: boolean }) => unknown) =>
    selector({ isAuthenticated: true, authReady: true }),
}));

// Хук-селектор (#3583: карточка читает режим и точки маршрута) + getState для действий.
const mockStartRouteTo = jest.fn(() => ({ ok: true }));
const mockRouteState: {
  mode: 'radius' | 'route';
  points: Array<{ id: string }>;
  setEndpoint: jest.Mock;
  canSetEndpoint: jest.Mock;
} = {
  mode: 'radius',
  points: [],
  setEndpoint: jest.fn(() => ({ ok: true })),
  canSetEndpoint: jest.fn(() => true),
};
jest.mock('@/stores/routeStore', () => {
  const useRouteStore = (selector: (state: unknown) => unknown) => selector(mockRouteState);
  useRouteStore.getState = () => ({
    ...mockRouteState,
    startRouteTo: mockStartRouteTo,
  });
  return { useRouteStore };
});

jest.mock('@/hooks/useTheme', () => {
  const React = require('react');
  return { ThemeContext: React.createContext(null) };
});

jest.mock('@/components/MapPage/Map/userLocationSignal', () => ({
  useHasUserLocation: () => false,
}));

jest.mock('@/api/external/osrm', () => ({ osrmRoute: jest.fn() }));
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }));
jest.mock('@/utils/confirmAction', () => ({ confirmAction: jest.fn() }));
jest.mock('@/utils/externalLinks', () => ({ openExternalUrlInNewTab: jest.fn() }));
jest.mock('@/utils/seo', () => ({ getSiteBaseUrl: () => 'https://metravel.by' }));
jest.mock('@/i18n', () => ({
  translate: (key: string) => key,
  getActiveLocale: () => 'ru',
  i18n: { on: jest.fn(), off: jest.fn() },
}));
jest.mock('@/i18n/format', () => ({
  formatInteger: (value: number) => String(value),
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat('ru', options).format(value),
}));

const { createMapPopupComponent } = require('@/components/MapPage/Map/createMapPopupComponent');

describe('createMapPopupComponent saved-points readiness', () => {
  const removeSaved = jest.fn();
  const createPoint = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('blocks the save handler and shows loading until the collection becomes trusted', async () => {
    mockUseSavedPointToggle.mockReturnValue({
      isSaved: false,
      isReady: false, isActionCurrent: () => true,
      removeSaved,
      createPoint,
    });
    const Popup = createMapPopupComponent({
      userLocation: null,
      colors: {},
      themeContextValue: {},
    });

    let tree: any;
    await React.act(() => {
      tree = renderer.createRoot();
      tree.render(<Popup point={{ id: 1, coord: '50.05924,19.93941', address: 'Test point' }} />);
    });

    expect(mockPlacePopupCard).toHaveBeenLastCalledWith(
      expect.objectContaining({ addDisabled: true, isAdding: true, isSaved: false }),
    );
    await React.act(async () => {
      await mockPlacePopupCard.mock.calls.at(-1)?.[0].onAddPoint();
    });
    expect(createPoint).not.toHaveBeenCalled();

    mockUseSavedPointToggle.mockReturnValue({
      isSaved: false,
      isReady: true, isActionCurrent: () => true,
      removeSaved,
      createPoint,
    });
    await React.act(() => {
      tree.render(
        <Popup point={{ id: 1, coord: '50.05924,19.93941', address: 'Test point' }} />,
      );
    });

    expect(mockPlacePopupCard).toHaveBeenLastCalledWith(
      expect.objectContaining({ addDisabled: false, isAdding: false, isSaved: false }),
    );
    // Сохранение точки — ♥ карточки (08.11.2026): подписи отдельной кнопки
    // «Мои точки / В точках» и её подсказка больше не передаются.
    expect(mockPlacePopupCard.mock.calls.at(-1)?.[0]).not.toHaveProperty('addLabel');
    expect(mockPlacePopupCard.mock.calls.at(-1)?.[0]).not.toHaveProperty('addTooltip');
    await React.act(async () => {
      await mockPlacePopupCard.mock.calls.at(-1)?.[0].onAddPoint();
    });
    expect(createPoint).toHaveBeenCalledTimes(1);
  });

  it('keeps the raw geocoder chain in the save payload and shortens the popup title (#1750)', async () => {
    const raw = '332 · Soblówka · Силезское воеводство · Живецкий повят · Польша';
    mockUseSavedPointToggle.mockReturnValue({
      isSaved: false,
      isReady: true, isActionCurrent: () => true,
      removeSaved,
      createPoint,
    });
    const Popup = createMapPopupComponent({
      userLocation: null,
      colors: {},
      themeContextValue: {},
    });

    await React.act(() => {
      renderer.createRoot().render(<Popup point={{ id: 7, coord: '49.416,19.027', address: raw }} />);
    });

    expect(mockPlacePopupCard).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Soblówka' }),
    );

    await React.act(async () => {
      await mockPlacePopupCard.mock.calls.at(-1)?.[0].onAddPoint();
    });
    expect(createPoint).toHaveBeenCalledWith(
      expect.objectContaining({ address: raw, name: raw }),
    );
  });

  it.each([
    [{ categoryIds: [1, 2] }, ['1', '2']],
    [{ categoryIds: [1, 2], category: '2024' }, ['1', '2']],
    [{ categoryId: 1, category_ids: ['1', '2'] }, ['1', '2']],
    [{ category_id: 1, categories: [{ id: 2, name: 'Museum' }, 'Walking'] }, ['2', '1']],
    [{ category: 1 }, ['1']],
    [{ category: 'Walking' }, undefined],
  ])('passes writable category IDs from the map point %p', async (categoryFields, categoryIds) => {
    mockUseSavedPointToggle.mockReturnValue({ isSaved: false, isReady: true, isActionCurrent: () => true, removeSaved, createPoint });
    const Popup = createMapPopupComponent({ userLocation: null, colors: {}, themeContextValue: {} });

    await React.act(() => {
      renderer.createRoot().render(
        <Popup point={{ id: 1, coord: '50.05924,19.93941', address: 'Test point', ...categoryFields }} />,
      );
    });

    await React.act(async () => {
      await mockPlacePopupCard.mock.calls.at(-1)?.[0].onAddPoint();
    });

    expect(createPoint).toHaveBeenCalledTimes(1);
    if (categoryIds) {
      expect(createPoint).toHaveBeenCalledWith(expect.objectContaining({ categoryIds }));
    } else {
      expect(createPoint.mock.calls[0][0]).not.toHaveProperty('categoryIds');
    }
  });
});

describe('createMapPopupComponent related travel id (#1960)', () => {
  const primarySource = (travelId: number | null) => ({
    sourceId: 'travel-address:14029',
    pointId: 14029,
    travelId,
    articleTitle: 'Из Мозыря в Микашевичи через Минск',
    articleUrl: '/travels/iz-mozyrya-v-mikashevichi',
    thumbnailUrl: null,
    thumbnailWidth: null,
    thumbnailHeight: null,
  });

  const renderPopup = async (point: Record<string, unknown>) => {
    const Popup = createMapPopupComponent({
      userLocation: null,
      colors: {},
      themeContextValue: {},
    });
    await React.act(() => {
      renderer.createRoot().render(<Popup point={point} />);
    });
    return mockPlacePopupCard.mock.calls.at(-1)?.[0];
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSavedPointToggle.mockReturnValue({
      isSaved: false,
      isReady: true, isActionCurrent: () => true,
      removeSaved: jest.fn(),
      createPoint: jest.fn(),
    });
  });

  it('passes the primary source id of the same article as the flat urlTravel', async () => {
    // Кластеры, radius и near-route: `urlTravel` без `?id=`, id — в primary_source.
    const props = await renderPopup({
      id: 14029,
      coord: '53.93129,27.6459',
      address: 'Национальная библиотека Беларуси',
      urlTravel: 'https://metravel.by/travels/iz-mozyrya-v-mikashevichi',
      primarySource: primarySource(389),
    });

    expect(props).toEqual(
      expect.objectContaining({
        relatedTravelUrl: 'https://metravel.by/travels/iz-mozyrya-v-mikashevichi',
        relatedTravelId: 389,
      }),
    );
  });

  it('uses the flat travelId for points without a primary source (nearby map, deep link)', async () => {
    const props = await renderPopup({
      id: '11',
      coord: '50.061,19.938',
      address: 'Nearby route',
      urlTravel: '/travels/nearby-route',
      travelId: 301,
    });

    expect(props).toEqual(
      expect.objectContaining({ relatedTravelUrl: '/travels/nearby-route', relatedTravelId: 301 }),
    );
  });

  it.each(['/linked.jpg', undefined])('displays the exact URL article with its own image (%s)', async (imageUrl) => {
    const props = await renderPopup({
      id: 14029,
      coord: '53.93129,27.6459',
      address: 'Национальная библиотека Беларуси',
      placeId: 'library',
      sourceCount: 2,
      urlTravel: '/travels/iz-mozyrya-v-mikashevichi',
      travelImageThumbUrl: '/other-thumbnail.jpg',
      primarySource: primarySource(389),
      urlPopupKey: 'point:14029',
      urlLinkedTravel: { url: '/travels/linked', id: 301, imageUrl },
    });

    expect(props).toEqual(expect.objectContaining({
      articleHref: '/travels/linked',
      imageUrl,
      relatedTravelUrl: '/travels/linked',
      relatedTravelId: 301,
      relatedTravelImageUrl: imageUrl,
      sourceCount: 1,
    }));
  });

  it('keeps quest points without related travel actions', async () => {
    const props = await renderPopup({
      id: 'quest-1',
      coord: '53.9,27.56',
      address: 'Квест',
      urlTravel: '/travels/should-not-leak',
      travelId: 301,
      questMeta: { id: 'q1', title: 'Квест', cityId: 'minsk' },
    });

    expect(props).toEqual(
      expect.objectContaining({ relatedTravelUrl: null, relatedTravelId: null }),
    );
  });
});

// #501, #2135: на native ссылка карточки на наш сайт открывается экраном
// приложения (не браузером с cookie-баннером), и карточка закрывается ДО перехода.
describe('createMapPopupComponent open article on native', () => {
  const { Platform } = require('react-native');
  const { router } = require('expo-router');
  const { openExternalUrlInNewTab } = require('@/utils/externalLinks');
  const originalPlatform = Platform.OS;

  const renderPopup = async (closePopup: () => void) => {
    const Popup = createMapPopupComponent({
      userLocation: null,
      colors: {},
      themeContextValue: {},
    });
    await React.act(() => {
      renderer.createRoot().render(<Popup point={{ id: 7, coord: '53.9,27.56', address: 'Минск' }} closePopup={closePopup} />);
    });
    return mockPlacePopupCard.mock.calls.at(-1)?.[0];
  };

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    mockUseSavedPointToggle.mockReturnValue({
      isSaved: false,
      isReady: true, isActionCurrent: () => true,
      removeSaved: jest.fn(),
      createPoint: jest.fn(),
    });
  });

  afterEach(async () => {
    await renderer.cleanup();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
    mockSourceCardFields = { articleUrl: null, imageUrl: null, articleTitle: null };
  });

  it('closes the card, then routes a www.metravel.by article without the hash', async () => {
    mockSourceCardFields = { articleUrl: 'https://www.metravel.by/travels/forty-krakova#points', imageUrl: null, articleTitle: 'Форты' };
    const order: string[] = [];
    const closePopup = jest.fn(() => order.push('close'));
    (router.push as jest.Mock).mockImplementationOnce(() => order.push('push'));

    await (await renderPopup(closePopup)).onOpenArticle();

    expect(router.push).toHaveBeenCalledWith('/travels/forty-krakova');
    expect(order).toEqual(['close', 'push']);
    expect(openExternalUrlInNewTab).not.toHaveBeenCalled();
  });

  it('keeps foreign article links external', async () => {
    mockSourceCardFields = { articleUrl: 'https://example.com/story', imageUrl: null, articleTitle: 'Story' };
    const closePopup = jest.fn();

    await (await renderPopup(closePopup)).onOpenArticle();

    expect(router.push).not.toHaveBeenCalled();
    expect(closePopup).not.toHaveBeenCalled();
    expect(openExternalUrlInNewTab).toHaveBeenCalledWith('https://example.com/story', {
      allowRelative: true,
      baseUrl: 'https://metravel.by',
    });
  });
});

describe('quest map popup opens the quest page without starting it (#4048)', () => {
  const popupKey = 'components.MapPage.Map.createMapPopupComponent' as const;

  it('uses the open action for both labels, closes the popup and preserves the Vienna quest route', async () => {
    jest.clearAllMocks();
    mockUseSavedPointToggle.mockReturnValue({
      isSaved: false, isReady: true, isActionCurrent: () => true, removeSaved: jest.fn(), createPoint: jest.fn(),
    });
    const Popup = createMapPopupComponent({ userLocation: null, colors: {}, themeContextValue: {} });
    const order: string[] = [];
    const closePopup = jest.fn(() => order.push('close'));
    (router.push as jest.Mock).mockImplementationOnce(() => order.push('push'));
    await React.act(() => {
      renderer.createRoot().render(<Popup closePopup={closePopup} point={{
        id: 'quest-1',
        coord: '48.208,16.372',
        address: 'Vienna trail',
        questMeta: { id: 'vienna-test-trail', cityId: '99', title: 'Vienna trail' },
      }} />);
    });
    const action = mockPlacePopupCard.mock.calls.at(-1)?.[0].primaryActionOverride;
    expect(action).toEqual(expect.objectContaining({
      label: `map:${popupKey}.openQuest`,
      accessibilityLabel: `map:${popupKey}.openQuest`,
      tooltip: `map:${popupKey}.openQuestPage`,
      icon: 'arrow-right',
    }));
    expect(router.push).not.toHaveBeenCalled();
    await React.act(() => action.onPress());
    expect(order).toEqual(['close', 'push']);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/quests/99/vienna-test-trail');
  });

  it.each([
    ['ru', 'Открыть квест', 'Открыть страницу квеста'],
    ['be', 'Адкрыць квэст', 'Адкрыць старонку квэста'],
    ['uk', 'Відкрити квест', 'Відкрити сторінку квесту'],
    ['pl', 'Otwórz quest', 'Otwórz stronę questu'],
    ['en', 'Open quest', 'Open the quest page'],
  ] as const)('distinguishes navigation from the actual start in %s', (locale, label, tooltip) => {
    expect(resources[locale].map[`${popupKey}.openQuest`]).toBe(label);
    expect(resources[locale].map[`${popupKey}.openQuestPage`]).toBe(tooltip);
    expect(resources[locale].quests['components.quests.questWizardStepCard.nachat_kvest_2847e749']).not.toBe(label);
  });
});


it('#2482 passes language rendering only to quest popups', async () => {
  mockUseSavedPointToggle.mockReturnValue({ isSaved: false, isReady: true, isActionCurrent: () => true, removeSaved: jest.fn(), createPoint: jest.fn() });
  const Popup = createMapPopupComponent({ userLocation: null, colors: {}, themeContextValue: {} });
  let tree: any;
  await React.act(() => {
    tree = renderer.createRoot();
    tree.render(<Popup point={{ id: 1, coord: '53,27', address: 'Тайны дворца', questMeta: { id: 'palace', cityId: '3', title: 'Тайны дворца', cityName: 'Гомель', countryName: 'Беларусь' } }} />);
  });
  const props = mockPlacePopupCard.mock.calls.at(-1)?.[0];
  expect(props.title).toBe('Тайны дворца');
  expect(typeof props.renderText).toBe('function');
  const { Platform } = require('react-native');
  const originalOS = Platform.OS;
  Platform.OS = 'web';
  try {
    let label: any;
    await React.act(() => { label = renderer.createRoot(); label.render(props.renderText(props.title)); });
    expect(label.container.queryAll((node: any) => node.props.lang === 'ru')
      .some((node: any) => node.props.children === 'Тайны дворца')).toBe(true);
  } finally { Platform.OS = originalOS; }
  await React.act(() => { tree.render(<Popup point={{ id: 2, coord: '53,27', address: 'Other place' }} />); });
  expect(mockPlacePopupCard.mock.calls.at(-1)?.[0].renderText).toBeUndefined();
});

// #3583: в режиме «Маршрут» основная карта ставит место стартом / финишем.
describe('createMapPopupComponent route endpoint action', () => {
  const point = { id: 7, coord: '53.9,27.56', address: 'Минск, Немига' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteState.mode = 'route';
    mockRouteState.points = [];
    mockRouteState.setEndpoint.mockImplementation(() => ({ ok: true }));
    mockRouteState.canSetEndpoint.mockImplementation(() => true);
    mockUseSavedPointToggle.mockReturnValue({ isSaved: false, isReady: true, isActionCurrent: () => true, removeSaved: jest.fn(), createPoint: jest.fn() });
  });

  afterAll(() => {
    mockRouteState.mode = 'radius';
    mockRouteState.points = [];
  });

  const renderPopup = async (offerRouteEndpoints: boolean, closePopup = jest.fn()) => {
    const Popup = createMapPopupComponent({
      userLocation: { lat: 52.23, lng: 21.01 },
      colors: {},
      themeContextValue: {},
      offerRouteEndpoints,
    });
    await React.act(() => {
      renderer.createRoot().render(<Popup point={point} closePopup={closePopup} />);
    });
    return mockPlacePopupCard.mock.calls.at(-1)?.[0];
  };

  it.each([
    [0, 'start'],
    [1, 'end'],
    [2, 'end'],
  ] as const)('with %i route points offers «%s» and sets it through the store', async (count, kind) => {
    mockRouteState.points = Array.from({ length: count }, (_, i) => ({ id: `p${i}` }));
    const closePopup = jest.fn();
    const props = await renderPopup(true, closePopup);

    expect(props.routeEndpointAction).toEqual({ kind, onPress: expect.any(Function) });
    expect(props.onBuildRoute).toBeUndefined();

    await React.act(() => props.routeEndpointAction.onPress());
    expect(mockRouteState.setEndpoint).toHaveBeenCalledWith(kind, { lat: 53.9, lng: 27.56 }, expect.any(String));
    expect(closePopup).toHaveBeenCalledTimes(1);
  });

  // #3598: место, которое стор отклонит (совпадает со стартом), действия не получает.
  it('offers nothing for a place the store would reject (the start itself)', async () => {
    mockRouteState.points = [{ id: 'start' }];
    mockRouteState.canSetEndpoint.mockImplementation(() => false);
    const props = await renderPopup(true);

    expect(mockRouteState.canSetEndpoint).toHaveBeenCalledWith('end', { lat: 53.9, lng: 27.56 });
    expect(props.routeEndpointAction).toBeUndefined();
    expect(props.onBuildRoute).toBeUndefined();
  });

  it('keeps the card open and explains a rejection that slipped past the check', async () => {
    mockRouteState.points = [{ id: 'start' }];
    mockRouteState.setEndpoint.mockImplementation(() => ({ ok: false, error: 'too close' }));
    const closePopup = jest.fn();
    const props = await renderPopup(true, closePopup);

    await React.act(() => props.routeEndpointAction.onPress());

    expect(closePopup).not.toHaveBeenCalled();
    expect(jest.requireMock('@/utils/toast').showToast).toHaveBeenCalled();
  });

  it('is absent outside route mode and on maps that do not opt in (article map)', async () => {
    expect((await renderPopup(false)).routeEndpointAction).toBeUndefined();
    mockRouteState.mode = 'radius';
    const props = await renderPopup(true);
    expect(props.routeEndpointAction).toBeUndefined();
    expect(props.onBuildRoute).toEqual(expect.any(Function));
  });
});

describe('#4823 nearby walking action', () => {
  const { recordLiveNavigationFix, resetLiveUserPosition } = require('@/hooks/map/liveUserPosition') as typeof import('@/hooks/map/liveUserPosition');
  const confirm = jest.requireMock('@/utils/confirmAction').confirmAction as jest.Mock;
  const toast = jest.requireMock('@/utils/toast').showToast as jest.Mock;
  beforeEach(() => {
    jest.clearAllMocks(); resetLiveUserPosition(); mockRouteState.mode = 'radius';
    mockUseSavedPointToggle.mockReturnValue({ isSaved: false, isReady: true, removeSaved: jest.fn(), createPoint: jest.fn() });
  });
  afterEach(resetLiveUserPosition);

  const renderNearPoint = async (accuracy: number, coord = '50.00036,19') => {
    recordLiveNavigationFix({ latitude: 50, longitude: 19, accuracy, timestamp: Date.now() });
    const closePopup = jest.fn();
    const Popup = createMapPopupComponent({ userLocation: { lat: 50, lng: 19 }, colors: {}, themeContextValue: {} });
    await React.act(() => renderer.createRoot().render(<Popup point={{ id: 8, coord, address: 'Fixture' }} closePopup={closePopup} />));
    const action = mockPlacePopupCard.mock.calls.at(-1)?.[0].extraActions?.find((item: any) => item.key === 'nearby-walk');
    return { action, closePopup };
  };
  it('accurate 40m point gives a local approximate orientation without route mutation', async () => {
    const { action, closePopup } = await renderNearPoint(5);
    expect(action).toBeDefined();
    await React.act(async () => { await action.onPress(); });
    expect(confirm).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text1: 'map:nearbyWalk.estimate' }));
    expect(mockStartRouteTo).not.toHaveBeenCalled();
    expect(closePopup).not.toHaveBeenCalled();
  });
  it('coarse GPS requires confirmation and cancellation cannot show guidance', async () => {
    const { action } = await renderNearPoint(80);
    expect(action).toBeDefined();
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await React.act(async () => { await action.onPress(); });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(toast).not.toHaveBeenCalled();
    await React.act(async () => { await action.onPress(); });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ text1: 'map:nearbyWalk.estimate' }));
    expect(mockStartRouteTo).not.toHaveBeenCalled();
  });
  it('does not offer an action at the same exact position', async () => {
    expect((await renderNearPoint(5, '50,19')).action).toBeUndefined();
  });
});

describe('embedded article marker captions', () => {
  const originalPlatform = Platform.OS;
  const point = { id: '15661', coord: '50.72423,15.94816', address: 'Плотина Букувка' };
  const exact = {
    pointId: 15661,
    travelId: 643,
    placeDescription: { text: 'Original caption', translations: { ru: 'Утверждённая подпись' } },
  };
  const lastCaption = () => mockPlacePopupCard.mock.calls.at(-1)?.[0].placeDescription;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    mockUseSavedPointToggle.mockReturnValue({ isSaved: false, isReady: true, isActionCurrent: () => true, removeSaved: jest.fn(), createPoint: jest.fn() });
    mockFetchExactMapPointSource.mockResolvedValue(exact);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatform });
  });

  const open = async (
    marker: typeof point & { questMeta?: { id: string; title: string; cityId: string } },
    articleCaptionTravelId: number | undefined = 643,
  ) => {
    const Popup = createMapPopupComponent({ articleCaptionTravelId, colors: {} as any, themeContextValue: {} as any });
    const tree = renderer.createRoot();
    await React.act(async () => tree.render(<Popup point={marker} />));
    return { tree, Popup };
  };

  it('uses the exact marker after opening and clears it for a neighbour at the same coordinates', async () => {
    const { tree, Popup } = await open(point);
    await waitFor(() => expect(lastCaption()).toBe('Утверждённая подпись'));
    expect(mockFetchExactMapPointSource).toHaveBeenCalledTimes(1);
    expect(mockFetchExactMapPointSource).toHaveBeenCalledWith(15661, 15661, { signal: expect.anything() });
    mockFetchExactMapPointSource.mockResolvedValueOnce({ pointId: 15662, travelId: 643 });
    await React.act(async () => tree.render(<Popup point={{ ...point, id: '15662', address: 'Соседняя точка' }} />));
    await waitFor(() => expect(mockFetchExactMapPointSource).toHaveBeenLastCalledWith(15662, 15662, { signal: expect.anything() }));
    expect(lastCaption()).toBeNull();
  });

  it('does not render a caption belonging to another article', async () => {
    mockFetchExactMapPointSource.mockResolvedValueOnce({ ...exact, travelId: 638 });
    await open(point);
    expect(mockFetchExactMapPointSource).toHaveBeenCalledWith(15661, 15661, { signal: expect.anything() });
    expect(lastCaption()).toBeNull();
  });

  it.each(['route-file-3-point-2', 'idx-4'])('does not request a caption for a synthetic marker %s', async id => {
    await open({ ...point, id });
    expect(mockFetchExactMapPointSource).not.toHaveBeenCalled();
    expect(lastCaption()).toBeNull();
  });

  it('does not request a caption for a quest marker', async () => {
    await open({ ...point, questMeta: { id: '1', cityId: 'minsk', title: 'Квест' } });
    expect(mockFetchExactMapPointSource).not.toHaveBeenCalled();
    expect(lastCaption()).toBeNull();
  });

  it('does not request an article caption on native', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    await open(point);
    expect(mockFetchExactMapPointSource).not.toHaveBeenCalled();
    expect(lastCaption()).toBeNull();
  });
});
