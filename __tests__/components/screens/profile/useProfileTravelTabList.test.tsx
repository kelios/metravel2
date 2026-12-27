// #1833: открытие вкладки «Опубл.»/«Черновики» стоило ~18 запросов — профиль
// скачивал весь каталог автора страницами. Вкладка обязана обходиться одним
// запросом своего среза, а повторное открытие — нулём.

import React from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook as renderQueryHook, waitFor } from '@testing-library/react-native';

let mockViewer = '1';
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockViewer }));
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => 1, useAuthStore: { getState: () => ({ authReady: true, isAuthenticated: Boolean(mockViewer), userId: mockViewer }) } }));

jest.mock('@/api/travelsApi', () => ({
  fetchMyTravels: jest.fn(),
  deleteTravel: jest.fn(),
  unwrapMyTravelsPayload: jest.requireActual('@/api/travelUserQueries').unwrapMyTravelsPayload,
}));

jest.mock('@/utils/toast', () => ({
  showToastMessage: jest.fn(),
}));

jest.mock('@/utils/confirmAction', () => ({
  confirmAction: jest.fn(),
}));

import { deleteTravel, fetchMyTravels } from '@/api/travelsApi';
import { useProfileTravelScroll } from '@/components/screens/profile/useProfileTravelScroll';
import { useProfileTravelTabList } from '@/components/screens/profile/useProfileTravelTabList';
import type { UseMyTravelsResult } from '@/hooks/useMyTravels';
import { confirmAction } from '@/utils/confirmAction';
import { invalidateTravelCollections } from '@/utils/travelQueryInvalidation';

const mockFetchMyTravels = fetchMyTravels as jest.MockedFunction<typeof fetchMyTravels>;
const mockDeleteTravel = deleteTravel as jest.MockedFunction<typeof deleteTravel>;
const mockConfirmAction = confirmAction as jest.MockedFunction<typeof confirmAction>;

const page = (ids: number[], total: number, publicationStatus: string) => ({
  data: ids.map((id) => ({
    id,
    name: `Travel ${id}`,
    slug: `t-${id}`,
    url: `/travels/${id}`,
    publication_status: publicationStatus,
  })),
  total,
});

const createAllTravels = (overrides: Partial<UseMyTravelsResult> = {}): UseMyTravelsResult => ({
  myTravels: [{ id: 1, name: 'Общий список' } as any],
  engagementSummary: null,
  publicationCounts: null,
  publicationCountsUnavailable: false,
  isLoading: false,
  isLoadingMore: false,
  removingTravelId: null,
  hasMore: true,
  error: null,
  nextPageError: null,
  retryNextPage: jest.fn(async () => {}),
  load: jest.fn(async () => {}),
  loadMore: jest.fn(async () => {}),
  remove: jest.fn(async () => true),
  ...overrides,
});

const renderTabList = async (activeTab: string, allTravels: UseMyTravelsResult, onAfterRemove = jest.fn()) =>
  renderHook(
    ({ tab }: { tab: string }) =>
      useProfileTravelTabList({
        activeTab: tab as any,
        userId: '1',
        perPage: 20,
        allTravels,
        onAfterRemove,
      }),
    { initialProps: { tab: activeTab } }
  );

beforeEach(() => {
  mockViewer = '1';
  jest.clearAllMocks();
  mockFetchMyTravels.mockImplementation(async (params: any) =>
    page([params.page * 10], 65, params.publicationStatus?.[0] === 'draft' ? 'draft' : 'published') as any
  );
});

describe('useProfileTravelTabList', () => {
  const enterSearch = async (change: () => void) => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
    try {
      await act(async () => { change(); });
      await act(async () => { jest.advanceTimersByTime(310); });
      await act(async () => { jest.advanceTimersByTime(1); });
    } finally {
      jest.useRealTimers();
    }
  };

  it('ищет среди 50 черновиков и 20 публикаций, меняет порядок и сбрасывает поиск без записи', async () => {
    const rows = Array.from({ length: 70 }, (_, index) => Object.freeze({
      id: index + 1,
      name: [0, 47, 49, 69].includes(index) ? `Озеро ${index}` : `Горы ${index}`,
      description: 'Озеро',
      publication_status: index < 50 ? 'draft' : 'published',
      updated_at: new Date(2026, 0, index + 1).toISOString(),
    }));
    mockFetchMyTravels.mockImplementation(async ({ publicationStatus, page = 1, perPage = 20, query, sort }) => {
      const selected = rows.filter(row => (!publicationStatus || publicationStatus.includes(row.publication_status)) &&
        (!query || [row.name, row.description].some(value => value.toLowerCase().includes(query.toLowerCase()))));
      if (sort === 'updated_desc') selected.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
      return { data: selected.slice((page - 1) * perPage, page * perPage), total: selected.length };
    });
    const allTravels = createAllTravels();
    const { result, rerender } = await renderTabList('draftTravels', allTravels);
    const ids = () => result.current.travels.map(travel => travel.id);
    await waitFor(() => expect(ids()).toHaveLength(20));
    await enterSearch(() => result.current.controls!.onChangeText('  ОЗЕРО  '));
    await waitFor(() => expect(ids()).toEqual([1]));
    await act(async () => { await result.current.loadMore(); });
    // Page two contains only description matches. Continue to page three.
    await waitFor(() => expect(ids()).toEqual([1, 48, 50]));
    expect(mockFetchMyTravels.mock.calls.filter(([p]) => p.query).map(([p]) => p.page)).toEqual([1, 2, 3]);
    await act(async () => result.current.controls!.onToggleRecent());
    await waitFor(() => expect(ids()).toEqual([50, 48]));
    expect(mockFetchMyTravels.mock.calls.at(-1)?.[0]).toMatchObject({
      query: 'ОЗЕРО', sort: 'updated_desc', publicationStatus: ['draft', 'pending_review'],
      page: 1, user_id: '1', beforeFetch: expect.any(Function),
    });
    await rerender({ tab: 'publishedTravels' });
    await waitFor(() => expect(ids()).toEqual([70]));
    await rerender({ tab: 'travels' });
    await waitFor(() => expect(ids()).toEqual([70]));
    expect(mockFetchMyTravels.mock.calls.at(-1)?.[0].publicationStatus).toBeUndefined();
    await enterSearch(() => result.current.controls!.onChangeText('Море'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(ids()).toEqual([]);
    expect(result.current.searchingTitle).toBe(true);
    await act(async () => result.current.controls!.onReset());
    expect(result.current.travels).toBe(allTravels.myTravels);
    expect(result.current.controls).toMatchObject({ text: '', recent: false });
    expect(mockDeleteTravel).not.toHaveBeenCalled();
    expect(rows.filter(row => row.publication_status === 'draft')).toHaveLength(50);
  });

  it('повторяет сбой второй страницы даже до первого совпадения по названию', async () => {
    let fail = true;
    mockFetchMyTravels.mockImplementation(async ({ page: number }) => {
      if (number === 2 && fail) throw new Error('page 2 failed');
      return page(number === 1 ? [1] : [2], 2, 'draft');
    });
    const { result } = await renderTabList('draftTravels', createAllTravels());
    await enterSearch(() => result.current.controls!.onChangeText('Travel 2'));
    await waitFor(() => expect(result.current.error).toBe('page 2 failed'));
    expect(result.current.travels).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    fail = false;
    await act(async () => { await result.current.reload(); });
    await waitFor(() => expect(result.current.travels.map(t => t.id)).toEqual([2]));
    expect(mockFetchMyTravels.mock.calls.filter(([p]) => p.query).map(([p]) => p.page)).toEqual([1, 2, 2]);
  });

  it('догружает короткие страницы до заполнения окна, включая быструю смену статуса', async () => {
    mockFetchMyTravels.mockImplementation(async ({ publicationStatus, page: number = 1 }) => {
      const published = publicationStatus?.includes('published');
      const id = (published ? 100 : 0) + number * 2;
      const response = page([id - 1, id], 6, published ? 'published' : 'draft');
      response.data[0].name = 'Озеро';
      return response;
    });
    const allTravels = createAllTravels();
    const { result, rerender } = await renderHook(({ tab }: { tab: 'draftTravels' | 'publishedTravels' }) => {
      const list = useProfileTravelTabList({ activeTab: tab, userId: '1', perPage: 2, allTravels, onAfterRemove: jest.fn() });
      return { list, scroll: useProfileTravelScroll(tab, list) };
    }, { initialProps: { tab: 'draftTravels' } });
    const ids = () => result.current.list.travels.map(travel => travel.id);
    await enterSearch(() => result.current.list.controls!.onChangeText('Озеро'));
    await waitFor(() => expect(ids()).toEqual([1]));
    await act(async () => {
      result.current.scroll.handleWebLayout({ nativeEvent: { layout: { height: 1200 } } } as LayoutChangeEvent);
      result.current.scroll.handleWebContentSizeChange(400, 200);
    });
    await waitFor(() => expect(ids()).toEqual([1, 3, 5]));
    await rerender({ tab: 'publishedTravels' });
    await waitFor(() => expect(ids()).toEqual([101, 103, 105]));
    expect(mockFetchMyTravels.mock.calls.filter(([p]) => p.query).map(([p]) => p.page)).toEqual([1, 2, 3, 1, 2, 3]);
  });

  it('показывает ошибку при потере сети до первого названия и продолжает после восстановления', async () => {
    mockFetchMyTravels.mockImplementation(async ({ query, page: number }) => {
      if (query && number === 1) onlineManager.setOnline(false);
      return page(number === 1 ? [1] : [2], 2, 'draft');
    });
    const { result } = await renderTabList('draftTravels', createAllTravels());
    try {
      await enterSearch(() => result.current.controls!.onChangeText('Travel 2'));
      await waitFor(() => expect(result.current.error).toBeTruthy());
      expect(result.current).toMatchObject({ isLoading: false, hasMore: false, travels: [] });
      expect(result.current.nextPageError).toBe(result.current.error);
      await act(async () => { await result.current.reload(); });
    } finally {
      await act(async () => { onlineManager.setOnline(true); });
    }
    await waitFor(() => expect(result.current.travels.map(t => t.id)).toEqual([2]));
    expect(result.current.error).toBeNull();
    expect(mockFetchMyTravels.mock.calls.filter(([p]) => p.query).map(([p]) => p.page)).toEqual([1, 2]);
  });

  it.each(['reset-before', 'reset-after', 'sort-before', 'switch-owner', 'late-get'])(
    'сохраняет удаление в сессии владельца и обновляет выбранную вкладку (%s)', async mode => {
      let removed = false;
      let acknowledge!: () => void;
      const pending = new Promise<void>(resolve => { acknowledge = resolve; });
      let finishRead!: () => void;
      const oldRead = new Promise<void>(resolve => { finishRead = resolve; });
      let oldSignal: AbortSignal | undefined;
      const onAfterRemove = jest.fn();
      mockConfirmAction.mockResolvedValueOnce(true);
      mockDeleteTravel.mockImplementationOnce(async (_id, scope) => {
        scope.beforeFetch();
        await pending;
        scope.beforeFetch();
        removed = true;
        return null;
      });
      mockFetchMyTravels.mockImplementation(async ({ signal, sort, user_id }) => {
        if (user_id === '2') return page([3], 1, 'draft');
        if (mode === 'late-get' && sort && !removed) {
          oldSignal = signal;
          await oldRead;
          return page([1, 2], 2, 'draft');
        }
        return page(removed ? [2] : [1, 2], removed ? 1 : 2, 'draft');
      });
      const allTravels = createAllTravels();
      const { result, rerender } = await renderHook(({ owner }) => useProfileTravelTabList({
        activeTab: 'draftTravels', userId: owner, perPage: 20, allTravels, onAfterRemove,
      }), { initialProps: { owner: '1' } });
      const ids = () => result.current.travels.map(travel => travel.id);
      await waitFor(() => expect(ids()).toEqual([1, 2]));
      await enterSearch(() => result.current.controls!.onChangeText('Travel'));
      await waitFor(() => expect(ids()).toEqual([1, 2]));
      let operation!: Promise<void>;
      await act(async () => { operation = result.current.remove(1); });
      await waitFor(() => expect(result.current.removingTravelId).toBe(1));
      expect(ids()).toEqual([2]);
      expect(onAfterRemove).not.toHaveBeenCalled();
      if (mode === 'reset-before') await act(async () => result.current.controls!.onReset());
      if (mode === 'sort-before' || mode === 'late-get') {
        await act(async () => result.current.controls!.onToggleRecent());
      }
      if (mode === 'late-get') {
        await waitFor(() => expect(oldSignal?.aborted).toBe(false));
      } else if (mode === 'switch-owner') {
        mockViewer = '2';
        await rerender({ owner: '2' });
        await waitFor(() => expect(ids()).toEqual([3]));
      } else {
        await waitFor(() => expect(ids()).toEqual([2]));
      }
      await act(async () => { acknowledge(); await operation; });
      if (mode === 'switch-owner') {
        expect(onAfterRemove).not.toHaveBeenCalled();
        expect(ids()).toEqual([3]);
        return;
      }
      expect(onAfterRemove).toHaveBeenCalledTimes(1);
      if (mode === 'late-get') {
        await waitFor(() => expect(oldSignal?.aborted).toBe(true));
        await act(async () => { finishRead(); });
      }
      await waitFor(() => expect(ids()).toEqual([2]));
      if (mode !== 'reset-before') await act(async () => result.current.controls!.onReset());
      await waitFor(() => expect(ids()).toEqual([2]));
    }
  );

  it('не применяет отложенный текст к следующему владельцу', async () => {
    const allTravels = createAllTravels();
    const { result, rerender } = await renderHook(({ owner }) => useProfileTravelTabList({
      activeTab: 'travels', userId: owner, perPage: 20, allTravels, onAfterRemove: jest.fn(),
    }), { initialProps: { owner: '1' } });
    await act(async () => result.current.controls!.onChangeText('Личный маршрут'));
    mockFetchMyTravels.mockResolvedValue({ data: [], total: 0 });
    mockViewer = '2';
    await rerender({ owner: '2' });
    expect(result.current.controls!.text).toBe('');
    await enterSearch(() => result.current.controls!.onChangeText('Новый'));
    await waitFor(() => expect(mockFetchMyTravels).toHaveBeenCalled());
    expect(mockFetchMyTravels.mock.calls.map(([p]) => [p.user_id, p.query])).toEqual([['2', 'Новый']]);
  });

  it('на вкладке «Маршруты» отдаёт общий список автора и ничего не запрашивает', async () => {
    const allTravels = createAllTravels();

    const { result } = await renderTabList('travels', allTravels);

    expect(result.current.isFiltered).toBe(false);
    expect(result.current.travels).toBe(allTravels.myTravels);
    expect(mockFetchMyTravels).not.toHaveBeenCalled();
  });

  it('ошибка и retry общего списка берутся из активного источника', async () => {
    const allTravels = createAllTravels({ nextPageError: 'Общий список: 503' });
    const { result } = await renderTabList('travels', allTravels);
    expect(result.current.nextPageError).toBe(allTravels.nextPageError);
    await act(async () => { await result.current.retryNextPage(); });
    expect(allTravels.retryNextPage).toHaveBeenCalledTimes(1);
    expect(allTravels.load).not.toHaveBeenCalled();
  });

  it('повтор догрузки принадлежит выбранному срезу и не смешивает опубликованные с черновиками', async () => {
    const failures = new Set(['draft', 'published']);
    mockFetchMyTravels.mockImplementation(async params => {
      const status = params.publicationStatus?.includes('draft') ? 'draft' : 'published';
      if (params.page === 2 && failures.has(status)) throw new Error(`${status}: 503`);
      const offset = status === 'draft' ? 0 : 100;
      return page([offset + (params.page === 2 ? 2 : 1)], 2, status) as any;
    });
    const allTravels = createAllTravels({ nextPageError: 'Общий список: 502' });
    const { result, rerender } = await renderTabList('draftTravels', allTravels);
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    await act(async () => { await result.current.loadMore(); });
    await waitFor(() => expect(result.current.nextPageError).toBe('draft: 503'));

    await rerender({ tab: 'publishedTravels' });
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    expect(result.current.nextPageError).toBeNull();
    await act(async () => { await result.current.loadMore(); });
    await waitFor(() => expect(result.current.nextPageError).toBe('published: 503'));
    const publishedReads = mockFetchMyTravels.mock.calls.filter(([p]) => p.publicationStatus?.includes('published')).length;

    await rerender({ tab: 'draftTravels' });
    expect(result.current.nextPageError).toBe('draft: 503');
    failures.delete('draft');
    await act(async () => { await result.current.retryNextPage(); });
    await waitFor(() => expect(result.current.travels.map(t => t.id)).toEqual([1, 2]));
    expect(result.current.nextPageError).toBeNull();
    expect(mockFetchMyTravels.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({
      page: 2, publicationStatus: ['draft', 'pending_review'],
    }));
    expect(mockFetchMyTravels.mock.calls.filter(([p]) => p.publicationStatus?.includes('published'))).toHaveLength(publishedReads);
    expect(allTravels.retryNextPage).not.toHaveBeenCalled();
    expect(allTravels.load).not.toHaveBeenCalled();
    await rerender({ tab: 'publishedTravels' });
    expect(result.current.nextPageError).toBe('published: 503');
    expect(result.current.travels.map(t => t.id)).toEqual([101]);
  });

  it('открытие «Черновиков» стоит одного запроса со своим фильтром', async () => {
    const allTravels = createAllTravels();

    const { result } = await renderTabList('draftTravels', allTravels);
    await act(async () => {});

    expect(mockFetchMyTravels).toHaveBeenCalledTimes(1);
    expect(mockFetchMyTravels).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, perPage: 20, publicationStatus: ['draft', 'pending_review'] })
    );
    expect(result.current.isFiltered).toBe(true);
    expect(result.current.travels.map((travel) => travel.id)).toEqual([10]);
    // Общий список остаётся нетронутым: его страницы вкладке-срезу не нужны.
    expect(allTravels.load).not.toHaveBeenCalled();
    expect(allTravels.loadMore).not.toHaveBeenCalled();
  });

  it('возврат на уже открытую вкладку не повторяет запрос', async () => {
    const allTravels = createAllTravels();

    const { rerender } = await renderTabList('draftTravels', allTravels);
    await act(async () => {});
    expect(mockFetchMyTravels).toHaveBeenCalledTimes(1);

    await rerender({ tab: 'travels' });
    await act(async () => {});
    await rerender({ tab: 'draftTravels' });
    await act(async () => {});

    expect(mockFetchMyTravels).toHaveBeenCalledTimes(1);
  });

  it('каждый статус читает свой срез отдельным запросом', async () => {
    const allTravels = createAllTravels();

    const { rerender } = await renderTabList('draftTravels', allTravels);
    await act(async () => {});
    await rerender({ tab: 'publishedTravels' });
    await act(async () => {});

    expect(mockFetchMyTravels).toHaveBeenCalledTimes(2);
    expect(mockFetchMyTravels).toHaveBeenLastCalledWith(
      expect.objectContaining({ publicationStatus: ['approved', 'published'] })
    );
  });

  it('после удаления в срезе перечитывает общий список — в нём счётчики профиля', async () => {
    const allTravels = createAllTravels();
    const onAfterRemove = jest.fn();
    mockConfirmAction.mockResolvedValue(true);
    mockDeleteTravel.mockImplementationOnce(async (_id, scope) => {
      // The mock sits at the transport boundary; run the actual captured
      // beforeFetch guard while this owner's operation is still current.
      expect(scope).toEqual(expect.objectContaining({ owner: '1', isCurrent: expect.any(Function), beforeFetch: expect.any(Function) }));
      scope.beforeFetch();
      return null;
    });

    const { result } = await renderTabList('draftTravels', allTravels, onAfterRemove);
    await act(async () => {});

    await act(async () => {
      await result.current.remove(10);
    });

    expect(mockDeleteTravel).toHaveBeenCalledTimes(1);
    expect(mockDeleteTravel).toHaveBeenCalledWith(10, expect.objectContaining({
      owner: '1', isCurrent: expect.any(Function), beforeFetch: expect.any(Function),
    }));
    expect(onAfterRemove).toHaveBeenCalledTimes(1);
    // Удаление на вкладке общего списка общий список и перечитывает — второй раз незачем.
    expect(allTravels.remove).not.toHaveBeenCalled();
  });

  it('отменённое удаление общий список не трогает', async () => {
    const allTravels = createAllTravels();
    const onAfterRemove = jest.fn();
    mockConfirmAction.mockResolvedValue(false);

    const { result } = await renderTabList('draftTravels', allTravels, onAfterRemove);
    await act(async () => {});

    await act(async () => {
      await result.current.remove(10);
    });

    expect(mockDeleteTravel).not.toHaveBeenCalled();
    expect(onAfterRemove).not.toHaveBeenCalled();
  });

  it('подтверждённая смена статуса обновляет уже посещённые вкладки до возврата на них', async () => {
    let published = false;
    mockFetchMyTravels.mockImplementation(async params => {
      const isPublished = params.publicationStatus?.includes('published');
      return page(isPublished === published ? [10] : [], isPublished === published ? 1 : 0, published ? 'published' : 'draft') as any;
    });
    const { result, rerender } = await renderTabList('draftTravels', createAllTravels());
    await waitFor(() => expect(result.current.travels.map(t => t.id)).toEqual([10]));
    await rerender({ tab: 'publishedTravels' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.travels).toEqual([]);
    await rerender({ tab: 'travels' });
    published = true;
    await act(async () => { await invalidateTravelCollections([...queryClients].at(-1)!, '1'); });
    const readsAfterInvalidation = mockFetchMyTravels.mock.calls.length;
    await rerender({ tab: 'draftTravels' });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.travels).toEqual([]);
    await rerender({ tab: 'publishedTravels' });
    await waitFor(() => expect(result.current.travels.map(t => t.id)).toEqual([10]));
    expect(result.current.travels[0].publication_status).toBe('published');
    // Returning is cache use, not a compensating reload that hides stale data.
    expect(mockFetchMyTravels).toHaveBeenCalledTimes(readsAfterInvalidation);
  });

  it('инвалидация посещённого среза не загружает ещё не открытую вкладку', async () => {
    let status = 'draft';
    mockFetchMyTravels.mockImplementation(async params => {
      const selected = params.publicationStatus?.includes(status);
      return page(selected ? [10] : [], selected ? 1 : 0, status) as any;
    });
    const { result, rerender } = await renderTabList('draftTravels', createAllTravels());
    await waitFor(() => expect(result.current.travels).toHaveLength(1));
    status = 'published';
    await act(async () => { await invalidateTravelCollections([...queryClients].at(-1)!, '1'); });
    await waitFor(() => expect(result.current.travels).toEqual([]));
    expect(mockFetchMyTravels.mock.calls.filter(([p]) => p.publicationStatus?.includes('published'))).toHaveLength(0);
    await rerender({ tab: 'publishedTravels' });
    await waitFor(() => expect(result.current.travels.map(t => t.id)).toEqual([10]));
    expect(result.current.travels[0].publication_status).toBe('published');
    expect(mockFetchMyTravels.mock.calls.filter(([p]) => p.publicationStatus?.includes('published'))).toHaveLength(1);
  });
});


// Isolated real QueryClient: cache lifecycle is part of the hook contract.
const queryClients = new Set<QueryClient>();
const renderHook: typeof renderQueryHook = async (callback, options) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 300_000 } },
  });
  queryClients.add(client);
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderQueryHook(callback, { ...options, wrapper });
};
afterEach(() => {
  for (const client of queryClients) client.clear();
  queryClients.clear();
});
