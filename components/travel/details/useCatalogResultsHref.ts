import { useGlobalSearchParams, useLocalSearchParams } from 'expo-router'

import { catalogResultsHrefFromReturnTo } from '@/utils/catalogResultsHref'

type SearchParamsWithReturnTo = { returnTo?: string | string[] }

const missingParams = <T extends SearchParamsWithReturnTo>(): T | undefined => undefined
const readGlobalSearchParams = useGlobalSearchParams ?? missingParams
const readLocalSearchParams = useLocalSearchParams ?? missingParams

/** `returnTo` статьи → адрес каталога, из которого её открыли. Нет каталога — `null`. */
export function useCatalogResultsHref(): string | null {
  const globalParams = readGlobalSearchParams<SearchParamsWithReturnTo>()
  const localParams = readLocalSearchParams<SearchParamsWithReturnTo>()
  return catalogResultsHrefFromReturnTo(globalParams?.returnTo ?? localParams?.returnTo)
}
