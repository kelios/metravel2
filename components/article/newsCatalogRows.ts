import type { Article, Articles } from '@/types/types'
import { isArchivedGiveaway } from './articleArchiveStatus'

export type NewsCatalogRow =
  | { kind: 'heading'; section: 'announcements' | 'archive'; key: string }
  | { kind: 'status'; complete: boolean; key: string }
  | { kind: 'article'; article: Article; key: string }

/** Classify only the known closed contest. Other rows are announcements with no
 * assertion that they are still active. Completeness is distinct from page count. */
export function buildNewsCatalogRows(articles: Articles, complete: boolean): NewsCatalogRow[] {
  const active = articles.data.filter(article => !isArchivedGiveaway(article))
  const archive = articles.data.filter(isArchivedGiveaway)
  const rows: NewsCatalogRow[] = [{ kind: 'heading', section: 'announcements', key: 'heading-announcements' }]
  if (active.length === 0) rows.push({ kind: 'status', complete, key: 'announcements-status' })
  for (const [index, article] of active.entries()) rows.push({ kind: 'article', article, key: `announcement-${article.id ?? index}` })
  if (archive.length > 0) {
    rows.push({ kind: 'heading', section: 'archive', key: 'heading-archive' })
    for (const [index, article] of archive.entries()) rows.push({ kind: 'article', article, key: `archive-${article.id ?? index}` })
  }
  return rows
}

export function isCompleteNewsCatalog(articles: Articles | undefined, state: {
  currentPage: number; filtered: boolean; success: boolean; fetchedAfterMount: boolean; placeholder: boolean; fetching: boolean; paused: boolean; online: boolean;
}): boolean {
  // A positive complete result permits the precise archive-only statement.
  // Empty/malformed/404 legacy responses may resemble a zero and are not proof.
  if (!articles?.data.length || articles.total !== articles.data.length
    || state.currentPage !== 0 || state.filtered || !state.success || !state.fetchedAfterMount
    || state.placeholder || state.fetching || state.paused || !state.online) return false
  const ids = new Set<number>()
  const slugs = new Set<string>()
  for (const article of articles.data) {
    // An equal count alone cannot show an exhaustive list if a page contains
    // invalid identities or duplicate rows. Keep those rows visible, but do
    // not infer that current announcements are absent.
    const { id, slug } = article ?? {}
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0
      || typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
      || ids.has(id) || slugs.has(slug)) return false
    ids.add(id)
    slugs.add(slug)
  }
  return true
}
