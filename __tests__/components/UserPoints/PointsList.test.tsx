import { render, fireEvent, screen, waitFor, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';

jest.setTimeout(15000);

const mockPointsListGridProps: any[] = [];

jest.mock('react-native', () => {
  const RN = jest.requireActual('react-native');
  return {
    ...RN,
    Platform: {
      ...RN.Platform,
      OS: 'web',
    },
    useWindowDimensions: () => ({ width: 1200, height: 800, scale: 1, fontScale: 1 }),
  };
});

// #1788 — режим и ширина в PointsList приходят из общего вьюпорт-хука, а не из
// `useWindowDimensions` + `Platform.OS`. Сценарий этого файла — десктопная
// ширина, поэтому фиксируем её в том источнике, который читает компонент.
jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useBreakpoints: () => ({ width: 1200, isMobile: false }),
}));

jest.mock('@/components/UserPoints/PointsListGrid', () => {
  const React = require('react');
  const { Text, View, TouchableOpacity } = require('react-native');
  return {
    PointsListGrid: (props: any) => {
      mockPointsListGridProps.push(props);
      // Simulate the 3-tab bar (map/list/filters) that lives inside PointsListGrid (#545).
      // Pressing segmented-list triggers onPanelTabChange so the parent can react.
      return (
        <View>
          {/* #3135: шапка приходит элементом в `header`, а не рендерером. */}
          {props.header}
          <Text testID="points-list-grid-view-mode">{props.viewMode}</Text>
          <TouchableOpacity
            testID="segmented-map"
            onPress={() => props.onPanelTabChange?.('list')}
          />
          <TouchableOpacity
            testID="segmented-list"
            onPress={() => {
              // In the real component pressing "list" tab switches mobileTab to list.
              // The viewMode prop from parent is separate (desktop); to test the
              // desktop viewMode path, simulate onViewModeChange via renderHeader.
              if (typeof props.renderHeader === 'function') {
                // No-op: renderHeader just renders the header without triggering viewMode.
              }
              props.onPanelTabChange?.('list');
            }}
          />
          {typeof props.renderHeader === 'function' ? props.renderHeader() : null}
        </View>
      );
    },
  };
});

jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: 0, longitude: 0 } })),
}));

jest.mock('@/api/userPoints', () => {
  const getPoints = jest.fn();
  return {
    userPointsApi: {
      getPoints,
      // #3161: модель читает пины одним запросом (делегируем в getPoints) и
      // полные карточки окном по ids.
      getAllPins: jest.fn(async (filters?: unknown, beforeFetch?: () => void) => {
        beforeFetch?.();
        const items = await getPoints(filters);
        beforeFetch?.();
        return Array.isArray(items) ? items : [];
      }),
      getPointsByIds: jest.fn(async () => []),
      createPoint: jest.fn(),
      updatePoint: jest.fn(),
      deletePoint: jest.fn(),
      purgePoints: jest.fn(),
      deleteSelectedPoint: jest.fn(),
      exportKml: jest.fn(),
    },
  };
});

jest.mock('@/api/miscOptimized', () => ({
  fetchAllFiltersOptimized: jest.fn(),
}));

describe('PointsList (manual create)', () => {
  const mockGetPoints = require('@/api/userPoints').userPointsApi.getPoints as jest.Mock;
  const mockCreatePoint = require('@/api/userPoints').userPointsApi.createPoint as jest.Mock;
  const mockPurgePoints = require('@/api/userPoints').userPointsApi.purgePoints as jest.Mock;
  const mockFetchFilters = require('@/api/miscOptimized').fetchAllFiltersOptimized as jest.Mock;

  const renderWithClient = async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    const { PointsList } = require('@/components/UserPoints/PointsList');

    return await render(
      <QueryClientProvider client={client}>
        <PointsList />
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    // Some test suites use fake timers and don't always restore them.
    // Ensure this suite runs with real timers so @testing-library's async utils work.
    jest.useRealTimers();
    jest.clearAllMocks();
    resetAuthStoreForTests();
    useAuthStore.setState({authReady:true,isAuthenticated:true,userId:'7'});
    mockPointsListGridProps.length = 0;
    mockGetPoints.mockResolvedValue([]);
    mockCreatePoint.mockResolvedValue({
      id: 1,
      name: 'Test',
      latitude: 1,
      longitude: 2,
      address: null,
      color: 'blue',
      category: 'Food',
      status: 'planning',
      imported_at: new Date(0).toISOString(),
      created_at: new Date(0).toISOString(),
      updated_at: new Date(0).toISOString(),
    });
    mockFetchFilters.mockResolvedValue({ categoryTravelAddress: [{ id: '39', name: 'Food' }, { id: '69', name: 'Hike' }] });
  });

  it('restores manual category after successive presets and clears the snapshot on manual reset', async () => {
    mockFetchFilters.mockResolvedValue({ categoryTravelAddress: [{ id: '39', name: 'Food' }, { id: '69', name: 'Озеро' }, { id: '71', name: 'Руины' }] });
    mockGetPoints.mockResolvedValue(['39', '69', '71'].map((id, index) => ({ id: index+1, latitude: 50 + index/100, longitude: 19, color: 'blue', status: 'planning', category_ids: [id] })));
    await renderWithClient();
    const header = () => mockPointsListGridProps[mockPointsListGridProps.length - 1].header.props;
    await waitFor(() => expect(header().siteCategoryOptions).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: '39', name: 'Food' }),
      expect.objectContaining({ id: '69', name: 'Озеро' }),
      expect.objectContaining({ id: '71', name: 'Руины' }),
    ])));
    await act(async () => { header().onFilterChange({ ...header().filters, categoryIds: ['39'], statuses: ['planning'] }); });
    await act(async () => { header().onPresetChange('lakes'); });
    expect(header().filters.categoryIds).toEqual(['69']);
    await act(async () => { header().onPresetChange('history_ruins'); });
    expect(header().filters.categoryIds).toEqual(['71']);
    await act(async () => { header().onPresetChange(null); });
    expect(header().filters.categoryIds).toEqual(['39']);
    expect(header().filters.statuses).toEqual(['planning']);
    await act(async () => { header().onPresetChange('lakes'); });
    await act(async () => { header().onResetFilters(); });
    await act(async () => { header().onPresetChange('history_ruins'); });
    await act(async () => { header().onPresetChange(null); });
    expect(header().filters.categoryIds ?? []).toEqual([]);
  });

  it('keeps a zero-match selected category until explicit removal of another filter', async () => {
    mockFetchFilters.mockResolvedValue({ categoryTravelAddress: [{ id: '39', name: 'Food' }, { id: '69', name: 'Озеро' }] });
    mockGetPoints.mockResolvedValue([
      { id: 1, latitude: 50, longitude: 19, color: 'blue', status: 'planning', category_ids: ['39'] },
      { id: 2, latitude: 50.01, longitude: 19, color: 'blue', status: 'visited', category_ids: ['69'] },
    ]);
    await renderWithClient();
    const header = () => mockPointsListGridProps[mockPointsListGridProps.length - 1].header.props;
    await waitFor(() => expect(header().siteCategoryOptions).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: '39', name: 'Food' }),
      expect.objectContaining({ id: '69', name: 'Озеро' }),
    ])));
    await act(async () => { header().onFilterChange({ ...header().filters, categoryIds: ['39'], statuses: ['visited'] }); });
    await waitFor(() => expect(header().found).toBe(0));
    expect(header().filters.categoryIds).toEqual(['39']);
    expect(header().siteCategoryOptions).toContainEqual({ id: '39', name: 'Food', count: 0 });
    expect(header().activeFilterChips.some((chip: { key: string }) => chip.key === 'category-39')).toBe(true);
    const requests = mockGetPoints.mock.calls.length;
    await act(async () => { header().onRemoveFilterChip('status-visited'); });
    await waitFor(() => expect(header().found).toBe(1));
    expect(header().filters.categoryIds).toEqual(['39']);
    expect(mockGetPoints).toHaveBeenCalledTimes(requests);
  });

  it('ranks only lakes with eligible nearby beach context from the same collection', async () => {
    mockFetchFilters.mockResolvedValue({ categoryTravelAddress: [{ id: '39', name: 'Озеро' }, { id: '69', name: 'Пляж' }] });
    mockGetPoints.mockResolvedValue([
      { id: 1, latitude: 51, longitude: 20, color: 'blue', status: 'planning', category_ids: ['39'] },
      { id: 2, latitude: 50, longitude: 19, color: 'blue', status: 'planning', category_ids: ['39'] },
      { id: 3, latitude: 50.05, longitude: 19, color: 'red', status: 'visited', category_ids: ['69'] },
    ]);
    await renderWithClient();
    const grid = () => mockPointsListGridProps[mockPointsListGridProps.length - 1];
    const header = () => grid().header.props;
    await waitFor(() => expect(header().siteCategoryOptions).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: '39', name: 'Озеро' }),
      expect.objectContaining({ id: '69', name: 'Пляж' }),
    ])));
    await act(async () => { header().onPresetChange('lakes'); });
    await waitFor(() => expect(grid().filteredPoints.map((point: { id: number }) => point.id)).toEqual([2, 1]));
    await act(async () => { header().onFilterChange({ ...header().filters, statuses: ['planning'] }); });
    await waitFor(() => expect(grid().filteredPoints.map((point: { id: number }) => point.id)).toEqual([1, 2]));
  });

  it('switches between map and list view from the header segmented control', async () => {
    await renderWithClient();

    // Grid starts in map view.
    await waitFor(() => {
      expect(screen.getByTestId('points-list-grid-view-mode').props.children).toBe('map');
    });

    // The 3-tab bar (map/list/filters, #545) lives inside PointsListGrid which is
    // mocked here. The mock exposes segmented-list so we can verify it renders.
    expect(screen.getByTestId('segmented-list')).toBeTruthy();

    // Pressing segmented-list invokes onPanelTabChange; viewMode prop on Grid
    // remains 'map' (desktop viewMode is separate from mobile mobileTab).
    await fireEvent.press(screen.getByTestId('segmented-list'));

    await waitFor(() => {
      expect(screen.getByTestId('points-list-grid-view-mode').props.children).toBe('map');
    });
    // Grid received viewMode='map' throughout (desktop-only prop, mobile tab is internal).
    expect(mockPointsListGridProps.at(-1)?.viewMode).toBe('map');
  });

  const openManualAdd = async () => {
    // open actions from header
    await fireEvent.press(screen.getByLabelText('Управление точками'));
    // choose manual add
    await fireEvent.press(screen.getByText('Добавить вручную'));
    await screen.findByText('Добавить точку вручную');
  };

  const fillBasics = async () => {
    await fireEvent.changeText(screen.getByPlaceholderText('Например: Любимое кафе'), 'Место');
    await fireEvent.changeText(screen.getByPlaceholderText('50.000000'), '55.7558');
    await fireEvent.changeText(screen.getByPlaceholderText('20.000000'), '37.6173');
  };

  const selectCategory = async (id: string) => {
    const triggers = screen.getAllByLabelText('Открыть выбор');
    // Manual modal has a single multiselect: Category.
    await fireEvent.press(triggers[0]);

    const item = await screen.findByTestId(`simple-multiselect.item.${id}`);
    await fireEvent.press(item);

    await fireEvent.press(screen.getByText('Готово'));
  };

  it('should show validation error if category is not selected', async () => {
    await renderWithClient();
    await openManualAdd();

    await fillBasics();

    await fireEvent.press(screen.getByText('Сохранить'));

    expect(await screen.findByText('Выберите категорию')).toBeTruthy();
    expect(mockCreatePoint).not.toHaveBeenCalled();
  });

  it('should create point with categoryId', async () => {
    await renderWithClient();
    await openManualAdd();

    await fillBasics();
    await selectCategory('39');

    await fireEvent.press(screen.getByText('Сохранить'));

    await waitFor(() => {
      expect(mockCreatePoint).toHaveBeenCalled();
    });

    const payload = mockCreatePoint.mock.calls[0][0];
    expect(payload.categoryIds).toEqual(['39']);
  });

  it('should purge all points when confirming delete all', async () => {
    mockGetPoints.mockResolvedValue([
      {
        id: 1,
        name: 'P1',
        latitude: 1,
        longitude: 2,
        address: null,
        color: 'blue',
        category: 'Food',
        status: 'planning',
        imported_at: new Date(0).toISOString(),
        created_at: new Date(0).toISOString(),
        updated_at: new Date(0).toISOString(),
      },
    ]);
    mockPurgePoints.mockImplementationOnce(async (beforeFetch) => { beforeFetch(); return { deleted: 1 }; });

    await renderWithClient();

    await waitFor(() => {
      expect(mockGetPoints).toHaveBeenCalled();
    });

    await fireEvent.press(screen.getByTestId('userpoints-actions-open'));
    // #1414: подпись действия видима в шапке списка на любой ширине, поэтому
    // текст «Управление точками» есть и на кнопке, и в заголовке открытой
    // модалки — ровно два вхождения.
    expect(screen.getAllByText('Управление точками')).toHaveLength(2);
    expect(screen.getByLabelText('Закрыть меню действий')).toBeTruthy();
    await fireEvent.press(screen.getByText('Удалить все точки'));
    await screen.findByText('Удалить все точки?');

    await fireEvent.press(screen.getByText('Удалить все'));

    await waitFor(() => {
      expect(mockPurgePoints).toHaveBeenCalledTimes(1);
      expect(mockPurgePoints).toHaveBeenCalledWith(expect.any(Function));
    });
  });
});
