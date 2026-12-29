import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useLayoutEffect } from 'react';
import { Platform } from 'react-native';
import { notifyManager, useInfiniteQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { queryKeys } from '@/api/queryKeys';
import { blockHiddenCount, servedPageLength } from '@/api/blockSensitiveShapes';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { useAuthStore } from '@/stores/authStore';
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore';
import { getAuthTransitionRevision, isAuthPublicationInProgress, isAuthTransitionBlocked, needsAuthIdentityProof, subscribeAuthTransition } from '@/utils/authTransition';
import { deleteTravel, fetchMyTravels, unwrapMyTravelsPayload } from '@/api/travelsApi';
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest';
import type { Travel } from '@/types/types';
import { normalizeToTravel } from '@/components/profile/travelNormalize';
import { confirmAction } from '@/utils/confirmAction';
import type { TravelEngagementStats } from '@/utils/travelEngagementStats'
import { showToastMessage } from '@/utils/toast'
import { translate as i18nT } from '@/i18n'
import { isOfflineLikeError, isTimeoutError } from '@/api/clientErrors'
import { AuthorCollectionOperationScope, type AuthorCollectionOperation, type AuthorCollectionScope } from '@/utils/authorCollectionOperationScope';
import { DRAFT_PUBLICATION_STATUSES, isTravelDraft } from '@/utils/travelPublicationStatus'


// Native and browser effects commit before user interaction. SSR has no
// operations to own and must not schedule layout effects.
const useCommitLayoutEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect;

interface UseMyTravelsArgs {
  userId?: string | null;
  perPage: number;
  includeDrafts?: boolean;
  /**
   * Серверный фильтр по статусу публикации (`where.publication_status`).
   * Задан — список приходит уже отфильтрованным; разбивку вкладок такой
   * экземпляр не считает, она принадлежит общему списку автора.
   */
  publicationStatus?: readonly string[];
  query?: string;
  sort?: 'updated_desc';
  probeDraftsCount?: boolean;
  /**
   * Общее число маршрутов автора. `null` — счётчик потерян сбоем запроса: это
   * не ноль, и потребитель обязан отличать его от «маршрутов нет» (#1871).
   */
  onTotalChange?: (total: number | null) => void;
}

export interface TravelPublicationCounts {
  published: number;
  drafts: number;
}

export interface UseMyTravelsResult {
  myTravels: Travel[];
  lastPageItems?: Travel[];
  engagementSummary: TravelEngagementStats | null;
  /**
   * Сколько у автора опубликованных и черновиков ВСЕГО, а не в загруженных
   * страницах. null — разбивка недоступна; какой именно случай, говорит
   * `publicationCountsUnavailable`.
   */
  publicationCounts: TravelPublicationCounts | null;
  /**
   * true — запрос за разбивкой упал либо клиентская блокировка сделала
   * неполный серверный снимок несогласованным. Отделяет от «ещё не загружено»:
   * оба состояния дают `publicationCounts === null`, но сбой обязан показывать
   * «—», а не прятать счётчик (#1871).
   */
  publicationCountsUnavailable: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  removingTravelId: number | null;
  hasMore: boolean;
  /** Текст ошибки первой страницы. null — данные актуальны либо ещё грузятся. */
  error: string | null;
  /** Ошибка догрузки при сохранённых карточках; принадлежит текущей области. */
  nextPageError: string | null;
  retryNextPage: () => Promise<void>;
  load: (options?: { afterDelete?: boolean }) => Promise<void>;
  loadMore: () => Promise<void>;
  /** true — маршрут удалён (или его уже не было на сервере). false — отмена или сбой. */
  remove: (travelId: number) => Promise<boolean>;
}

const toDecrementedMetric = (current: number | null | undefined, delta: number | null | undefined) => {
  if (current == null) return current ?? null
  return Math.max(0, current - (delta ?? 0))
}

const decrementSummaryByTravel = (
  current: TravelEngagementStats | null,
  travel: Travel | undefined
): TravelEngagementStats | null => {
  if (!current || !travel?.engagementStats) return current

  return {
    favoritesCount: toDecrementedMetric(current.favoritesCount, travel.engagementStats.favoritesCount),
    wishlistCount: toDecrementedMetric(current.wishlistCount, travel.engagementStats.wishlistCount),
    visitedCount: toDecrementedMetric(current.visitedCount, travel.engagementStats.visitedCount),
    plannedCount: toDecrementedMetric(current.plannedCount, travel.engagementStats.plannedCount),
  }
}

const getDeleteErrorCopy = (error: unknown) => {
  const errorStatus =
    error && typeof error === 'object' && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : null
  const message = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase()

  if (
    errorStatus === 404 ||
    message.includes('404') ||
    message.includes('not found')
  ) {
    return {
      isAlreadyDeleted: true,
      title: i18nT('shared:hooks.useMyTravels.marshrut_uzhe_udalen_ec82e839'),
      description: i18nT('shared:hooks.useMyTravels.obnovili_spisok_chtoby_sinhronizirovat_profi_e7550431'),
    }
  }

  if (errorStatus === 403 || message.includes('403') || message.includes('forbidden')) {
    return {
      isAlreadyDeleted: false,
      title: i18nT('shared:hooks.useMyTravels.net_dostupa_ca0e6d55'),
      description: i18nT('shared:hooks.useMyTravels.u_vas_net_prav_dlya_udaleniya_etogo_marshrut_40c0e5b8'),
    }
  }

  if (isTimeoutError(error)) {
    return {
      isAlreadyDeleted: false,
      title: i18nT('shared:hooks.useMyTravels.prevysheno_vremya_ozhidaniya_e93ccac1'),
      description: i18nT('shared:hooks.useMyTravels.proverte_internet_i_poprobuyte_snova_79ec3064'),
    }
  }

  if (isOfflineLikeError(error)) {
    return {
      isAlreadyDeleted: false,
      title: i18nT('shared:hooks.useMyTravels.problema_s_podklyucheniem_8bad85c4'),
      description: i18nT('shared:hooks.useMyTravels.proverte_internet_i_poprobuyte_snova_79ec3064'),
    }
  }

  return {
    isAlreadyDeleted: false,
    title: i18nT('shared:hooks.useMyTravels.ne_udalos_udalit_marshrut_de4a9f1c'),
    description: error instanceof Error && error.message ? error.message : i18nT('shared:hooks.useMyTravels.poprobuyte_pozzhe_c0c8a2b5'),
  }
}

// Пустой список и недоступный сервер — разные вещи. Без этого 5xx на
// /api/travels/ показывал пользователю «маршрутов нет» вместо ошибки: fetchMyTravels
// без throwOnError глотал сбой и возвращал [], а состояния ошибки у хука не было.
const getLoadErrorMessage = (error: unknown) => {
  if (isTimeoutError(error)) {
    return i18nT('shared:hooks.useMyTravels.prevysheno_vremya_ozhidaniya_e93ccac1')
  }
  if (isOfflineLikeError(error)) {
    return i18nT('errorsStatic:api.client.offline')
  }
  if (error instanceof Error && error.message) return error.message
  return i18nT('errorsStatic:api.common.unknownError')
}

/**
 * Результат счётчика черновиков: число либо `'failed'` — запрос упал. `null`
 * на месте вызова означает «не запрашивали» и в сам тип не входит.
 */
type DraftsCountProbe = number | 'failed';

// Черновики считает сервер: вкладки «Опубл.» и «Черновики» показывали разбивку
// первой страницы (15 + 5 при 365 маршрутах), потому что классификация шла по
// загруженным элементам. Просим у API только count по черновиковым статусам —
// perPage=1 не тянет список, а опубликованные выводим вычитанием из общего
// количества, чтобы сумма вкладок всегда сходилась со счётчиком «Маршруты».
const fetchDraftTravelsCount = async (userId: string | number, signal: AbortSignal, beforeFetch: () => void): Promise<DraftsCountProbe> => {
  try {
    const payload = await fetchMyTravels({
      user_id: userId,
      page: 1,
      perPage: 1,
      includeDrafts: true,
      publicationStatus: DRAFT_PUBLICATION_STATUSES,
      throwOnError: true,
      signal, beforeFetch,
    });
    return unwrapMyTravelsPayload(payload).total;
  } catch {
    // Счётчик — украшение вкладки: его сбой не должен ломать загрузку списка,
    // но и молчать о нём нельзя, иначе «упал» неотличим от «ещё не загружен».
    return 'failed';
  }
};

const toPublicationCounts = (
  total: number,
  draftsCount: DraftsCountProbe | null,
): TravelPublicationCounts | null => {
  if (typeof draftsCount !== 'number') return null;
  const drafts = Math.min(Math.max(0, draftsCount), total);
  return { published: Math.max(0, total - drafts), drafts };
};

interface AuthorTravelsPage {
  items: Travel[];
  total: number;
  engagementSummary: TravelEngagementStats | null;
  draftsCount: DraftsCountProbe | null;
}

type AuthorTravelsData = InfiniteData<AuthorTravelsPage, number>;

const flattenTravels = (pages: AuthorTravelsPage[]): Travel[] => {
  const seen = new Set<string>();
  return pages.flatMap((page) => page.items).filter((travel) => {
    const id = String(travel.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
};

/** Local overlay before acknowledgement; this never mutates the owner's
 * durable query data. Also used once after an accepted server response. */
const withoutAuthorTravel = (data: AuthorTravelsData | undefined, travelId: number): AuthorTravelsData | undefined => {
  const deletedTravel = data && flattenTravels(data.pages).find(travel => travel.id === travelId);
  if (!data || !deletedTravel) return data;
  return {
    ...data,
    pages: data.pages.map(page => ({
      ...page,
      items: page.items.filter(travel => travel.id !== travelId),
      total: Math.max(0, page.total - 1),
      engagementSummary: decrementSummaryByTravel(page.engagementSummary, deletedTravel),
      draftsCount: typeof page.draftsCount === 'number' && isTravelDraft(deletedTravel)
        ? Math.max(0, page.draftsCount - 1) : page.draftsCount,
    })),
  };
};

const servedAuthorTotal = (pages: AuthorTravelsPage[]) => {
  const lastPage = pages.at(-1);
  return lastPage
    ? lastPage.total + blockHiddenCount(lastPage) || pages.reduce((total, page) => total + servedPageLength(page), 0)
    : 0;
};

const hasNextAuthorPage = (pages: AuthorTravelsPage[]) => {
  const lastPage = pages.at(-1);
  return Boolean(lastPage && servedPageLength(lastPage) > 0 &&
    flattenTravels(pages).length + pages.reduce((total, page) => total + blockHiddenCount(page), 0) < servedAuthorTotal(pages));
};

const authorTotal = (pages: AuthorTravelsPage[]) => {
  const visibleCount = flattenTravels(pages).length;
  const hiddenCount = pages.reduce((total, page) => total + blockHiddenCount(page), 0);
  // The common author-block guard decrements each page's total independently.
  // Pagination follows served rows; the UI count excludes every hidden page.
  return hiddenCount > 0 && !hasNextAuthorPage(pages)
    ? visibleCount
    : Math.max(visibleCount, servedAuthorTotal(pages) - hiddenCount);
};

export function useMyTravels({
  userId, perPage, includeDrafts = false, publicationStatus, query: search,
  sort, probeDraftsCount = true, onTotalChange,
}: UseMyTravelsArgs): UseMyTravelsResult {
  const queryClient = useQueryClient();
  const owner = useQueryOwner();
  const transitionRevision = useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0);
  const sessionMark = useSyncExternalStore(subscribeSessionWriteMark, getSessionWriteMark, () => 0);
  const targetUser = userId?.trim() || null;
  const viewerReady = !isAuthTransitionBlocked() && (!includeDrafts || Boolean(owner));
  const isSelection = Boolean(search?.trim() || sort);
  const publicationStatusKey = JSON.stringify([...new Set(publicationStatus ?? [])].sort());
  const publicationFilter = useMemo<readonly string[] | undefined>(() => {
    const statuses = JSON.parse(publicationStatusKey) as string[];
    return statuses.length ? statuses : undefined;
  }, [publicationStatusKey]);
  const queryKey = useMemo(() => queryKeys.authorTravels(owner, targetUser, {
    perPage, includeDrafts, publicationStatus: publicationFilter, query: search, sort,
  }), [owner, targetUser, perPage, includeDrafts, publicationFilter, search, sort]);
  const scope = useMemo(() => JSON.stringify(queryKey), [queryKey]);
  const currentScopeRef = useRef(scope);
  const mountedRef = useRef(false);
  useCommitLayoutEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Requested slices stay enabled while mounted, including a blurred profile.
  // An unvisited slice has an observer but never starts a list/count request.
  const [activation, setActivation] = useState<{ owner: string | null; scopes: Set<string> }>(
    () => ({ owner, scopes: new Set() }),
  );
  useEffect(() => {
    setActivation((current) => current.owner === owner ? current : { owner, scopes: new Set() });
  }, [owner]);
  const activated = activation.owner === owner && activation.scopes.has(scope);
  const [refreshing, setRefreshing] = useState<AuthorCollectionOperation | null>(null);
  const [paginationStopped, setPaginationStopped] = useState<Map<string, { query: unknown; error: unknown }>>(() => new Map());
  const [removing, setRemoving] = useState<(AuthorCollectionOperation & { id: number; session: SettingsOwnerScope; mark: number }) | null>(null);
  const loadInFlightRef = useRef<{ token: AuthorCollectionOperation; promise: Promise<void> } | null>(null);
  // The operation coordinator belongs to this mounted hook, not to an evictable memo cache.
  const [operationScope] = useState(() => new AuthorCollectionOperationScope());

  const query = useInfiniteQuery<AuthorTravelsPage, Error, AuthorTravelsData, typeof queryKey, number>({
    queryKey,
    enabled: Boolean(targetUser && activated && viewerReady),
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }): Promise<AuthorTravelsPage> => {
      const beforeFetch = () => {
        const auth = useAuthStore.getState();
        const actualOwner = auth.isAuthenticated ? auth.userId : null;
        if (signal.aborted || isAuthTransitionBlocked() || transitionRevision !== getAuthTransitionRevision() ||
            sessionMark !== getSessionWriteMark() || actualOwner !== owner || (includeDrafts && !owner)) {
          throw Object.assign(new Error('Author collection session changed'), { name: 'AbortError' });
        }
      };
      beforeFetch();
      const [payload, draftsCount] = await Promise.all([
        fetchMyTravels({
          user_id: targetUser!, page: pageParam, perPage, includeDrafts,
          publicationStatus: publicationFilter, throwOnError: true, signal, beforeFetch,
          ...(search ? { query: search } : {}),
          ...(sort ? { sort } : {}),
        }),
        pageParam === 1 && includeDrafts && !publicationFilter && !isSelection && probeDraftsCount
          ? fetchDraftTravelsCount(targetUser!, signal, beforeFetch)
          : Promise.resolve<DraftsCountProbe | null>(null),
      ]);
      beforeFetch();
      const { items, total, engagementSummary } = unwrapMyTravelsPayload(payload);
      return { items: items.map(normalizeToTravel), total, engagementSummary, draftsCount };
    },
    getNextPageParam: (_lastPage, pages, lastPageParam) =>
      hasNextAuthorPage(pages) ? lastPageParam + 1 : undefined,
    retry: false,
    staleTime: 5 * 60 * 1000,
    ...(isSelection ? { gcTime: 0 } : {}),
    refetchOnMount: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => { if (!viewerReady) void queryClient.cancelQueries({ queryKey, exact: true }); }, [viewerReady, queryClient, queryKey]);
  const currentQuery = queryClient.getQueryCache().find({ queryKey, exact: true });
  useCommitLayoutEffect(() => {
    currentScopeRef.current = scope;
    operationScope.observe(scope, currentQuery);
  }, [scope, currentQuery, operationScope]);
  const currentQueryHash = currentQuery?.queryHash;
  const isInvalidated = useSyncExternalStore(
    useCallback((notify) => {
      const batchedNotify = notifyManager.batchCalls(notify);
      return queryClient.getQueryCache().subscribe((event) => {
        if (event.query.queryHash === currentQueryHash) batchedNotify();
      });
    }, [queryClient, currentQueryHash]),
    useCallback(() => queryClient.getQueryState(queryKey)?.isInvalidated === true, [queryClient, queryKey]),
    () => false,
  );
  const hasVisibleRows = query.data?.pages.some((page) => page.items.length > 0) ?? false;
  const paused = query.fetchStatus === 'paused' && (!hasVisibleRows || isInvalidated);
  const loadError = query.isError && (!query.isFetchNextPageError || !hasVisibleRows);
  const blockedError = targetUser && !viewerReady && needsAuthIdentityProof() && !isAuthPublicationInProgress()
    ? i18nT('errorsStatic:api.client.sessionExpired') : null;
  const error = blockedError ?? (targetUser && activated && viewerReady
    ? paused ? i18nT('errorsStatic:api.client.offline') : loadError ? getLoadErrorMessage(query.error) : null
    : null);
  const usableData = targetUser && activated && viewerReady && !error ? query.data : undefined;
  const removingTravelId = removing && removing.scope === scope && removing.query === currentQuery &&
    operationScope.accepts(removing) && operationScope.get('delete')?.operation === removing.operation &&
    removing.mark === sessionMark && removing.session.isCurrent() ? removing.id : null;
  const pages = useMemo(() => removingTravelId === null
    ? usableData?.pages : withoutAuthorTravel(usableData, removingTravelId)?.pages, [usableData, removingTravelId]);
  const myTravels = useMemo(() => flattenTravels(pages ?? []), [pages]);
  const hasHiddenRows = pages?.some((page) => blockHiddenCount(page) > 0) ?? false;
  const hiddenWindowIncomplete = Boolean(hasHiddenRows && pages && hasNextAuthorPage(pages));
  // Server totals/probes precede the newer client block policy. Unloaded rows
  // cannot prove its global counts; a complete window can count visible rows.
  const total = pages && !hiddenWindowIncomplete ? authorTotal(pages) : null;
  const engagementSummary = !hasHiddenRows
    ? pages?.find((page) => page.engagementSummary)?.engagementSummary ?? null
    : null;
  const ownsBreakdown = includeDrafts && !publicationFilter && !isSelection;
  const publicationCounts = ownsBreakdown && total != null
    ? hasHiddenRows
      ? myTravels.reduce<TravelPublicationCounts>((counts, travel) => {
          if (isTravelDraft(travel)) counts.drafts += 1;
          else counts.published += 1;
          return counts;
        }, { published: 0, drafts: 0 })
      : toPublicationCounts(total, pages?.[0]?.draftsCount ?? null)
    : null;
  const publicationCountsUnavailable = ownsBreakdown && (!viewerReady || (!error &&
    (hiddenWindowIncomplete || (!hasHiddenRows && pages?.[0]?.draftsCount === 'failed'))));
  // A background refetch can succeed for page 1 without retrying failed page 2.
  // Its success clears Query.error, but the user's recovery action must survive.
  const stoppedPage = paginationStopped.get(scope);
  const currentPageFailure = query.hasNextPage && stoppedPage?.query === currentQuery ? stoppedPage : null;
  const pagePaused = isSelection && query.fetchStatus === 'paused';
  const nextPageError = targetUser && activated && viewerReady && hasVisibleRows && !error && query.hasNextPage
    ? pagePaused ? i18nT('errorsStatic:api.client.offline') : currentPageFailure
      ? getLoadErrorMessage(currentPageFailure.error)
      : query.isFetchNextPageError ? getLoadErrorMessage(query.error) : null
    : null;
  const hasMore = Boolean(usableData && !error && !nextPageError && !currentPageFailure && !query.isFetchNextPageError && query.hasNextPage);
  const isLoading = Boolean(targetUser && !error && (!viewerReady || !activated || query.isPending ||
    (!hasVisibleRows && hasMore) || (refreshing !== null && refreshing.scope === scope && refreshing.query === currentQuery && operationScope.acceptsOperation(refreshing))));

  useEffect(() => {
    if (!targetUser) {
      onTotalChange?.(0);
    } else if (!viewerReady || (activated && (error || pages))) {
      onTotalChange?.(!viewerReady || error ? null : total);
    }
  }, [targetUser, viewerReady, activated, error, pages, total, onTotalChange]);

  // Both scope and the actual Query instance must survive an await. Identity
  // cleanup removes instances; rollback must never recreate one it removed.
  const isCurrentScope = useCallback((originQuery: unknown) => {
    const auth = useAuthStore.getState();
    const liveOwner = auth.isAuthenticated ? auth.userId : null;
    return viewerReady && !isAuthTransitionBlocked() && transitionRevision === getAuthTransitionRevision() &&
      sessionMark === getSessionWriteMark() && Boolean(originQuery) && mountedRef.current && currentScopeRef.current === scope &&
      (liveOwner == null ? null : String(liveOwner).trim() || null) ===
        (owner == null ? null : String(owner).trim() || null) &&
      queryClient.getQueryCache().find({ queryKey, exact: true }) === originQuery;
  }, [owner, queryClient, queryKey, scope, viewerReady, transitionRevision, sessionMark]);

  const acceptsSnapshot = useCallback((snapshot: AuthorCollectionScope) => operationScope.accepts(snapshot) && isCurrentScope(snapshot.query), [operationScope, isCurrentScope]);
  const acceptsOperation = useCallback((token: AuthorCollectionOperation, latestOnly = false) =>
    operationScope.acceptsOperation(token, latestOnly) && isCurrentScope(token.query), [operationScope, isCurrentScope]);

  const refetch = query.refetch;
  const load = useCallback((options?: { afterDelete?: boolean }): Promise<void> => {
    if (!targetUser) return Promise.resolve();
    if (!viewerReady || isAuthTransitionBlocked()) {
      // Remember the user's request, but never start a private guest query.
      if (owner || !includeDrafts) setActivation(current => ({ owner,
        scopes: new Set([...(!isSelection && current.owner === owner ? current.scopes : []), scope]) }));
      if (needsAuthIdentityProof() && !isAuthPublicationInProgress()) return useAuthStore.getState().checkAuthentication();
      return Promise.resolve();
    }
    const originQuery = queryClient.getQueryCache().find({ queryKey, exact: true });
    // A web selection has gcTime: 0. React Query can retire its unobserved
    // render-time Query and attach a replacement before the first load effect.
    // Bind only the exact, still-current committed scope before capturing it;
    // stale-owner and unmounted callbacks must never reactivate a selection.
    if (Platform.OS === 'web' && isSelection && originQuery && isCurrentScope(originQuery)) {
      operationScope.observe(scope, originQuery);
    }
    const snapshot = operationScope.capture(scope, originQuery);
    if (!originQuery || !snapshot || !acceptsSnapshot(snapshot)) return Promise.resolve();
    if (loadInFlightRef.current && acceptsOperation(loadInFlightRef.current.token)) {
      if (!options?.afterDelete) return loadInFlightRef.current.promise;
      // A GET started before the acknowledgement may still contain the deleted
      // row. Retire its token before the new refresh cancels the transport.
      operationScope.finish(loadInFlightRef.current.token);
    }
    const token = operationScope.begin('refresh', snapshot);
    if (!token) return Promise.resolve();
    setRefreshing(token);
    // A discarded search Query owns all its pages. Do not retain it through the retry map.
    setPaginationStopped((current) => isSelection ? new Map() : new Map([...current].filter(([key]) => key !== scope)));
    const promise: Promise<void> = Promise.resolve().then(async () => {
      try {
        if (!acceptsOperation(token)) return;
        // Cancel/trim before enabling: optional-fetch and manual refetch then
        // share one request, and a late page cannot overwrite the new page 1.
        await queryClient.cancelQueries({ queryKey, exact: true });
        if (!acceptsOperation(token)) return;
        queryClient.setQueryData<AuthorTravelsData>(queryKey, (current) => current ? {
          pages: current.pages.slice(0, 1), pageParams: current.pageParams.slice(0, 1),
        } : undefined);
        originQuery.invalidate();
        setActivation((current) => ({
          owner,
          scopes: new Set([...(!isSelection && current.owner === owner ? current.scopes : []), scope]),
        }));
        if (!acceptsOperation(token)) return;
        const pending = refetch({ cancelRefetch: false });
        // A paused query is an honest offline state, not an indefinitely busy
        // refresh button. React Query resumes the same request on reconnect.
        if (queryClient.getQueryState(queryKey)?.fetchStatus === 'paused') {
          void pending.catch(() => undefined);
          return;
        }
        await pending;
      } finally {
        if (loadInFlightRef.current?.promise === promise) loadInFlightRef.current = null;
        operationScope.finish(token);
        if (mountedRef.current) setRefreshing((current) => current?.operation === token.operation ? null : current);
      }
    });
    loadInFlightRef.current = { token, promise };
    return promise;
  }, [targetUser, scope, queryClient, queryKey, operationScope, isCurrentScope, acceptsSnapshot, acceptsOperation, owner, refetch, viewerReady, includeDrafts, isSelection]);

  const fetchNextPage = query.fetchNextPage;
  const requestNextPage = useCallback(async (retry: boolean) => {
    if (!targetUser || isLoading || query.isFetching || !query.hasNextPage || !myTravels.length) return;
    if (retry ? !nextPageError : !hasMore) return;
    const originQuery = queryClient.getQueryCache().find({ queryKey, exact: true });
    const snapshot = operationScope.capture(scope, originQuery);
    if (!originQuery || !snapshot || !acceptsSnapshot(snapshot)) return;
    const token = operationScope.begin('nextPage', snapshot);
    if (!token) return;
    if (retry) {
      setPaginationStopped((current) => new Map([...current].filter(([key]) => key !== scope)));
    }
    try {
      const result = await fetchNextPage({ cancelRefetch: false });
      if (!acceptsOperation(token, true) || !result.isError) return;
      setPaginationStopped((current) => new Map(current).set(scope, { query: originQuery, error: result.error }));
      void showToastMessage({
        type: 'error',
        text1: i18nT('sharedStatic:myTravels.loadFailedTitle'),
        text2: getLoadErrorMessage(result.error),
        visibilityTime: 4000,
      });
    } finally {
      operationScope.finish(token);
    }
  }, [targetUser, isLoading, hasMore, nextPageError, query.isFetching, query.hasNextPage, myTravels.length, queryClient, queryKey, operationScope, acceptsSnapshot, acceptsOperation, fetchNextPage, scope]);
  const loadMore = useCallback(() => requestNextPage(false), [requestNextPage]);
  const retryNextPage = useCallback(() => requestNextPage(true), [requestNextPage]);

  const remove = useCallback(async (travelId: number): Promise<boolean> => {
    const originQuery = queryClient.getQueryCache().find({ queryKey, exact: true });
    const snapshot = operationScope.capture(scope, originQuery);
    if (!targetUser || !originQuery || !snapshot || !acceptsSnapshot(snapshot) || operationScope.get('delete')) return false;
    const sessionScope = captureSettingsOwnerScope(owner, () => useAuthStore.getState().authReady && acceptsSnapshot(snapshot));
    if (!sessionScope) return false;
    let token: AuthorCollectionOperation | null = null;
    try {
      const ok = await confirmAction({
        title: i18nT('shared:hooks.useMyTravels.udalit_puteshestvie_64a5de65'),
        message: i18nT('shared:hooks.useMyTravels.udalit_etot_marshrut_deystvie_nelzya_otmenit_d24a1543'),
        confirmText: i18nT('common:action.delete'),
        cancelText: i18nT('common:action.cancel'),
      });
      if (!ok || !sessionScope.isCurrent() || !acceptsSnapshot(snapshot)) return false;
      token = operationScope.begin('delete', snapshot);
      if (!token) return false;
      setRemoving({ ...token, id: travelId, session: sessionScope, mark: getSessionWriteMark() });
      await queryClient.cancelQueries({ queryKey, exact: true });
      if (!token || !sessionScope.isCurrent() || !acceptsOperation(token)) return false;
      await deleteTravel(travelId, sessionScope);
      if (token !== null && sessionScope.isCurrent() && acceptsOperation(token)) {
        queryClient.setQueryData<AuthorTravelsData>(queryKey, current => withoutAuthorTravel(current, travelId));
        if (owner === targetUser) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.userProfile(owner), exact: true });
        }
        void showToastMessage({
          type: 'success',
          text1: i18nT('shared:hooks.useMyTravels.marshrut_udalen_d9a3c536'),
          text2: i18nT('shared:hooks.useMyTravels.profil_obnovlen_b45689b2'),
        });
        await load({ afterDelete: true });
      }
      return sessionScope.isCurrent() && acceptsOperation(token);
    } catch (deleteError) {
      if (isExpectedOwnerMismatch(deleteError)) {
        if (token !== null && sessionScope.isCurrent() && acceptsOperation(token)) {
          void showToastMessage({ type: 'error', text1: i18nT('sharedStatic:authScope.ownerMismatch') });
          void useAuthStore.getState().checkAuthentication();
        }
        return false;
      }
      const copy = getDeleteErrorCopy(deleteError);
      if (token !== null && sessionScope.isCurrent() && acceptsOperation(token)) {
        if (copy.isAlreadyDeleted) {
          queryClient.setQueryData<AuthorTravelsData>(queryKey, current => withoutAuthorTravel(current, travelId));
          if (owner === targetUser) {
            void queryClient.invalidateQueries({ queryKey: queryKeys.userProfile(owner), exact: true });
          }
          void showToastMessage({ type: 'info', text1: copy.title, text2: copy.description });
          await load({ afterDelete: true });
        } else {
          // No durable optimistic cache write to undo: a later authoritative
          // GET remains intact, including a confirmed disappearance.
          void showToastMessage({ type: 'error', text1: copy.title, text2: copy.description, visibilityTime: 4000 });
          console.error('Error deleting travel:', deleteError);
        }
      }
      return copy.isAlreadyDeleted && sessionScope.isCurrent() && token !== null && acceptsOperation(token);
    } finally {
      if (token) operationScope.finish(token);
      if (mountedRef.current && token) setRemoving((current) => current?.operation === token?.operation ? null : current);
    }
  }, [queryClient, queryKey, targetUser, operationScope, acceptsSnapshot, acceptsOperation, scope, load, owner]);

  return {
    myTravels, lastPageItems: pages?.at(-1)?.items, engagementSummary, publicationCounts, publicationCountsUnavailable,
    isLoading, isLoadingMore: viewerReady && query.isFetchingNextPage,
    removingTravelId,
    hasMore, error, nextPageError, retryNextPage, load, loadMore, remove,
  };
}
