/** Numeric fields have three distinct contracts. Prefer exact numbers when
 * the DTO demands a JSON number; accept decimal strings only at a documented
 * compatibility boundary; use an explicit fallback for counters/snapshots. */
export function strictFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function parseFiniteNumericString(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  // Decimal and exponent forms produced by numeric serializers, not partial
  // parseFloat matches, hexadecimal literals, empty strings or booleans.
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)) return null
  return strictFiniteNumber(Number(text))
}

export function parseFiniteNumericDto(value: unknown): number | null {
  return strictFiniteNumber(value) ?? parseFiniteNumericString(value)
}

export function finiteNumericOrDefault(value: unknown, fallback = 0): number {
  return parseFiniteNumericDto(value) ?? fallback
}
