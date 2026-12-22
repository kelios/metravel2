import { readRetryTwice } from '@/utils/queryRetryPolicy';
// hooks/useTelegramLinkApi.ts
// React Query хуки привязки Telegram к профилю (Sprint 15 / блок 6, FE-421).
// Серверный стейт — только через React Query. Все мутации инвалидируют
// queryKeys.myTelegramLink(owner), чтобы статус верификации/мессенджера переподтянулся.

import { useEffect } from 'react';
import { hashKey, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope';
import { useQueryOwner } from '@/hooks/useQueryOwner';

const STALE_TIME = 5 * 60 * 1000;

/** Текущая привязка Telegram (только для авторизованного). */
export function useMyTelegramLink() {
  const owner = useQueryOwner();
  const qc = useQueryClient();
  const query = useQuery<TelegramLink>({
    queryKey: queryKeys.myTelegramLink(owner),
    queryFn: () => {
      const scope = captureSettingsOwnerScope(owner);
      if (!scope) throw Object.assign(new Error('Settings owner changed'), { name: 'AbortError' });
      return fetchMyTelegramLink(scope.beforeFetch);
    },
    enabled: owner !== null,
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  });
  const { refetch } = query;
  useEffect(() => {
    if (!owner) return;
    let active = true;
    const cache = qc.getQueryCache();
    const key = queryKeys.myTelegramLink(owner);
    // The second identity cleanup can remove the new owner's query while its
    // observer is already mounted. Rebuild only this missing, current-owner
    // read after the removal batch; never keep old private data or undo the sweep.
    const recover = () => {
      if (!active || !captureSettingsOwnerScope(owner) || cache.find({ queryKey: key, exact: true })) return;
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
  }, [owner, qc, refetch]);
  return query;
}

/** Обновление username/предпочитаемого мессенджера. */
export function useUpdateTelegramLink() {
  const qc = useQueryClient();
  const owner = useQueryOwner();
  return useMutation<TelegramLink, unknown, { input: UpdateTelegramLinkInput; scope: SettingsOwnerScope }>({
    mutationKey: [...queryKeys.myTelegramLink(owner), 'update'],
    mutationFn: ({ input, scope }) => updateTelegramLink(input, scope.beforeFetch),
    onSuccess: (link, { scope }) => {
      if (!scope.isCurrent()) return;
      const key = queryKeys.myTelegramLink(scope.owner);
      qc.setQueryData<TelegramLink>(key, link);
      void qc.invalidateQueries({ queryKey: key });
    },
  });
}

/** Старт авторизации: BE отдаёт deeplink на t.me-бота. */
export function useStartTelegramAuth() {
  const owner = useQueryOwner();
  return useMutation<TelegramAuthStart, unknown, SettingsOwnerScope>({
    mutationKey: [...queryKeys.myTelegramLink(owner), 'start'],
    mutationFn: (scope) => startTelegramAuth(scope.beforeFetch),
  });
}

/** Подтверждение авторизации по токену из deeplink. */
export function useConfirmTelegramAuth() {
  const qc = useQueryClient();
  const owner = useQueryOwner();
  return useMutation<{ telegramVerified: true }, unknown, { token: string; scope: SettingsOwnerScope }>({
    mutationKey: [...queryKeys.myTelegramLink(owner), 'confirm'],
    mutationFn: ({ token, scope }) => confirmTelegramAuth(token, scope.beforeFetch),
    onSuccess: (_result, { scope }) => {
      if (scope.isCurrent()) void qc.invalidateQueries({ queryKey: queryKeys.myTelegramLink(scope.owner) });
    },
  });
}
