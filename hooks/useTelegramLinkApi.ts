// hooks/useTelegramLinkApi.ts
// React Query хуки привязки Telegram к профилю (Sprint 15 / блок 6, FE-421).
// Серверный стейт — только через React Query. Все мутации инвалидируют
// exact session key, so identity cleanup/invalidation never revives another session.

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { hashKey, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import {
  confirmTelegramAuth,
  fetchMyTelegramLink,
  startTelegramAuth,
  updateTelegramLink,
  type TelegramAuthStart,
  type TelegramLink,
  type UpdateTelegramLinkInput,
} from '@/api/telegramLink';

import { queryKeys } from '@/api/queryKeys';
import { ApiError } from '@/api/clientErrors';
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest';
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { useQueryOwner } from '@/hooks/useQueryOwner';
import { getCatalogMatchScopeKey, getNoCatalogMatchScope, subscribeCatalogMatchScope } from '@/utils/catalogMatchScope';

const STALE_TIME = 5 * 60 * 1000;

// Preserve the existing owner prefix so identity sweeps still find all sessions.
export const telegramLinkSessionQueryKey = (owner: string | null, sessionKey: string | null, authorityRevision = 0) =>
  [...queryKeys.myTelegramLink(owner), sessionKey, authorityRevision] as const;
const useTelegramSessionKey = () => useSyncExternalStore(subscribeCatalogMatchScope, getCatalogMatchScopeKey, getNoCatalogMatchScope);
// This local authority epoch is per QueryClient; only the last revoked session
// is retained, no user data or credentials. A PATCH refusal cannot leave a warm
// GET authoritative, and a delayed old GET must not populate the replacement key.
type AuthorityState = { sessionKey: string | null; revision: number; listeners: Set<() => void> };
const authorityByClient = new WeakMap<QueryClient, AuthorityState>();
function authorityState(client: QueryClient) {
  let state = authorityByClient.get(client);
  if (!state) { state = { sessionKey: null, revision: 0, listeners: new Set() }; authorityByClient.set(client, state); }
  return state;
}
export function getTelegramAuthorityRevision(client: QueryClient, sessionKey: string | null): number {
  const state = authorityByClient.get(client);
  return state && state.sessionKey === sessionKey ? state.revision : 0;
}
function useTelegramAuthorityRevision(client: QueryClient, sessionKey: string | null) {
  const subscribe = useCallback((listener: () => void) => {
    const listeners = authorityState(client).listeners;
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [client]);
  const snapshot = useCallback(() => getTelegramAuthorityRevision(client, sessionKey), [client, sessionKey]);
  return useSyncExternalStore(subscribe, snapshot, () => 0);
}
const ownerRefused = (error: unknown) => isExpectedOwnerMismatch(error) || (error instanceof ApiError && error.status === 401);
export function isTelegramAuthorityCurrent(client: QueryClient, owner: string | null | undefined, sessionKey: string | null, revision: number): boolean {
  const state = client.getQueryState<TelegramLink>(telegramLinkSessionQueryKey(owner ?? null, sessionKey, revision));
  return Boolean(owner && sessionKey && getCatalogMatchScopeKey() === sessionKey && getTelegramAuthorityRevision(client, sessionKey) === revision && state?.data && !ownerRefused(state.error));
}
export type TelegramSettingsScope = SettingsOwnerScope & { sessionKey: string; authorityRevision: number };
const ownerChanged = () => Object.assign(new Error('Settings owner changed'), { name: 'AbortError' });
const assertTelegramScope = (client: QueryClient, scope: TelegramSettingsScope) => {
  scope.beforeFetch();
  if (getCatalogMatchScopeKey() !== scope.sessionKey || getTelegramAuthorityRevision(client, scope.sessionKey) !== scope.authorityRevision) throw ownerChanged();
};
function revokeTelegramAuthority(client: QueryClient, scope: TelegramSettingsScope) {
  // Server denial belongs to the credential authority, not the originating
  // component's lifetime. A new mount on the same session must retire too,
  // while a denial from any older credential generation or epoch is ignored.
  if (getCatalogMatchScopeKey() !== scope.sessionKey || !captureSettingsOwnerScope(scope.owner) || getTelegramAuthorityRevision(client, scope.sessionKey) !== scope.authorityRevision) return;
  const state = authorityState(client);
  // Revoke synchronously before notifications or query cancellation.
  state.sessionKey = scope.sessionKey;
  state.revision = scope.authorityRevision + 1;
  state.listeners.forEach(listener => listener());
  client.removeQueries({ queryKey: telegramLinkSessionQueryKey(scope.owner, scope.sessionKey, scope.authorityRevision), exact: true });
}

/** Текущая привязка Telegram (только для авторизованного). */
export function useMyTelegramLink() {
  const owner = useQueryOwner();
  const qc = useQueryClient();
  const sessionKey = useTelegramSessionKey();
  const authorityRevision = useTelegramAuthorityRevision(qc, sessionKey);
  const currentRevision = () => getTelegramAuthorityRevision(qc, sessionKey) === authorityRevision;
  const query = useQuery<TelegramLink>({
    queryKey: telegramLinkSessionQueryKey(owner, sessionKey, authorityRevision),
    queryFn: async ({ signal }) => {
      const scope = captureSettingsOwnerScope(owner, () => Boolean(sessionKey) && getCatalogMatchScopeKey() === sessionKey && currentRevision() && !signal.aborted);
      if (!scope || !sessionKey) throw ownerChanged();
      scope.beforeFetch();
      try {
        const link = await fetchMyTelegramLink(scope);
        scope.beforeFetch();
        return link;
      } catch (error) {
        // A warm read refusal retires the old activation even if React batches
        // the refusal and the next success. Never loop on a cold denied read.
        if (ownerRefused(error) && qc.getQueryData(telegramLinkSessionQueryKey(owner, sessionKey, authorityRevision)) !== undefined) {
          revokeTelegramAuthority(qc, { ...scope, sessionKey, authorityRevision });
        }
        throw error;
      }
    },
    enabled: Boolean(owner && sessionKey),
    staleTime: STALE_TIME,
    retry: false,
  });
  const { refetch } = query;
  useEffect(() => {
    if (!owner || !sessionKey) return;
    let active = true;
    const cache = qc.getQueryCache();
    const key = telegramLinkSessionQueryKey(owner, sessionKey, authorityRevision);
    // The second identity cleanup can remove the new owner's query while its
    // observer is already mounted. Rebuild only this missing, current-owner
    // read after the removal batch; never keep old private data or undo the sweep.
    const recover = () => {
      if (!active || !captureSettingsOwnerScope(owner, () => getCatalogMatchScopeKey() === sessionKey && getTelegramAuthorityRevision(qc, sessionKey) === authorityRevision) || cache.find({ queryKey: key, exact: true })) return;
      void refetch();
    };
    const hash = hashKey(key);
    const unsubscribe = cache.subscribe((event) => {
      if (event.type === 'removed' && event.query.queryHash === hash) {
        void Promise.resolve().then(recover);
      }
    });
    recover(); // a removal may already have happened before this effect mounted
    return () => { active = false; unsubscribe(); };
  }, [owner, sessionKey, authorityRevision, qc, refetch]);
  // Never expose placeholder data from a previous query key or retained data
  // after the server has rejected this session’s account identity.
  const rejectedOwner = ownerRefused(query.error);
  return { ...query, sessionKey, authorityRevision, data: owner && sessionKey && !query.isPlaceholderData && !rejectedOwner ? query.data : undefined };
}

/** Обновление username/предпочитаемого мессенджера. */
export function useUpdateTelegramLink() {
  const qc = useQueryClient();
  const owner = useQueryOwner();
  const sessionKey = useTelegramSessionKey();
  const authorityRevision = useTelegramAuthorityRevision(qc, sessionKey);
  return useMutation<TelegramLink, unknown, { input: UpdateTelegramLinkInput; scope: TelegramSettingsScope }>({
    mutationKey: [...telegramLinkSessionQueryKey(owner, sessionKey, authorityRevision), 'update'],
    retry: false,
    mutationFn: async ({ input, scope }) => {
      const beforeFetch = () => assertTelegramScope(qc, scope);
      beforeFetch();
      try {
        const link = await updateTelegramLink(input, { owner: scope.owner, beforeFetch });
        beforeFetch();
        return link;
      } catch (error) {
        if (ownerRefused(error)) revokeTelegramAuthority(qc, scope);
        throw error;
      }
    },
    onSuccess: (link, { scope }) => {
      if (!scope.isCurrent() || getCatalogMatchScopeKey() !== scope.sessionKey || getTelegramAuthorityRevision(qc, scope.sessionKey) !== scope.authorityRevision) return;
      const key = telegramLinkSessionQueryKey(scope.owner, scope.sessionKey, scope.authorityRevision);
      qc.setQueryData<TelegramLink>(key, link);
      void qc.invalidateQueries({ queryKey: key, exact: true });
    },
  });
}

/** Старт авторизации: BE отдаёт deeplink на t.me-бота. */
export function useStartTelegramAuth() {
  const owner = useQueryOwner();
  const qc = useQueryClient();
  const sessionKey = useTelegramSessionKey();
  const authorityRevision = useTelegramAuthorityRevision(qc, sessionKey);
  return useMutation<TelegramAuthStart, unknown, SettingsOwnerScope>({
    mutationKey: [...telegramLinkSessionQueryKey(owner, sessionKey, authorityRevision), 'start'],
    mutationFn: (scope) => startTelegramAuth(scope.beforeFetch),
  });
}

/** Подтверждение авторизации по токену из deeplink. */
export function useConfirmTelegramAuth() {
  const qc = useQueryClient();
  const owner = useQueryOwner();
  const sessionKey = useTelegramSessionKey();
  const authorityRevision = useTelegramAuthorityRevision(qc, sessionKey);
  return useMutation<{ telegramVerified: true }, unknown, { token: string; scope: SettingsOwnerScope }>({
    mutationKey: [...telegramLinkSessionQueryKey(owner, sessionKey, authorityRevision), 'confirm'],
    mutationFn: ({ token, scope }) => confirmTelegramAuth(token, scope.beforeFetch),
    onSuccess: (_result, { scope }) => {
      const currentKey = getCatalogMatchScopeKey();
      if (scope.isCurrent() && currentKey) void qc.invalidateQueries({ queryKey: telegramLinkSessionQueryKey(scope.owner, currentKey, getTelegramAuthorityRevision(qc, currentKey)), exact: true });
    },
  });
}
