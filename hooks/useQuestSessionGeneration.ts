import { useSyncExternalStore } from 'react'
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getAuthPublicationRevision, needsAuthIdentityProof } from '@/utils/authTransition'
import { getSessionWriteMark } from '@/utils/authTokenStore'
import { subscribeVerifiedOwnerSession } from '@/utils/verifiedOwnerSession'

// Resume offers are network reads. Any transition invalidates a captured read.
export const questSessionGeneration = () => `${getAuthSessionGeneration()}:${getSessionWriteMark()}`
export const useQuestSessionGeneration = () =>
  useSyncExternalStore(subscribeVerifiedOwnerSession, questSessionGeneration, questSessionGeneration)

// A successful token rotation keeps the same owner and session write mark.
// An actual publication, even A → B → A, or uncertain credentials retire play.
export function questPlayerGeneration() {
  const { userId, isAuthenticated } = useAuthStore.getState()
  return JSON.stringify([userId, isAuthenticated, getSessionWriteMark(), getAuthPublicationRevision(), needsAuthIdentityProof()])
}

export const useQuestPlayerGeneration = () =>
  useSyncExternalStore(subscribeVerifiedOwnerSession, questPlayerGeneration, questPlayerGeneration)
