import { readRetryTwice } from '@/utils/queryRetryPolicy';
// hooks/useTripChatApi.ts
// React Query хуки чата участников поездки (Sprint 15 / блок 6, #422).
// Серверный стейт — только через React Query. Отправка дизейблится, когда
// can_post=false (архив завершённой поездки). Мок-режим до готовности BE.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  fetchTripChat,
  fetchTripChatMessages,
  markTripChatRead,
  sendTripMessage,
  type MarkTripChatReadResult,
  type SendTripMessageInput,
  type TripChatMessage,
  type TripChatThread,
} from '@/api/tripChat'

import { queryKeys } from '@/api/queryKeys'
import { useAuthStore } from '@/stores/authStore'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope'

const STALE_TIME = 60 * 1000

/** Тред чата поездки + статус/can_post (#418). */
export function useTripChat(tripId: string | number | null | undefined) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return useQuery<TripChatThread>({
    queryKey: queryKeys.tripChat(tripId),
    queryFn: () => fetchTripChat(tripId as string | number),
    enabled: isAuthenticated && tripId != null && tripId !== '',
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  })
}

/**
 * Сообщения треда (#422).
 *
 * #1829: гейт по авторизации обязателен, как и у `useTripChat`. Без него живой
 * `threadId`, оставшийся в памяти от предыдущего пользователя, отрисовывал бы
 * тела сообщений чужой поездки следующему вошедшему или гостю.
 */
export function useTripChatMessages(threadId: string | number | null | undefined) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const owner = useQueryOwner()
  return useQuery<TripChatMessage[]>({
    queryKey: queryKeys.tripChatMessages(owner, threadId),
    queryFn: () => fetchTripChatMessages(threadId as string | number),
    enabled: isAuthenticated && threadId != null && threadId !== '',
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  })
}

/** Отправка сообщения только в захваченный разрешённый тред. */
type ScopedTripSend = SendTripMessageInput & { tripId: number; scope: SettingsOwnerScope }

export function useSendTripMessage() {
  const qc = useQueryClient()
  return useMutation<TripChatMessage, unknown, ScopedTripSend>({
    mutationFn: ({ text, threadId, tripId, scope }) => sendTripMessage({ text, threadId }, () => {
      scope.beforeFetch()
      const thread = qc.getQueryData<TripChatThread>(queryKeys.tripChat(tripId))
      if (thread?.threadId !== threadId || !thread.canPost || thread.status === 'archived') {
        throw new Error('Trip chat cannot post')
      }
    }),
    onSuccess: (message, { scope, threadId }) => {
      if (!scope.isCurrent()) return
      const key = queryKeys.tripChatMessages(scope.owner, threadId)
      qc.setQueryData<TripChatMessage[]>(key, (old) => {
        const list = old ?? []
        if (list.some((m) => m.id === message.id)) return list
        return [...list, message]
      })
      void qc.invalidateQueries({ queryKey: key })
    },
  })
}

/** Пометить тред прочитанным. Сбрасывает unread_count в кэше треда. */
export function useMarkTripChatRead(threadId: string | number | null | undefined) {
  const qc = useQueryClient()
  return useMutation<MarkTripChatReadResult, unknown, number | undefined>({
    mutationFn: (lastReadMessageId?: number) =>
      markTripChatRead(Number(threadId), lastReadMessageId),
    onSuccess: (result) => {
      // Тред чата кэшируется по tripId (а не threadId), поэтому обновляем
      // unread_count во всех trip-chat кэшах, чей thread совпал с прочитанным.
      qc.setQueriesData<TripChatThread>(
        { queryKey: queryKeys.tripChatAll(), exact: false },
        (old) =>
          old && old.threadId === result.threadId
            ? { ...old, unreadCount: result.unreadCount }
            : old,
      )
    },
  })
}
