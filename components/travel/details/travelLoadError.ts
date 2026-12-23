import { getErrorStatus } from '@/api/parsers/apiResponseParser'

export type TravelLoadError = {
  kind: 'offline-missing' | 'not-found' | 'rate-limited' | 'generic'
  status: number | null
  retryAfterHeader: string | null
}

/** Translate only in the presentation layer; the dedicated offline sentinel is
 * an internal loader contract, never a translated message or network heuristic. */
export function classifyTravelLoadError(error: unknown): TravelLoadError {
  const status = getErrorStatus(error)
  const detail = error as { message?: unknown; retryAfterHeader?: unknown } | null
  const kind = detail?.message === 'OFFLINE_CONTENT_NOT_SAVED'
    ? 'offline-missing'
    : status === 404 ? 'not-found'
    : status === 429 ? 'rate-limited'
    : 'generic'
  return {
    kind,
    status,
    retryAfterHeader: status === 429 && typeof detail?.retryAfterHeader === 'string'
      ? detail.retryAfterHeader : null,
  }
}
