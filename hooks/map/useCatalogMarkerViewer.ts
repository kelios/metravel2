import { useSyncExternalStore } from 'react'
import { getAuthSessionGeneration, useAuthStore, type AuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'

type MarkerViewer = Pick<AuthStore, 'isAuthenticated' | 'userId'>

export const PENDING_MARKER_VIEWER = 'auth-transition-pending'

export const catalogMarkerViewerKey = (state: MarkerViewer = useAuthStore.getState()): string =>
  isAuthTransitionBlocked() ? PENDING_MARKER_VIEWER : state.isAuthenticated ? `account:${state.userId ?? 'pending'}:${getAuthSessionGeneration()}:${getSessionWriteMark()}` : 'guest'

export const useCatalogMarkerViewer = () => {
  useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0)
  useSyncExternalStore(subscribeSessionWriteMark, getSessionWriteMark, () => 0)
  const isAuthenticated = useAuthStore(state => state.isAuthenticated)
  const userId = useAuthStore(state => state.userId)
  return catalogMarkerViewerKey({ isAuthenticated, userId })
}
