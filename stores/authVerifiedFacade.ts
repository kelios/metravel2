import { useSyncExternalStore } from 'react';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { AuthStore } from '@/stores/authState';
import { getAuthTransitionRevision, isAuthPublicationInProgress, isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition';

export function createVerifiedAuthStore(rawAuthStore: UseBoundStore<StoreApi<AuthStore>>) {
    let lastRawState: AuthStore | undefined;
    let lastTransitionRevision = -1;
    let lastVerifiedState: AuthStore | undefined;
    function verifiedAuthState(state: AuthStore): AuthStore {
        const revision = getAuthTransitionRevision();
        if (lastRawState === state && lastTransitionRevision === revision && lastVerifiedState) return lastVerifiedState;
        lastRawState = state;
        lastTransitionRevision = revision;
        lastVerifiedState = isAuthTransitionBlocked() ? { ...state,
            isAuthenticated: false, userId: null, username: '', userAvatar: null,
            isSuperuser: false, isPremium: false, authReady: !isAuthPublicationInProgress() && state.authReady,
        } : state;
        return lastVerifiedState;
    }

    function useVerifiedAuthStore<T = AuthStore>(selector?: (state: AuthStore) => T): T {
        useSyncExternalStore(subscribeAuthTransition, getAuthTransitionRevision, () => 0);
        return rawAuthStore(state => selector ? selector(verifiedAuthState(state)) : verifiedAuthState(state) as T);
    }

    /** Reactive owner facade: all external selectors, imperative reads and
     * subscriptions see no verified owner during partial/uncertain transitions.
     * Raw owner state is private to the publication/cache-reset machinery, so a
     * failed replacement does not destroy the previous owner's local drafts. */
    return Object.assign(useVerifiedAuthStore, {
        ...rawAuthStore,
        getState: () => verifiedAuthState(rawAuthStore.getState()),
        subscribe: (listener: (state: AuthStore, previous: AuthStore) => void) => {
            let previous = verifiedAuthState(rawAuthStore.getState());
            const notify = () => {
                const next = verifiedAuthState(rawAuthStore.getState());
                if (next === previous) return;
                const old = previous; previous = next; listener(next, old);
            };
            const unsubscribeStore = rawAuthStore.subscribe(notify);
            const unsubscribeTransition = subscribeAuthTransition(notify);
            return () => { unsubscribeStore(); unsubscribeTransition(); };
        },
    }) as typeof rawAuthStore;
}
