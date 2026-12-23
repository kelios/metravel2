import { deriveBadgeDetails } from '@/components/achievements/badgeDetailIndex'
import type { Badge, UserBadge } from '@/api/achievements'

const badge = (id: number): Badge => ({
  id, slug: String(id), name: String(id), description: '', categoryId: null, categorySlug: '',
  categoryName: '', categoryIcon: null, tier: 'none', imageUrl: null, imageStatus: null,
  awardType: null, target: null, points: 0, isSecret: false, order: id,
})
const earned = (id: number): UserBadge => ({
  id: 100 + id, badge: badge(id), earnedAt: '2024-01-01T00:00:00Z', period: null, discovery: null,
})

describe('achievement detail index', () => {
  it('retains user-badge id/time and original earned-first order, with locked-last duplicate parity', () => {
    const data = {
      earned: [earned(1), earned(2)],
      locked: [{ badge: badge(1), current: 1, threshold: 2 }, { badge: badge(3), current: 0, threshold: 3 }],
    }
    const original = JSON.stringify(data)
    const details = deriveBadgeDetails(data)
    expect([...details.keys()]).toEqual([1, 2, 3])
    expect(details.get(1)).toEqual({ badge: data.locked[0].badge, earned: false, progress: { current: 1, threshold: 2 } })
    expect(details.get(2)).toEqual({ badge: data.earned[1].badge, earned: true, userBadgeId: 102, earnedAt: data.earned[1].earnedAt })
    expect(details.get(99)).toBeUndefined()
    expect(JSON.stringify(data)).toBe(original)
  })

  it('has no stale selected detail after a response no longer contains that id', () => {
    const selected = 2
    expect(deriveBadgeDetails({ earned: [earned(2)], locked: [] }).get(selected)?.earned).toBe(true)
    expect(deriveBadgeDetails({ earned: [earned(1)], locked: [] }).get(selected) ?? null).toBeNull()
    expect(deriveBadgeDetails().size).toBe(0)
  })
})
