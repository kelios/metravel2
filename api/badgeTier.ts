import type { BadgeTier } from '@/api/achievementsTypes'

export type ParsedBadgeTier = { kind: 'known'; tier: BadgeTier } | { kind: 'unknown' }

/** Strict wire tier parsing; unknown values are never a known rank. */
export function parseBadgeTier(raw: unknown): ParsedBadgeTier {
  switch (raw) {
    case 'none': case 'bronze': case 'silver': case 'gold': case 'platinum': case 'legendary':
      return { kind: 'known', tier: raw }
    default:
      return { kind: 'unknown' }
  }
}

/** Catalog badges have no implicit rank; place-first awards retain their legacy
 * gold presentation for old servers that omit a tier, not a rank promotion. */
export function catalogBadgeTier(raw: unknown): BadgeTier {
  const result = parseBadgeTier(raw)
  return result.kind === 'known' ? result.tier : 'none'
}
export function placeFirstBadgeTier(raw: unknown): BadgeTier {
  const result = parseBadgeTier(raw)
  return result.kind === 'known' ? result.tier : 'gold'
}
