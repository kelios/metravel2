// #1833: открытие вкладки «Опубл.»/«Черновики» стоило ~18 запросов — профиль
// скачивал весь каталог автора страницами. Вкладка обязана обходиться одним
// запросом своего среза, а повторное открытие — нулём.

import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook as renderQueryHook, waitFor } from '@testing-library/react-native';

jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => '1' }));
jest.mock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => 1, useAuthStore: { getState: () => ({ authReady: true, isAuthenticated: Boolean('1'), userId: '1' }) } }));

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
  jest.clearAllMocks();
  mockFetchMyTravels.mockImplementation(async (params: any) =>
    page([params.page * 10], 65, params.publicationStatus?.[0] === 'draft' ? 'draft' : 'published') as any
  );
});

describe('useProfileTravelTabList', () => {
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
