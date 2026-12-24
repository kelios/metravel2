// hooks/usePlaceRating.ts
// Хук управления собственным (MeTravel) рейтингом места. Зеркалит
// hooks/useArticleRating.ts: агрегат + оценка пользователя одним запросом,
// оптимистичное обновление, тост об успехе/ошибке, гейт авторизации.

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ratePlace, getPlaceRating, type PlaceRatingResponse } from '@/api/placeRating';
import { queryKeys } from '@/api/queryKeys';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope';
import { captureCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope';
import { authTransitionAbort, isAuthTransitionAbort } from '@/utils/authTransition';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { isTransportCancellation } from '@/utils/transportErrors';
import { useRequireAuth } from '@/hooks/useRequireAuth';
import { showToast } from '@/utils/toast';
import { calculateNewRating } from '@/utils/ratingHelpers';
import { translate as i18nT } from '@/i18n';

type UsePlaceRatingOptions = {
  placeId: string | number | undefined;
  initialRating?: number | null;
  initialCount?: number;
  initialUserRating?: number | null;
  enabled?: boolean;
};

type UsePlaceRatingReturn = {
  rating: number | null;
  ratingCount: number;
  userRating: number | null;
  isLoading: boolean;
  isSubmitting: boolean;
  canRate: boolean;
  handleRate: (value: number) => void;
  error: Error | null;
};

export function usePlaceRating({
  placeId,
  initialRating = null,
  initialCount = 0,
  enabled = true,
}: UsePlaceRatingOptions): UsePlaceRatingReturn {
  const owner = useQueryOwner();
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
  const target = placeId == null ? undefined : String(placeId);
  const activation = useCommittedSettingsOwnerScope(owner, `placeRating:${target ?? ''}`);
  const canRate = target !== undefined && Boolean(owner && sessionKey && activation.getScope());
  const { requireAuth } = useRequireAuth({ intent: 'rate' });
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => queryKeys.placeRating(target, owner, sessionKey), [target, owner, sessionKey]);
  const mutationKey = useMemo(() => [...queryKey, 'submit'] as const, [queryKey]);
  const isSubmitting = useIsMutating({ mutationKey, exact: true }) > 0;

  const ratingQuery = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      try {
        const scope = captureCatalogMatchScope(sessionKey, signal);
        if (!scope.owner || scope.owner !== owner || target === undefined) throw authTransitionAbort();
        return await getPlaceRating(target, { owner: scope.owner, beforeFetch: scope.assertCurrent }, signal);
      } catch (error) {
        // #5435 may rerun ordinary public reads after verification. This key is
        // for one exact session; it must never replay under a new generation.
        if (isAuthTransitionAbort(error)) throw Object.assign(new Error('Place rating session retired'), { name: 'AbortError' });
        throw error;
      }
    },
    enabled: enabled && canRate,
    staleTime: 30 * 1000,
    retry: false,
  });

  type Operation = { target: string; rating: number; scope: SettingsOwnerScope; key: typeof queryKey };
  const rateMutation = useMutation({
    mutationKey,
    mutationFn: ({ target, rating, scope }: Operation) => ratePlace({ placeId: target, rating }, scope),
    onMutate: async ({ key, scope }: Operation) => {
      scope.beforeFetch();
      await queryClient.cancelQueries({ queryKey: key, exact: true });
      scope.beforeFetch();
    },
    onError: (error, { scope }) => {
      if (!scope.isCurrent() || isTransportCancellation(error)) return;
      showToast({ text1: i18nT('shared:hooks.usePlaceRating.ne_udalos_sohranit_otsenku_04aaa4f0'), type: 'error' });
    },
    onSuccess: (data, { scope, key }) => {
      if (!scope.isCurrent()) return;
      queryClient.setQueryData(key, data);
      showToast({ text1: i18nT('shared:hooks.usePlaceRating.otsenka_sohranena_67bda0e0'), type: 'success' });
    },
  });

  const handleRate = useCallback((value: number) => {
    if (target === undefined || !Number.isInteger(value) || value < 1 || value > 5) return;
    if (!owner) { requireAuth(); return; }
    const scope = activation.getScope();
    // Deduplicate even before the next React render and across compact/detail instances.
    if (!scope || queryClient.isMutating({ mutationKey, exact: true }) > 0) return;
    rateMutation.mutate({ target, rating: value, scope, key: queryKey });
  }, [target, owner, requireAuth, activation, queryClient, mutationKey, rateMutation, queryKey]);

  // Catalog hints carry only a public aggregate. Never infer a previous vote or
  // an extra voter from a placeholder, or carry one through an owner transition.
  const currentData: PlaceRatingResponse | undefined = canRate ? ratingQuery.data : undefined;
  const pending = rateMutation.variables;
  const optimisticRating = rateMutation.isPending && pending?.scope.isCurrent() && currentData
    ? pending.rating : null;
  const effectiveUserRating = optimisticRating ?? currentData?.user_rating ?? null;
  const effectiveRating = optimisticRating !== null && currentData
    ? calculateNewRating(currentData.rating, currentData.rating_count, optimisticRating, currentData.user_rating)
    : currentData?.rating ?? initialRating;
  const effectiveCount = optimisticRating !== null && currentData && currentData.user_rating === null
    ? currentData.rating_count + 1 : currentData?.rating_count ?? initialCount;

  return {
    rating: effectiveRating,
    ratingCount: effectiveCount,
    userRating: effectiveUserRating,
    isLoading: canRate && enabled && ratingQuery.isLoading,
    isSubmitting,
    canRate,
    handleRate,
    error: canRate ? ratingQuery.error || (pending?.scope.isCurrent() ? rateMutation.error : null) : null,
  };
}

export default usePlaceRating;
