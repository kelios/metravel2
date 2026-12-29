import { createContext } from 'react';
import type { AuthStore } from '@/stores/authState';

// This alias is the selector result contract, not the context value.
export type AuthContextType = AuthStore;
export const AUTH_PROVIDER_PRESENT = true as const;
export type AuthProviderPresence = typeof AUTH_PROVIDER_PRESENT;

const globalForAuthContext = globalThis as any;
// Provider wiring only: read verified auth state through useAuth/selectors.
export const AuthContext: ReturnType<typeof createContext<AuthProviderPresence | undefined>> =
  globalForAuthContext.__metravelAuthContext ??
  createContext<AuthProviderPresence | undefined>(undefined);
globalForAuthContext.__metravelAuthContext = AuthContext;
