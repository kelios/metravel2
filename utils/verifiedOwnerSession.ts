import { useSyncExternalStore } from 'react';
import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore';
import { getSessionWriteMark, subscribeSessionWriteMark } from '@/utils/authTokenStore';
import { getAuthTransitionRevision, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition';

/** A verified, non-secret owner/session presentation scope, never persisted. */
export const getVerifiedOwnerSession = (): string | null => {
  const state = useAuthStore.getState();
  if (!state.authReady || !state.isAuthenticated || !state.userId || isAuthTransitionBlocked()) return null;
  return JSON.stringify([state.userId, getAuthSessionGeneration(), getSessionWriteMark(), getAuthTransitionRevision()]);
};

export function subscribeVerifiedOwnerSession(onChange: () => void): () => void {
  const auth = useAuthStore.subscribe(onChange);
  const mark = subscribeSessionWriteMark(onChange);
  const transition = subscribeAuthTransition(onChange);
  return () => { auth(); mark(); transition(); };
}

const noServerOwner = () => null;
export const useVerifiedOwnerSession = () => useSyncExternalStore(subscribeVerifiedOwnerSession, getVerifiedOwnerSession, noServerOwner);

/** The first tuple entry is the verified owner; the remainder is runtime-only. */
export const verifiedOwnerId = (session: string | null): string | null => {
  if (!session) return null;
  try { const owner = JSON.parse(session)[0]; return typeof owner === 'string' && owner.length > 0 ? owner : null; }
  catch { return null; }
};
