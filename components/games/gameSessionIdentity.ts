import { useSyncExternalStore } from 'react'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore'

const getSnapshot = (): string => JSON.stringify([getAuthSessionGeneration(), getSessionWriteMark()])
const getServerSnapshot = (): string => '[0,0]'

function subscribe(onChange: () => void): () => void {
  const unsubscribeAuth = useAuthStore.subscribe(onChange)
  const unsubscribeMark = subscribeSessionWriteMark(onChange)
  return () => {
    unsubscribeAuth()
    unsubscribeMark()
  }
}

/** Non-secret session identity for keyed game presentation, not a persisted key. */
export function useGameSessionIdentity(): string {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
