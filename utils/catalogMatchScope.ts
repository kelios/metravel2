import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'
import { authTransitionAbort, getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest'

function readScope() {
  const state = useAuthStore.getState()
  if (!state.authReady || isAuthTransitionBlocked()) return null
  const owner = state.isAuthenticated ? state.userId : null
  if (state.isAuthenticated && !owner) return null
  if (!state.isAuthenticated && state.userId) return null
  return { owner, key: JSON.stringify([owner, getAuthSessionGeneration(), getSessionWriteMark(), getAuthTransitionRevision()]) }
}

export const getCatalogMatchScopeKey = (): string | null => readScope()?.key ?? null
export const getNoCatalogMatchScope = (): null => null
export const subscribeNoCatalogMatchScope = (): (() => void) => () => {}

export function subscribeCatalogMatchScope(listener: () => void): () => void {
  const unsubscribers = [useAuthStore.subscribe(listener), subscribeSessionWriteMark(listener), subscribeAuthTransition(listener)]
  return () => { unsubscribers.forEach(unsubscribe => unsubscribe()) }
}

/** The query's exact verified session survives neither credential rotation nor A→B→A. */
export function captureCatalogMatchScope(expectedKey?: string | null, signal?: AbortSignal) {
  const scope = readScope()
  if (signal?.aborted || !scope || (expectedKey !== undefined && scope.key !== expectedKey)) throw authTransitionAbort()
  const headers = scope.owner ? expectedOwnerHeaders(scope.owner) : {}
  const assertCurrent = () => {
    if (signal?.aborted || getCatalogMatchScopeKey() !== scope.key) throw authTransitionAbort()
  }
  return { owner: scope.owner, headers, assertCurrent }
}
