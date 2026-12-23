export const VERIFIED_TRACK_STATES = ['true','false','unknown'] as const
export type VerifiedTrackSelection = typeof VERIFIED_TRACK_STATES[number]

export function normalizeVerifiedTrackSelection(input: unknown): VerifiedTrackSelection | undefined {
  if (input === true || input === 'true') return 'true'
  if (input === false || input === 'false') return 'false'
  if (input === 'unknown') return 'unknown'
  return undefined
}

export function verifiedTrackWhere(input: unknown): boolean | 'unknown' | undefined {
  const state = normalizeVerifiedTrackSelection(input)
  return state === 'true' ? true : state === 'false' ? false : state
}

/** Track metadata is strictly tri-state. No filename, generated points export
 * or count of attached files qualifies as a verified line. */
export function hasVerifiedTrackBadge(raw: unknown): boolean {
  return raw === true
}
