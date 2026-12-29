import { AppState } from 'react-native';
import { shouldUseStoredAuthToken } from '@/utils/authPlatform';
import {
    browserBindingSnapshot, readBinding, recoveryGeneration, subscribeLoginBinding, withLoginLock, type LoginBinding,
} from '@/utils/loginBinding';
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

// Dispose on unmount. Reacquire on resume before touching the per-login journal.
export async function acquireVerifiedLogin(onClose: () => void, verifyLogin: (binding: LoginBinding) => Promise<boolean>) {
    const session = getVerifiedOwnerSession();
    const owner = verifiedOwnerId(session);
    const generation = recoveryGeneration();
    const native = shouldUseStoredAuthToken();
    if (!owner || generation === null || (!native && typeof document === 'undefined')) return null;
    let closed = false;
    const cleanups: (() => void)[] = [];
    function dispose() {
        if (closed) return;
        closed = true;
        for (const unsubscribe of cleanups) unsubscribe();
    }
    function expire() {
        if (closed) return;
        dispose();
        onClose();
    }
    cleanups.push(subscribeLoginBinding(expire), subscribeVerifiedOwnerSession(expire));
    if (native) {
        const subscription = AppState.addEventListener('change', expire);
        cleanups.push(() => subscription.remove());
    } else {
        document.addEventListener('visibilitychange', expire);
        window.addEventListener('pagehide', expire);
        cleanups.push(() => {
            document.removeEventListener('visibilitychange', expire);
            window.removeEventListener('pagehide', expire);
        });
    }
    try {
        const snapshot = native ? null : browserBindingSnapshot();
        const current = () => {
            try {
                return !closed && generation === recoveryGeneration() && session === getVerifiedOwnerSession()
                    && (native ? AppState.currentState === 'active' : !document.hidden && snapshot === browserBindingSnapshot());
            } catch { return false; }
        };
        const lease = await withLoginLock(async locked => {
            if (!locked || !current()) return null;
            const binding = await readBinding();
            if (binding?.owner !== owner || !current() || !await verifyLogin(binding) || !current()) return null;
            return { owner, loginId: binding.loginId, current, dispose };
        });
        if (lease?.current()) return lease;
    } catch { /* a proof failure never falls back to the public account ID */ }
    dispose();
    return null;
}
