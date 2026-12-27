import { useMemo, useSyncExternalStore } from 'react'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition'
import { getAuthorVisibilityRevision, subscribeAuthorVisibility } from '@/api/blockSensitiveQueries'
import { isCanonicalNumericId } from '@/utils/canonicalNumericId'

export type CatalogSpatialScope = Readonly<{ owner: string | null; key: string; isCurrent: () => boolean }>
const serverZero=()=>0

/** A public map is a guest map only after auth has proved guest. Signed reads
 * use an explicit expected owner. Every viewer/visibility epoch retires both
 * presentation and in-flight selection before new data is accepted. */
export function useCatalogSpatialScope(active: boolean): CatalogSpatialScope | null {
  const ready=useAuthStore(s=>s.authReady)
  const authenticated=useAuthStore(s=>s.isAuthenticated)
  const userId=useAuthStore(s=>s.userId)
  const generation=useAuthStore(()=>getAuthSessionGeneration())
  const mark=useSyncExternalStore(subscribeSessionWriteMark,getSessionWriteMark,serverZero)
  const transition=useSyncExternalStore(subscribeAuthTransition,getAuthTransitionRevision,serverZero)
  const visibility=useSyncExternalStore(subscribeAuthorVisibility,getAuthorVisibilityRevision,serverZero)
  return useMemo(()=>{
    if(!active||!ready||isAuthTransitionBlocked()||(authenticated?(typeof userId!=='string'||!isCanonicalNumericId(userId)):userId!=null))return null
    const owner=authenticated?String(userId):null
    const isCurrent=()=>{
      const s=useAuthStore.getState()
      return s.authReady&&!isAuthTransitionBlocked()&&s.isAuthenticated===authenticated&&s.userId===userId&&
        getAuthSessionGeneration()===generation&&getSessionWriteMark()===mark&&
        getAuthTransitionRevision()===transition&&getAuthorVisibilityRevision()===visibility
    }
    return {owner,key:JSON.stringify([owner,generation,mark,transition,visibility]),isCurrent}
  },[active,ready,authenticated,userId,generation,mark,transition,visibility])
}
