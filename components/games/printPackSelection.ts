import type { GameActivity } from './gameActivity'
import { SITE_CANONICAL_ORIGIN } from '@/utils/routePaths'

export const PRINT_PACK_MAX_ITEMS = 10
export const PRINT_PACK_TIMEOUT_MS = 60_000

export function assertPrintPackActive(signal: AbortSignal, deadline: number): void {
  if (signal.aborted) throw new Error('Print pack cancelled')
  if (!Number.isFinite(deadline) || performance.now() >= deadline) throw new Error('Print pack deadline exceeded')
}
export type PrintPackItem = {
  key: string; id: string; url: string; title: string; locale: string; kind: GameActivity['kind']; edition: number
}

export function printPackItem(activity: GameActivity): PrintPackItem | null {
  if (!activity.printUrl || !activity.printLocale) return null
  try {
    const url = new URL(activity.printUrl, SITE_CANONICAL_ORIGIN)
    if (url.origin !== SITE_CANONICAL_ORIGIN || url.username || url.password || url.search || url.hash ||
      !/^\/travel-games-media\/[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*\.pdf$/.test(url.pathname)) return null
    if (activity.kind === 'worksheet' && (activity.origin !== 'api' || activity.printLocale !== activity.contentLocale)) return null
    if (!activity.title.trim()) return null
    const title = activity.title.trim() + (activity.kind === 'worksheet' ? ' (A4)' : '') + ` [${activity.printLocale.toUpperCase()}]`
    if (!title || title.length > 200) return null
    const locale = activity.contentLocale
    return { key: JSON.stringify([activity.id, activity.edition, url.href, locale, activity.printLocale, title]), id: activity.id,
      url: url.href, title, locale, kind: activity.kind, edition: activity.edition }
  } catch { return null }
}
