import { useMemo, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { articleQueryOptions } from '@/api/articleQueries'
import { getAuthorVisibilityRevision, isAuthoredByBlocked, subscribeAuthorVisibility } from '@/api/blockSensitiveQueries'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'
import { canReadPublicAsGuest, isAuthPublicationInProgress, isAuthTransitionBlocked } from '@/utils/authTransition'

const inactive = () => () => {}
const serverSnapshot = () => null

function subscribeViewer(notify: () => void) {
  // The verified store subscription also covers auth transitions.
  const detach = [useAuthStore.subscribe(notify), subscribeSessionWriteMark(notify), subscribeAuthorVisibility(notify)]
  return () => detach.forEach(unsubscribe => unsubscribe())
}

function viewerKey() {
  const state = useAuthStore.getState()
  return JSON.stringify([state.isAuthenticated, state.userId, state.authReady,
    getAuthSessionGeneration(), getSessionWriteMark(), getAuthorVisibilityRevision()])
}

/** Breadcrumb and page share a scoped request. Unrelated routes subscribe to nothing. */
export function useArticleQuery(param: string | null) {
  const key = useSyncExternalStore(param ? subscribeViewer : inactive, param ? viewerKey : serverSnapshot, serverSnapshot)
  const viewer = useMemo(() => {
    if (key === null) return null
    const offlineOnly = canReadPublicAsGuest()
    return {
      key,
      offlineOnly,
      isCurrent: () => key === viewerKey() && (offlineOnly ? canReadPublicAsGuest() : !isAuthTransitionBlocked()),
    }
  }, [key])
  const options = articleQueryOptions(param, viewer)
  const query = useQuery({ ...options, enabled: options.enabled && !isAuthPublicationInProgress() })
  const visible = query.data && viewer?.isCurrent() && !isAuthoredByBlocked(query.data) ? query.data : null
  return { query, visible, viewer }
}
