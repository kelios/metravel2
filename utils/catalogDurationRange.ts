export const DURATION_RANGE_CODES = ['2-3','4-7','8-plus','unknown'] as const
export type DurationRange = typeof DURATION_RANGE_CODES[number]

export function normalizeDurationRange(input: unknown): DurationRange[] {
  const values = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : []
  return DURATION_RANGE_CODES.filter(code => values.includes(code))
}
