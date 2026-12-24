let verifiedZone: string | null = null

function validateAdventTimeZone(zone: unknown): string | null {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') return null
    if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64 ||
        !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/.test(zone) ||
        zone === 'localtime' || zone === 'posixrules' || zone === 'Factory') return null
    if (verifiedZone === zone) return zone
    // Engines can return names without usable timezone data (or an offset).
    // Omit unsupported values instead of sending a 400 or inventing a timezone.
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone })
    const canonical = formatter.resolvedOptions().timeZone
    if (typeof canonical !== 'string' || canonical.length === 0) return null
    verifiedZone = zone
    return zone
  } catch {
    return null
  }
}

/** #4723: use the actual device IANA zone, not its locale or a guessed UTC offset. */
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

/** A focus/reconnect refetch may beat the render that publishes the new key. */
export function assertCurrentAdventTimeZone(captured: string | null): void {
  if (resolveAdventTimeZone() !== captured) {
    throw Object.assign(new Error('Advent timezone changed before request'), { name: 'AbortError' })
  }
}
