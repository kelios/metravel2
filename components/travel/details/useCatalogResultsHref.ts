import { useGlobalSearchParams, useLocalSearchParams } from 'expo-router'

import { catalogResultsHrefFromReturnTo } from '@/utils/catalogResultsReturn'
import { getFirstSearchParamValue } from '@/utils/navigationReturnPath'

type SearchParamsWithReturnTo = { returnTo?: string | string[] }

const readGlobalSearchParams =
  typeof useGlobalSearchParams === 'function'
    ? useGlobalSearchParams
    : (<T extends SearchParamsWithReturnTo>() => ({} as T))

const readLocalSearchParams =
  typeof useLocalSearchParams === 'function'
    ? useLocalSearchParams
    : (<T extends SearchParamsWithReturnTo>() => ({} as T))

/** `returnTo` статьи → адрес каталога, из которого её открыли. Нет каталога — `null`. */
export function useCatalogResultsHref(): string | null {
  const globalParams = readGlobalSearchParams<SearchParamsWithReturnTo>() ?? {}
  const localParams = readLocalSearchParams<SearchParamsWithReturnTo>() ?? {}
  const returnTo = globalParams.returnTo ?? localParams.returnTo
  return catalogResultsHrefFromReturnTo(getFirstSearchParamValue(returnTo))
}
