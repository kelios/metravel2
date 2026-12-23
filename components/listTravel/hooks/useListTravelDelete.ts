import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/api/queryKeys'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthTransitionRevision, subscribeAuthTransition } from '@/utils/authTransition';
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope'
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest'
import { showToastMessage } from '@/utils/toast'
import { confirmAction } from '@/utils/confirmAction'
import { translate as i18nT } from '@/i18n'
import {
  describeTravelDeleteError,
  isTravelAlreadyDeletedError,
  removeTravelFromInfiniteTravelsCache,
} from '../ListTravelBase.helpers'

export interface UseListTravelDeleteReturn {
  deleteId: number | null
  deleteError: string | null
  /** Open the confirmation flow for a travel id. */
  requestDelete: (id: number) => void
  /** Confirm deletion of the currently targeted travel. */
  confirmDelete: () => void
  /** Dismiss the confirmation dialog and clear any error. */
  cancelDelete: () => void
}

type DeleteIntent = { targetId: number; tag: symbol; scope: SettingsOwnerScope }
const useCommitLayoutEffect = Platform.OS === 'web' && typeof window === 'undefined' ? useEffect : useLayoutEffect

export function useListTravelDelete(): UseListTravelDeleteReturn {
  const queryClient = useQueryClient()
  const owner = useAuthStore(state => state.isAuthenticated ? state.userId : null)
  const authReady = useAuthStore(state => state.authReady)
  useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0)
  const generation = useAuthStore(() => getAuthSessionGeneration())
  const mark = useSyncExternalStore(subscribeSessionWriteMark, getSessionWriteMark, () => 0)
  const mounted = useRef(false)
  const currentIntent = useRef<symbol | null>(null)
  const inFlight = useRef<DeleteIntent | null>(null)
  const [dialog, setDialog] = useState<DeleteIntent | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useCommitLayoutEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; currentIntent.current = null }
  }, [])

  useCommitLayoutEffect(() => {
    if (dialog && !dialog.scope.isCurrent()) {
      setDialog(null)
      setDeleteError(null)
    }
  }, [owner, authReady, generation, mark, dialog])

  const handleDelete = useCallback(async (intent: DeleteIntent) => {
    const { targetId, scope, tag } = intent
    if (!scope.isCurrent() || inFlight.current?.scope.isCurrent()) return
    inFlight.current = intent
    let terminalClosure = false
    const close = () => {
      if (!scope.isCurrent()) return
      // Retire this confirmation after terminal feedback/cache work settles,
      // not immediately: the current scope still guards that work.
      terminalClosure = true
      setDialog(null)
      setDeleteError(null)
    }
    try {
      const { deleteTravel } = await import('@/api/travelsApi')
      scope.beforeFetch()
      await deleteTravel(String(targetId), scope)
      scope.beforeFetch()
      removeTravelFromInfiniteTravelsCache(queryClient, targetId)
      close()
      // Keep guard through invalidation to deduplicate repeat confirmations.
      await queryClient.invalidateQueries({ queryKey: queryKeys.travels() })
      if (scope.isCurrent()) {
        void showToastMessage({
          type: 'success',
          text1: i18nT('travel:components.listTravel.ListTravelBase.puteshestvie_udaleno_58ad42fe'),
        })
      }
    } catch (error) {
      if (!scope.isCurrent()) return
      if (isExpectedOwnerMismatch(error)) {
        close()
        void showToastMessage({ type: 'error', text1: i18nT('sharedStatic:authScope.ownerMismatch') })
        void useAuthStore.getState().checkAuthentication()
        return
      }
      if (isTravelAlreadyDeletedError(error)) {
        removeTravelFromInfiniteTravelsCache(queryClient, targetId)
        close()
        await queryClient.invalidateQueries({ queryKey: queryKeys.travels() })
        return
      }
      const { errorMessage, errorDetails } = describeTravelDeleteError(error)
      if (Platform.OS === 'web') {
        setDeleteError(`${errorMessage}. ${errorDetails}`)
        // Keep the same scoped intent available for an explicit retry.
        return
      }
      close()
      void showToastMessage({ type: 'error', text1: errorMessage, text2: errorDetails, position: 'bottom' })
    } finally {
      if (inFlight.current === intent) inFlight.current = null
      // A closed confirmation cannot issue another DELETE from a retained
      // callback. Only a genuine web error with the dialog still visible is
      // retryable, and a stale completion cannot retire a newer intent.
      if (currentIntent.current === tag && (terminalClosure || !scope.isCurrent())) currentIntent.current = null
    }
  }, [queryClient])

  const requestDelete = useCallback((targetId: number) => {
    if (!authReady || !owner || !Number.isSafeInteger(targetId) || targetId <= 0 ||
      inFlight.current?.scope.isCurrent()) return
    const tag = Symbol('delete-travel-intent')
    currentIntent.current = tag
    const scope = captureSettingsOwnerScope(owner, () =>
      mounted.current && currentIntent.current === tag && useAuthStore.getState().authReady)
    if (!scope) { currentIntent.current = null; return }
    const intent = { targetId, tag, scope }
    setDeleteError(null)
    if (Platform.OS === 'web') {
      setDialog(intent)
      return
    }
    void confirmAction({
      title: i18nT('travel:components.listTravel.ListTravelBase.udalit_puteshestvie_b9ed27f5'),
      message: i18nT('travel:components.listTravel.ListTravelBase.eto_deystvie_nelzya_otmenit_dd4f9ae8'),
      confirmText: i18nT('common:action.delete'),
      cancelText: i18nT('common:action.cancel'),
    }).then(confirmed => {
      if (confirmed && scope.isCurrent()) void handleDelete(intent)
      else if (currentIntent.current === tag) currentIntent.current = null
    }).catch(() => {
      // System dialog rejection/cancellation on unsupported surfaces is not
      // permission to delete or to dismiss a newer confirmation.
      if (currentIntent.current === tag) currentIntent.current = null
    })
  }, [handleDelete, owner, authReady])

  const confirmDelete = useCallback(() => {
    if (dialog?.scope.isCurrent()) void handleDelete(dialog)
    else if (dialog && currentIntent.current === dialog.tag) {
      currentIntent.current = null
      setDialog(current => current?.tag === dialog.tag ? null : current)
      setDeleteError(null)
    }
  }, [dialog, handleDelete])

  const cancelDelete = useCallback(() => {
    currentIntent.current = null
    setDialog(null)
    setDeleteError(null)
  }, [])

  const visible = Boolean(dialog?.scope.isCurrent())
  return {
    deleteId: visible ? dialog?.targetId ?? null : null,
    deleteError: visible ? deleteError : null,
    requestDelete,
    confirmDelete,
    cancelDelete,
  }
}
