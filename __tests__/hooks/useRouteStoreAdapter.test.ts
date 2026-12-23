/**
 * Tests for useRouteStoreAdapter hook
 */
import { renderHook, act } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { useRouteStoreAdapter } from '@/hooks/useRouteStoreAdapter';
import { useRouteStore } from '@/stores/routeStore';

// Mock CoordinateConverter
jest.mock('@/utils/coordinateConverter', () => ({
  CoordinateConverter: {
    formatCoordinates: (coords: { lat: number; lng: number }) =>
      `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`,
  },
}));

// Mock zustand store
jest.mock('@/stores/routeStore');
const mockShowRoutePointRejectedToast = jest.fn();
jest.mock('@/utils/mapToasts', () => ({
  ...jest.requireActual('@/utils/mapToasts'),
  showRoutePointRejectedToast: (...args: unknown[]) => mockShowRoutePointRejectedToast(...args),
}));

describe('useRouteStoreAdapter', () => {
  let mockStore: any;

  beforeEach(() => {
    // Reset mock store before each test
    mockStore = {
      mode: 'radius',
      transportMode: 'car',
      points: [],
      route: null,
      isBuilding: false,
      error: null,
      setMode: jest.fn(),
      setTransportMode: jest.fn(),
      addPoint: jest.fn(),
      setEndpoint: jest.fn(() => ({ ok: true })),
      removePoint: jest.fn(),
      clearRoute: jest.fn(),
      setRoute: jest.fn(),
      getStartPoint: jest.fn(() => null),
      getEndPoint: jest.fn(() => null),
      swapStartEnd: jest.fn(),
    };

    // P4.2: useRouteStore теперь вызывается с селекторами:
    // useRouteStore((s) => s.points), useRouteStore((s) => s.mode), etc.
    // Мок должен поддерживать вызовы с селектор-функцией.
    ;(useRouteStore as unknown as jest.Mock).mockImplementation((selector?: (state: any) => any) => {
      if (typeof selector === 'function') {
        return selector(mockStore);
      }
      return mockStore;
    });
    ;(useRouteStore as any).getState = jest.fn(() => mockStore);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('keeps verified provider/mode only when updating elevation metadata on identical geometry', async () => {
    const coordinates = [{ lat:50, lng:19 }, { lat:50.1, lng:19.1 }];
    mockStore.route = { coordinates, distance:1200, duration:300, isOptimal:true, verifiedOrsMode:'bike' };
    const { result } = await renderHook(() => useRouteStoreAdapter());
    await act(() => result.current.setRouteElevationStats(30, 20));
    expect(mockStore.setRoute).toHaveBeenLastCalledWith({
      coordinates, distance:1200, duration:300, isOptimal:true, verifiedOrsMode:'bike', elevationGain:30, elevationLoss:20,
    });
    await act(() => result.current.setRouteDistance(1300));
    expect(mockStore.setRoute.mock.calls.at(-1)[0].verifiedOrsMode).toBeUndefined();
  });

  describe('State mapping', () => {
    it('should map basic store state correctly', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.mode).toBe('radius');
      expect(result.current.transportMode).toBe('car');
      expect(result.current.isBuilding).toBe(false);
      expect(result.current.error).toBe(null);
    });

    it('should convert RoutePoint[] to [lng, lat][] format', async () => {
      mockStore.points = [
        { id: '1', coordinates: { lat: 53.9, lng: 27.56 }, address: 'Point 1', type: 'start' },
        { id: '2', coordinates: { lat: 54.0, lng: 28.0 }, address: 'Point 2', type: 'end' },
      ];

      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.routePoints).toEqual([
        [27.56, 53.9],
        [28.0, 54.0],
      ]);
    });

    it('should return empty array when no points', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.routePoints).toEqual([]);
    });
  });

  describe('Addresses', () => {
    it('should return start address', async () => {
      mockStore.getStartPoint.mockReturnValue({
        id: '1',
        coordinates: { lat: 53.9, lng: 27.56 },
        address: 'Start Address',
        type: 'start',
      });

      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.startAddress).toBe('Start Address');
    });

    it('should return empty string when no start point', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.startAddress).toBe('');
    });

    it('should return end address', async () => {
      mockStore.getEndPoint.mockReturnValue({
        id: '2',
        coordinates: { lat: 54.0, lng: 28.0 },
        address: 'End Address',
        type: 'end',
      });

      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.endAddress).toBe('End Address');
    });
  });

  describe('setRoutePoints', () => {
    it('should add points correctly when given valid [lng, lat][] array', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      const points: [number, number][] = [
        [27.56, 53.9],
        [28.0, 54.0],
      ];

      await act(() => {
        result.current.setRoutePoints(points);
      });

      expect(mockStore.clearRoute).toHaveBeenCalledTimes(1);
      expect(mockStore.addPoint).toHaveBeenCalledTimes(2);

      expect(mockStore.addPoint).toHaveBeenNthCalledWith(
        1,
        { lat: 53.9, lng: 27.56 },
        '53.9000, 27.5600'
      );

      expect(mockStore.addPoint).toHaveBeenNthCalledWith(
        2,
        { lat: 54.0, lng: 28.0 },
        '54.0000, 28.0000'
      );
    });

    it('should not add points if array is empty', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      await act(() => {
        result.current.setRoutePoints([]);
      });

      expect(mockStore.clearRoute).toHaveBeenCalledTimes(1);
      expect(mockStore.addPoint).not.toHaveBeenCalled();
    });

    it('should not add points if not an array', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      await act(() => {
        result.current.setRoutePoints(null as any);
      });

      expect(mockStore.clearRoute).not.toHaveBeenCalled();
      expect(mockStore.addPoint).not.toHaveBeenCalled();
    });

    it('should skip invalid point formats', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      const points: any[] = [
        [27.56, 53.9], // valid
        [28.0], // invalid - only one coordinate
        'invalid', // invalid - not an array
        [29.0, 55.0], // valid
      ];

      await act(() => {
        result.current.setRoutePoints(points);
      });

      expect(mockStore.clearRoute).toHaveBeenCalledTimes(1);
      expect(mockStore.addPoint).toHaveBeenCalledTimes(2); // Only valid points
    });

    it('should skip NaN coordinates', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      const points: [number, number][] = [
        [27.56, 53.9], // valid
        [NaN, 54.0], // invalid - NaN lng
        [28.0, NaN], // invalid - NaN lat
        [29.0, 55.0], // valid
      ];

      await act(() => {
        result.current.setRoutePoints(points);
      });

      expect(mockStore.addPoint).toHaveBeenCalledTimes(2); // Only valid points
    });
  });

  // Сама логика старта/финиша — в routeStore.setEndpoint (#3583, тесты стора).
  describe('handleAddressSelect', () => {
    it.each([
      ['web', true, 'start'],
      ['web', false, 'end'],
      ['ios', true, 'start'],
      ['android', false, 'end'],
    ] as const)('delegates on %s with isStart=%s to setEndpoint(%s)', async (os, isStart, kind) => {
      const originalPlatform = Platform.OS;
      Platform.OS = os;
      try {
        const { result } = await renderHook(() => useRouteStoreAdapter());

        await act(() => {
          expect(result.current.handleAddressSelect('Address', { lat: 53.9, lng: 27.56 }, isStart)).toBe(true);
        });

        const rejectOptions = os === 'web' ? [{ preserveRouteOnReject: true }] : [];
        expect(mockStore.setEndpoint).toHaveBeenCalledWith(kind, { lat: 53.9, lng: 27.56 }, 'Address', ...rejectOptions);
        expect(mockShowRoutePointRejectedToast).not.toHaveBeenCalled();
      } finally {
        Platform.OS = originalPlatform;
      }
    });

    // #3598: отказ валидатора виден сразу, а не только в «Итоге маршрута».
    it('shows the validator reason when the store rejects the point', async () => {
      mockShowRoutePointRejectedToast.mockClear();
      mockStore.setEndpoint.mockReturnValue({ ok: false, error: 'too close' });
      const { result } = await renderHook(() => useRouteStoreAdapter());

      await act(() => {
        expect(result.current.handleAddressSelect('Address', { lat: 53.9, lng: 27.56 }, false)).toBe(false);
      });

      expect(mockShowRoutePointRejectedToast).toHaveBeenCalledWith('too close');
    });
  });

  describe('setFullRouteCoords', () => {
    it('does not manufacture a healthy road from scalar coordinates before atomic publication', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());
      await act(() => result.current.setFullRouteCoords([[27.56, 53.9], [27.57, 53.91], [27.58, 53.92]]));
      expect(mockStore.setRoute).not.toHaveBeenCalled();
    });

    it('should not update if route coordinates are the same', async () => {
      mockStore.route = {
        coordinates: [
          { lat: 53.9, lng: 27.56 },
          { lat: 54.0, lng: 28.0 },
        ],
        distance: 0,
        duration: 0,
        isOptimal: true,
      };

      const { result } = await renderHook(() => useRouteStoreAdapter());

      const coords: [number, number][] = [
        [27.56, 53.9],
        [28.0, 54.0],
      ];

      await act(() => {
        result.current.setFullRouteCoords(coords);
      });

      expect(mockStore.setRoute).not.toHaveBeenCalled();
    });
  });

  describe('setRouteDistance', () => {
    it('updates published route distance without relabeling degraded geometry healthy', async () => {
      mockStore.points = [
        { id: '1', coordinates: { lat: 53.9, lng: 27.56 }, address: 'Start', type: 'start' },
        { id: '2', coordinates: { lat: 54.0, lng: 28.0 }, address: 'End', type: 'end' },
      ];

      mockStore.route = {
        coordinates: mockStore.points.map((point: any) => point.coordinates),
        distance: 0, duration: 0, isOptimal: false,
      };

      const { result } = await renderHook(() => useRouteStoreAdapter());

      await act(() => {
        result.current.setRouteDistance(12500); // 12.5 km
      });

      expect(mockStore.setRoute).toHaveBeenCalledWith({
        coordinates: [
          { lat: 53.9, lng: 27.56 },
          { lat: 54.0, lng: 28.0 },
        ],
        distance: 12500,
        duration: 0,
        isOptimal: false,
      });
    });

    it('should not update if distance is the same', async () => {
      mockStore.route = {
        coordinates: [{ lat: 53.9, lng: 27.56 }],
        distance: 12500,
        duration: 0,
        isOptimal: true,
      };

      const { result } = await renderHook(() => useRouteStoreAdapter());

      await act(() => {
        result.current.setRouteDistance(12500);
      });

      expect(mockStore.setRoute).not.toHaveBeenCalled();
    });
  });

  describe('handleClearRoute', () => {
    it('should call store.clearRoute', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      await act(() => {
        result.current.handleClearRoute();
      });

      expect(mockStore.clearRoute).toHaveBeenCalledTimes(1);
    });
  });

  describe('Direct store actions', () => {
    it('should expose store actions directly', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.setMode).toBe(mockStore.setMode);
      expect(result.current.setTransportMode).toBe(mockStore.setTransportMode);
      expect(result.current.addPoint).toBe(mockStore.addPoint);
      expect(result.current.removePoint).toBe(mockStore.removePoint);
      expect(result.current.clearRoute).toBe(mockStore.clearRoute);
      expect(result.current.swapStartEnd).toBe(mockStore.swapStartEnd);
    });

    it('should expose store state directly', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.points).toBe(mockStore.points);
      expect(result.current.route).toBe(mockStore.route);
    });
  });

  describe('Route data conversion', () => {
    it('should convert route coordinates to [lng, lat][] format', async () => {
      mockStore.route = {
        coordinates: [
          { lat: 53.9, lng: 27.56 },
          { lat: 53.91, lng: 27.57 },
          { lat: 53.92, lng: 27.58 },
        ],
        distance: 5000,
        duration: 300,
        isOptimal: true,
      };

      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.fullRouteCoords).toEqual([
        [27.56, 53.9],
        [27.57, 53.91],
        [27.58, 53.92],
      ]);
    });

    it('should return empty array when no route', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.fullRouteCoords).toEqual([]);
    });

    it('should return route distance', async () => {
      mockStore.route = {
        coordinates: [],
        distance: 12500,
        duration: 600,
        isOptimal: true,
      };

      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.routeDistance).toBe(12500);
    });

    it('should return null when no route distance', async () => {
      const { result } = await renderHook(() => useRouteStoreAdapter());

      expect(result.current.routeDistance).toBe(null);
    });
  });
});

