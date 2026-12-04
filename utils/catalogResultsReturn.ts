import { isCatalogUrlSyncPath, applyCatalogStateToSearchParams, type CatalogUrlState } from '@/components/listTravel/utils/catalogUrlQuery'
import { applyDepartureOriginToSearchParams, type DepartureOrigin } from '@/utils/departureOrigin'
import { normalizeInternalReturnPath } from '@/utils/navigationReturnPath'

/**
 * #3625: возврат из статьи в ту же выдачу каталога.
 *
 * Карточка кладёт этот путь в `returnTo`. Статья показывает «К результатам»
 * только когда путь — публичный каталог (`/search` или `/travelsby`). Прямой
 * вход без такого параметра ссылку не рисует.
 */

export function splitInternalReturnTarget(value: string): { pathname: string; href: string } {
  const hash = value.indexOf('#')
  const href = hash === -1 ? value : value.slice(0, hash)
  const query = href.indexOf('?')
  const pathname = query === -1 ? href : href.slice(0, query)
  return { pathname, href }
}

/** Адрес выдачи для `returnTo`: страна, спутник, город, текст, сортировка и остальные условия каталога. */
export function buildCatalogResultsReturnPath(input: {
  pathname: string
  state: CatalogUrlState
  origin: DepartureOrigin | null
}): string | null {
  if (!isCatalogUrlSyncPath(input.pathname)) return null
  const params = new URLSearchParams()
  applyCatalogStateToSearchParams(params, input.state)
  applyDepartureOriginToSearchParams(params, input.origin)
  const query = params.toString()
  return normalizeInternalReturnPath(query ? `${input.pathname}?${query}` : input.pathname)
}

/** Ссылка «К результатам», если `returnTo` ведёт в каталог. Иначе `null` — ложный возврат не показываем. */
export function catalogResultsHrefFromReturnTo(value: unknown): string | null {
  const normalized = normalizeInternalReturnPath(value)
  if (!normalized) return null
  const target = splitInternalReturnTarget(normalized)
  if (!isCatalogUrlSyncPath(target.pathname)) return null
  return target.href
}
