import { catalogBadgeTier, parseBadgeTier, placeFirstBadgeTier } from '@/api/badgeTier'
import type { BadgeTier } from '@/api/achievementsTypes'

describe('cross-feature badge tier contract', () => {
  const tiers: BadgeTier[] = ['none', 'bronze', 'silver', 'gold', 'platinum', 'legendary']
  it.each(tiers)('recognizes %s identically on both surfaces', tier => {
    expect(parseBadgeTier(tier)).toEqual({ kind: 'known', tier })
    expect(catalogBadgeTier(tier)).toBe(tier)
    expect(placeFirstBadgeTier(tier)).toBe(tier)
  })
  it.each([null, undefined, 'ruby', 'GOLD', '', {}, 5])('separates unknown %p from the explicit presentation defaults', raw => {
    expect(parseBadgeTier(raw)).toEqual({ kind: 'unknown' })
    expect(catalogBadgeTier(raw)).toBe('none')
    expect(placeFirstBadgeTier(raw)).toBe('gold')
  })
})
