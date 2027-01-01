import { render, act, fireEvent, waitFor } from '@testing-library/react-native';

import HistoryScreen from '@/app/(tabs)/history';

// Observe the public list boundary while retaining the shared mock's rendering.
const mockFlashList = jest.spyOn(require('@shopify/flash-list'), 'FlashList');
const latestListProps = () => mockFlashList.mock.calls.at(-1)![0] as Record<string, any>;

let mockResponsive: { width: number; height?: number };
const mockUseAuth = jest.fn();
const mockUseFavorites = jest.fn();
const mockFetchHistoryPage = jest.fn();
jest.mock('@/api/viewHistoryPage', () => ({ ...jest.requireActual('@/api/viewHistoryPage'), fetchViewHistoryPage: (...args: unknown[]) => mockFetchHistoryPage(...args) }));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('@/context/FavoritesContext', () => ({
  useFavorites: () => mockUseFavorites(),
}));

// Ширина реальная: от неё зависит не только сетка, но и владелец «Назад» —
// мобильную ветку HeaderContextBar выбирает isPhone/isLargePhone (#1726).
jest.mock('@/hooks/useResponsive', () => ({
  useResponsive: () => {
    const { width } = mockResponsive;
    return {
      isPhone: width >= 360 && width < 480,
      isLargePhone: width >= 480 && width < 768,
      ...mockResponsive,
    };
  },
}));

const tabTravelCardProps: any[] = [];

jest.mock('@/components/listTravel/TabTravelCard', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    __esModule: true,
    default: (props: any) => {
      tabTravelCardProps.push(props);
      return React.createElement(View, { testID: `tab-travel-card-${String(props?.item?.id ?? 'unknown')}` });
    },
  };
});

describe('HistoryScreen grid regression', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    tabTravelCardProps.length = 0;
    mockFetchHistoryPage.mockReset();
    mockResponsive = { width: 390 };

    mockUseAuth.mockReturnValue({ isAuthenticated: true, authReady: true, userId: '42' });
    mockUseFavorites.mockReturnValue({
      viewHistory: [
        {
          id: 1,
          type: 'travel',
          title: 'T1',
          url: '/travels/1',
          imageUrl: null,
          city: null,
          countryName: 'Belarus',
          viewedAt: 'now',
        },
      ],
      clearHistory: jest.fn(),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  const renderLoaded = async () => {
    const utils = await render(<HistoryScreen />);

    await act(async () => {
      jest.advanceTimersByTime(350);
    });

    return utils;
  };

  it('shows only existing browser-local entries to a guest and does not request server history', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, authReady: true, userId: null });
    const ensureServerData = jest.fn();
    mockUseFavorites.mockReturnValue({
      ...mockUseFavorites.getMockImplementation()!(),
      ensureServerData,
    });
    const utils = await renderLoaded();
    expect(utils.getByText('Недавно открыто на этом устройстве')).toBeTruthy();
    expect(utils.getByTestId('tab-travel-card-1')).toBeTruthy();
    expect(ensureServerData).not.toHaveBeenCalled();
  });

  it('uses 1 column on narrow widths', async () => {
    mockResponsive = { width: 500 };

    await renderLoaded();
    const list = latestListProps();

    expect(list.numColumns).toBe(1);
  });

  it('uses 2 columns on medium widths', async () => {
    mockResponsive = { width: 700 };

    await renderLoaded();
    const list = latestListProps();

    expect(list.numColumns).toBe(2);
  });

  it('uses up to 3 columns on wide widths and renders TabTravelCard with layout="grid"', async () => {
    mockResponsive = { width: 1100 };

    await renderLoaded();
    const list = latestListProps();

    expect(list.numColumns).toBe(3);

    expect(tabTravelCardProps.length).toBeGreaterThan(0);
    expect(tabTravelCardProps[0]?.layout).toBe('grid');
  });

  it.each([[320, 640], [360, 640], [390, 720]])('keeps quick actions available in a collapsed summary at %i × %i', async (width, height) => {
    mockResponsive = { width, height };
    const { router } = require('expo-router');
    const ui = await renderLoaded();
    const toggle = (expanded: boolean) => ui.getByRole('button', { name: /Быстрый возврат/, expanded });

    expect(ui.queryByText('Последнее: T1')).toBeNull();
    expect(ui.getByTestId('tab-travel-card-1')).toBeTruthy();
    await fireEvent.press(ui.getByLabelText('Продолжить с последнего'));
    expect(router.push).toHaveBeenCalledWith('/travels/1');
    await fireEvent.press(ui.getByLabelText('Случайный маршрут'));
    expect(router.push).toHaveBeenCalledWith('/roulette');
    await fireEvent.press(toggle(false));
    expect(ui.getByText('Последнее: T1')).toBeTruthy();
    expect(ui.getByText('1 элемент в истории')).toBeTruthy();
    expect(ui.getByLabelText('Продолжить с последнего')).toBeTruthy();
    expect(ui.queryByLabelText('Название маршрута')).toBeNull();
    await fireEvent.press(toggle(true));
    expect(ui.queryByText('Последнее: T1')).toBeNull();
    await fireEvent.press(toggle(false));
    mockUseAuth.mockReturnValue({ isAuthenticated: true, authReady: true, userId: '43' });
    await ui.rerender(<HistoryScreen />);
    expect(toggle(false)).toBeTruthy();
  });

  it.each([[390, 844], [390, 721], [768, 640], [390, 0]])('retains the full history summary at %i × %i', async (width, height) => {
    mockResponsive = { width, height };
    const ui = await renderLoaded();
    expect(ui.getByText('Последнее: T1')).toBeTruthy();
    expect(ui.queryByRole('button', { name: /Быстрый возврат/ })).toBeNull();
  });

  it('renders the dynamic history subtitle for populated state', async () => {
    mockResponsive = { width: 900 };

    const utils = await renderLoaded();

    expect(utils.getByText('1 элемент в истории')).toBeTruthy();
    expect(utils.getByText('Последнее: T1')).toBeTruthy();
  });

  it('opens the latest viewed item from the summary CTA', async () => {
    const { router } = require('expo-router');
    mockResponsive = { width: 900 };

    const utils = await renderLoaded();

    await fireEvent.press(utils.getByLabelText('Продолжить с последнего'));

    expect(router.push).toHaveBeenCalledWith('/travels/1');
  });
  it('uses the server period and title filter across 30 synthetic views, then restores the default list', async () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      id: 100 + index, name: `Łódź ${index}`, slug: `trip-${index}`,
      viewed_at: `2026-0${1 + Math.floor(index / 10)}-${String(index % 10 + 1).padStart(2, '0')}T12:00:00Z`,
      updated_at: '2025-01-01T00:00:00Z',
    }));
    mockFetchHistoryPage.mockImplementation(async (_owner, filter) => {
      expect(filter).toEqual({ search: 'Łódź', dateFrom: '2026-02-01', dateTo: '2026-02-03' });
      const matches = rows.filter(row => row.name.includes(filter.search) && row.viewed_at.slice(0, 10) >= filter.dateFrom && row.viewed_at.slice(0, 10) <= filter.dateTo);
      return { rows: matches, count: matches.length, hasNext: false };
    });
    jest.useRealTimers();
    const ui = await render(<HistoryScreen />);
    await ui.findByTestId('tab-travel-card-1');
    expect(ui.queryByLabelText('Название маршрута')).toBeNull();
    await fireEvent.press(ui.getByTestId('history-filter-toggle'));
    await fireEvent.changeText(ui.getByLabelText('Название маршрута'), 'Łódź');
    await fireEvent.changeText(ui.getByLabelText('Дата с'), '2026-02-01');
    await fireEvent.changeText(ui.getByLabelText('Дата по'), '2026-02-03');
    expect(mockFetchHistoryPage).not.toHaveBeenCalled();
    await fireEvent.press(ui.getByRole('button', { name: 'Применить' }));
    await waitFor(() => expect(ui.getByText('Найдено: 3')).toBeTruthy());
    expect(ui.getByTestId('tab-travel-card-110')).toBeTruthy();
    expect(ui.getByTestId('tab-travel-card-112')).toBeTruthy();
    expect(ui.queryByTestId('tab-travel-card-113')).toBeNull();
    expect(ui.queryByTestId('tab-travel-card-1')).toBeNull();
    await fireEvent.press(ui.getByRole('button', { name: 'Фильтры истории (3)' }));
    expect(ui.queryByLabelText('Название маршрута')).toBeNull();
    expect(ui.getByTestId('tab-travel-card-110')).toBeTruthy();
    // A collapsed filter stays clearable; the open panel keeps its single reset.
    expect(ui.queryByRole('button', { name: 'Сбросить' })).toBeNull();
    expect(ui.getByRole('button', { name: 'Сбросить фильтры' })).toBeTruthy();
    await fireEvent.press(ui.getByRole('button', { name: 'Фильтры истории (3)' }));
    expect(ui.getByLabelText('Название маршрута').props.value).toBe('Łódź');
    expect(ui.getByRole('button', { name: 'Сбросить' })).toBeTruthy();
    expect(ui.queryByRole('button', { name: 'Сбросить фильтры' })).toBeNull();
    await fireEvent.press(ui.getByRole('button', { name: 'Фильтры истории (3)' }));
    await fireEvent.press(ui.getByTestId('history-filter-reset'));
    expect(ui.queryByTestId('history-filter-reset')).toBeNull();
    expect(ui.getByRole('button', { name: 'Фильтры истории' })).toBeTruthy();
    expect(ui.getByTestId('tab-travel-card-1')).toBeTruthy();
    expect(ui.queryByTestId('tab-travel-card-110')).toBeNull();
  });

  it('keeps desktop filters visible and does not add a mobile disclosure', async () => {
    mockResponsive = { width: 900 };
    const ui = await renderLoaded();
    expect(ui.getByLabelText('Название маршрута')).toBeTruthy();
    expect(ui.queryByTestId('history-filter-toggle')).toBeNull();
  });

  it('can return to the previous filtered page when the server returns 404 after rows shrink', async () => {
    const row = { id: 100, name: 'Łódź', slug: 'trip-100', viewed_at: '2026-02-01T12:00:00Z' };
    mockFetchHistoryPage.mockResolvedValueOnce({ rows: [row], count: 21, hasNext: true })
      .mockRejectedValueOnce(Object.assign(new Error('Invalid page'), { status: 404 }))
      .mockResolvedValueOnce({ rows: [row], count: 1, hasNext: false });
    jest.useRealTimers();
    const ui = await render(<HistoryScreen />);
    await ui.findByTestId('tab-travel-card-1');
    expect(ui.queryByLabelText('Название маршрута')).toBeNull();
    await fireEvent.press(ui.getByTestId('history-filter-toggle'));
    await fireEvent.changeText(ui.getByLabelText('Название маршрута'), 'Łódź');
    await fireEvent.press(ui.getByRole('button', { name: 'Применить' }));
    await waitFor(() => expect(ui.getByText('Найдено: 21')).toBeTruthy());
    await fireEvent.press(ui.getByRole('button', { name: 'Далее' }));
    await waitFor(() => expect(ui.getByText('Не удалось загрузить историю.')).toBeTruthy());
    expect(ui.queryByText('Найдено: 21')).toBeNull();
    await fireEvent.press(ui.getByRole('button', { name: 'Назад' }));
    await waitFor(() => expect(ui.getByText('Найдено: 1')).toBeTruthy());
    expect(mockFetchHistoryPage.mock.calls.map(call => call[2])).toEqual([1, 2, 1]);
    expect(mockFetchHistoryPage.mock.calls.every(call => call[1].search === 'Łódź')).toBe(true);
  });

});
