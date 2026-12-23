import type { Badge, MyAchievements } from '@/api/achievements'

export type BadgeDetailRow =
  | { badge: Badge; earned: true; userBadgeId: number; earnedAt: string }
  | { badge: Badge; earned: false; progress: { current: number; threshold: number } }

/** Shared, pure projection of the current response. Preserve the existing
 * insertion order and locked-last duplicate-ID behavior in both consumers. */
export function deriveBadgeDetails(data?: Pick<MyAchievements, 'earned' | 'locked'> | null): ReadonlyMap<number, BadgeDetailRow> {
  const map = new Map<number, BadgeDetailRow>()
  data?.earned.forEach(ub => map.set(ub.badge.id, {
    badge: ub.badge, earned: true, userBadgeId: ub.id, earnedAt: ub.earnedAt,
  }))
  data?.locked.forEach(p => map.set(p.badge.id, {
    badge: p.badge, earned: false, progress: { current: p.current, threshold: p.threshold },
  }))
  return map
}
