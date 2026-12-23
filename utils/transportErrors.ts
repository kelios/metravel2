/** Transport-neutral error classification. HTTP failures take precedence over
 * response/body wording; a gateway timeout is not a user cancellation. */
type ErrorRecord = { name?: unknown; message?: unknown; status?: unknown; response?: { status?: unknown } | null }
const asRecord = (value: unknown): ErrorRecord | null =>
  value !== null && typeof value === 'object' ? value as ErrorRecord : null

/** Exact HTTP status from supported native/legacy response shapes, never Number(null). */
export function parseHttpStatus(error: unknown): number | null {
  const record = asRecord(error)
  const parse = (raw: unknown): number | null => {
    const value = typeof raw === 'number' ? raw
      : typeof raw === 'string' && /^\d{3}$/.test(raw.trim()) ? Number(raw.trim()) : NaN
    return Number.isInteger(value) && value >= 100 && value <= 599 ? value : null
  }
  // Native/network status 0 (or another invalid direct field) cannot mask
  // an independently valid HTTP response status.
  return parse(record?.status) ?? parse(record?.response?.status)
}

export type CancellationKind = 'cancelled' | 'timeout' | 'server-running' | 'other'

export function classifyCancellation(error: unknown, signal?: Pick<AbortSignal, 'aborted'>): CancellationKind {
  const status = parseHttpStatus(error)
  if (status === 504) return 'server-running'
  if (status !== null) return 'other'
  const record = asRecord(error)
  const message = typeof record?.message === 'string' ? record.message : typeof error === 'string' ? error : ''
  if (record?.name === 'TimeoutError') return 'timeout'
  if (record?.name === 'AbortError' || signal?.aborted) return 'cancelled'
  // Wrappers can lose the TimeoutError name. Recognize actual fetchWithTimeout
  // wording in all five locales before the broad cancellation text fallback.
  if (/\b(?:timeout|timed out)\b|превышено время ожидания|перавышаны час чакання|перевищено час очікування|przekroczono limit czasu/i.test(message)) return 'timeout'
  // RN fetch can report a generic error instead of a DOMException.
  if (/\b(?:abort(?:ed)?|cancel(?:l?ed)?)\b/i.test(message)) return 'cancelled'
  return 'other'
}

export function isTransportCancellation(error: unknown, signal?: Pick<AbortSignal, 'aborted'>): boolean {
  return classifyCancellation(error, signal) === 'cancelled'
}
