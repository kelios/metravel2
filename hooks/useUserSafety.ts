import { readRetryTwice } from '@/utils/queryRetryPolicy';
// hooks/useUserSafety.ts
// React Query хуки Trust & Safety (Sprint 16, FE-430): причины жалоб, подача жалобы
// на любой контент (#2133), блокировка/разблокировка. Блок (#2134) — слой кэша, а не две инвалидации:
// onMutate мгновенно вырезает контент автора из всех лент реестра
// (`api/blockSensitiveQueries.ts`), onError откатывает снимок, onSettled
// перезапрашивает реестр, профиль и список заблокированных.

import { useCallback } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient, type UseMutationResult, type MutateOptions } from '@tanstack/react-query'

import {
  blockUser,
  fetchBlockedUsers,
  fetchReportReasons,
  reportContent,
  unblockUser,
  type ReportReason,
  type ReportResult,
  type SubmitReportInput,
} from '@/api/userSafety'
import type { UserProfileDto } from '@/api/user'

import { queryKeys } from '@/api/queryKeys'
import {
  applyAuthorBlock,
  captureAuthorBlockScope,
  type AuthorBlockScope,
  cancelBlockSensitiveQueries,
  invalidateBlockSensitiveQueries,
  isUserProfileOf,
  notifyAuthorUnblocked,
  patchProfileBlocked,
  releaseAuthorBlock,
  restoreBlockSnapshot,
  snapshotBlockSensitiveQueries,
  toAuthorId,
  type BlockSnapshot,
} from '@/api/blockSensitiveQueries'
import { getSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { showToast } from '@/utils/toast'
import { translate as i18nT } from '@/i18n'

const STALE_TIME = 5 * 60 * 1000

export function useReportReasons() {
  return useQuery<ReportReason[]>({
    queryKey: queryKeys.userReportReasons(),
    queryFn: fetchReportReasons,
    staleTime: 60 * 60 * 1000,
    retry: readRetryTwice,
  })
}

export function useBlockedUsers(enabled = true) {
  const owner = useQueryOwner()
  const authReady = useAuthStore((state) => state.authReady)
  return useQuery<UserProfileDto[]>({
    queryKey: queryKeys.myBlockedUsers(owner),
    queryFn: fetchBlockedUsers,
    enabled: enabled && authReady && owner !== null,
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  })
}

const invalidateProfileOf = (qc: QueryClient, userId: string | number) =>
  qc.invalidateQueries({ predicate: (query) => isUserProfileOf(query.queryKey, userId) })

/**
 * Жалоба на объект любого типа (#2133). Подтверждение — один тост на все экраны:
 * Apple 1.2 требует, чтобы человек видел срок реакции модерации (24 ч, #2129).
 */
export function useReportContent() {
  const qc = useQueryClient()
  return useMutation<ReportResult, unknown, SubmitReportInput>({
    mutationFn: reportContent,
    onSuccess: (res, input) => {
      if (input.target.content_type === 'user') {
        void invalidateProfileOf(qc, input.target.object_id)
      }
      showToast({
        type: 'success',
        text1: i18nT(res.due_at ? 'sharedStatic:contentSafety.reportSent' : 'sharedStatic:contentSafety.reportAlreadySent'),
        text2: i18nT('sharedStatic:contentSafety.reportSla'),
      })
    },
  })
}

type TargetId = string | number
type ScopedBlockTarget = { userId: TargetId; scope: AuthorBlockScope }
type BlockContext = { authorId: number | null; snapshot: BlockSnapshot }
type UnblockContext = { authorId: number | null; previousBlocked: UserProfileDto[] | undefined }

const ownerResolver = {
  getOwner: () => {
    const state = useAuthStore.getState()
    return state.isAuthenticated ? state.userId : null
  },
  getRevision: () => `${getAuthSessionGeneration()}:${getSessionWriteMark()}`,
}

// Capture the original operation at mutate(), before any cancellation/preflight await.
// Translate callback arguments back to the existing public userId API.
function usePublicBlockMutation<TContext>(
  mutation: UseMutationResult<void, unknown, ScopedBlockTarget, TContext>,
  qc: QueryClient, owner: string | null,
) {
  const { mutate, mutateAsync } = mutation
  const toTarget = useCallback((userId: TargetId): ScopedBlockTarget => ({
    userId, scope: captureAuthorBlockScope(qc, owner, ownerResolver),
  }), [qc, owner])
  const adaptOptions = useCallback((options?: MutateOptions<void, unknown, TargetId, TContext>):
    MutateOptions<void, unknown, ScopedBlockTarget, TContext> | undefined => options ? ({
      onSuccess: (data, target, result, context) => {
        if (target.scope.isCurrent()) options.onSuccess?.(data, target.userId, result, context)
      },
      onError: (error, target, result, context) => {
        if (target.scope.isCurrent()) options.onError?.(error, target.userId, result, context)
      },
      onSettled: (data, error, target, result, context) => {
        if (target.scope.isCurrent()) options.onSettled?.(data, error, target.userId, result, context)
      },
    }) : undefined, [])
  const mutateId = useCallback((userId: TargetId, options?: MutateOptions<void, unknown, TargetId, TContext>) =>
    mutate(toTarget(userId), adaptOptions(options)), [mutate, toTarget, adaptOptions])
  const mutateAsyncId = useCallback((userId: TargetId, options?: MutateOptions<void, unknown, TargetId, TContext>) =>
    mutateAsync(toTarget(userId), adaptOptions(options)), [mutateAsync, toTarget, adaptOptions])
  return { ...mutation, variables: mutation.variables?.userId, mutate: mutateId, mutateAsync: mutateAsyncId }
}

export function useBlockUser() {
  const qc = useQueryClient()
  const owner = useQueryOwner()
  const mutation = useMutation<void, unknown, ScopedBlockTarget, BlockContext>({
    mutationFn: ({ userId, scope }) => blockUser(userId, scope.beforeFetch),
    onMutate: async ({ userId, scope }) => {
      scope.beforeFetch()
      const authorId = toAuthorId(userId)
      if (authorId === null) return { authorId, snapshot: [] }
      await cancelBlockSensitiveQueries(qc)
      scope.beforeFetch()
      const snapshot = snapshotBlockSensitiveQueries(qc, authorId)
      applyAuthorBlock(qc, authorId, scope)
      return { authorId, snapshot }
    },
    onError: (_error, { scope }, context) => {
      if (!scope.isCurrent() || context?.authorId == null) return
      releaseAuthorBlock(context.authorId, true, scope)
      restoreBlockSnapshot(qc, context.snapshot)
      showToast({ type: 'error', text1: i18nT('profile:components.profile.UserSafetyMenu.blockFailed') })
    },
    onSettled: (_res, error, { userId, scope }) => {
      if (!scope.isCurrent()) return
      invalidateBlockSensitiveQueries(qc, error ? 'rollback' : 'block')
      void invalidateProfileOf(qc, userId)
      void qc.invalidateQueries({ queryKey: queryKeys.myBlockedUsers(scope.owner) })
    },
  })
  return usePublicBlockMutation(mutation, qc, owner)
}

export function useUnblockUser() {
  const qc = useQueryClient()
  const owner = useQueryOwner()
  const mutation = useMutation<void, unknown, ScopedBlockTarget, UnblockContext>({
    mutationFn: ({ userId, scope }) => unblockUser(userId, scope.beforeFetch),
    onMutate: async ({ userId, scope }) => {
      scope.beforeFetch()
      const authorId = toAuthorId(userId)
      const blockedKey = queryKeys.myBlockedUsers(scope.owner)
      await qc.cancelQueries({ queryKey: blockedKey })
      scope.beforeFetch()
      const previousBlocked = qc.getQueryData<UserProfileDto[]>(blockedKey)
      if (authorId === null) return { authorId, previousBlocked }
      // Keep content hidden until the server confirms the unblock, even while
      // the settings row itself is optimistically removed.
      scope.controller.addPending(authorId)
      qc.setQueryData<UserProfileDto[]>(blockedKey, (old) =>
        Array.isArray(old) ? old.filter((profile) => toAuthorId(profile.user) !== authorId) : old,
      )
      patchProfileBlocked(qc, authorId, false)
      return { authorId, previousBlocked }
    },
    onError: (_error, { scope }, context) => {
      if (!scope.isCurrent() || context?.authorId == null) return
      if (context.previousBlocked) qc.setQueryData(queryKeys.myBlockedUsers(scope.owner), context.previousBlocked)
      applyAuthorBlock(qc, context.authorId, scope)
      showToast({ type: 'error', text1: i18nT('profile:components.profile.UserSafetyMenu.unblockFailed') })
    },
    onSuccess: (_res, { scope }, context) => {
      if (!scope.isCurrent()) return
      invalidateBlockSensitiveQueries(qc, 'unblock')
      if (context?.authorId != null) {
        releaseAuthorBlock(context.authorId, false, scope)
        notifyAuthorUnblocked(context.authorId, scope)
      }
    },
    onSettled: (_res, _error, { userId, scope }) => {
      if (!scope.isCurrent()) return
      void invalidateProfileOf(qc, userId)
      void qc.invalidateQueries({ queryKey: queryKeys.myBlockedUsers(scope.owner) })
    },
  })
  return usePublicBlockMutation(mutation, qc, owner)
}
