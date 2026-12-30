import React, { forwardRef, useImperativeHandle } from 'react';
import { render, waitFor, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query';

import { useListTravelData, useRandomTravelData } from '@/components/listTravel/hooks/useListTravelData';
import { fetchTravels, fetchRandomTravels } from '@/api/travelListQueries';
import { markPublicStalePayload } from '@/utils/publicStaleCache';
import { resetAuthStoreForTests, useAuthStore } from '@/stores/authStore';
import { beginAuthPublication } from '@/utils/authTransition';
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope';

jest.mock('@/api/travelListQueries', () => ({
  fetchTravels: jest.fn(),
  fetchRandomTravels: jest.fn(),
}));

const createTravels = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, idx) => ({
    id: `${prefix}-${idx}`,
    title: `Travel ${prefix}-${idx}`,
  }));

type HarnessProps = {
  queryParams: Record<string, any>;
  search?: string;
  isQueryEnabled?: boolean;
  relaxCatalog?: boolean;
  numberedCatalogPage?: number;
  continuousCatalog?: boolean;
};

const TestHarness = forwardRef<any, HarnessProps>(
  ({ queryParams, search = '', isQueryEnabled = true, relaxCatalog, numberedCatalogPage, continuousCatalog }, ref) => {
    const hook = useListTravelData({
      queryParams,
      search,
      isQueryEnabled,
      relaxCatalog,
      numberedCatalogPage,
      continuousCatalog,
    });

    useImperativeHandle(ref, () => hook);
    return null;
  },
);

TestHarness.displayName = 'UseListTravelDataHarness';

const RandomHarness = forwardRef<any, HarnessProps>(
  ({ queryParams, search = '', isQueryEnabled = true }, ref) => {
    const hook = useRandomTravelData({
      queryParams,
      search,
      isQueryEnabled,
    });

    useImperativeHandle(ref, () => hook);
    return null;
  },
);

RandomHarness.displayName = 'UseRandomTravelDataHarness';

const renderWithClient = async (props: HarnessProps) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });

  const ref = React.createRef<any>();
  const ui = (
    <QueryClientProvider client={queryClient}>
      <TestHarness ref={ref} {...props} />
    </QueryClientProvider>
  );

  const utils = await render(ui);

  return {
    ref,
    queryClient,
    ...utils,
    async rerender(newProps: HarnessProps) {
      await utils.rerender(
        <QueryClientProvider client={queryClient}>
          <TestHarness ref={ref} {...newProps} />
        </QueryClientProvider>,
      );
    },
  };
};

describe('useListTravelData with infinite query', () => {
  beforeEach(() => {
    (fetchTravels as jest.Mock).mockReset();
    (fetchRandomTravels as jest.Mock).mockReset();
  });

  it.each([true, false])('waits for the initial text-search identity outcome and sends one query (verified=%s)', async verified => {
    resetAuthStoreForTests();
    const publication = beginAuthPublication('verification')!;
    const query = 'metravel-e2e-no-match-1582';
    (fetchTravels as jest.Mock).mockResolvedValue({ total: 0, data: [] });
    const view = await renderWithClient({ queryParams: { include_match_reason: 1 }, search: query, relaxCatalog: true });
    try {
      expect(view.ref.current.isInitialLoading).toBe(true);
      expect(view.ref.current.isEmpty).toBe(false);
      expect(fetchTravels).not.toHaveBeenCalled();
      // The raw store can become ready before the publication releases its barrier.
      await act(async () => { useAuthStore.setState({ authReady: true }); });
      expect(fetchTravels).not.toHaveBeenCalled();
      await act(async () => {
        if (!verified) publication.markVerificationUnavailable();
        publication.finish(verified);
      });
      await waitFor(() => expect(view.ref.current.isEmpty).toBe(true));
      expect(fetchTravels).toHaveBeenCalledTimes(1);
      const [page, , sentSearch, params, options] = (fetchTravels as jest.Mock).mock.calls[0];
      expect(page).toBe(0);
      expect(sentSearch).toBe(query);
      expect(options.relaxCatalog).toBe(true);
      if (verified) {
        expect(params.include_match_reason).toBe(1);
        expect(options.catalogMatchScopeKey).toBe(getCatalogMatchScopeKey());
      } else {
        expect(params).not.toHaveProperty('include_match_reason');
        expect(options).not.toHaveProperty('catalogMatchScopeKey');
      }
    } finally {
      await view.unmount();
      view.queryClient.clear();
      resetAuthStoreForTests();
    }
  });

  it('does not park a text search forever if initial auth storage never resolves', async () => {
    resetAuthStoreForTests();
    (fetchTravels as jest.Mock).mockResolvedValue({ total: 0, data: [] });
    const view = await renderWithClient({ queryParams: { include_match_reason: 1 }, search: 'legacy-query', relaxCatalog: true });
    try {
      expect(fetchTravels).not.toHaveBeenCalled();
      expect(view.ref.current.isInitialLoading).toBe(true);
      await waitFor(() => expect(view.ref.current.isEmpty).toBe(true), {timeout: 4_000});
      expect(fetchTravels).toHaveBeenCalledTimes(1);
      expect((fetchTravels as jest.Mock).mock.calls[0][2]).toBe('legacy-query');
      expect((fetchTravels as jest.Mock).mock.calls[0][3]).not.toHaveProperty('include_match_reason');
    } finally {
      await view.unmount();
      view.queryClient.clear();
      resetAuthStoreForTests();
    }
  });

  it('loads the first page on mount', async () => {
    (fetchTravels as jest.Mock).mockResolvedValueOnce({
      total: 24,
      data: createTravels('initial', 12),
    });

    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.isInitialLoading).toBe(false));
    expect(ref.current?.data).toHaveLength(12);
    expect(fetchTravels).toHaveBeenCalledTimes(1);

    await unmount();
    queryClient.clear();
  });

  it('isolates numbered catalogue windows from each other and the legacy infinite feed (#3790)', async () => {
    const fetchCatalog = jest.mocked(fetchTravels);
    fetchCatalog
      .mockResolvedValueOnce({ data: createTravels('second', 12), total: 36 })
      .mockResolvedValueOnce({ data: createTravels('first', 12), total: 36 })
      .mockResolvedValueOnce({ data: createTravels('filtered', 20), total: 36 });
    const h = await renderWithClient({ queryParams: {}, numberedCatalogPage: 2, relaxCatalog: true });
    try {
      await waitFor(() => expect(h.ref.current?.data[0]?.id).toBe('second-0'));
      expect(fetchCatalog).toHaveBeenNthCalledWith(1, 1, 12, '', {}, expect.anything());
      expect(h.ref.current?.hasMore).toBe(false);
      await act(async () => h.ref.current?.handleEndReached());
      expect(fetchCatalog).toHaveBeenCalledTimes(1);
      await h.rerender({ queryParams: {}, numberedCatalogPage: 1, relaxCatalog: true });
      await waitFor(() => expect(h.ref.current?.data[0]?.id).toBe('first-0'));
      expect(fetchCatalog).toHaveBeenNthCalledWith(2, 0, 12, '', {}, expect.anything());
      await h.rerender({ queryParams: { countries: [3] }, relaxCatalog: true });
      await waitFor(() => expect(h.ref.current?.data[0]?.id).toBe('filtered-0'));
      expect(fetchCatalog).toHaveBeenNthCalledWith(3, 0, 20, '', { countries: [3] }, expect.anything());
    } finally {
      await h.unmount();
      h.queryClient.clear();
    }
  });

  it('continues from the requested search page once and stops on a partial final window', async () => {
    const fetchCatalog = jest.mocked(fetchTravels);
    fetchCatalog
      .mockResolvedValueOnce({ data: createTravels('second', 12), total: 29 })
      .mockResolvedValueOnce({ data: createTravels('last', 5), total: 29 });
    const h = await renderWithClient({ queryParams: {}, numberedCatalogPage: 2, continuousCatalog: true });
    try {
      await waitFor(() => expect(h.ref.current?.data).toHaveLength(12));
      expect(h.ref.current?.hasMore).toBe(true);
      await act(async () => {
        h.ref.current?.handleEndReached();
        h.ref.current?.handleEndReached();
      });
      await waitFor(() => expect(h.ref.current?.data).toHaveLength(17));
      expect(h.ref.current?.data[12].id).toBe('last-0');
      expect(h.ref.current?.hasMore).toBe(false);
      await act(async () => h.ref.current?.handleEndReached());
      expect(fetchCatalog.mock.calls.map(call => call.slice(0, 2))).toEqual([[1, 12], [2, 12]]);
    } finally {
      await h.unmount();
      h.queryClient.clear();
    }
  });

  it('continues the first numbered search window in its original 12-route pages', async () => {
    jest.mocked(fetchTravels)
      .mockResolvedValueOnce({ data: createTravels('first', 12), total: 36 })
      .mockResolvedValueOnce({ data: createTravels('second', 12), total: 36 })
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce({ data: createTravels('third', 12), total: 36 });
    const h = await renderWithClient({ queryParams: {}, numberedCatalogPage: 1, continuousCatalog: true });
    try {
      await waitFor(() => expect(h.ref.current?.data).toHaveLength(12));
      await act(async () => h.ref.current?.handleEndReached());
      await waitFor(() => expect(h.ref.current?.data).toHaveLength(24));
      await act(async () => h.ref.current?.handleEndReached());
      await waitFor(() => expect(h.ref.current?.nextPageFailed).toBe(true));
      expect(h.ref.current.data).toHaveLength(24);
      expect(h.ref.current.hasMore).toBe(true);
      await act(async () => h.ref.current?.handleEndReached());
      await waitFor(() => expect(h.ref.current?.data).toHaveLength(36));
      expect(h.ref.current.nextPageFailed).toBe(false);
      expect(h.ref.current.hasMore).toBe(false);
      expect(jest.mocked(fetchTravels).mock.calls.map(call => call.slice(0, 2))).toEqual([[0, 12], [1, 12], [2, 12], [2, 12]]);
    } finally {
      await h.unmount();
      h.queryClient.clear();
    }
  });

  it('pins the first page stage and starts a new decision when the search changes', async () => {
    const filters = { month: [6] };
    const relaxation = { stage: 'light', strictCount: 0, removedFilterKeys: ['month'] };
    let resolveOldPage!: (result: Awaited<ReturnType<typeof fetchTravels>>) => void;
    const oldPage = new Promise<Awaited<ReturnType<typeof fetchTravels>>>((resolve) => {
      resolveOldPage = resolve;
    });
    const fetchCatalog = jest.mocked(fetchTravels);
    fetchCatalog
      .mockResolvedValueOnce({ data: createTravels('first', 12), total: 24, relaxation })
      .mockReturnValueOnce(oldPage)
      .mockResolvedValueOnce({ data: [], total: 0, relaxation: { stage: 'none', strictCount: 0, removedFilterKeys: [] } });
    const props = { queryParams: filters, search: 'Минск', relaxCatalog: true };
    const { ref, rerender, queryClient, unmount } = await renderWithClient(props);

    await waitFor(() => expect(ref.current?.relaxation).toEqual(relaxation));
    expect(fetchTravels).toHaveBeenCalledTimes(1);
    await act(async () => ref.current?.handleEndReached());
    await waitFor(() => expect(fetchTravels).toHaveBeenNthCalledWith(
      2, 1, expect.any(Number), 'Минск', filters, expect.objectContaining({ catalogStage: 'light' }),
    ));

    const oldSignal = fetchCatalog.mock.calls[1][4]?.signal;
    expect(oldSignal?.aborted).toBe(false);

    await rerender({ ...props, search: 'Брест' });
    await waitFor(() => expect(ref.current?.isEmpty).toBe(true));
    expect(fetchTravels).toHaveBeenNthCalledWith(
      3, 0, expect.any(Number), 'Брест', filters, expect.objectContaining({ catalogStage: undefined }),
    );
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => resolveOldPage({ data: [], total: 24, relaxation }));
    expect(ref.current?.relaxation?.stage).toBe('none');

    await unmount();
    queryClient.clear();
  });

  it('exposes stale metadata from a cached public page payload', async () => {
    const stalePage = markPublicStalePayload(
      {
        total: 1,
        data: createTravels('stale', 1),
      },
      {
        savedAt: '2026-06-25T10:00:00.000Z',
        sourceEndpoint: '/travels/?page=0',
      },
    );
    (fetchTravels as jest.Mock).mockResolvedValueOnce(stalePage);

    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.isInitialLoading).toBe(false));
    expect(ref.current?.data).toHaveLength(1);
    expect(ref.current?.staleContentMeta).toEqual({
      savedAt: '2026-06-25T10:00:00.000Z',
      sourceEndpoint: '/travels/?page=0',
    });

    await unmount();
    queryClient.clear();
  });

  it('fetches the next page when handleEndReached is called', async () => {
    (fetchTravels as jest.Mock)
      .mockResolvedValueOnce({
        total: 18,
        data: createTravels('page-0', 12),
      })
      .mockResolvedValueOnce({
        total: 18,
        data: createTravels('page-1', 6),
      });

    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.data).toHaveLength(12));

    await act(() => {
      ref.current?.handleEndReached();
    });

    await waitFor(() => expect(ref.current?.data).toHaveLength(18));
    expect(fetchTravels).toHaveBeenCalledTimes(2);

    await unmount();
    queryClient.clear();
  });

  it('preserves backend relevance order across paginated search results', async () => {
    (fetchTravels as jest.Mock)
      .mockResolvedValueOnce({
        total: 4,
        data: [
          { id: 'rank-9', title: 'First by backend relevance' },
          { id: 'rank-2', title: 'Second by backend relevance' },
        ],
      })
      .mockResolvedValueOnce({
        total: 4,
        data: [
          { id: 'rank-7', title: 'Third by backend relevance' },
          { id: 'rank-1', title: 'Fourth by backend relevance' },
        ],
      });

    const { ref, queryClient, unmount } = await renderWithClient({
      queryParams: {},
      search: '  минск  ',
    });

    await waitFor(() => expect(ref.current?.data).toHaveLength(2));
    expect(ref.current?.data.map((travel: { id: string }) => travel.id)).toEqual([
      'rank-9',
      'rank-2',
    ]);

    await act(() => {
      ref.current?.handleEndReached();
    });

    await waitFor(() => expect(ref.current?.data).toHaveLength(4));
    expect(ref.current?.data.map((travel: { id: string }) => travel.id)).toEqual([
      'rank-9',
      'rank-2',
      'rank-7',
      'rank-1',
    ]);
    expect(fetchTravels).toHaveBeenNthCalledWith(1, 0, expect.any(Number), 'минск', {}, expect.any(Object));
    expect(fetchTravels).toHaveBeenNthCalledWith(2, 1, expect.any(Number), 'минск', {}, expect.any(Object));

    await unmount();
    queryClient.clear();
  });

  it('stops pagination when a next page resolves empty', async () => {
    (fetchTravels as jest.Mock)
      .mockResolvedValueOnce({
        total: 60,
        data: createTravels('page-0', 20),
      })
      .mockResolvedValueOnce({
        total: 0,
        data: [],
      });

    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.data).toHaveLength(20));

    await act(() => {
      ref.current?.handleEndReached();
    });

    await waitFor(() => expect(fetchTravels).toHaveBeenCalledTimes(2));
    expect(ref.current?.data).toHaveLength(20);
    await waitFor(() => {
      expect(ref.current?.hasMore).toBe(false);
      expect(ref.current?.isNextPageLoading).toBe(false);
    });

    await act(() => {
      ref.current?.handleEndReached();
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ref.current?.data).toHaveLength(20);
    expect(fetchTravels).toHaveBeenCalledTimes(2);
    expect((fetchTravels as jest.Mock).mock.calls[1][0]).toBe(1);

    await unmount();
    queryClient.clear();
  });

  it('refetches when query params change', async () => {
    (fetchTravels as jest.Mock)
      .mockResolvedValueOnce({
        total: 12,
        data: createTravels('initial', 12),
      })
      .mockResolvedValueOnce({
        total: 4,
        data: createTravels('filtered', 4),
      });

    const { ref, rerender, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.data).toHaveLength(12));

    await rerender({ queryParams: { countries: [3] } });

    await waitFor(() => expect(ref.current?.data).toHaveLength(4));
    expect(fetchTravels).toHaveBeenCalledTimes(2);

    await unmount();
    queryClient.clear();
  });

  it('sets isEmpty when enabled and no items returned', async () => {
    (fetchTravels as jest.Mock).mockResolvedValueOnce({
      total: 0,
      data: [],
    });

    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.isInitialLoading).toBe(false));

    expect(ref.current?.data).toHaveLength(0);
    expect(ref.current?.isEmpty).toBe(true);

    await unmount();
    queryClient.clear();
  });

  // A disabled query can still be triggered manually, for example in roulette.
  it('a disabled query never reports isInitialLoading', async () => {
    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {}, isQueryEnabled: false });

    expect(ref.current?.isInitialLoading).toBe(false);
    expect(ref.current?.isEmpty).toBe(false);
    expect(fetchTravels).not.toHaveBeenCalled();

    await unmount();
    queryClient.clear();
  });

  it('handleRefresh invalidates query and refetches data', async () => {
    (fetchTravels as jest.Mock)
      .mockResolvedValueOnce({
        total: 12,
        data: createTravels('initial', 12),
      })
      .mockResolvedValueOnce({
        total: 1,
        data: createTravels('refetched', 1),
      })
      .mockResolvedValueOnce({
        total: 1,
        data: createTravels('refetched', 1),
      });

    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.data).toHaveLength(12));

    await act(async () => {
      await ref.current?.handleRefresh();
    });

    await waitFor(() => expect(ref.current?.data).toHaveLength(1));
    expect(fetchTravels).toHaveBeenCalledTimes(3);

    await unmount();
    queryClient.clear();
  });

  it('marks isError when fetchTravels rejects', async () => {
    (fetchTravels as jest.Mock).mockRejectedValueOnce(new Error('Network error'));

    const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.status).toBe('error'));
    expect(ref.current?.isError).toBe(true);

    await unmount();
    queryClient.clear();
  });

  describe('offline (paused query)', () => {
    afterEach(() => {
      onlineManager.setOnline(true);
    });

    // notifyManager отдаёт смену fetchStatus наблюдателю через setTimeout(0):
    // без этого флаша ассерты читают рендер ещё до паузы и проходят вхолостую.
    const refetchWhileOffline = async (ref: React.RefObject<any>, queryClient: QueryClient) => {
      onlineManager.setOnline(false);
      await act(async () => {
        void ref.current?.refetch();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(queryClient.getQueryCache().getAll()[0]?.state.fetchStatus).toBe('paused');
    };

    it('reports a paused first load without data as isError and resumes when online', async () => {
      onlineManager.setOnline(false);
      (fetchTravels as jest.Mock).mockResolvedValueOnce({
        data: createTravels('online', 2),
        total: 2,
      });

      const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });

      await waitFor(() => expect(ref.current?.isError).toBe(true));
      expect(ref.current?.status).toBe('pending');
      expect(ref.current?.isEmpty).toBe(false);
      expect(fetchTravels).not.toHaveBeenCalled();

      await act(() => {
        onlineManager.setOnline(true);
      });

      await waitFor(() => expect(ref.current?.data).toHaveLength(2));
      expect(ref.current?.isError).toBe(false);

      await unmount();
      queryClient.clear();
    });

    it('keeps cached items without an error while a refetch is paused', async () => {
      (fetchTravels as jest.Mock).mockResolvedValueOnce({
        data: createTravels('cached', 3),
        total: 3,
      });

      const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });
      await waitFor(() => expect(ref.current?.data).toHaveLength(3));

      await refetchWhileOffline(ref, queryClient);

      expect(fetchTravels).toHaveBeenCalledTimes(1);
      expect(ref.current?.data).toHaveLength(3);
      expect(ref.current?.isError).toBe(false);

      await unmount();
      queryClient.clear();
    });

    it('keeps a cached empty result as isEmpty, not isError, while a refetch is paused', async () => {
      (fetchTravels as jest.Mock).mockResolvedValueOnce({ data: [], total: 0 });

      const { ref, queryClient, unmount } = await renderWithClient({ queryParams: {} });
      await waitFor(() => expect(ref.current?.isEmpty).toBe(true));

      await refetchWhileOffline(ref, queryClient);

      expect(fetchTravels).toHaveBeenCalledTimes(1);
      expect(ref.current?.isError).toBe(false);
      expect(ref.current?.isEmpty).toBe(true);

      await unmount();
      queryClient.clear();
    });
  });
});

const renderRandomWithClient = async (props: HarnessProps) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });

  const ref = React.createRef<any>();
  const ui = (
    <QueryClientProvider client={queryClient}>
      <RandomHarness ref={ref} {...props} />
    </QueryClientProvider>
  );

  const utils = await render(ui);

  return {
    ref,
    queryClient,
    ...utils,
  };
};

describe('useRandomTravelData', () => {
  beforeEach(() => {
    (fetchRandomTravels as jest.Mock).mockReset();
  });

  it('loads the first random page on mount', async () => {
    (fetchRandomTravels as jest.Mock).mockResolvedValueOnce({
      total: 3,
      data: createTravels('rnd', 3),
    });

    const { ref, queryClient, unmount } = await renderRandomWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.isInitialLoading).toBe(false));
    expect(ref.current?.data).toHaveLength(3);
    expect(fetchRandomTravels).toHaveBeenCalledTimes(1);

    await unmount();
    queryClient.clear();
  });

  // #2375: рулетка держит запрос выключенным и запускает его `refetch()` по кнопке —
  // «пусто» считается по завершённому запросу, а не по `isQueryEnabled`.
  it('isQueryEnabled:false — successful empty refetch sets isEmpty, nothing is fetched on mount', async () => {
    (fetchRandomTravels as jest.Mock).mockResolvedValueOnce({ total: 0, data: [] });

    const { ref, queryClient, unmount } = await renderRandomWithClient({ queryParams: {}, isQueryEnabled: false });

    expect(fetchRandomTravels).not.toHaveBeenCalled();
    expect(ref.current?.isEmpty).toBe(false);

    await act(async () => {
      await ref.current?.refetch();
    });

    await waitFor(() => expect(ref.current?.isEmpty).toBe(true));
    expect(fetchRandomTravels).toHaveBeenCalledTimes(1);
    expect(ref.current?.data).toHaveLength(0);
    expect(ref.current?.isError).toBe(false);

    await unmount();
    queryClient.clear();
  });

  it('isQueryEnabled:false — failed refetch is an error, not an empty result', async () => {
    (fetchRandomTravels as jest.Mock).mockRejectedValueOnce(new Error('network'));

    const { ref, queryClient, unmount } = await renderRandomWithClient({ queryParams: {}, isQueryEnabled: false });

    await act(async () => {
      await ref.current?.refetch();
    });

    await waitFor(() => expect(ref.current?.isError).toBe(true));
    expect(ref.current?.isEmpty).toBe(false);

    await unmount();
    queryClient.clear();
  });

  it('sets isEmpty when backend returns no random items', async () => {
    (fetchRandomTravels as jest.Mock).mockResolvedValueOnce({
      total: 0,
      data: [],
    });

    const { ref, queryClient, unmount } = await renderRandomWithClient({ queryParams: {} });

    await waitFor(() => expect(ref.current?.isInitialLoading).toBe(false));
    expect(ref.current?.data).toHaveLength(0);
    expect(ref.current?.isEmpty).toBe(true);

    await unmount();
    queryClient.clear();
  });
});
