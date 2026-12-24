// PERM-3: геолокация больше не запрашивается при загрузке, а радиус фильтрует
// только относительно неё. Выбор другого радиуса — действие пользователя, и
// именно оно должно запросить локацию; иначе чип радиуса молча ничего не делал.
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Platform } from 'react-native';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';

jest.setTimeout(15000);

const mockHeaderParams: any[] = [];

jest.mock('@/hooks/useResponsive', () => ({
  ...jest.requireActual('@/hooks/useResponsive'),
  useBreakpoints: () => ({ width: 1200, isMobile: false }),
}));

jest.mock('@/components/UserPoints/PointsListGrid', () => ({
  // #3135: шапка — элемент в пропе `header`; мок сетки рисует только её.
  PointsListGrid: (props: any) => props.header ?? null,
}));

jest.mock('@/components/UserPoints/PointsListHeader', () => ({
  PointsListHeader: (props: any) => {
    mockHeaderParams.push(props);
    return null;
  },
}));

jest.mock('@/api/userPoints', () => ({
  userPointsApi: {
    getPoints: jest.fn(async () => []),
    getAllPins: jest.fn(async () => []),
    getPointsByIds: jest.fn(async () => []),
    createPoint: jest.fn(),
    updatePoint: jest.fn(),
    deletePoint: jest.fn(),
    purgePoints: jest.fn(),
    deleteSelectedPoint: jest.fn(),
    exportKml: jest.fn(),
  },
}));

jest.mock('@/api/miscOptimized', () => ({
  fetchAllFiltersOptimized: jest.fn(async () => ({ categoryTravelAddress: [] })),
}));

describe('PointsList radius filter → location on user action (PERM-3)', () => {
  const getCurrentPosition = jest.fn();
  const originalPlatformOS = Platform.OS;
  let originalNavigator: unknown;

  beforeEach(() => {
    jest.useRealTimers();
    resetAuthStoreForTests();
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: '7' });
    // Web-ветка запроса геолокации (`navigator.geolocation`).
    Platform.OS = 'web';
    mockHeaderParams.length = 0;
    getCurrentPosition.mockReset();
    originalNavigator = (global as any).navigator;
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      writable: true,
      value: { geolocation: { getCurrentPosition } },
    });
  });

  afterEach(() => {
    Platform.OS = originalPlatformOS;
    Object.defineProperty(global, 'navigator', {
      configurable: true,
      writable: true,
      value: originalNavigator,
    });
  });

  const renderList = async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { PointsList } = require('@/components/UserPoints/PointsList');
    return await render(
      <QueryClientProvider client={client}>
        <PointsList />
      </QueryClientProvider>,
    );
  };

  const latestHeader = () => mockHeaderParams[mockHeaderParams.length - 1];

  it('does not ask for location on mount, asks once a different radius is picked', async () => {
    getCurrentPosition.mockImplementation((resolve: any) =>
      resolve({ coords: { latitude: 53.9, longitude: 27.56 } }),
    );
    await renderList();
    await waitFor(() => expect(mockHeaderParams.length).toBeGreaterThan(0));
    expect(getCurrentPosition).not.toHaveBeenCalled();

    const { filters, onFilterChange } = latestHeader();
    await act(async () => {
      onFilterChange({ ...filters, radiusKm: 200 });
    });

    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledTimes(1));
  });

  it('does not ask for location when the radius is cleared to "all points"', async () => {
    await renderList();
    await waitFor(() => expect(mockHeaderParams.length).toBeGreaterThan(0));

    const { filters, onFilterChange } = latestHeader();
    await act(async () => {
      onFilterChange({ ...filters, radiusKm: null });
    });

    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
  it.each([1, 3])('keeps denied/timeout radius unapplied until an explicit permission retry succeeds (%s)', async (code) => {
    const { userPointsApi } = require('@/api/userPoints');
    userPointsApi.getAllPins.mockResolvedValueOnce([
      { id: 1, latitude: 53.91, longitude: 27.56, color: 'red', status: 'planning' },
      { id: 2, latitude: 50, longitude: 20, color: 'red', status: 'planning' },
    ]);
    getCurrentPosition.mockImplementationOnce((_resolve, reject) => reject({ code }));
    await renderList();
    await waitFor(() => expect(latestHeader().found).toBe(2));
    expect(latestHeader().filters.radiusKm).toBeNull();
    await act(async () => latestHeader().onFilterChange({ ...latestHeader().filters, radiusKm: 100 }));
    await waitFor(() => expect(latestHeader().radiusLocating).toBe(false));
    expect(latestHeader().radiusNeedsCenter).toBe(true);
    expect(latestHeader().activeFilterChips).not.toContainEqual(expect.objectContaining({ key: 'radius' }));
    expect(latestHeader().found).toBe(2);
    getCurrentPosition.mockImplementationOnce(resolve => resolve({ coords: { latitude: 53.9, longitude: 27.56 } }));
    await act(async () => latestHeader().onRetryRadiusLocation());
    await waitFor(() => expect(latestHeader().found).toBe(1));
    expect(latestHeader().radiusNeedsCenter).toBe(false);
    expect(latestHeader().activeFilterChips).toContainEqual(expect.objectContaining({ key: 'radius' }));
    await act(async () => latestHeader().onFilterChange({ ...latestHeader().filters, radiusKm: null }));
    expect(latestHeader().found).toBe(2);
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });

});
