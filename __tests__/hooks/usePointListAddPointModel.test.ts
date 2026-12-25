import { renderHook, act, waitFor } from '@testing-library/react-native';

import { usePointListAddPointModel } from '@/components/travel/hooks/usePointListAddPointModel';
import { ApiError } from '@/api/clientErrors';
import { queryKeys } from '@/api/queryKeys';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { PointStatus, type UserPointPin } from '@/types/userPoints';

// #1831: ключ коллекции точек несёт владельца. `useAuth` здесь замокан, а
// владельца хук берёт из стора — без него набор проверял бы гостевой ключ.
const OWNER = '7';

const mockCreatePoint = jest.fn();
const mockDeletePoint = jest.fn();
const mockShowToast = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockSetQueryData = jest.fn();
const mockCancelQueries = jest.fn(async () => undefined);
// Коллекция уже прочитана — иначе хук уходит в ветку «сохранить и перечитать».
const mockGetQueryData = jest.fn(() => [] as unknown[]);
const mockUseAuth = jest.fn();

jest.mock('@/api/userPoints', () => ({
  userPointsApi: {
    createPoint: (...args: any[]) => mockCreatePoint(...args),
    deletePoint: (...args: any[]) => mockDeletePoint(...args),
  },
}));

jest.mock('@/utils/toast', () => ({
  showToast: (...args: any[]) => mockShowToast(...args),
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: (...args: any[]) => mockInvalidateQueries(...args),
    setQueryData: (...args: any[]) => mockSetQueryData(...args),
    cancelQueries: (...args: any[]) => mockCancelQueries(...args),
    getQueryData: (...args: any[]) => mockGetQueryData(...args),
  }),
}));

describe('usePointListAddPointModel', () => {
  beforeEach(() => {
    mockCreatePoint.mockReset();
    mockDeletePoint.mockReset();
    mockShowToast.mockReset();
    mockInvalidateQueries.mockReset();
    mockSetQueryData.mockReset();
    mockCancelQueries.mockClear();
    mockGetQueryData.mockClear();
    mockGetQueryData.mockReturnValue([]);
    mockUseAuth.mockReset();
    mockUseAuth.mockReturnValue({ isAuthenticated: true, authReady: true });
    resetAuthStoreForTests();
    useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: OWNER });
  });

  it('shows auth toast when user is not authenticated', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, authReady: true });
    useAuthStore.setState({ authReady: true, isAuthenticated: false, userId: null });

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://example.com/travel',
        categoryIdToName: new Map(),
        categoryNameToIds: new Map(),
        travelName: 'Маршрут',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({
        id: '1',
        address: 'Минск',
        coord: '53.9,27.56',
      });
    });

    expect(mockCreatePoint).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'info',
        text1: 'Авторизуйтесь, чтобы сохранять точки',
      })
    );
  });

  // 08.11.2026: ♥ точки маршрута — toggle. Уже сохранённая точка снимается по id
  // найденной записи «Моих точек», а не подтверждается тостом «уже в Мои точки».
  it('removes an already saved point instead of creating a duplicate', async () => {
    mockDeletePoint.mockImplementationOnce(async (_id, beforeFetch) => { beforeFetch(); });
    mockGetQueryData.mockReturnValue([{ id: 42, latitude: 53.9, longitude: 27.56 }]);
    const findSavedPoint = jest.fn(() => ({ id: 42, latitude: 53.9, longitude: 27.56 }) as any);

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://example.com/travel',
        categoryIdToName: new Map(),
        categoryNameToIds: new Map(),
        findSavedPoint,
        travelName: 'Маршрут',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({ id: '3', address: 'Минск', coord: '53.9,27.56' });
    });

    expect(findSavedPoint).toHaveBeenCalledWith('53.9,27.56');
    expect(mockDeletePoint).toHaveBeenCalledTimes(1);
    expect(mockDeletePoint).toHaveBeenCalledWith(42, expect.any(Function), OWNER);
    expect(mockCreatePoint).not.toHaveBeenCalled();
    // Оптимистично убрана из общего кэша `userPointsAll` владельца.
    const [key, updater] = mockSetQueryData.mock.calls[0];
    expect(key).toEqual(queryKeys.userPointsAll(OWNER));
    expect(updater([{ id: 42 }, { id: 7 }])).toEqual([{ id: 7 }]);
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ text1: 'Точка убрана из «Мои точки»' })
    );
  });

  it('shows coord parse toast when coordinates are invalid', async () => {
    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://example.com/travel',
        categoryIdToName: new Map(),
        categoryNameToIds: new Map(),
        travelName: 'Маршрут',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({
        id: '2',
        address: 'Минск',
        coord: 'bad',
      });
    });

    expect(mockCreatePoint).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'info',
        text1: 'Невозможно распознать координаты',
      })
    );
  });

  it('падает на рефетч коллекции, когда сервер не вернул координаты новой точки', async () => {
    mockCreatePoint.mockImplementationOnce(async (_payload, beforeFetch) => { beforeFetch(); return { id: 11 }; });

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://example.com/travel',
        categoryIdToName: new Map([
          ['10', 'Озёра'],
          ['99', 'Беларусь'],
        ]),
        categoryNameToIds: new Map([
          ['озёра', ['10']],
          ['беларусь', ['99']],
        ]),
        travelName: 'Маршрут',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({
        id: '3',
        address: 'Минск, Беларусь',
        coord: '53.9,27.56',
        description: 'Описание',
        articleUrl: 'https://example.com/article',
        travelImageThumbUrl: 'https://example.com/photo.jpg',
        categoryName: 'Озёра, Беларусь',
      });
    });

    await waitFor(() => {
      expect(mockCreatePoint).toHaveBeenCalledTimes(1);
    });

    expect(mockCreatePoint).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Минск, Беларусь',
        address: 'Минск, Беларусь',
        description: 'Описание',
        latitude: 53.9,
        longitude: 27.56,
        category: 'Озёра',
        categoryIds: ['10'],
        photo: 'https://example.com/photo.jpg',
        tags: {
          travelUrl: 'https://example.com/travel',
          articleUrl: 'https://example.com/article',
          travelName: 'Маршрут',
        },
      }), expect.any(Function)
    );

    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: queryKeys.userPointsAll(OWNER) });
  });

  /**
   * #1706: коллекция точек читается постранично (серверный потолок 200), поэтому
   * безусловный рефетч после каждого добавления стоил бы ceil(count/200)
   * запросов. Клиентский лимитер считает `/user-points/` одним ключом
   * (`utils/rateLimiter.ts:58`, 60 запросов в минуту), и серия сохранений
   * упиралась бы в ложное 429. Серверная запись уже легла в кэш — рефетч лишний.
   */
  it('shows the ordinary saved feedback after retrying without stale category IDs', async () => {
    mockCreatePoint
      .mockRejectedValueOnce(new ApiError(400, 'Unknown category', { categoryIds: ['Unknown category'] }))
      .mockResolvedValueOnce({ id: 12, latitude: 53.9, longitude: 27.56 });

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        categoryIdToName: new Map([['10', 'Озёра']]),
        categoryNameToIds: new Map([['озёра', ['10']]]),
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({ id: '4', address: 'Минск', coord: '53.9,27.56', categoryName: 'Озёра' });
    });

    expect(mockCreatePoint).toHaveBeenCalledTimes(2);
    expect(mockCreatePoint.mock.calls[0][0].categoryIds).toEqual(['10']);
    expect(mockCreatePoint.mock.calls[1][0]).not.toHaveProperty('categoryIds');
    expect(mockSetQueryData).toHaveBeenCalledWith(queryKeys.userPointsAll(OWNER), expect.any(Function));
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'success', text1: 'Точка добавлена в «Мои точки»' })
    );
  });

  /**
   * Поле `color` на бэке — CharField(max_length=16). На web `DESIGN_TOKENS` отдаёт
   * `var(--color-travelPoint, #ff922b)` (33 символа), из-за чего POST падал 400
   * и «Сохранить» в списке точек путешествия не работало вовсе.
   */
  it('шлёт цвет сырым hex, а не CSS-переменной темы', async () => {
    mockCreatePoint.mockResolvedValue({ id: 12, latitude: 53.9, longitude: 27.56 });

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://example.com/travel',
        categoryIdToName: new Map(),
        categoryNameToIds: new Map(),
        travelName: 'Маршрут',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({ id: '4', address: 'Минск', coord: '53.9,27.56' });
    });

    await waitFor(() => expect(mockCreatePoint).toHaveBeenCalledTimes(1));
    const { color } = mockCreatePoint.mock.calls[0][0];
    expect(color).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(color.length).toBeLessThanOrEqual(16);
  });

  it('не рефетчит всю коллекцию, когда серверная запись уже записана в кэш', async () => {
    mockCreatePoint.mockResolvedValue({ id: 11, latitude: 53.9, longitude: 27.56 });

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://example.com/travel',
        categoryIdToName: new Map(),
        categoryNameToIds: new Map(),
        travelName: 'Маршрут',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({
        id: '3',
        address: 'Минск, Беларусь',
        coord: '53.9,27.56',
      });
    });

    await waitFor(() => {
      expect(mockCreatePoint).toHaveBeenCalledTimes(1);
    });

    expect(mockSetQueryData).toHaveBeenCalledWith(queryKeys.userPointsAll(OWNER), expect.any(Function));
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    // Летящее постраничное чтение обязано быть отменено ДО оптимистичной записи,
    // иначе его ответ затрёт только что созданную точку (#1706).
    expect(mockCancelQueries).toHaveBeenCalledWith({ queryKey: queryKeys.userPointsAll(OWNER) });
    expect(mockCancelQueries.mock.invocationCallOrder[0]).toBeLessThan(
      mockSetQueryData.mock.invocationCallOrder[0],
    );
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'success',
        text1: 'Точка добавлена в «Мои точки»',
      })
    );
  });

  it('writes tags.travelId next to tags.travelUrl when the article id is known (#1963)', async () => {
    mockCreatePoint.mockResolvedValue({ id: 21, latitude: 53.9, longitude: 27.56 });

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://metravel.by/travels/gomel-route',
        baseTravelId: 22,
        categoryIdToName: new Map(),
        categoryNameToIds: new Map(),
        travelName: 'Гомельский маршрут',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({
        id: '5',
        address: 'Дворец',
        coord: '53.9,27.56',
        articleUrl: 'https://metravel.by/travels/gomel-route#point',
      });
    });

    await waitFor(() => expect(mockCreatePoint).toHaveBeenCalledTimes(1));
    expect(mockCreatePoint.mock.calls[0][0].tags).toEqual({
      travelUrl: 'https://metravel.by/travels/gomel-route',
      travelId: 22,
      articleUrl: 'https://metravel.by/travels/gomel-route#point',
      travelName: 'Гомельский маршрут',
    });
  });

  it('does not write tags.travelId for a draft without an article id (#1963)', async () => {
    mockCreatePoint.mockResolvedValue({ id: 22, latitude: 53.9, longitude: 27.56 });

    const { result } = await renderHook(() =>
      usePointListAddPointModel({
        baseUrl: 'https://metravel.by/travels/draft',
        baseTravelId: undefined,
        categoryIdToName: new Map(),
        categoryNameToIds: new Map(),
        travelName: 'Черновик',
      })
    );

    await act(async () => {
      await result.current.handleAddPoint({ id: '6', address: 'Минск', coord: '53.9,27.56' });
    });

    await waitFor(() => expect(mockCreatePoint).toHaveBeenCalledTimes(1));
    expect(mockCreatePoint.mock.calls[0][0].tags).toEqual({
      travelUrl: 'https://metravel.by/travels/draft',
      travelName: 'Черновик',
    });
    expect(mockCreatePoint.mock.calls[0][0].tags).not.toHaveProperty('travelId');
  });

  it.each(['different owner', 'same owner publication'])('rejects a retained point action after %s changes the rendered session', async (change) => {
    const { result } = await renderHook(() => usePointListAddPointModel({
      categoryIdToName: new Map(), categoryNameToIds: new Map(),
    }));
    const retained = result.current.handleAddPoint;
    await act(async () => {
      if (change === 'different owner') useAuthStore.setState({ userId: '8' });
      else { const publication = beginAuthPublication()!; publication.finish(true); }
    });
    await act(async () => {
      await retained({ id: '1', address: 'Synthetic', coord: '50,20' });
    });
    expect(mockCreatePoint).not.toHaveBeenCalled();
    expect(mockDeletePoint).not.toHaveBeenCalled();
    expect(mockSetQueryData).not.toHaveBeenCalled();
  });

  it('does not populate the retired owner cache or announce success when creation finishes after an owner switch', async () => {
    let release!: (value: unknown) => void;
    mockCreatePoint.mockImplementationOnce((_payload, beforeFetch) => {
      beforeFetch();
      return new Promise(resolve => { release = resolve; });
    });
    const { result } = await renderHook(() => usePointListAddPointModel({
      categoryIdToName: new Map(), categoryNameToIds: new Map(),
    }));
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.handleAddPoint({ id: '1', address: 'Synthetic', coord: '50,20' });
      await Promise.resolve();
    });
    await waitFor(() => expect(mockCreatePoint).toHaveBeenCalledTimes(1));
    await act(async () => {
      useAuthStore.setState({ userId: '8' });
      release({ id: 31, latitude: 50, longitude: 20 });
      await pending;
    });
    expect(mockSetQueryData).not.toHaveBeenCalled();
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
  });

  it.each(['different owner','same owner publication'])('suppresses feedback and invalidation on a delayed DELETE failure after %s', async mode => {
    const row: UserPointPin = { id: 42, latitude: 50, longitude: 20, color: '#ff922b', status: PointStatus.PLANNING };
    mockGetQueryData.mockReturnValue([row]);
    let fail!: (error: Error) => void;
    mockDeletePoint.mockImplementationOnce((_id, beforeFetch) => {
      beforeFetch();
      return new Promise((_resolve, reject) => { fail = reject; });
    });
    const { result } = await renderHook(() => usePointListAddPointModel({
      categoryIdToName: new Map(), categoryNameToIds: new Map(), findSavedPoint: () => row,
    }));
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.handleAddPoint({ id: '1', address: 'Synthetic', coord: '50,20' });
      await Promise.resolve();
    });
    await waitFor(() => expect(mockDeletePoint).toHaveBeenCalledTimes(1));
    expect(mockSetQueryData).toHaveBeenCalledTimes(1); // only initial optimistic remove
    await act(async () => {
      if (mode === 'different owner') useAuthStore.setState({ userId: '8' });
      else { const publication = beginAuthPublication()!; publication.finish(true); }
      fail(new Error('late delete failure'));
      await pending;
    });
    expect(mockSetQueryData).toHaveBeenCalledTimes(1);
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(mockShowToast).not.toHaveBeenCalled();
  });
});
