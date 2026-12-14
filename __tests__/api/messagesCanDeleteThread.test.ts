import { canDeleteMessageThread, type MessageThread } from '@/api/messages'

const dm: MessageThread = {
  id: 7,
  participants: [1, 2],
  created_at: null,
  last_message_created_at: null,
  unread_count: 0,
}

describe('canDeleteMessageThread', () => {
  it('allows deleting a saved direct conversation', () => {
    expect(canDeleteMessageThread(dm)).toBe(true)
    expect(canDeleteMessageThread({ ...dm, trip_id: null })).toBe(true)
  })

  it('refuses a trip group chat, a local unsaved thread and no thread', () => {
    expect(canDeleteMessageThread({ ...dm, trip_id: 42 })).toBe(false)
    expect(canDeleteMessageThread({ ...dm, id: -1 })).toBe(false)
    expect(canDeleteMessageThread(null)).toBe(false)
    expect(canDeleteMessageThread(undefined)).toBe(false)
  })
})
