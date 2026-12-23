const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Public article day (`trip_date`): calendar `YYYY-MM-DD`, or null.
 * A date-time is rejected so UTC midnight cannot become the previous local day.
 */
export function readTravelTripDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = DATE_ONLY.exec(value.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  // Years 0–99 are rewritten by Date.UTC; the round-trip rejects them.
  const utc = Date.UTC(year, month - 1, day)
  const date = new Date(utc)
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) return null
  return `${match[1]}-${match[2]}-${match[3]}`
}
