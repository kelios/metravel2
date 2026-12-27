// hooks/useQuestReview.ts
// Хук для отправки и префилла отзыва о пройденном квесте.

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  getUserQuestReview,
  submitQuestReview,
  type QuestReviewRecord,
  type SubmitQuestReviewParams,
} from '@/api/questReview'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import { captureCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope'
import { authTransitionAbort, isAuthTransitionAbort } from '@/utils/authTransition'
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope'
import { trackQuestReviewSubmit } from '@/utils/questReviewAnalytics'
import { queryKeys } from '@/api/queryKeys'
import { markQuestReviewLeft, questRetentionOwnerId } from '@/utils/questReturnVisit'

type SubmitInput = {
  rating: number
  liked: string
  disliked: string
}

type PrepareDraftConfirmation = (input: SubmitInput) => ((record: QuestReviewRecord) => void) | null

type UseQuestReviewOptions = {
  questId: number | undefined
  /** Строковый quest_id для аналитики: в событиях квестов идёт именно он. */
  questSlug?: string
  cityId?: string
  enabled?: boolean
}

type UseQuestReviewReturn = {
  review: QuestReviewRecord | null
  /**
   * Запись, сохранённая ИМЕННО этой отправкой. Отличается от `review` тем, что
   * не заполняется префиллом: загрузка фото должна стартовать только после
   * подтверждённого сохранения, а не при открытии формы с прежним отзывом.
   */
  submittedReview: QuestReviewRecord | null
  isLoading: boolean
  hasLoadError: boolean
  isSubmitting: boolean
  isSubmitted: boolean
  hasError: boolean
  retryRead: () => void
  submit: (input: SubmitInput, prepareDraftConfirmation?: PrepareDraftConfirmation) => void
}

export function useQuestReview({
  questId,
  questSlug,
  cityId,
  enabled = true,
}: UseQuestReviewOptions): UseQuestReviewReturn {
  const userId = useQueryOwner()
  const sessionKey = useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope)
  const activation = useCommittedSettingsOwnerScope(userId, `questUserReview:${questId ?? ''}`)
  const verified = !!userId && !!sessionKey && !!activation.getScope()
  const queryClient = useQueryClient()
  const reviewKey = useMemo(() => queryKeys.questUserReview(userId, questId, sessionKey), [userId, questId, sessionKey])

  const reviewQuery = useQuery({
    queryKey: reviewKey,
    queryFn: async ({ signal }) => {
      try {
        const scope = captureCatalogMatchScope(sessionKey, signal)
        if (!scope.owner || scope.owner !== userId || !questId) throw authTransitionAbort()
        return await getUserQuestReview(questId, { owner: scope.owner, beforeFetch: scope.assertCurrent }, signal)
      } catch (error) {
        // A private review belongs to one exact generation, not to the
        // generic verification-rerun path for ordinary public reads (#5435).
        if (isAuthTransitionAbort(error)) throw Object.assign(new Error('Quest review session retired'), { name: 'AbortError' })
        throw error
      }
    },
    enabled: enabled && !!questId && verified,
    retry: false,
    staleTime: 30 * 1000,
  })

  type Operation = { input: SubmitInput; target: number; scope: SettingsOwnerScope; key: typeof reviewKey; confirmDraft?: (record: QuestReviewRecord) => void }
  const mutation = useMutation({
    mutationKey: [...reviewKey, 'submit'],
    retry: false,
    mutationFn: ({ input, target, scope }: Operation) => {
      const params: SubmitQuestReviewParams = {
        questId: target,
        rating: input.rating,
        liked: input.liked,
        disliked: input.disliked,
      }
      return submitQuestReview(params, scope)
    },
    onError: async (_error, { scope, key }) => {
      // A transport failure or invalid receipt may follow a committed create.
      // Reconcile only the exact current session, even if its form unmounted.
      // Inactive reads stay invalidated until remount; no automatic replay.
      const current = getCatalogMatchScopeKey()
      if (!current || current !== key[3] || key[1] !== scope.owner) return
      await queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: 'active' })
    },
    onSuccess: (record, { scope, key, confirmDraft }) => {
      if (!scope.isCurrent()) return
      confirmDraft?.(record)
      // POST возвращает полную сохранённую запись, поэтому отдельный GET личного
      // отзыва здесь был лишним. Ключ scoped по аккаунту, чтобы результат не
      // показывался следующему пользователю этого устройства.
      queryClient.setQueryData(key, record)
      // Рейтинг каталога и публичная читалка считаются из той же QuestReview.
      // Раньше их случайно обновляла отдельная /rate/-мутация; после удаления
      // несуществующего endpoint инвалидация принадлежит точке реального save.
      void queryClient.invalidateQueries({ queryKey: queryKeys.quests() })
      if (questSlug) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.questBundleAllLocales(questSlug) })
        void queryClient.invalidateQueries({
          queryKey: queryKeys.questReviews(questSlug),
          exact: true,
        })
      }
      // Единственная точка подтверждённого сохранения: срабатывает один раз на
      // mutate, поэтому ре-рендер экрана финала событие не дублирует, а
      // упавший запрос сюда не доходит (#1486).
      trackQuestReviewSubmit({
        questId: questSlug,
        cityId,
        rating: record.rating,
        hasText: !!(record.liked?.trim() || record.disliked?.trim()),
      })
      // #1795 — просьба об отзыве по этому квесту больше не нужна: гасим её в
      // записи финиша, иначе каталог позовёт писать отзыв уже написавшему.
      if (questSlug) {
        void markQuestReviewLeft(questRetentionOwnerId(scope.owner), questSlug)
      }
    },
  })

  const submit = useCallback(
    (input: SubmitInput, prepareDraftConfirmation?: PrepareDraftConfirmation) => {
      // Создание разрешено только после свежего authoritative-absence read.
      // Даже при повторном клике не переносим старый captured cache state.
      if (
        !questId ||
        !verified ||
        !reviewQuery.isSuccess ||
        reviewQuery.isFetching ||
        reviewQuery.isError ||
        mutation.isPending
      ) {
        return
      }
      const scope = activation.getScope()
      const currentRead = queryClient.getQueryState(reviewKey)
      if (!scope || currentRead?.status !== 'success' || currentRead.fetchStatus !== 'idle' ||
        currentRead.isInvalidated || currentRead.data !== null ||
        queryClient.isMutating({ mutationKey: [...reviewKey, 'submit'], exact: true }) > 0) return
      // Bind the accepted draft revision and its ephemeral photos only after
      // the actual current-session authoritative-absence mutation gate.
      const confirmDraft = prepareDraftConfirmation?.(input)
      if (prepareDraftConfirmation && !confirmDraft) return
      mutation.mutate({ input, target: questId, scope, key: reviewKey, confirmDraft: confirmDraft ?? undefined })
    },
    [
      verified, activation, queryClient, reviewKey, reviewQuery.isSuccess,
      mutation,
      questId,
      reviewQuery.isError,
      reviewQuery.isFetching,
    ],
  )

  const currentMutation = verified && !!mutation.variables?.scope.isCurrent()
  const retryRead = () => {
    if (!verified || !activation.getScope() || queryClient.isMutating({ mutationKey: [...reviewKey, 'submit'], exact: true }) > 0) return
    void reviewQuery.refetch({ cancelRefetch: false })
  }
  return {
    review: verified ? reviewQuery.data ?? null : null,
    submittedReview: currentMutation ? mutation.data ?? null : null,
    // Блокируем создание и на первом GET, и на фоновом refetch старого `null`:
    // оба запроса ещё могут обнаружить сохранённый на другом устройстве отзыв.
    isLoading: (!!userId && (!verified || !reviewQuery.isSuccess && !reviewQuery.isError)) || reviewQuery.isFetching,
    hasLoadError: verified && (reviewQuery.isError || reviewQuery.fetchStatus === 'paused'),
    isSubmitting: currentMutation && mutation.isPending,
    isSubmitted: currentMutation && mutation.isSuccess,
    hasError: currentMutation && mutation.isError,
    retryRead,
    submit,
  }
}

export default useQuestReview
