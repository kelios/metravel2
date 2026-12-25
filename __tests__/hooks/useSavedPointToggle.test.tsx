import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { useSavedPointToggle, findSavedPointByCoord } from '@/hooks/map/useSavedPointToggle';
import { userPointsApi } from '@/api/userPoints';
import { ApiError } from '@/api/clientErrors';
import { buildDetailedApiError } from '@/api/clientResponse';
import { queryKeys } from '@/api/queryKeys';
import type { ImportedPoint } from '@/types/userPoints';
import { fetchWithTimeout } from '@/utils/fetchWithTimeout';
import { readSecureItem } from '@/utils/secureStorage';
import { beginAuthPublication, resetAuthTransitionForTests } from '@/utils/authTransition';

jest.mock('@/utils/fetchWithTimeout', () => ({
  ...jest.requireActual('@/utils/fetchWithTimeout'),
  fetchWithTimeout: jest.fn(),
}));

jest.mock('@/utils/secureStorage', () => ({
  ...jest.requireActual('@/utils/secureStorage'),
  readSecureItem: jest.fn(),
}));

jest.mock('@/api/userPoints', () => ({
  userPointsApi: {
    getAllPins: jest.fn(),
    createPoint: jest.fn(),
    deletePoint: jest.fn(),
  },
}));

let mockIsAuthenticated = true;

// #1831: ключ коллекции несёт владельца, поэтому мок стора отдаёт и `userId` —
// иначе набор писал бы в кэш не тот ключ, по которому ходит хук.
const OWNER = '7';
let mockUserId = OWNER;

// Хук читает `isAuthenticated` и владельца из zustand-стора через селектор.
jest.mock('@/stores/authStore', () => {
  const getState = () => ({ isAuthenticated: mockIsAuthenticated, userId: mockUserId });
  return {
    getAuthSessionGeneration: () => 1,
    useAuthStore: Object.assign((selector: (state: ReturnType<typeof getState>) => unknown) =>
      selector(getState()), { getState }),
  };
});

const mockedApi = userPointsApi as jest.Mocked<typeof userPointsApi>;

const COORD = { lat: 50.05924, lng: 19.93941 };

function makePoint(overrides: Partial<ImportedPoint> = {}): ImportedPoint {
  return {
    id: 42,
    latitude: COORD.lat,
    longitude: COORD.lng,
    ...(overrides as ImportedPoint),
  } as ImportedPoint;
}

/** Deferred promise, чтобы «поймать» состояние ДО ответа сервера. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('findSavedPointByCoord', () => {
  it('matches within epsilon and rejects far / invalid coords', () => {
    const points = [makePoint()];
    expect(findSavedPointByCoord(points, COORD.lat, COORD.lng)?.id).toBe(42);
    expect(findSavedPointByCoord(points, COORD.lat + 0.001, COORD.lng)).toBeNull();
    expect(findSavedPointByCoord(points, NaN, COORD.lng)).toBeNull();
  });
  it('distinguishes malformed records from actual zero coordinate, including normalized legacy pins', () => {
    const points = [null, { id: 1, latitude: null, longitude: 0 },
      { id: 2, latitude: 0, longitude: '' },
      { id: '3', latitude: '0.000001', longitude: '0', name: 'Valid' }];
    expect(findSavedPointByCoord(points, 0, 0)).toEqual({ id: 3, latitude: 0.000001, longitude: 0, name: 'Valid' });
    expect(findSavedPointByCoord(points.slice(0, 3), 0, 0)).toBeNull();
  });

});

describe('useSavedPointToggle — optimistic toggle', () => {
  let queryClient: QueryClient;
  let wrapper: React.FC<{ children: React.ReactNode }>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAuthenticated = true;
    mockUserId = OWNER;
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    wrapper = ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  });

  afterEach(() => queryClient.clear());

  it('derives isSaved from the shared userPointsAll cache', async () => {
    mockedApi.getAllPins.mockResolvedValue([makePoint()]);
    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isSaved).toBe(true));
    expect(result.current.savedPointId).toBe(42);
  });

  it('does not refetch or POST when createPoint sees an already-saved coordinate', async () => {
    mockedApi.getAllPins.mockResolvedValue([makePoint()]);
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');
    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isSaved).toBe(true));

    await act(async () => {
      await result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng });
    });

    expect(mockedApi.createPoint).not.toHaveBeenCalled();
    expect(invalidateSpy).not.toHaveBeenCalled();
    expect(mockedApi.getAllPins).toHaveBeenCalledTimes(1);
  });

  it('keeps isReady false during the initial full collection read', async () => {
    const fullRead = deferred<ImportedPoint[]>();
    mockedApi.getAllPins.mockReturnValue(fullRead.promise as any);

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });

    expect(result.current.isReady).toBe(false);
    await act(async () => {
      fullRead.resolve([]);
      await fullRead.promise;
    });
    await waitFor(() => expect(result.current.isReady).toBe(true));
  });

  it('keeps guest actions ready without starting a saved-points request', async () => {
    mockIsAuthenticated = false;

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });

    expect(result.current.isReady).toBe(true);
    expect(mockedApi.getAllPins).not.toHaveBeenCalled();
  });

  it('createPoint flips isSaved to true immediately, before the server responds', async () => {
    // Сначала ничего не сохранено; сервер отдаёт созданную точку с реальным id,
    // и она ложится в кэш без рефетча коллекции (#1706).
    mockedApi.getAllPins.mockResolvedValueOnce([]).mockResolvedValue([makePoint({ id: 777 })]);
    const created = deferred<ImportedPoint>();
    mockedApi.createPoint.mockReturnValue(created.promise as any);

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.isSaved).toBe(false);

    let pending: Promise<unknown>;
    await act(() => {
      pending = result.current.createPoint({
        latitude: COORD.lat,
        longitude: COORD.lng,
      });
    });

    // Оптимистично — ещё ДО ответа сервера иконка уже «сохранено».
    await waitFor(() => expect(result.current.isSaved).toBe(true));
    expect(mockedApi.createPoint).toHaveBeenCalledTimes(1);

    await act(async () => {
      created.resolve(makePoint({ id: 777 }));
      await pending;
    });

    // После ответа сервера остаётся сохранено с реальным id.
    await waitFor(() => expect(result.current.savedPointId).toBe(777));
    expect(result.current.isSaved).toBe(true);
  });

  /**
   * #1706: коллекция читается постранично (серверный потолок 200), поэтому полный
   * рефетч после каждого toggle стоил бы ceil(count/200) запросов. Лимитер считает
   * `/user-points/` одним ключом (`utils/rateLimiter.ts:58`, 60 запросов в минуту),
   * и серия сохранений на карте упиралась бы в ложное 429.
   */
  it('не перечитывает коллекцию после успешных createPoint и removeSaved', async () => {
    mockedApi.getAllPins.mockResolvedValue([]);
    mockedApi.createPoint.mockResolvedValue(makePoint({ id: 777 }) as any);
    mockedApi.deletePoint.mockResolvedValue(undefined as any);

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(mockedApi.getAllPins).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng });
    });
    await waitFor(() => expect(result.current.savedPointId).toBe(777));

    await act(async () => {
      await result.current.removeSaved();
    });
    await waitFor(() => expect(result.current.isSaved).toBe(false));

    // Ни одно из двух успешных действий не потянуло коллекцию заново.
    expect(mockedApi.getAllPins).toHaveBeenCalledTimes(1);
  });

  /**
   * #1706 P1: тап «Сохранить» в первые секунды, пока коллекция (14 страниц) ещё
   * читается. `cancelQueries` откатывает данные к предыдущему состоянию, а на
   * первом чтении это `undefined` — оптимистичная запись оставила бы в общем
   * кэше ОДНУ точку, помеченную свежей на весь staleTime, и все остальные
   * сохранённые точки молча стали бы «не сохранено».
   */
  it('не схлопывает коллекцию, если сохранить во время её первой загрузки', async () => {
    const firstRead = deferred<ImportedPoint[]>();
    mockedApi.getAllPins.mockReturnValueOnce(firstRead.promise as any);
    const wholeCollection = Array.from({ length: 300 }, (_, i) =>
      makePoint({ id: 1000 + i, latitude: 10 + i / 1000, longitude: 20 + i / 1000 }),
    );
    mockedApi.createPoint.mockResolvedValue(makePoint({ id: 777 }) as any);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const localWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), {
      wrapper: localWrapper,
    });

    // Коллекция ещё летит — сохраняем прямо сейчас, не дожидаясь её.
    let pending: Promise<unknown>;
    await act(() => {
      pending = result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng });
    });
    firstRead.resolve(wholeCollection);
    await act(async () => {
      await pending;
    });

    // Кэш обязан содержать всю коллекцию, а не только что созданную точку.
    await waitFor(() => {
      const cached = client.getQueryData(queryKeys.userPointsAll(OWNER)) as ImportedPoint[] | undefined;
      expect(Array.isArray(cached) && cached.length).toBeGreaterThan(1);
    });
    // Вся коллекция на месте, и созданная точка дописана — без лишнего запроса.
    const cached = client.getQueryData(queryKeys.userPointsAll(OWNER)) as ImportedPoint[];
    expect(cached).toHaveLength(wholeCollection.length + 1);
    expect(mockedApi.getAllPins).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.isSaved).toBe(true));
  });

  it('не делает POST, если полную коллекцию не удалось проверить', async () => {
    mockedApi.getAllPins.mockRejectedValue(new Error('page 7 timeout'));
    mockedApi.createPoint.mockResolvedValue(makePoint({ id: 777 }) as any);

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const localWrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), {
      wrapper: localWrapper,
    });

    await waitFor(() =>
      expect(client.getQueryState(queryKeys.userPointsAll(OWNER))?.status).toBe('error'),
    );
    expect(result.current.isReady).toBe(false);

    await act(async () => {
      await expect(
        result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng }),
      ).rejects.toThrow('page 7 timeout');
    });

    expect(mockedApi.createPoint).not.toHaveBeenCalled();
    expect(client.getQueryData(queryKeys.userPointsAll(OWNER))).toBeUndefined();
  });

  it('deduplicates concurrent create calls for the same trusted-unsaved coordinate', async () => {
    mockedApi.getAllPins.mockResolvedValue([]);
    const created = deferred<ImportedPoint>();
    mockedApi.createPoint.mockReturnValue(created.promise as any);

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isReady).toBe(true));

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    await act(() => {
      first = result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng });
      second = result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng });
    });

    await waitFor(() => expect(mockedApi.createPoint).toHaveBeenCalledTimes(1));
    created.resolve(makePoint({ id: 777 }));
    await act(async () => {
      await Promise.all([first, second]);
    });

    expect(mockedApi.createPoint).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData<ImportedPoint[]>(queryKeys.userPointsAll(OWNER))).toEqual([
      expect.objectContaining({ id: 777 }),
    ]);
  });

  it('keeps concurrent optimistic creates for different coordinates isolated', async () => {
    const otherCoord = { lat: 48.8566, lng: 2.3522 };
    mockedApi.getAllPins.mockResolvedValue([]);
    const firstCreated = deferred<ImportedPoint>();
    const secondCreated = deferred<ImportedPoint>();
    mockedApi.createPoint
      .mockReturnValueOnce(firstCreated.promise as any)
      .mockReturnValueOnce(secondCreated.promise as any);

    const firstHook = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    const secondHook = await renderHook(() => useSavedPointToggle({ coord: otherCoord }), { wrapper });
    await waitFor(() => {
      expect(firstHook.result.current.isReady).toBe(true);
      expect(secondHook.result.current.isReady).toBe(true);
    });

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    await act(() => {
      first = firstHook.result.current.createPoint({
        latitude: COORD.lat,
        longitude: COORD.lng,
      });
      second = secondHook.result.current.createPoint({
        latitude: otherCoord.lat,
        longitude: otherCoord.lng,
      });
    });
    await waitFor(() => expect(mockedApi.createPoint).toHaveBeenCalledTimes(2));

    firstCreated.resolve(makePoint({ id: 701 }));
    secondCreated.resolve(
      makePoint({ id: 702, latitude: otherCoord.lat, longitude: otherCoord.lng }),
    );
    await act(async () => {
      await Promise.all([first, second]);
    });

    const cached = queryClient.getQueryData<ImportedPoint[]>(queryKeys.userPointsAll(OWNER)) ?? [];
    expect(cached).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 701, latitude: COORD.lat, longitude: COORD.lng }),
        expect.objectContaining({
          id: 702,
          latitude: otherCoord.lat,
          longitude: otherCoord.lng,
        }),
      ]),
    );
  });

  it('rolls back to not-saved when createPoint fails', async () => {
    mockedApi.getAllPins.mockResolvedValue([]);
    mockedApi.createPoint.mockRejectedValue(new Error('network'));

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isReady).toBe(true));

    await act(async () => {
      await expect(
        result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng }),
      ).rejects.toThrow('network');
    });

    await waitFor(() => expect(result.current.isSaved).toBe(false));
  });

  it('retries the map save once without stale category IDs and replaces the optimistic point', async () => {
    mockedApi.getAllPins.mockResolvedValue([]);
    mockedApi.createPoint
      .mockImplementationOnce(async (_payload, beforeFetch) => {
        expect(beforeFetch).toEqual(expect.any(Function));
        if (!beforeFetch) throw new Error('Missing scoped beforeFetch guard');
        beforeFetch();
        throw buildDetailedApiError(400, 'Bad Request', '{"categoryIds":["Неизвестные категории: [123]."]}');
      })
      .mockImplementationOnce(async (_payload, beforeFetch) => {
        expect(beforeFetch).toEqual(expect.any(Function));
        if (!beforeFetch) throw new Error('Missing scoped beforeFetch guard');
        beforeFetch();
        return makePoint({ id: 777 });
      });

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isReady).toBe(true));

    const point = { latitude: COORD.lat, longitude: COORD.lng };
    await act(async () => {
      await result.current.createPoint({ ...point, categoryIds: ['123'] });
    });

    expect(mockedApi.createPoint.mock.calls).toEqual([
      [{ ...point, categoryIds: ['123'] }, expect.any(Function)],
      [point, expect.any(Function)],
    ]);
    await waitFor(() => expect(result.current.savedPointId).toBe(777));
    expect((queryClient.getQueryData<ImportedPoint[]>(queryKeys.userPointsAll(OWNER)) ?? []).map(item => item.id)).toEqual([777]);
  });

  it('does not send the retry if the owner changes while the API client reads credentials', async () => {
    const originalPlatform = Platform.OS;
    Platform.OS = 'android';
    try {
      const actualApi = jest.requireActual<typeof import('@/api/userPoints')>('@/api/userPoints').userPointsApi;
      mockedApi.getAllPins.mockResolvedValue([]);
      mockedApi.createPoint.mockImplementationOnce(actualApi.createPoint).mockImplementationOnce(actualApi.createPoint);
      jest.mocked(readSecureItem)
        .mockResolvedValueOnce({ value: 'test-owner-token', unavailable: false })
        .mockImplementationOnce(async () => {
          mockUserId = '8';
          return { value: 'test-next-owner-token', unavailable: false };
        });
      jest.mocked(fetchWithTimeout).mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        text: async () => '{"categoryIds":["Неизвестные категории: [123]."]}',
      } as Response);

      const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
      await waitFor(() => expect(result.current.isReady).toBe(true));

      await act(async () => {
        await expect(
          result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng, categoryIds: ['123'] }),
        ).rejects.toMatchObject({ status: 400 });
      });

      expect(readSecureItem).toHaveBeenCalledTimes(2);
      expect(fetchWithTimeout).toHaveBeenCalledTimes(1);
      expect(result.current.isSaved).toBe(false);
      expect(queryClient.getQueryData(queryKeys.userPointsAll(OWNER))).toEqual([]);
    } finally {
      Platform.OS = originalPlatform;
    }
  });

  it.each([
    [400, { categoryIds: ['Unknown category'], name: ['Required'] }, 1],
    [400, { categoryIds: null }, 1],
    [400, { categoryIds: { 0: ['A valid integer is required.'] } }, 1],
    [403, { categoryIds: ['Forbidden'] }, 1],
    [400, { categoryIds: ['Unknown category'] }, 2],
  ] as const)('rolls back on HTTP %i with %p after %i attempt(s)', async (status, data, attempts) => {
    mockedApi.getAllPins.mockResolvedValue([]);
    const error = new ApiError(status, 'Save rejected', data);
    mockedApi.createPoint.mockRejectedValue(error);

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isReady).toBe(true));

    await act(async () => {
      await expect(
        result.current.createPoint({ latitude: COORD.lat, longitude: COORD.lng, categoryIds: ['123'] }),
      ).rejects.toBe(error);
    });
    expect(mockedApi.createPoint).toHaveBeenCalledTimes(attempts);
    expect(result.current.isSaved).toBe(false);
  });

  it('removeSaved flips isSaved to false immediately, before the server responds', async () => {
    mockedApi.getAllPins.mockResolvedValue([makePoint()]);
    const removed = deferred<unknown>();
    mockedApi.deletePoint.mockReturnValue(removed.promise as any);

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isSaved).toBe(true));

    let pending: Promise<unknown>;
    await act(() => {
      pending = result.current.removeSaved();
    });

    // Оптимистично снято сразу.
    await waitFor(() => expect(result.current.isSaved).toBe(false));
    expect(mockedApi.deletePoint).toHaveBeenCalledWith(42, expect.any(Function), OWNER);

    await act(async () => {
      removed.resolve(undefined);
      await pending;
    });
    expect(result.current.isSaved).toBe(false);
  });

  it.each(['different owner', 'same owner publication'])('does not invalidate or refetch on a delayed DELETE failure after %s', async mode => {
    mockedApi.getAllPins.mockResolvedValue([makePoint()]);
    const failed = deferred<unknown>();
    mockedApi.deletePoint.mockImplementationOnce(async (_id, guard) => {
      guard!();
      return failed.promise as Promise<void>;
    });
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isSaved).toBe(true));
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = result.current.removeSaved().catch(error => error);
      await Promise.resolve();
    });
    await waitFor(() => expect(mockedApi.deletePoint).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData(queryKeys.userPointsAll(OWNER))).toEqual([]);
    const current = result.current.isActionCurrent;
    if (mode === 'different owner') mockUserId = '8';
    else { const publication = beginAuthPublication()!; publication.finish(true); }
    expect(current()).toBe(false);
    await act(async () => {
      failed.reject(new Error('late DELETE failure'));
      expect(await pending).toEqual(expect.any(Error));
    });
    expect(invalidate).not.toHaveBeenCalled();
    expect(mockedApi.getAllPins).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(queryKeys.userPointsAll(OWNER))).toEqual([]);
    expect(queryClient.getQueryData(queryKeys.userPointsAll('8'))).toBeUndefined();
  });

  it('resyncs (point returns) when removeSaved fails', async () => {
    // Первый getAllPins — точка есть; после провала delete инвалидация рефетчит и точка возвращается.
    mockedApi.getAllPins.mockResolvedValue([makePoint()]);
    mockedApi.deletePoint.mockRejectedValue(new Error('boom'));

    const { result } = await renderHook(() => useSavedPointToggle({ coord: COORD }), { wrapper });
    await waitFor(() => expect(result.current.isSaved).toBe(true));

    await act(async () => {
      await expect(result.current.removeSaved()).rejects.toThrow('boom');
    });

    // Инвалидация вернёт точку из (замоканного) сервера.
    await waitFor(() => expect(result.current.isSaved).toBe(true));
  });
});


test('5357 unverified saved-point action cannot fetch or create with an ambient token', async () => {
  const publication = beginAuthPublication()!;
  const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
  const wrapper = ({children}: React.PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  mockIsAuthenticated = false;
  mockUserId = '';
  mockedApi.getAllPins.mockClear(); mockedApi.createPoint.mockClear(); mockedApi.deletePoint.mockClear();
  try {
    const view = await renderHook(()=>useSavedPointToggle({coord:COORD}),{wrapper});
    await act(async()=> { await view.result.current.createPoint({latitude:COORD.lat,longitude:COORD.lng}); await view.result.current.removeSaved(); });
    expect(mockedApi.getAllPins).not.toHaveBeenCalled();
    expect(mockedApi.createPoint).not.toHaveBeenCalled();
    expect(mockedApi.deletePoint).not.toHaveBeenCalled();
    view.unmount();
  } finally { publication.finish(false);resetAuthTransitionForTests();mockIsAuthenticated=true;mockUserId=OWNER;client.clear(); }
});
