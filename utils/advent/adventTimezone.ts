import { getAdventNow, toLocalIsoDate } from '@/constants/advent'

let verifiedZone: string | null = null

function validateAdventTimeZone(zone: unknown): string | null {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') return null
    if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64 ||
        !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(zone) ||
        ['localtime', 'posixrules', 'Factory'].includes(zone)) return null
    if (verifiedZone === zone) return zone
    // Omit unsupported names or offsets rather than inventing a timezone.
    const canonical = new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone
    if (typeof canonical !== 'string' || canonical.length === 0) return null
    verifiedZone = zone
    return zone
  } catch {
    return null
  }
}

/** #4723: the device's actual IANA timezone, not its locale or UTC offset. */
export function resolveAdventTimeZone(): string | null {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') return null
    return validateAdventTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  } catch {
    return null
  }
}

export function withAdventTimeZone(path: string, timeZone: string | null): string {
  const zone = validateAdventTimeZone(timeZone)
  return zone ? `${path}${path.includes('?') ? '&' : '?'}timezone=${encodeURIComponent(zone)}` : path
}

/** A focus/reconnect refetch may beat the render publishing the new cache key. */
export function assertCurrentAdventTimeZone(captured: string | null): void {
  if (resolveAdventTimeZone() !== captured) {
    throw Object.assign(new Error('Advent timezone changed before request'), { name: 'AbortError' })
  }
}

/** The same civil day as the local campaign; never serialize it as a trusted server date. */
export const resolveAdventLocalDay = (): string => toLocalIsoDate(getAdventNow())

export const isCurrentAdventClock = (timeZone: string | null, localDay: string): boolean =>
  resolveAdventTimeZone() === timeZone && resolveAdventLocalDay() === localDay

export function assertCurrentAdventClock(timeZone: string | null, localDay: string): void {
  assertCurrentAdventTimeZone(timeZone)
  if (resolveAdventLocalDay() !== localDay) {
    throw Object.assign(new Error('Advent local day changed before request'), { name: 'AbortError' })
  }
}
