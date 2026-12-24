import { useSyncExternalStore } from 'react';
import { onlineManager } from '@tanstack/react-query';

// A fresh public proof is more conservative than an ordinary cached catalog:
// an explicit browser-offline event invalidates it immediately, even while the
// query reachability listener is checking the connection.
function subscribe(callback: () => void) {
    const unsubscribe = onlineManager.subscribe(callback);
    if (typeof window !== 'undefined') {
        window.addEventListener?.('online', callback);
        window.addEventListener?.('offline', callback);
    }
    return () => {
        unsubscribe();
        if (typeof window !== 'undefined') {
            window.removeEventListener?.('online', callback);
            window.removeEventListener?.('offline', callback);
        }
    };
}

export const isVerifiedPublicProofOnline = () => onlineManager.isOnline()
    && (typeof navigator === 'undefined' || navigator.onLine !== false);

export function useVerifiedPublicProofOnline() {
    return useSyncExternalStore(subscribe, isVerifiedPublicProofOnline, () => false);
}
