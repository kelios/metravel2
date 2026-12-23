import { applyCatalogStateToSearchParams, type CatalogUrlState } from '@/components/listTravel/utils/catalogUrlQuery'
import { applyDepartureOriginToSearchParams, type DepartureOrigin } from '@/utils/departureOrigin'
import { normalizeInternalReturnPath } from '@/utils/navigationReturnPath'
import { searchCatalogPagePath } from '@/components/listTravel/searchCatalogPage'
import { isCatalogUrlSyncPath, SEARCH_CATALOG_PATH } from './catalogPaths'

/** Адрес выдачи для `returnTo`: страна, спутник, город, текст, сортировка и остальные условия каталога. */
export function buildCatalogResultsReturnPath(input: {
  pathname: string
  state: CatalogUrlState
  numberedCatalogPage?: number
  origin: DepartureOrigin | null
}): string | null {
  if (!isCatalogUrlSyncPath(input.pathname)) return null
  if (input.pathname === SEARCH_CATALOG_PATH && input.numberedCatalogPage !== undefined) {
    return searchCatalogPagePath(input.numberedCatalogPage)
  }
  const params = new URLSearchParams()
  applyCatalogStateToSearchParams(params, input.state)
  // A bound radius writes its own exact city; ordinary distance sorting keeps the existing origin.
  if (!params.has('max_distance_km')) applyDepartureOriginToSearchParams(params, input.origin)
  const query = params.toString()
  return normalizeInternalReturnPath(query ? `${input.pathname}?${query}` : input.pathname)
}
