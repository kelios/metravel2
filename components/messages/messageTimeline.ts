import type { Message } from '@/api/messages'
import { getFixedTranslator, type SupportedLocale } from '@/i18n'
import { formatDate } from '@/i18n/format'

export type ChatListItem =
  | { type: 'message'; data: Message }
  | { type: 'dateSeparator'; label: string; key: string }

type MessageRow = Extract<ChatListItem, { type: 'message' }>
type DateRow = Extract<ChatListItem, { type: 'dateSeparator' }>
type Record = { row: MessageRow; time: number; date: Date | null }

export type MessageTimeline = {
  items: ChatListItem[]
  rows: Map<string, Record>
  separators: Map<string, DateRow>
}

const sameMessage = (a: Message, b: Message) =>
  a === b || (a.id === b.id && a.thread === b.thread && a.sender === b.sender
    && a.text === b.text && a.created_at === b.created_at)
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
export const timelineClockKey = (date = new Date()) =>
  `${dayKey(date)}:${Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''}:${date.getTimezoneOffset()}`

const compareRows = (a: Record, b: Record) => a.time !== b.time
  ? b.time - a.time
  : b.row.data.id - a.row.data.id

/** Pure, bounded snapshot: only the current thread's active rows survive. */
export function buildMessageTimeline(
  messages: readonly Message[], locale: SupportedLocale, now: Date, previous?: MessageTimeline,
): MessageTimeline {
  const rows = new Map<string, Record>()
  const ordered = messages.map(message => {
    const key = `${message.thread}:${message.id}`
    const old = previous?.rows.get(key)
    if (old && sameMessage(old.row.data, message)) {
      rows.set(key, old)
      return old
    }
    const candidate = message.created_at ? new Date(message.created_at) : null
    const date = candidate && Number.isFinite(candidate.getTime()) ? candidate : null
    const record: Record = { row: { type: 'message', data: message }, date, time: date?.getTime() ?? Infinity }
    rows.set(key, record)
    return record
  })
  // Query data may already be ordered. Never mutate the caller's array.
  if (ordered.some((record, index) => index > 0 && compareRows(ordered[index - 1], record) > 0)) {
    ordered.sort(compareRows)
  }

  const t = getFixedTranslator(locale)
  const today = dayKey(now)
  const yesterdayDate = new Date(now)
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const yesterday = dayKey(yesterdayDate)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const items: ChatListItem[] = []
  const separators = new Map<string, DateRow>()
  for (let index = 0; index < ordered.length; index += 1) {
    const { row, date } = ordered[index]
    items.push(row)
    if (!date) continue // No known date; do not format an invalid timestamp.
    const key = dayKey(date)
    const next = ordered[index + 1]?.date
    if (next && key === dayKey(next)) continue
    const label = key === today ? t('messages:components.messages.ChatView.segodnya_df282097')
      : key === yesterday ? t('messages:components.messages.ChatView.vchera_c41c414f')
      : formatDate(date, { day: 'numeric', month: 'long', year: 'numeric', timeZone }, locale)
    const old = previous?.separators.get(key)
    const separator: DateRow = old?.label === label ? old : { type: 'dateSeparator', label, key: `sep-${key}` }
    separators.set(key, separator)
    items.push(separator)
  }
  return { items, rows, separators }
}
