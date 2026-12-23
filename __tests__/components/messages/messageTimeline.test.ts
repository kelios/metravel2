import { buildMessageTimeline } from '@/components/messages/messageTimeline'
import type { Message } from '@/api/messages'

const make = (id: number, created_at = new Date(2026, 6, 28, 12).toISOString()): Message =>
  ({ id, thread: 1, sender: 2, text: `M${id}`, created_at })

describe('message timeline selector', () => {
  it('orders equal timestamps by descending ID; preserves old wrappers on pagination/edit/delete', () => {
    const now = new Date(2026, 6, 28, 15)
    const messages = Array.from({ length: 500 }, (_, index) => make(index + 1))
    const first = buildMessageTimeline(messages, 'ru', now)
    expect(first.items.filter(item => item.type === 'message').map(item => item.data.id))
      .toEqual(Array.from({ length: 500 }, (_, index) => 500 - index))
    expect(messages[0].id).toBe(1)
    const next = buildMessageTimeline([
      make(501), { ...make(500), text: 'edited' }, ...messages.slice(1, -1).map(message => ({ ...message })),
    ], 'ru', now, first)
    expect(next.rows.get('1:500')).not.toBe(first.rows.get('1:500'))
    expect(next.rows.has('1:1')).toBe(false)
    expect(next.rows.get('1:499')).toBe(first.rows.get('1:499'))
    expect(next.separators.values().next().value).toBe(first.separators.values().next().value)
    // Allocation proxy, not a timing claim: unchanged equal-valued rows reused.
    const reused = [...next.rows].filter(([key, row]) => row === first.rows.get(key)).length
    expect(reused).toBe(498)
  })

  it('changes date labels with locale and local midnight, not message rows', () => {
    const messages = [make(1), make(2, new Date(2026, 6, 27, 12).toISOString())]
    const before = buildMessageTimeline(messages, 'ru', new Date(2026, 6, 28, 23, 59))
    const after = buildMessageTimeline(messages, 'en', new Date(2026, 6, 29, 0, 1), before)
    expect(before.items.filter(item => item.type === 'dateSeparator').map(item => item.label)).toEqual(['Сегодня', 'Вчера'])
    expect(after.items.filter(item => item.type === 'dateSeparator').map(item => item.label)).toEqual(['Yesterday', 'July 27, 2026'])
    expect(after.rows.get('1:1')).toBe(before.rows.get('1:1'))
    expect(after.rows.get('1:2')).toBe(before.rows.get('1:2'))
  })

  it('does not throw or fabricate a date separator for pending/invalid timestamps', () => {
    const result = buildMessageTimeline([{ ...make(1), created_at: null }, make(2, 'invalid')], 'en', new Date())
    expect(result.items.map(item => item.type)).toEqual(['message', 'message'])
  })
})
