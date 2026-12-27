import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { fetchCompactSocialPage, fetchMySubscribers, type AuthorWithTravels, type SocialListKind } from '@/api/user';
import { queryKeys } from '@/api/queryKeys';
import { useAuth } from '@/context/AuthContext';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { useSubscriptionMutation } from '@/hooks/useSubscription';
import { translate as i18nT } from '@/i18n';
import { confirmAction } from '@/utils/confirmAction';
import { readRetryTwice } from '@/utils/queryRetryPolicy';
import { useActionFeedback } from '@/hooks/useActionFeedback';
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope';
import type { SubscriptionPageActionScope } from '@/hooks/useScopedSubscriptionPage';

export type SubscriptionTab = SocialListKind;

type UseSubscriptionsDataOptions = {
  enabled?: boolean;
  readSubscriptions?: boolean;
  readSubscribers?: boolean;
  getSubscriptionActionScope?: (target: number) => SubscriptionPageActionScope | null;
};

const EMPTY_ROWS: AuthorWithTravels[] = [];
const EMPTY_INVITE_SUBSCRIBERS: Awaited<ReturnType<typeof fetchMySubscribers>> = [];

export function useInviteSubscribers(enabled: boolean) {
  const owner = useQueryOwner();
  const query = useQuery({
    queryKey: queryKeys.mySubscribers(owner),
    queryFn: fetchMySubscribers,
    enabled: enabled && owner !== null,
    staleTime: 5 * 60 * 1000,
    retry: readRetryTwice,
  });
  return { subscribers: query.data ?? EMPTY_INVITE_SUBSCRIBERS, subscribersLoading: query.isLoading };
}

function useSocialPage(kind: SocialListKind, owner: string | null, enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: queryKeys.compactSocialPage(owner, kind),
    queryFn: ({ pageParam, signal }) => fetchCompactSocialPage(kind, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (page, _pages, pageNumber) => page.hasNext ? pageNumber + 1 : undefined,
    enabled,
    subscribed: enabled,
    staleTime: 5 * 60 * 1000,
    retry: readRetryTwice,
  });
  const pages = query.data?.pages;
  const rows = useMemo(() => pages?.flatMap((page) => page.results) ?? EMPTY_ROWS, [pages]);
  const count = pages?.at(-1)?.count ?? (query.isError ? null : undefined);
  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError, isLoading, refetch } = query;
  const pageControls = useMemo(() => ({
    canLoadMore: hasNextPage,
    isFetching,
    hasError: (!pages?.length && (query.isError || query.isPaused)) || isFetchNextPageError,
    loadMore: () => { if (hasNextPage && !isFetching) void fetchNextPage({ cancelRefetch: false }); },
    retry: () => { if (isFetchNextPageError) void fetchNextPage({ cancelRefetch: false }); else void refetch(); },
  }), [fetchNextPage, hasNextPage, isFetching, isFetchNextPageError, pages, query.isError, query.isPaused, refetch]);

  return { rows, count, isLoading, dataUpdatedAt: query.dataUpdatedAt, pageControls };
}

export type SubscriptionPageControls = ReturnType<typeof useSocialPage>['pageControls'];

export function useSubscriptionsData({
  enabled = true,
  readSubscriptions = true,
  readSubscribers = true,
  getSubscriptionActionScope,
}: UseSubscriptionsDataOptions = {}) {
  const { isAuthenticated, authReady } = useAuth();
  const owner = useQueryOwner();
  const canRead = authReady && isAuthenticated && owner !== null && enabled;
  const subscriptions = useSocialPage('subscriptions', owner, canRead && readSubscriptions);
  const subscribers = useSocialPage('subscribers', owner, canRead && readSubscribers);
  const { mutateAsync, isPending } = useSubscriptionMutation();
  const { run } = useActionFeedback();
  const confirming = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const handleUnsubscribe = useCallback(async (target: number) => {
    if (!canRead || !owner || isPending || !Number.isSafeInteger(target) || target <= 0) return;
    const actionScope = getSubscriptionActionScope?.(target);
    if (getSubscriptionActionScope && !actionScope) return;
    const scope = captureSettingsOwnerScope(owner, () => mounted.current && (!getSubscriptionActionScope || actionScope?.isCurrent() === true));
    if (!scope) return;
    const key = `subscription:${owner}:${target}`;
    if (confirming.current.has(key)) return;
    confirming.current.add(key);
    try {
      const confirmed = await confirmAction({
        title: i18nT('shared:hooks.useSubscriptionsData.otpisatsya_b4c7f63a'),
        message: i18nT('shared:hooks.useSubscriptionsData.vy_uvereny_chto_hotite_otpisatsya_ot_etogo_a_68da60cc'),
        confirmText: i18nT('shared:hooks.useSubscriptionsData.otpisatsya_b4c7f63a'),
        cancelText: i18nT('common:action.cancel'),
      });
      if (!confirmed || !scope.isCurrent()) return;
      const receiptIsCurrent = actionScope?.receiptIsCurrent;
      let dispatchRetired = false;
      const feedbackCurrent = () => scope.isCurrent() && !dispatchRetired;
      const change = { owner, target, scope: {
        ...scope, receiptIsCurrent,
        beforeFetch: () => {
          scope.beforeFetch();
          try { actionScope?.beforeFetch(); }
          catch (error) { dispatchRetired = true; throw error; }
        },
      } };
      // After a confirmed unsubscribe the row is intentionally absent. Undo
      // needs the original live view/session, not an already removed row.
      const undoChange = { owner, target, scope: { ...scope, receiptIsCurrent } };
      let undoStarted = false;
      await run({
        key,
        isCurrent: feedbackCurrent,
        commit: () => mutateAsync({ ...change, subscribe: false }),
        success: {
          type: 'info',
          message: i18nT('common:feedback.unsubscribed'),
          undo: { commit: async () => {
            if (undoStarted || confirming.current.has(key) || !feedbackCurrent()) return;
            undoStarted = true;
            confirming.current.add(key);
            try { await mutateAsync({ ...undoChange, subscribe: true }); }
            finally { confirming.current.delete(key); }
          } },
        },
        error: {
          message: i18nT('shared:hooks.useSubscription.oshibka_282b48f5'),
          description: i18nT('shared:hooks.useSubscription.ne_udalos_otpisatsya_poprobuyte_pozzhe_a1ce39c4'),
        },
      });
    } catch {
      // A native confirmation UI can disappear/reject during navigation.
      // No accepted confirmation means no mutation and no action feedback.
    } finally {
      confirming.current.delete(key);
    }
  }, [canRead, getSubscriptionActionScope, isPending, mutateAsync, owner, run]);

  return {
    isAuthenticated,
    authReady,
    authors: subscriptions.rows,
    subscribers: subscribers.rows,
    subscriptionsCount: subscriptions.count,
    subscribersCount: subscribers.count,
    subscriptionsDataUpdatedAt: subscriptions.dataUpdatedAt,
    subscribersDataUpdatedAt: subscribers.dataUpdatedAt,
    subscriptionsLoading: subscriptions.isLoading,
    subscribersLoading: subscribers.isLoading,
    subscriptionsPage: subscriptions.pageControls,
    subscribersPage: subscribers.pageControls,
    handleUnsubscribe,
  };
}
