import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readRetryTwice } from '@/utils/queryRetryPolicy'
import { onlineManager, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import {
  fetchTripChat, fetchTripChatMessages, markTripChatRead, sendTripMessage,
  type MarkTripChatReadResult, type SendTripMessageInput, type TripChatMessage, type TripChatThread,
} from '@/api/tripChat'
import { queryKeys } from '@/api/queryKeys'
import { subscribeAuthorBlock } from '@/api/blockSensitiveQueries'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { captureSettingsOwnerScope, type SettingsOwnerScope } from '@/utils/settingsOwnerScope'

const STALE_TIME = 60 * 1000
const PAGE_SIZE = 50
const denied = (error: unknown) => [401, 403, 404].includes(Number((error as { status?: unknown } | null)?.status))
type Cursor = string | undefined
export type TripChatPage = { items: TripChatMessage[]; nextCursor: Cursor; newestCursor?: string }
type TripChatHistory = InfiniteData<TripChatPage, Cursor> & { accessErrorStatus?: number; hasMoreNewer?: boolean }
type ManualKind = 'older' | 'newer'
type ManualState = { key: string; kind: ManualKind; pending: boolean; error?: unknown }

function requireScope(owner: string | null, signal: AbortSignal) {
  const scope = captureSettingsOwnerScope(owner, () => !signal.aborted)
  if (!scope) throw Object.assign(new Error('Trip chat owner changed'), { name: 'AbortError' })
  return scope
}

function pageFromRows(items: TripChatMessage[], cursor?: string): TripChatPage {
  const oldest = items.reduce((min, row) => Math.min(min, row.id), Infinity)
  const newest = items.reduce((max, row) => Math.max(max, row.id), 0)
  if (items.length >= PAGE_SIZE && (!Number.isSafeInteger(oldest) || oldest <= 0
      || (cursor && oldest >= Number(cursor)))) throw new Error('Invalid trip chat cursor')
  return {
    items, nextCursor: items.length === PAGE_SIZE ? String(oldest) : undefined,
    newestCursor: newest > 0 ? String(newest) : undefined,
  }
}

function deniedHistory(history: TripChatHistory | undefined) {
  return history?.accessErrorStatus !== undefined
}

export function useTripChat(tripId: string | number | null | undefined) {
  const owner = useQueryOwner()
  return useQuery<TripChatThread>({
    queryKey: queryKeys.tripChat(owner, tripId),
    queryFn: async ({ signal }) => {
      const scope = requireScope(owner, signal)
      const thread = await fetchTripChat(tripId as string | number, { signal, beforeFetch: scope.beforeFetch })
      scope.beforeFetch()
      return thread
    },
    enabled: !!owner && tripId != null && tripId !== '',
    staleTime: STALE_TIME,
    retry: readRetryTwice,
  })
}

/** Only an initial head query. History is appended by explicit, bounded
 * cursor reads rather than an InfiniteQuery's replay of every loaded page. */
export function useTripChatMessages(threadId: string | number | null | undefined) {
  const owner = useQueryOwner()
  const qc = useQueryClient()
  const key = useMemo(() => queryKeys.tripChatMessages(owner, threadId), [owner, threadId])
  const scopeKey = JSON.stringify(key)
  const enabled = !!owner && threadId != null && threadId !== ''
  const entry = useRef<{ key: string; hadCache: boolean } | null>(null)
  if (entry.current?.key !== scopeKey) entry.current = { key: scopeKey, hadCache: !!qc.getQueryData<TripChatHistory>(key)?.pages.length }
  const query = useQuery<TripChatHistory>({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const scope = requireScope(owner, signal)
      const items = await fetchTripChatMessages(threadId as string | number, {
        direction: 'desc', limit: PAGE_SIZE, signal, beforeFetch: scope.beforeFetch,
      })
      scope.beforeFetch()
      return { pages: [pageFromRows(items)], pageParams: [undefined] }
    },
    enabled,
    staleTime: STALE_TIME,
    retry: readRetryTwice,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const request = useRef<AbortController | null>(null)
  const [manual, setManual] = useState<ManualState | null>(null)
  const state = manual?.key === scopeKey ? manual : null
  const stop = useCallback(() => {
    request.current?.abort()
    request.current = null
  }, [])

  const readPage = useCallback(async (kind: ManualKind) => {
    const currentData = () => qc.getQueryData<TripChatHistory>(key)
    const snapshot = currentData()
    const result = () => ({ data: currentData(), isFetchNextPageError: false })
    if (!enabled || !onlineManager.isOnline() || request.current || qc.getQueryState(key)?.fetchStatus !== 'idle') return result()
    const first = snapshot?.pages[0]
    const last = snapshot?.pages.at(-1)
    if (kind === 'older' && (!last?.nextCursor || deniedHistory(snapshot))) return result()
    const direction = kind === 'newer' && first?.newestCursor ? 'asc' : 'desc'
    const cursor = kind === 'older' ? last?.nextCursor : direction === 'asc' ? first?.newestCursor : undefined
    const origin = qc.getQueryCache().find({ queryKey: key, exact: true })
    const controller = new AbortController()
    const scope = captureSettingsOwnerScope(owner, () => !controller.signal.aborted)
    if (!scope) return result()
    const isCurrent = () => scope.isCurrent() && request.current === controller
      && qc.getQueryCache().find({ queryKey: key, exact: true }) === origin
    request.current = controller
    setManual({ key: scopeKey, kind, pending: true })
    try {
      const items = await fetchTripChatMessages(threadId as string | number, {
        direction, cursor, limit: PAGE_SIZE, signal: controller.signal, beforeFetch: scope.beforeFetch,
      })
      if (!isCurrent() || qc.getQueryState(key)?.fetchStatus !== 'idle') return result()
      qc.setQueryData<TripChatHistory>(key, old => {
        if (kind === 'older') {
          if (!old || deniedHistory(old) || old.pages.at(-1)?.nextCursor !== cursor) return old
          return { ...old, pages: [...old.pages, pageFromRows(items, cursor)], pageParams: [...old.pageParams, cursor] }
        }
        if (direction === 'asc') {
          if (!old || deniedHistory(old) || old.pages[0]?.newestCursor !== cursor) return old
          const head = old.pages[0]
          const newest = items.reduce((max, row) => Math.max(max, row.id), Number(cursor))
          // Server high-water is independent of local accepted sends and block
          // stripping. Advancing only through contiguous ascending replies
          // keeps every manually loaded older page and never skips a gap.
          const incoming = new Map(items.map(row => [row.id, row]))
          for (const row of head.items) if (!incoming.has(row.id)) incoming.set(row.id, row)
          return { ...old, hasMoreNewer: items.length === PAGE_SIZE,
            pages: [{ ...head, items: [...incoming.values()], newestCursor: String(newest) }, ...old.pages.slice(1)] }
        }
        // Empty or access-revoked history: restart from one authoritative head.
        return { pages: [pageFromRows(items)], pageParams: [undefined] }
      })
      if (isCurrent()) setManual(null)
      return result()
    } catch (error) {
      if (!isCurrent()) return result()
      if (denied(error)) {
        // Remove private history from cache, not just the screen. The denial
        // marker also stops a paused write before transport.
        qc.setQueryData<TripChatHistory>(key, { pages: [], pageParams: [], accessErrorStatus: Number((error as { status: number }).status) })
      }
      setManual({ key: scopeKey, kind, pending: false, error })
      return { data: currentData(), isFetchNextPageError: kind === 'older' }
    } finally {
      if (request.current === controller) {
        request.current = null
        if (scope.isCurrent()) setManual(current => current?.key === scopeKey && current.pending ? null : current)
      }
    }
  }, [enabled, key, owner, qc, scopeKey, threadId])

  const fetchNextPage = useCallback((_options?: { cancelRefetch?: boolean }) => readPage('older'), [readPage])
  const refreshLatest = useCallback(() => readPage('newer'), [readPage])
  useEffect(() => {
    if (!enabled) return
    const refreshCached = () => {
      const cached = qc.getQueryData<TripChatHistory>(key)
      if (onlineManager.isOnline() && cached?.pages.length) void refreshLatest()
    }
    // A cold entry's useQuery already requests the latest 50. Only cached
    // entry/reconnect receives one bounded contiguous newer request.
    if (entry.current?.key === scopeKey && entry.current.hadCache) refreshCached()
    const unsubscribeOnline = onlineManager.subscribe(online => { if (online) refreshCached() })
    const unsubscribeBlock = subscribeAuthorBlock(() => { stop(); setManual(null) })
    return () => { unsubscribeOnline(); unsubscribeBlock(); stop() }
  }, [enabled, key, qc, refreshLatest, scopeKey, stop])

  const accessError = query.data?.accessErrorStatus
  const error = state?.error ?? query.error ?? (accessError === undefined ? null : { status: accessError })
  const isError = Boolean(error)
  return {
    ...query, error, isError, isSuccess: query.isSuccess && !isError,
    isFetching: query.isFetching || Boolean(state?.pending),
    hasNextPage: !!query.data?.pages.at(-1)?.nextCursor,
    hasMoreNewer: query.data?.hasMoreNewer === true,
    isFetchingNextPage: !!state?.pending && state.kind === 'older',
    isFetchNextPageError: !!state?.error && state.kind === 'older',
    isRefreshingLatest: !!state?.pending && state.kind === 'newer',
    fetchNextPage, refreshLatest,
  }
}

export function chronologicalTripChatMessages(data: TripChatHistory | undefined): TripChatMessage[] {
  const unique = new Map<number, TripChatMessage>()
  for (const page of data?.pages ?? []) {
    for (const message of page.items) {
      if (!unique.has(message.id)) unique.set(message.id, message)
    }
  }
  return [...unique.values()].sort((a, b) => a.id - b.id)
}

type ScopedTripSend = SendTripMessageInput & { tripId: number; scope: SettingsOwnerScope }

export function useSendTripMessage() {
  const qc = useQueryClient()
  return useMutation<TripChatMessage, unknown, ScopedTripSend>({
    mutationFn: ({ text, threadId, tripId, scope }) => sendTripMessage({ text, threadId }, () => {
      scope.beforeFetch()
      const threadKey = queryKeys.tripChat(scope.owner, tripId)
      const messagesKey = queryKeys.tripChatMessages(scope.owner, threadId)
      const thread = qc.getQueryData<TripChatThread>(threadKey)
      if (thread?.threadId !== threadId || !thread.canPost || thread.status === 'archived'
          || denied(qc.getQueryState(threadKey)?.error) || denied(qc.getQueryState(messagesKey)?.error)
          || deniedHistory(qc.getQueryData<TripChatHistory>(messagesKey))) throw new Error('Trip chat cannot post')
    }),
    onSuccess: (message, { scope, threadId }) => {
      if (!scope.isCurrent() || message.threadId !== threadId) return
      const key = queryKeys.tripChatMessages(scope.owner, threadId)
      qc.setQueryData<TripChatHistory>(key, old => {
        if (!old || deniedHistory(old) || old.pages.length === 0 || old.pages.some(page => page.items.some(m => m.id === message.id))) return old
        const first = old.pages[0]
        // Keep the accepted message, but not as the server high-water: unseen
        // messages may lie between the previous newest and this sent ID.
        return { ...old, pages: [{ ...first, items: [message, ...first.items] }, ...old.pages.slice(1)] }
      })
    },
  })
}

export function useMarkTripChatRead(threadId: string | number | null | undefined, tripId: number) {
  const qc = useQueryClient()
  return useMutation<MarkTripChatReadResult, unknown, { lastReadMessageId: number; scope: SettingsOwnerScope }>({
    mutationFn: ({ lastReadMessageId, scope }) => markTripChatRead(Number(threadId), lastReadMessageId, () => {
      scope.beforeFetch()
      const threadKey = queryKeys.tripChat(scope.owner, tripId)
      const messagesKey = queryKeys.tripChatMessages(scope.owner, threadId)
      const thread = qc.getQueryData<TripChatThread>(threadKey)
      if (!threadId || thread?.threadId !== Number(threadId)
          || denied(qc.getQueryState(threadKey)?.error) || denied(qc.getQueryState(messagesKey)?.error)
          || deniedHistory(qc.getQueryData<TripChatHistory>(messagesKey))) throw new Error('Trip chat access changed')
    }),
    onSuccess: (result, { scope }) => {
      if (!scope.isCurrent() || result.threadId !== Number(threadId)) return
      qc.setQueryData<TripChatThread>(queryKeys.tripChat(scope.owner, tripId), old =>
        old?.threadId === result.threadId ? { ...old, unreadCount: result.unreadCount } : old)
    },
  })
}
