import type { ContextType } from 'react';
import type { AuthContext, AuthContextType } from '@/context/authContextBase';

// Compiled by a scoped type fixture: context presence cannot masquerade as state.
export type ProviderPresence = ContextType<typeof AuthContext>;
// @ts-expect-error - only selectors expose auth state, never the context marker.
export type ForbiddenRawOwner = NonNullable<ProviderPresence>['userId'];
export type SelectedOwner = AuthContextType['userId'];
