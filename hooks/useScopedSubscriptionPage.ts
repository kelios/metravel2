import { useMemo, useState, useSyncExternalStore } from 'react';
import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { fetchScopedSubscriptionPage, type SubscriptionFilters } from '@/api/scopedSubscriptions';
import { queryKeys } from '@/api/queryKeys';
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { parseHttpStatus } from '@/utils/transportErrors';
import { readRetryTwice } from '@/utils/queryRetryPolicy';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope';
import type { CompactSocialPage } from '@/api/user';

export type SubscriptionPageActionScope = SettingsOwnerScope & { receiptIsCurrent: () => boolean };

const DENIED = [401, 403, 409];
const denied = (error: unknown) => DENIED.includes(parseHttpStatus(error) ?? -1);
let activationSequence = 0;
type DenialLedger = {
  session: string; revision: number;
  subscribe: (listener: () => void) => () => void;
  read: () => number;
  deny: () => void;
};
const sessionDenials = new WeakMap<QueryClient, DenialLedger>();
function denialLedger(client: QueryClient, session: string) {
  const prior = sessionDenials.get(client);
  if (prior?.session === session) return prior;
  const listeners = new Set<() => void>();
  const next: DenialLedger = {
    session, revision: 0,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    read: () => next.revision,
    deny: () => { next.revision += 1; listeners.forEach(listener => listener()); },
  };
  sessionDenials.set(client, next);
  return next;
}
const noneSubscribe = () => () => {};
const zeroRevision = () => 0;
const EMPTY: Awaited<ReturnType<typeof fetchScopedSubscriptionPage>>['results'] = [];

/** A committed activation owns exactly one set of filters, not a future user
 * with the same ID. Denials retire warm private rows until a fresh first page. */
export function useScopedSubscriptionPage(filters: SubscriptionFilters, enabled: boolean) {
  const owner = useQueryOwner();
  const [activation] = useState(() => ++activationSequence);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const viewKey = JSON.stringify(['subscriptions-4490', activation, retryAttempt, filters]);
  const lease = useCommittedSettingsOwnerScope(enabled ? owner : null, viewKey);
  const scope = lease.getScope();
  const queryClient = useQueryClient();
  // A committed lease object changes even when focus/tab toggles back to the
  // same string key. Never reuse the previous infinite pages or denial gate.
  const session = scope ? getCatalogMatchScopeKey() : null;
  const ledger = session ? denialLedger(queryClient, session) : null;
  const authority = useMemo(() => ({ lease, ledger, revision: ledger?.revision ?? 0, id: ++activationSequence, denied: false }), [lease, ledger]);
  const revision = useSyncExternalStore(ledger?.subscribe ?? noneSubscribe, ledger?.read ?? zeroRevision, zeroRevision);
  const ledgerCurrent = () => !!ledger && getCatalogMatchScopeKey() === ledger.session &&
    sessionDenials.get(queryClient) === ledger && ledger.revision === authority.revision && !authority.denied;
  const isCurrent = () => !!lease.getScope() && ledgerCurrent();
  const queryKey = [...queryKeys.compactSocialPage(owner, 'subscriptions'), 'scoped-4490', lease.key, authority.id, filters] as const;
  const [, renderDenial] = useState(0);
  const query = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      const current = lease.getScope();
      if (!current || !isCurrent()) throw Object.assign(new Error('Subscription owner unavailable'), { name: 'AbortError' });
      const beforeFetch = () => {
        current.beforeFetch();
        if (!isCurrent()) throw Object.assign(new Error('Subscription access retired'), { name: 'AbortError' });
      };
      try {
        const response = await fetchScopedSubscriptionPage(filters, pageParam, signal, { ...current, beforeFetch, isCurrent });
        beforeFetch();
        return response;
      } catch (error) {
        if (isCurrent() && !signal.aborted && denied(error)) {
          authority.denied = true;
          ledger?.deny();
          renderDenial(value => value + 1);
        }
        throw error;
      }
    },
    initialPageParam: 1,
    getNextPageParam: (page, _pages, pageNumber) => page.hasNext ? pageNumber + 1 : undefined,
    enabled: enabled && Boolean(scope) && ledgerCurrent(),
    subscribed: enabled,
    staleTime: 0,
    retry: readRetryTwice,
    refetchOnMount: 'always',
  });
  const blocked = !scope || denied(query.error) || !ledgerCurrent() || revision !== authority.revision;
  const pages = blocked ? undefined : query.data?.pages;
  const rows = useMemo(() => {
    const seen = new Set<number>();
    return pages?.flatMap(page => page.results.filter(row => {
      if (seen.has(row.profile.user)) return false;
      seen.add(row.profile.user); return true;
    })) ?? EMPTY;
  }, [pages]);
  const canLoadMore = !blocked && query.hasNextPage;
  const hasError = Boolean(scope) && (blocked || (!pages?.length && (query.isError || query.isPaused)) || query.isFetchNextPageError);
  const retry = () => {
    if (!lease.getScope()) return;
    if (blocked) setRetryAttempt(value => value + 1); // new activation, page 1 only; never re-use denied rows
    else if (query.isFetchNextPageError) void query.fetchNextPage({ cancelRefetch: false });
    else void query.refetch();
  };
  const getActionScope = (target: number): SubscriptionPageActionScope | null => {
    // The row may have been removed by a newer query refresh without changing
    // this page lease; consult current cache on creation and before dispatch.
    const hasCurrentRow = () => {
      const current = queryClient.getQueryState<InfiniteData<CompactSocialPage>>(queryKey);
      return !denied(current?.error) && Boolean(current?.data?.pages.some(page => page.results.some(row => row.profile.user === target)));
    };
    if (blocked || !hasCurrentRow() || !scope || !isCurrent()) return null;
    if (!ledger || !ledgerCurrent()) return null;
    return {
      owner: scope.owner,
      isCurrent,
      beforeFetch: () => {
        scope.beforeFetch();
        if (!isCurrent() || !hasCurrentRow()) throw Object.assign(new Error('Subscription access retired'), { name: 'AbortError' });
      },
      // The response can repair this still-verified owner's cache after a
      // sort/tab switch; it cannot publish feedback or enable a stale undo.
      // A definitive denial in any later activation fences old receipts too.
      receiptIsCurrent: ledgerCurrent,
    };
  };
  return {
    rows, count: blocked ? null : pages?.at(-1)?.count ?? (query.isError ? null : undefined),
    isLoading: enabled && (!scope || (!blocked && query.isLoading)),
    pageControls: {
      canLoadMore, isFetching: query.isFetching, hasError,
      loadMore: () => { if (isCurrent() && canLoadMore && !query.isFetching) void query.fetchNextPage({ cancelRefetch: false }); },
      retry,
    },
    getActionScope,
  };
}
