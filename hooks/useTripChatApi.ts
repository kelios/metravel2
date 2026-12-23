import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { focusManager, onlineManager, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import {
  fetchTripChat, fetchTripChatMessages, markTripChatRead, sendTripMessage,
  type MarkTripChatReadResult, type SendTripMessageInput, type TripChatMessage, type TripChatThread,
} from '@/api/tripChat'
import { queryKeys } from '@/api/queryKeys'
import { isExpectedOwnerMismatch } from '@/api/expectedOwnerRequest'
import { subscribeAuthorBlock } from '@/api/blockSensitiveQueries'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { useMessagePolling } from '@/hooks/useMessagePolling'
import { useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope'

const STALE_TIME = 60 * 1000
const PAGE_SIZE = 50
const denied = (error: unknown) => isExpectedOwnerMismatch(error) || [401, 403, 404, 409].includes(Number((error as { status?: unknown } | null)?.status))
type Cursor = string | undefined
export type TripChatPage = { items: TripChatMessage[]; nextCursor: Cursor; newestCursor?: string }
type TripChatHistory = InfiniteData<TripChatPage, Cursor> & { accessErrorStatus?: number; hasMoreNewer?: boolean }
type ManualKind = 'older' | 'newer'
type ManualState = { key: string; kind: ManualKind; pending: boolean; error?: unknown }

function requireScope(lease: ReturnType<typeof useCommittedSettingsOwnerScope>, signal: AbortSignal) {
  const scope = lease.getScope()
  if (!scope || signal.aborted) throw Object.assign(new Error('Trip chat owner changed'), { name: 'AbortError' })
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
  const viewLease = useCommittedSettingsOwnerScope(owner, JSON.stringify(['trip-chat', tripId]))
  const refusedLease = useRef<typeof viewLease | null>(null)
  const query = useQuery<TripChatThread>({
    queryKey: queryKeys.tripChat(owner, tripId),
    queryFn: async ({ signal }) => {
      const scope = requireScope(viewLease, signal)
      if (refusedLease.current === viewLease) throw Object.assign(new Error('Trip chat owner changed'), { name: 'AbortError' })
      try {
        const thread = await fetchTripChat(tripId as string | number, { signal, beforeFetch: scope.beforeFetch, expectedOwner: scope.owner })
        scope.beforeFetch()
        return thread
      } catch (error) {
        if (scope.isCurrent() && isExpectedOwnerMismatch(error)) refusedLease.current = viewLease
        throw error
      }
    },
    enabled: !!viewLease.getScope() && refusedLease.current !== viewLease && tripId != null && tripId !== '',
    staleTime: STALE_TIME,
    retry: false,
  })
  return { ...query, data: viewLease.getScope() && refusedLease.current !== viewLease && !denied(query.error) ? query.data : undefined }
}

/** Only an initial head query. History is appended by explicit, bounded
 * cursor reads rather than an InfiniteQuery's replay of every loaded page. */
export function useTripChatMessages(threadId: string | number | null | undefined, pollEnabled = false) {
  const owner = useQueryOwner()
  const qc = useQueryClient()
  const key = useMemo(() => queryKeys.tripChatMessages(owner, threadId), [owner, threadId])
  const scopeKey = JSON.stringify(key)
  const viewLease = useCommittedSettingsOwnerScope(owner, scopeKey)
  const pollLease = useMemo(() => ({ active: false, viewLease, pollEnabled }), [viewLease, pollEnabled])
  useLayoutEffect(() => {
    pollLease.active = pollLease.pollEnabled
    return () => { pollLease.active = false }
  }, [pollLease])
  const refusedLease = useRef<typeof viewLease | null>(null)
  const enabled = !!viewLease.getScope() && refusedLease.current !== viewLease && threadId != null && threadId !== ''
  const entry = useRef<{ key: string; hadCache: boolean } | null>(null)
  if (entry.current?.key !== scopeKey) entry.current = { key: scopeKey, hadCache: !!qc.getQueryData<TripChatHistory>(key)?.pages.length }
  const query = useQuery<TripChatHistory>({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const scope = requireScope(viewLease, signal)
      if (refusedLease.current === viewLease) throw Object.assign(new Error('Trip chat owner changed'), { name: 'AbortError' })
      try {
        const items = await fetchTripChatMessages(threadId as string | number, {
          direction: 'desc', limit: PAGE_SIZE, signal, beforeFetch: scope.beforeFetch, expectedOwner: scope.owner,
        })
        scope.beforeFetch()
        return { pages: [pageFromRows(items)], pageParams: [undefined] }
      } catch (error) {
        if (scope.isCurrent() && isExpectedOwnerMismatch(error)) refusedLease.current = viewLease
        throw error
      }
    },
    enabled,
    staleTime: STALE_TIME,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  })

  const request = useRef<AbortController | null>(null)
  const pollingRequest = useRef<AbortController | null>(null)
  const [manual, setManual] = useState<ManualState | null>(null)
  const state = manual?.key === scopeKey ? manual : null
  const stop = useCallback(() => {
    request.current?.abort()
    request.current = null
  }, [])

  const readPage = useCallback(async (kind: ManualKind, pollSignal?: AbortSignal, pollCurrent: () => boolean = () => true) => {
    const currentData = () => qc.getQueryData<TripChatHistory>(key)
    const snapshot = currentData()
    const result = () => ({ data: viewLease.getScope() && refusedLease.current !== viewLease ? currentData() : undefined, isFetchNextPageError: false })
    const scope = viewLease.getScope()
    if (!scope || refusedLease.current === viewLease || !enabled || !onlineManager.isOnline() || pollSignal?.aborted || !pollCurrent()
        || qc.getQueryState(key)?.fetchStatus !== 'idle') return result()
    if (request.current && !pollSignal && request.current === pollingRequest.current) {
      // A deliberate refresh or older-page request preempts a quiet poll.
      request.current.abort()
      request.current = null
    }
    if (request.current || (pollSignal && (!snapshot?.pages.length || deniedHistory(snapshot)))) return result()
    const first = snapshot?.pages[0]
    const last = snapshot?.pages.at(-1)
    if (kind === 'older' && (!last?.nextCursor || deniedHistory(snapshot))) return result()
    const direction = kind === 'newer' && first?.newestCursor ? 'asc' : 'desc'
    const cursor = kind === 'older' ? last?.nextCursor : direction === 'asc' ? first?.newestCursor : undefined
    const origin = qc.getQueryCache().find({ queryKey: key, exact: true })
    const controller = new AbortController()
    const abortPoll = () => {
      controller.abort()
      if (request.current === controller) request.current = null
      if (pollingRequest.current === controller) pollingRequest.current = null
    }
    pollSignal?.addEventListener('abort', abortPoll, { once: true })
    if (pollSignal) pollingRequest.current = controller
    const isCurrent = () => viewLease.getScope() === scope && !controller.signal.aborted
      && !pollSignal?.aborted && pollCurrent() && request.current === controller
      && qc.getQueryCache().find({ queryKey: key, exact: true }) === origin
    const beforeFetch = () => {
      scope.beforeFetch()
      if (!isCurrent()) throw Object.assign(new Error('Trip chat view changed'), { name: 'AbortError' })
    }
    request.current = controller
    if (!pollSignal) setManual({ key: scopeKey, kind, pending: true })
    try {
      const items = await fetchTripChatMessages(threadId as string | number, {
        direction, cursor, limit: PAGE_SIZE, signal: controller.signal, beforeFetch, expectedOwner: scope.owner,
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
      if (isCurrent() && !pollSignal) setManual(null)
      return result()
    } catch (error) {
      if (!isCurrent()) return result()
      if (denied(error)) {
        if (isExpectedOwnerMismatch(error)) refusedLease.current = viewLease
        // Remove private history from cache, not just the screen. The denial
        // marker also stops a paused write before transport.
        qc.setQueryData<TripChatHistory>(key, { pages: [], pageParams: [], accessErrorStatus: Number((error as { status: number }).status) })
      }
      if (!pollSignal || denied(error)) setManual({ key: scopeKey, kind, pending: false, error })
      return { ...result(), isFetchNextPageError: kind === 'older' }
    } finally {
      pollSignal?.removeEventListener('abort', abortPoll)
      if (pollingRequest.current === controller) pollingRequest.current = null
      if (request.current === controller) {
        request.current = null
        if (viewLease.getScope() === scope && !pollSignal) setManual(current => current?.key === scopeKey && current.pending ? null : current)
      }
    }
  }, [enabled, key, qc, scopeKey, threadId, viewLease])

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

  useLayoutEffect(() => { setManual(null); }, [viewLease])
  const accessError = query.data?.accessErrorStatus
  const poll = useCallback(async (_resuming: boolean, signal: AbortSignal) => {
    const current = () => pollLease.active && focusManager.isFocused() && onlineManager.isOnline() && Boolean(pollLease.viewLease.getScope())
    if (!current()) return false
    const before = qc.getQueryData<TripChatHistory>(key)?.pages[0]?.newestCursor
    const response = await readPage('newer', signal, current)
    return before !== response.data?.pages[0]?.newestCursor
  }, [key, qc, readPage, pollLease])
  // One bounded cursor read per tick, with the shared foreground-aware
  // adaptive 10–60s backoff. Explicit failures keep their own retry action.
  useMessagePolling(enabled && pollEnabled && accessError === undefined && !state?.error && !denied(query.error),
    poll, 10_000, 60_000)
  const error = state?.error ?? query.error ?? (accessError === undefined ? null : { status: accessError })
  const isError = Boolean(error)
  return {
    ...query, data: viewLease.getScope() && refusedLease.current !== viewLease && !denied(error) ? query.data : undefined, error, isError, isSuccess: query.isSuccess && !isError,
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
    retry: false,
    mutationFn: ({ lastReadMessageId, scope }) => markTripChatRead(Number(threadId), lastReadMessageId, () => {
      scope.beforeFetch()
      const threadKey = queryKeys.tripChat(scope.owner, tripId)
      const messagesKey = queryKeys.tripChatMessages(scope.owner, threadId)
      const thread = qc.getQueryData<TripChatThread>(threadKey)
      if (!threadId || thread?.threadId !== Number(threadId)
          || denied(qc.getQueryState(threadKey)?.error) || denied(qc.getQueryState(messagesKey)?.error)
          || deniedHistory(qc.getQueryData<TripChatHistory>(messagesKey))) throw new Error('Trip chat access changed')
    }, scope.owner),
    onSuccess: (result, { scope }) => {
      if (!scope.isCurrent() || result.threadId !== Number(threadId)) return
      qc.setQueryData<TripChatThread>(queryKeys.tripChat(scope.owner, tripId), old =>
        old?.threadId === result.threadId ? { ...old, unreadCount: result.unreadCount } : old)
    },
  })
}
