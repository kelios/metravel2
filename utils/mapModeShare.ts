import type { RouteData, RoutePoint, TransportMode } from '@/types/route'
import { WALK_RECEIVER, walkSnapshot } from '@/utils/mapWalkShare'

export const MODE_RECEIVER = 'https://metravel.by/map-share-v2'
export const MODE_RECEIVER_SCRIPT = 'sha256-DiyrIwIROu0vlyQTZvNbwH/bCLDTNbduLpP2PZuyh8o='
export const MODE_RECEIVER_STYLE = 'sha256-Retjy2lC7rM5ofLHG31+61DTO94xcN5n5WPOun/KzDo='

/** Reuse the bounded V1 sketch wire fields; do not encode labels, identities,
 * provider URLs, intermediates, or profiles that aren't part of the preview.
 * Only ORS supports our verified attribution/transport contract at present. */
export function modeSnapshot(points: RoutePoint[], route: RouteData, mode: TransportMode): string | null {
  if (!['foot', 'car', 'bike'].includes(mode) || route.verifiedOrsMode !== mode) return null
  const bounded = walkSnapshot(points, route)
  return bounded ? MODE_RECEIVER + '#' + mode + bounded.slice((WALK_RECEIVER + '#foot').length) : null
}

export async function modeReceiverReady(): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(MODE_RECEIVER, {
      method:'HEAD', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
      redirect:'error', signal:controller.signal,
    })
    const { headers } = response
    const csp = (headers.get('Content-Security-Policy') ?? '').split(';').map(d => d.trim()).filter(Boolean)
    // Match the entire approved policy, not selected directive names. A more
    // specific script-src-elem/style-src-attr (or another policy extension)
    // could override the otherwise exact script/style source restrictions.
    const expected = [
      "default-src 'none'", "script-src '" + MODE_RECEIVER_SCRIPT + "'",
      "style-src '" + MODE_RECEIVER_STYLE + "'", "img-src data:",
      "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'",
      "worker-src 'none'", "connect-src 'none'",
    ]
    const exactCsp = csp.length === expected.length &&
      new Set(csp).size === expected.length && expected.every(d => csp.includes(d))
    return response.status === 200 && response.url === MODE_RECEIVER && !response.redirected &&
      headers.get('X-MeTravel-Map-Share') === 'v2' &&
      headers.get('Content-Type')?.split(';')[0].trim() === 'text/html' &&
      (headers.get('Cache-Control') ?? '').split(',').some(v => v.trim() === 'no-store') &&
      headers.get('Referrer-Policy') === 'no-referrer' &&
      exactCsp
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
