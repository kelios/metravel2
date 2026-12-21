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

/** Count raw rows, not just playable rows, then preserve first occurrence/editorial order. */
export async function fetchGameCatalogPages(read: (page: number) => Promise<unknown>): Promise<GameActivity[]> {
  const first = parseGameActivityList(await read(1))
  const pages = resolveTotalPages({ total: first.count, pageSize: first.rawCount, maxPages: MAX_CATALOG_PAGES })
  if (first.count > first.rawCount * pages) throw new Error('Games catalog page limit exceeded')
  const seen = new Set<string>()
  const results: GameActivity[] = []
  const append = (page: ReturnType<typeof parseGameActivityList>) => {
    for (const activity of page.activities) {
      if (seen.has(activity.id)) continue
      seen.add(activity.id)
      results.push(activity)
    }
  }
  append(first)
  // Bounded small requests; a failed page rejects the whole catalog rather than
  // treating its missing cards as a successful truncated collection.
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, index) =>
    read(index + 2).then(parseGameActivityList)))
  if (rest.some(page => page.rawCount === 0) || first.rawCount + rest.reduce((sum, page) => sum + page.rawCount, 0) < first.count) {
    throw new Error('Games catalog page unavailable')
  }
  rest.forEach(append)
  return results
}
