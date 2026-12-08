import { isCatalogUrlSyncPath, SEARCH_CATALOG_PAGE_PATTERN, SEARCH_CATALOG_PATH } from './catalogPaths'
import { normalizeInternalReturnPath } from './navigationReturnPath'

export function splitInternalReturnTarget(value: string): { pathname: string; href: string } {
  const hash = value.indexOf('#')
  const href = hash === -1 ? value : value.slice(0, hash)
  const query = href.indexOf('?')
  return { pathname: query === -1 ? href : href.slice(0, query), href }
}

/** Ссылка «К результатам» только для возврата в публичный каталог. */
export function catalogResultsHrefFromReturnTo(value: unknown): string | null {
  const normalized = normalizeInternalReturnPath(value)
  if (!normalized) return null
  const target = splitInternalReturnTarget(normalized)
  return isCatalogUrlSyncPath(target.pathname) ? target.href : null
}

/** Numbered pages need a document return to recover the validated SSR window. */
export function isSearchCatalogDocumentReturn(href: string): boolean {
  const target = splitInternalReturnTarget(href)
  if (target.pathname !== SEARCH_CATALOG_PATH) return false
  const query = new URLSearchParams(target.href.slice(SEARCH_CATALOG_PATH.length)).toString()
  return !query || (query.startsWith('page=') && SEARCH_CATALOG_PAGE_PATTERN.test(query.slice(5)))
}
