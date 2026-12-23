import type { QueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

// Holds a reference to the QueryClient that is actually mounted in the React
// tree (created per-render in app/_layout.tsx and passed to QueryClientProvider).
// Non-hook code (e.g. stores/authStore.ts during boot) uses this to read/seed
// the SAME cache the UI hooks read, so a profile fetch in checkAuthentication and
// a profile fetch in useUserProfile dedupe into one network request.
//
// LC-2: this is the ONLY client in the app — the former module singleton
// (`api/queryClient.ts`) targeted a separate cache and was removed; imperative
// callers (`api/geoQueries.ts`) resolve the mounted client through here.

let active: { client: QueryClient; token: symbol } | null = null;

const isServer = () => Platform.OS === 'web' && typeof window === 'undefined';

// Register from the committed provider, not a render/initializer. Each
// registration owns its disposal even if the same client is mounted twice.
export const registerActiveQueryClient = (client: QueryClient): (() => void) => {
    if (isServer()) return () => {};
    const token = Symbol('query-client-registration');
    active = { client, token };
    return () => {
        if (active?.token === token) active = null;
    };
};

export const setActiveQueryClient = (client: QueryClient | null): void => {
    // Concurrent web requests must never publish their private cache into a
    // process-wide imperative client. SSR consumers use the React provider.
    if (isServer()) return;
    active = client ? { client, token: Symbol('explicit-query-client') } : null;
};

export const getActiveQueryClient = (): QueryClient | null =>
    isServer() ? null : active?.client ?? null;
