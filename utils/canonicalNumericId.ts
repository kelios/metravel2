/**
 * A canonical positive database id as text: no sign, no leading zero, no
 * spaces, and small enough to survive Number() without rounding. One rule for
 * every place an id from an address or a response is trusted.
 */
export function isCanonicalNumericId(text: string): boolean {
  return /^[1-9]\d{0,15}$/.test(text) && Number.isSafeInteger(Number(text))
}
