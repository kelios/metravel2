import { QuestPlaySession } from '@/components/quests/questPlaySession'

describe('QuestPlaySession owner/epoch boundary', () => {
  it('keeps drafts, skips and once-only claims during step and locale navigation', () => {
    const session = new QuestPlaySession(['owner-a', 'quest-a', 0])
    session.answerDrafts.set('a', 'draft')
    expect(session.postpone('a')).toBe(true)
    expect(session.postpone('a')).toBe(false)
    expect(session.postpone('intro')).toBe(false)
    expect(session.claimServerAnswer('b')).toBe(true)
    expect(session.claimServerAnswer('b')).toBe(false)
    expect(session.matches(['owner-a', 'quest-a', 0])).toBe(true)
    expect(session.answerDrafts.get('a')).toBe('draft')
    expect([...session.postponedIds]).toEqual(['a'])
  })
  it.each([
    ['owner-b', 'quest-a', 0],
    ['owner-a', 'quest-b', 0],
    ['owner-a', 'quest-a', 1],
  ] as const)('retires old state for %s/%s/%s', (owner, quest, epoch) => {
    const old = new QuestPlaySession(['owner-a', 'quest-a', 0])
    old.answerDrafts.set('a', 'draft')
    old.postpone('a')
    old.claimServerAnswer('b')
    expect(old.matches([owner, quest, epoch])).toBe(false)
    old.retire()
    const fresh = new QuestPlaySession([owner, quest, epoch])
    expect(old.active).toBe(false)
    expect(old.claimServerAnswer('c')).toBe(false)
    expect(old.postpone('b')).toBe(false)
    expect(old.answerDrafts.size).toBe(0)
    expect(fresh.answerDrafts.size).toBe(0)
    expect(fresh.postponedIds.size).toBe(0)
    expect(fresh.claimServerAnswer('b')).toBe(true)
  })
})

it('separates same owner and quest after an auth runtime replacement', () => {
  const previous = new QuestPlaySession(['owner-a', 'quest-a', 0, 'auth-1'])
  expect(previous.matches(['owner-a', 'quest-a', 0, 'auth-2'])).toBe(false)
})

it('carries only postponed guest steps to the same continuing snapshot', () => {
  const guest = new QuestPlaySession(['guest_city', 'q', 1, 'a'])
  guest.answerDrafts.set('a', 'draft')
  guest.claimServerAnswer('b')
  guest.postpone('c')
  const account = new QuestPlaySession(['city__u7', 'q', 1, 'b'])
  expect(account.inheritGuestPostponements(guest)).toBe(true)
  expect(account.claimServerAnswer('b')).toBe(true)
  expect(account.answerDrafts.size).toBe(0)
  expect(new QuestPlaySession(['city__u7', 'q', 2]).inheritGuestPostponements(guest)).toBe(false)
  expect(new QuestPlaySession(['city__u8', 'q', 1]).inheritGuestPostponements(account)).toBe(false)
  guest.retire()
  expect([...account.postponedIds]).toEqual(['c'])
})
