import { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryObserverResult } from '@tanstack/react-query';
import { fetchTravels, fetchRandomTravels, type CatalogPageStage } from '@/api/travelListQueries';
import { queryKeys } from '@/api/queryKeys';
import { blockHiddenCount, isLastPageEmptiedByBlock, servedPageLength } from '@/api/blockSensitiveShapes';
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope, subscribeNoCatalogMatchScope } from '@/utils/catalogMatchScope';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { useAuthStore } from '@/stores/authStore';
import { isAuthPublicationInProgress, subscribeAuthTransition } from '@/utils/authTransition';

import type { Travel } from '@/types/types';
import {
  PER_PAGE,
  STALE_TIME,
  GC_TIME,
  QUERY_CONFIG,
} from '../utils/listTravelConstants';
import { normalizeApiResponse, deduplicateTravels } from '../utils/listTravelHelpers';
import { SEARCH_CATALOG_PAGE_SIZE } from '../searchCatalogPage';
import { safeJsonParseString } from '@/utils/safeJsonParse';
import {
  getPublicStalePayloadMeta,
  type PublicStalePayloadMeta,
} from '@/utils/publicStaleCache';

const initialMatchWaitMs = 2_000;
const notPending = () => false;
const ordinaryListReady = () => true;
const readAuthReady = () => useAuthStore.getState().authReady;

export interface UseListTravelDataProps {
  queryParams: Record<string, any>;
  search: string;
  isQueryEnabled: boolean;
  relaxCatalog?: boolean;
  /** 1-based page from the validated web catalogue document, never a filter. */
  numberedCatalogPage?: number;
  /** Keep page 1 SSR query/window, but allow continuation on mobile web (#4373). */
  continueFirstCatalogPage?: boolean;
}

type TravelListPage = Awaited<ReturnType<typeof fetchTravels>>;

export interface UseListTravelDataReturn {
  data: Travel[];
  total: number;
  relaxation?: TravelListPage['relaxation'];
  hasMore: boolean;
  loadedPageCount: number;
  paginationIdentity: readonly unknown[];
  nextPageFailed: boolean;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  status: string;
  isInitialLoading: boolean;
  isNextPageLoading: boolean;
  isEmpty: boolean;
  staleContentMeta: PublicStalePayloadMeta | null;
  refetch: () => Promise<QueryObserverResult<InfiniteData<TravelListPage>, Error>>;
  handleEndReached: () => void;
  handleRefresh: () => void;
  isRefreshing: boolean;
}

const resolveStableTotal = (pages: unknown[]): number => {
  if (!Array.isArray(pages)) return 0;
  for (let index = pages.length - 1; index >= 0; index -= 1) {
    const page = pages[index];
    const rawTotal = page && typeof page === 'object' ? (page as { total?: unknown }).total : undefined;
    const total = typeof rawTotal === 'number' ? rawTotal : Number(rawTotal);
    if (Number.isFinite(total) && total >= 0) return total + blockHiddenCount(page);
  }
  return 0;
};

type TravelPageParam = number | { page: number; catalogStage: CatalogPageStage };

const getNextTravelPage = (lastPage: TravelListPage, allPages: TravelListPage[]): TravelPageParam | undefined => {
  const total = resolveStableTotal(allPages);
  if (!total) return undefined;
  const loaded = allPages.reduce<number>((sum, page) => sum + servedPageLength(page), 0);
  if (loaded >= total) return undefined;
  // Пустой ответ сервера — конец выдачи; пустая после блокировки автора
  // страница — нет (`servedPageLength` считает и вырезанное).
  if (servedPageLength(lastPage) === 0) return undefined;
  const stage = allPages[0]?.relaxation?.stage;
  return stage && stage !== 'none' ? { page: allPages.length, catalogStage: stage } : allPages.length;
};

type FetchFn = (
  page: number,
  perPage: number,
  search: string,
  params: Record<string, any>,
  options: NonNullable<Parameters<typeof fetchTravels>[4]>,
) => Promise<TravelListPage>;

interface BaseTravelDataConfig {
  queryKeyPrefix: string;
  fetchFn: FetchFn;
}

function useBaseTravelData(
  { queryParams, search, isQueryEnabled, relaxCatalog = false, numberedCatalogPage, continueFirstCatalogPage = false }: UseListTravelDataProps,
  { queryKeyPrefix, fetchFn }: BaseTravelDataConfig,
): UseListTravelDataReturn {
  const queryClient = useQueryClient();
  const owner = useQueryOwner();
  const wantsProof = queryParams.include_match_reason === 1;
  const matchScopeKey = useSyncExternalStore(wantsProof ? subscribeCatalogMatchScope : subscribeNoCatalogMatchScope,
    wantsProof ? getCatalogMatchScopeKey : getNoCatalogMatchScope, getNoCatalogMatchScope);
  const freshProof = wantsProof && matchScopeKey !== null;
  // #2908: a deep-linked text search mounted before auth restoration used to
  // issue the unproved list and then the same query again with lexical proof.
  // Ordinary lists stay eager. Once the first auth resolution settles (even
  // if identity verification failed), the public path may load without proof.
  // Do not wait indefinitely on a stalled native/storage boot: the regular
  // transport continues to enforce its owner/public verification barrier.
  const authReady = useSyncExternalStore(wantsProof ? subscribeCatalogMatchScope : subscribeNoCatalogMatchScope,
    wantsProof ? readAuthReady : ordinaryListReady, wantsProof ? notPending : ordinaryListReady);
  const publicationPending = useSyncExternalStore(wantsProof ? subscribeAuthTransition : subscribeNoCatalogMatchScope,
    wantsProof ? isAuthPublicationInProgress : notPending, notPending);
  const [initialAuthSettled, setInitialAuthSettled] = useState(wantsProof && authReady);
  const [initialMatchWaitExpired, setInitialMatchWaitExpired] = useState(false);
  const awaitingInitialMatch = wantsProof && !initialAuthSettled && !initialMatchWaitExpired && (!authReady || publicationPending);
  useEffect(() => {
    if (wantsProof && authReady && !publicationPending && !initialAuthSettled) setInitialAuthSettled(true);
  }, [wantsProof, authReady, publicationPending, initialAuthSettled]);
  useEffect(() => {
    if (!awaitingInitialMatch) return;
    const timer = setTimeout(() => setInitialMatchWaitExpired(true), initialMatchWaitMs);
    return () => clearTimeout(timer);
  }, [awaitingInitialMatch]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isNumbered = numberedCatalogPage !== undefined;
  const perPage = isNumbered ? SEARCH_CATALOG_PAGE_SIZE : PER_PAGE;

  const queryParamsStringified = useMemo(() => {
    const sorted = Object.keys(queryParams)
      .filter(key => key !== 'include_match_reason' || freshProof)
      .sort()
      .reduce<Record<string, any>>((acc, key) => {
        acc[key] = queryParams[key];
        return acc;
      }, {});
    return JSON.stringify(sorted);
  }, [queryParams, freshProof]);

  const queryKey = useMemo(
    () => [
      queryKeyPrefix,
      {
        perPage,
        ...(isNumbered ? { numberedCatalogPage } : {}),
        search: search.trim(),
        params: queryParamsStringified,
        owner,
        ...(freshProof ? { matchScopeKey } : {}),
        ...(relaxCatalog ? { relaxation: 'auto' } : {}),
      },
    ],
    [queryKeyPrefix, search, queryParamsStringified, owner, relaxCatalog, perPage, isNumbered, numberedCatalogPage, freshProof, matchScopeKey],
  );

  const queryParamsForFetch = useMemo(
    () => safeJsonParseString(queryParamsStringified, {}),
    [queryParamsStringified],
  );

  const {
    data,
    status,
    fetchStatus,
    isFetching,
    isLoading,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => {
      const page = typeof pageParam === 'number' ? pageParam : pageParam.page;
      const catalogStage = typeof pageParam === 'number' ? undefined : pageParam.catalogStage;
      return fetchFn(page, perPage, search.trim(), queryParamsForFetch, { signal, relaxCatalog, catalogStage, ...(freshProof ? { catalogMatchScopeKey: matchScopeKey } : {}) });
    },
    enabled: isQueryEnabled && !awaitingInitialMatch,
    initialPageParam: ((numberedCatalogPage ?? 1) - 1) as TravelPageParam,
    getNextPageParam: isNumbered && !(numberedCatalogPage === 1 && continueFirstCatalogPage)
      ? () => undefined
      : getNextTravelPage,
    // Lexical evidence is fresh and owner-keyed in memory, never retained after observation.
    ...(freshProof ? { retry: false } : {}),
    staleTime: freshProof ? 0 : STALE_TIME.TRAVELS,
    gcTime: freshProof ? 0 : GC_TIME.TRAVELS,
    refetchOnMount: freshProof ? 'always' : QUERY_CONFIG.REFETCH_ON_MOUNT,
    refetchOnWindowFocus: QUERY_CONFIG.REFETCH_ON_WINDOW_FOCUS,
  });

  const isInvalidated = useSyncExternalStore(
    useCallback((notify) => queryClient.getQueryCache().subscribe(notify), [queryClient]),
    useCallback(() => queryClient.getQueryState(queryKey)?.isInvalidated === true, [queryClient, queryKey]),
    () => false,
  );

  const normalizedPages = useMemo(() => {
    if (!data?.pages?.length) return [];
    return data.pages.map((page) => normalizeApiResponse(page));
  }, [data]);

  const combinedTravels = useMemo(() => {
    if (!normalizedPages.length) return [];
    const flattened = normalizedPages.flatMap((page) => page.items);
    return deduplicateTravels(flattened);
  }, [normalizedPages]);

  const hiddenCount = data?.pages.reduce((sum, page) => sum + blockHiddenCount(page), 0) ?? 0;
  const total = hiddenCount > 0
    ? (hasNextPage || isNumbered)
      ? Math.max(combinedTravels.length, resolveStableTotal(data?.pages ?? []) - hiddenCount)
      : combinedTravels.length
    : normalizedPages.length > 0 ? normalizedPages[0].total : 0;
  const staleContentMeta = useMemo(() => {
    if (!data?.pages?.length) return null;
    for (const page of data.pages) {
      const meta = getPublicStalePayloadMeta(page);
      if (meta) return meta;
    }
    return null;
  }, [data?.pages]);
  const hasAnyItems = combinedTravels.length > 0;
  const hasMore = Boolean(hasNextPage);
  // Без сети первый запрос не падает, а паркуется (`networkMode: 'online'`,
  // utils/reactQueryConfig.ts): status остаётся 'pending', fetchStatus —
  // 'paused', и isLoading/isError/isEmpty все ложны — экран показывал
  // «0 путешествий» над пустотой. Пауза без данных — сбой загрузки: UI отдаёт
  // «Нет подключения» с «Повторить», а запрос сам доедет, когда сеть вернётся.
  // Это также относится к догрузке страницы после блока без видимых карточек.
  // После подтверждённой записи invalidated cache уже не доказывает текущее
  // состояние: даже старые карточки/пустой ответ уступают offline/retry UI.
  const isLoadPaused = fetchStatus === 'paused' && (isInvalidated || (!hasAnyItems && (status === 'pending' || hasMore)));

  // Страницы без видимых карточек при `hasNextPage` — блокировка автора
  // вырезала всё загруженное, и слой блокировок уже догружает следующую.
  const isAwaitingInitialMatch = isQueryEnabled && awaitingInitialMatch;
  const isInitialLoading = !isLoadPaused && !hasAnyItems && (isAwaitingInitialMatch || isLoading || (status === 'success' && hasMore));
  const isNextPageLoading = isFetchingNextPage;
  // «Пусто» — факт завершённого запроса: успех без единого элемента. Признак
  // `isQueryEnabled` сюда не входит (#2375): рулетка держит запрос выключенным и
  // запускает его `refetch()` по кнопке, и с `isQueryEnabled && …` её пустая выдача
  // была недостижима. Выключенный запрос без данных остаётся `pending` и сам по
  // себе «пусто» не даёт; ошибка (`status === 'error'`) — тоже не пусто.
  const isEmpty =
    status === 'success' &&
    !isAwaitingInitialMatch &&
    !isLoadPaused &&
    !isFetching &&
    !isLoading &&
    !isFetchingNextPage &&
    !hasMore &&
    !hasAnyItems;

  const handleEndReached = useCallback(() => {
    if (!hasMore) return;
    if (isFetchingNextPage) return;
    if (isFetching && !hasAnyItems) return;
    void fetchNextPage(continueFirstCatalogPage ? { cancelRefetch: false } : undefined);
  }, [hasMore, isFetchingNextPage, fetchNextPage, isFetching, hasAnyItems, continueFirstCatalogPage]);

  // Рулетка запускает выключенный запрос вручную. Guard не догружает фоновые
  // ленты, поэтому ручной вызов сам ждёт замену вырезанных страниц перед тем,
  // как вернуть карточки вызывающему (в том числе при гостевом fallback).
  const refetchVisiblePages = useCallback(async () => {
    let result = await refetch();
    while (!isNumbered && result.isSuccess && isLastPageEmptiedByBlock(result.data) &&
      getNextTravelPage(result.data.pages[result.data.pages.length - 1], result.data.pages) !== undefined) {
      result = await fetchNextPage({ cancelRefetch: false });
    }
    return result;
  }, [refetch, fetchNextPage, isNumbered]);

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey });
      await refetchVisiblePages();
    } finally {
      setIsRefreshing(false);
    }
  }, [queryClient, queryKey, refetchVisiblePages]);

  return {
    data: combinedTravels,
    total,
    relaxation: data?.pages[0]?.relaxation,
    hasMore,
    loadedPageCount: data?.pages.length ?? 0,
    paginationIdentity: queryKey,
    nextPageFailed: isFetchNextPageError,
    isLoading: isAwaitingInitialMatch || isLoading,
    isFetching,
    isError: status === 'error' || isLoadPaused,
    status,
    isInitialLoading,
    isNextPageLoading,
    isEmpty,
    staleContentMeta,
    refetch: refetchVisiblePages,
    handleEndReached,
    handleRefresh,
    isRefreshing,
  };
}

export function useListTravelData(props: UseListTravelDataProps): UseListTravelDataReturn {
  return useBaseTravelData(props, {
    queryKeyPrefix: queryKeys.travels()[0],
    fetchFn: fetchTravels,
  });
}

export function useRandomTravelData(props: UseListTravelDataProps): UseListTravelDataReturn {
  return useBaseTravelData(props, {
    queryKeyPrefix: queryKeys.randomTravels()[0],
    fetchFn: fetchRandomTravels,
  });
}
