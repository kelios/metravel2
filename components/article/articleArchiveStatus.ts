import type { Article } from '@/types/types'
import { formatDate } from '@/i18n/format'

// The archived article itself records the closed promotion and its winners.
// Neither publication age nor the giveaway category establishes closure.
const ARCHIVED_GIVEAWAY_SLUG = 'rozygrysh-trekh-termosov-1'

export function isArchivedGiveaway(article: Pick<Article, 'slug'>): boolean {
  return article.slug === ARCHIVED_GIVEAWAY_SLUG
}

/** Publication date, never the updated timestamp or an inferred closing date. */
export function archivePublicationDate(article: Pick<Article, 'created_at'>): string | null {
  const raw = article.created_at
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(raw)) return null
  const date = new Date(raw)
  if (!Number.isFinite(date.getTime())) return null
  return formatDate(date, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}
