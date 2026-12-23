// api/tripChat.ts
// Слой чата участников поездки (Sprint 15 / блок 6, тикеты #418/#422).
// Production contract verified by board #919:
//   thread/статус   GET  /api/trips/{trip_id}/chat/
//   сообщения       GET  /api/trip-chats/{thread_id}/messages/?direction=desc&cursor={cursor}&limit={n}
//   отправить       POST /api/trip-chats/{thread_id}/messages/   { text }
//   пометить чит.   POST /api/trip-chats/{thread_id}/mark-read/  { last_read_message_id? }
// Когда поездка completed → chat отдаёт status="archived", can_post=false, POST → 403.
// Explicit mock and missing-endpoint fallback are development-only.

import { apiClient, ApiError } from '@/api/client'
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest'
import { resolveDevMockFlag } from '@/utils/devMockFlags'
import { devWarn } from '@/utils/logger'

// ── Доменные типы (camelCase) ──────────────────────────────────────────────

/** Статус чата поездки. archived ⇒ только чтение. */
export type TripChatStatus = 'planned' | 'active' | 'archived'

export interface TripChatThread {
  tripId: number
  threadId: number
  status: TripChatStatus
  canPost: boolean
  participants: number[]
  unreadCount: number
}

export interface TripChatMessage {
  id: number
  threadId: number
  senderId: number
  text: string
  createdAt: string
}

export interface MarkTripChatReadResult {
  threadId: number
  lastReadMessageId: number | null
  unreadCount: number
}

export interface SendTripMessageInput {
  threadId: number
  text: string
}

// ── DTO (snake_case с бэка) ─────────────────────────────────────────────────

interface TripChatThreadDto {
  trip: number
  thread: number
  status: TripChatStatus
  can_post: boolean
  participants: number[]
  unread_count: number
}

interface TripChatMessageDto {
  id: number
  thread: number
  sender: number
  text: string
  created_at: string | null
  is_hidden?: boolean
}

interface MarkTripChatReadDto {
  thread_id: number
  last_read_message_id: number | null
  unread_count: number
}

// ── Маппинг ─────────────────────────────────────────────────────────────────

const mapThread = (dto: TripChatThreadDto): TripChatThread => ({
  tripId: dto.trip,
  threadId: dto.thread,
  status: dto.status,
  canPost: dto.can_post,
  participants: Array.isArray(dto.participants) ? dto.participants : [],
  unreadCount: dto.unread_count ?? 0,
})

const mapMessage = (dto: TripChatMessageDto): TripChatMessage => ({
  id: dto.id,
  threadId: dto.thread,
  senderId: dto.sender,
  text: dto.text,
  createdAt: dto.created_at ?? '',
})

const mapMarkRead = (dto: MarkTripChatReadDto): MarkTripChatReadResult => ({
  threadId: dto.thread_id,
  lastReadMessageId: dto.last_read_message_id ?? null,
  unreadCount: dto.unread_count ?? 0,
})

// ── Мок-фолбэк (FE-guard: снять после верификации BE на проде + regression) ──

const USE_MOCK = resolveDevMockFlag({
  name: 'EXPO_PUBLIC_TRIPS_MOCK',
  value: process.env.EXPO_PUBLIC_TRIPS_MOCK,
})

/** Бэкенд недоступен → 0/404/501. В DEV или под флагом отдаём мок. */
const shouldFallbackToMock = (error: unknown): boolean => {
  if (USE_MOCK) return true
  if (!__DEV__) return false
  return error instanceof ApiError && [0, 404, 501].includes(error.status)
}

// Мок-thread: для одной поездки — активный чат, для другой (id 999) — архив.
const ARCHIVED_MOCK_TRIP_ID = 999

const mockThread = (tripId: number): TripChatThread => {
  const archived = tripId === ARCHIVED_MOCK_TRIP_ID
  return {
    tripId,
    threadId: tripId,
    status: archived ? 'archived' : 'active',
    canPost: !archived,
    participants: [1, 104],
    unreadCount: archived ? 0 : 1,
  }
}

// In-memory сообщения по threadId, чтобы отправка визуально дописывала список.
const MOCK_MESSAGES: Record<number, TripChatMessage[]> = {}
let mockMessageId = 1000

const seedMockMessages = (threadId: number): TripChatMessage[] => {
  if (MOCK_MESSAGES[threadId]) return MOCK_MESSAGES[threadId]
  const archived = threadId === ARCHIVED_MOCK_TRIP_ID
  const base = Date.now() - 1000 * 60 * 60 * 24
  MOCK_MESSAGES[threadId] = [
    {
      id: mockMessageId++,
      threadId,
      senderId: 104,
      text: archived
        ? 'Спасибо всем за поездку, было здорово!'
        : 'Привет! Когда выезжаем в субботу?',
      createdAt: new Date(base).toISOString(),
    },
    {
      id: mockMessageId++,
      threadId,
      senderId: 1,
      text: archived
        ? 'Да, отличный маршрут получился.'
        : 'В 8 утра от вокзала, не опаздывайте :)',
      createdAt: new Date(base + 1000 * 60 * 5).toISOString(),
    },
  ]
  return MOCK_MESSAGES[threadId]
}

// ── Публичные fetch-функции ─────────────────────────────────────────────────

type TripChatReadOptions = { signal?: AbortSignal; beforeFetch?: () => void; expectedOwner?: string }
const scopedRead = (options?: TripChatReadOptions): { scopedMutation?: true; headers?: Record<string, string> } => {
  if (Boolean(options?.beforeFetch) !== Boolean(options?.expectedOwner)) throw Object.assign(new Error('Missing expected owner'), { name: 'AbortError' })
  return options?.expectedOwner ? { scopedMutation: true, headers: expectedOwnerHeaders(options.expectedOwner) } : {}
}

export async function fetchTripChat(tripId: number | string, options?: TripChatReadOptions): Promise<TripChatThread> {
  const tripIdNum = Number(tripId)
  options?.beforeFetch?.()
  const scopeOptions = scopedRead(options)
  if (USE_MOCK) return mockThread(tripIdNum)
  try {
    const endpoint = `/trips/${tripId}/chat/`
    const dto = options
      ? await apiClient.request<TripChatThreadDto>(endpoint, { method: 'GET', signal: options.signal, beforeFetch: options.beforeFetch, ...scopeOptions })
      : await apiClient.get<TripChatThreadDto>(endpoint)
    options?.beforeFetch?.()
    if (options && (dto?.trip !== tripIdNum || !Number.isSafeInteger(dto.thread) || dto.thread <= 0
        || !['planned', 'active', 'archived'].includes(dto.status) || typeof dto.can_post !== 'boolean')) {
      throw new Error('Invalid trip chat thread')
    }
    return mapThread(dto)
  } catch (error) {
    if (!options && shouldFallbackToMock(error)) {
      devWarn('[trip-chat] thread → mock fallback')
      return mockThread(tripIdNum)
    }
    throw error
  }
}

type TripChatMessageOptions = TripChatReadOptions & { cursor?: string; limit?: number; direction?: 'asc' | 'desc' }

const mockMessagePage = (threadId: number, options?: TripChatMessageOptions) => {
  const descending = options?.direction === 'desc'
  const cursor = options?.cursor ? Number(options.cursor) : undefined
  return [...seedMockMessages(threadId)]
    .filter(row => cursor === undefined || (descending ? row.id < cursor : row.id > cursor))
    .sort((a, b) => descending ? b.id - a.id : a.id - b.id)
    .slice(0, options?.limit ?? 50)
}

export async function fetchTripChatMessages(
  threadId: number | string,
  options?: TripChatMessageOptions,
): Promise<TripChatMessage[]> {
  const threadIdNum = Number(threadId)
  options?.beforeFetch?.()
  const scopeOptions = scopedRead(options)
  if (USE_MOCK) return mockMessagePage(threadIdNum, options)
  const params = new URLSearchParams()
  if (options?.direction) params.set('direction', options.direction)
  if (options?.cursor) params.set('cursor', options.cursor)
  if (options?.limit != null) params.set('limit', String(options.limit))
  const query = params.toString()
  try {
    const endpoint = `/trip-chats/${threadId}/messages/${query ? `?${query}` : ''}`
    const dto = options?.beforeFetch || options?.signal
      ? await apiClient.request<TripChatMessageDto[]>(endpoint, { method: 'GET', signal: options.signal, beforeFetch: options.beforeFetch, ...scopeOptions })
      : await apiClient.get<TripChatMessageDto[]>(endpoint)
    options?.beforeFetch?.()
    if (options?.direction) {
      const descending = options.direction === 'desc'
      const cursor = options.cursor ? Number(options.cursor) : descending ? Infinity : 0
      if (!Array.isArray(dto) || dto.length > (options.limit ?? 50) || dto.some(row =>
        !row || row.thread !== threadIdNum || !Number.isSafeInteger(row.id) || row.id <= 0
        || (descending ? row.id >= cursor : row.id <= cursor) || !Number.isSafeInteger(row.sender) || row.sender <= 0
        || typeof row.text !== 'string' || (row.created_at !== null && typeof row.created_at !== 'string')
        || row.is_hidden === true)) {
        throw new Error('Invalid trip chat message page')
      }
    }
    return (Array.isArray(dto) ? dto : []).map(mapMessage)
  } catch (error) {
    // A real history/authorization failure must not look like fake history.
    if (options?.direction !== 'desc' && !options?.beforeFetch && !options?.signal && shouldFallbackToMock(error)) {
      devWarn('[trip-chat] messages → mock fallback')
      return mockMessagePage(threadIdNum, options)
    }
    throw error
  }
}

// ── Мутации ─────────────────────────────────────────────────────────────────

export async function sendTripMessage(
  input: SendTripMessageInput,
  beforeFetch?: () => void,
): Promise<TripChatMessage> {
  beforeFetch?.()
  const threadIdNum = Number(input.threadId)
  const mockResult = (): TripChatMessage => {
    const msg: TripChatMessage = {
      id: mockMessageId++,
      threadId: threadIdNum,
      senderId: 1,
      text: input.text,
      createdAt: new Date().toISOString(),
    }
    seedMockMessages(threadIdNum).push(msg)
    return msg
  }
  if (USE_MOCK) return mockResult()
  try {
    const endpoint = `/trip-chats/${input.threadId}/messages/`
    const dto = beforeFetch
      ? await apiClient.post<TripChatMessageDto>(endpoint, { text: input.text }, undefined, { beforeFetch })
      : await apiClient.post<TripChatMessageDto>(endpoint, { text: input.text })
    return mapMessage(dto)
  } catch (error) {
    if (!beforeFetch && shouldFallbackToMock(error)) {
      devWarn('[trip-chat] send → mock fallback')
      return mockResult()
    }
    throw error
  }
}

export async function markTripChatRead(
  threadId: number | string,
  lastReadMessageId?: number,
  beforeFetch?: () => void,
  expectedOwner?: string,
): Promise<MarkTripChatReadResult> {
  beforeFetch?.()
  const scopeOptions = scopedRead({ beforeFetch, expectedOwner })
  const threadIdNum = Number(threadId)
  const mockResult = (): MarkTripChatReadResult => ({
    threadId: threadIdNum,
    lastReadMessageId: lastReadMessageId ?? null,
    unreadCount: 0,
  })
  if (USE_MOCK) return mockResult()
  try {
    const endpoint = `/trip-chats/${threadId}/mark-read/`
    const payload = lastReadMessageId != null ? { last_read_message_id: lastReadMessageId } : {}
    const dto = beforeFetch
      ? await apiClient.post<MarkTripChatReadDto>(endpoint, payload, undefined, { beforeFetch, ...scopeOptions })
      : await apiClient.post<MarkTripChatReadDto>(endpoint, payload)
    beforeFetch?.()
    return mapMarkRead(dto)
  } catch (error) {
    if (!beforeFetch && shouldFallbackToMock(error)) {
      devWarn('[trip-chat] mark-read → mock fallback')
      return mockResult()
    }
    throw error
  }
}
