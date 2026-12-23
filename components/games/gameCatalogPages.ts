import { resolveTotalPages } from '@/utils/fetchAllPages'
import { parseGameActivityList, type GameActivity } from './gameActivity'

const CATALOG_PAGE_SIZE = 100
const MAX_CATALOG_PAGES = 50

/** Keep public and SSR queries identical; never follow untrusted next URLs. */
export function gameCatalogPath(lang: string, page: number): string {
  const query = new URLSearchParams({ lang, perPage: String(CATALOG_PAGE_SIZE) })
  if (page > 1) query.set('page', String(page))
  return `games/activities/?${query}`
}

class CatalogPageDriftError extends Error {}

/** Reject detectable boundary shifts before publishing any results. Offset
 * pagination cannot prove an atomic snapshot when a mutation leaves no trace. */
async function readCatalogSnapshot(read: (page: number) => Promise<unknown>): Promise<GameActivity[]> {
  const first = parseGameActivityList(await read(1))
  const pages = resolveTotalPages({ total: first.count, pageSize: first.rawCount, maxPages: MAX_CATALOG_PAGES })
  if (first.count > first.rawCount * pages) throw new Error('Games catalog page limit exceeded')
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, index) =>
    read(index + 2).then(parseGameActivityList)))
  const all = [first, ...rest]
  if (rest.some(page => page.rawCount === 0 || page.count !== first.count)
      || all.reduce((sum, page) => sum + page.rawCount, 0) !== first.count) {
    throw new CatalogPageDriftError('Games catalog changed during pagination')
  }
  const seen = new Set<string>()
  for (const page of all) {
    for (const slug of page.rawSlugs) {
      if (seen.has(slug)) throw new CatalogPageDriftError('Games catalog changed during pagination')
      seen.add(slug)
    }
  }
  // Old clients may intentionally omit unsupported raw kinds; preserve ordering.
  return all.flatMap(page => page.activities)
}

/** Retry the whole bounded collection once, only on observed drift. */
export async function fetchGameCatalogPages(read: (page: number) => Promise<unknown>): Promise<GameActivity[]> {
  try {
    return await readCatalogSnapshot(read)
  } catch (error) {
    if (!(error instanceof CatalogPageDriftError)) throw error
    return readCatalogSnapshot(read)
  }
}
