/** Public game bindings only. The profile also works with browser storage disabled. */
export function passportStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}
