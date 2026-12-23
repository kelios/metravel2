import { useMemo, useSyncExternalStore } from 'react'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'
import { getAuthorVisibilityRevision, subscribeAuthorVisibility } from '@/api/blockSensitiveQueries'
import { captureSettingsOwnerScope } from '@/utils/settingsOwnerScope'
import type { SeriesScope } from '@/api/travelSeries'

const serverZero=()=>0
export type VisibleSeriesScope = SeriesScope & { key:string }

/** No private/shared persistent cache. Current presentation/fetch must share the
 * same verified viewer, transition mark, and authoritative block visibility. */
export function useTravelSeriesScope(active:boolean):VisibleSeriesScope|null {
  const ready=useAuthStore(s=>s.authReady)
  const authenticated=useAuthStore(s=>s.isAuthenticated)
  const owner=useAuthStore(s=>s.isAuthenticated?s.userId:null)
  const transition=useSyncExternalStore(subscribeAuthTransition,getAuthTransitionRevision,serverZero)
  const generation=useAuthStore(()=>getAuthSessionGeneration())
  const mark=useSyncExternalStore(subscribeSessionWriteMark,getSessionWriteMark,serverZero)
  const visibility=useSyncExternalStore(subscribeAuthorVisibility,getAuthorVisibilityRevision,serverZero)
  return useMemo(()=>{
    if (!active || !ready || isAuthTransitionBlocked() || (authenticated&&!owner)) return null
    const captured=owner?captureSettingsOwnerScope(owner,()=>useAuthStore.getState().authReady):null
    if(owner&&!captured)return null
    const isCurrent=()=>{
      const current=useAuthStore.getState()
      return current.authReady && !isAuthTransitionBlocked() && current.isAuthenticated===authenticated &&
        (current.isAuthenticated?current.userId:null)===owner && getAuthSessionGeneration()===generation &&
        getSessionWriteMark()===mark && getAuthTransitionRevision()===transition && getAuthorVisibilityRevision()===visibility &&
        (!captured || captured.isCurrent())
    }
    return {owner,key:JSON.stringify([owner,generation,mark,transition,visibility]),isCurrent}
  },[active,ready,authenticated,owner,generation,mark,transition,visibility])
}
