import { useCallback, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import type { FilterCountryOption, Filters } from '@/types/types'

function sameQueryKey(left: readonly unknown[] | undefined, right: readonly unknown[]): boolean {
  return Array.isArray(left)
    && left.length === right.length
    && left.every((part, index) => Object.is(part, right[index]))
}

/**
 * Country labels on catalog cards. The list memo keeps the card from seeing a
 * parent render when filter options arrive, so the card subscribes to that
 * query itself. It does not fetch: the catalog owns the full filter request,
 * while home owns a lightweight country-only query.
 * The server snapshot also covers the first hydration render, keeping the SSR text stable.
 */
export function useCatalogCountryDictionary(source: 'labels' | 'catalog' = 'labels') {
  const locale = useLocaleRevision()
  const queryClient = useQueryClient()
  const subscribe = useCallback((onStoreChange: () => void) => {
    if (typeof queryClient.getQueryCache !== 'function') return () => {}
    const cache = queryClient.getQueryCache()
    if (typeof cache.subscribe !== 'function') return () => {}
    const key = queryKeys.filterOptions(locale)
    return cache.subscribe((event) => {
      if (sameQueryKey(event?.query?.queryKey, key)
          || sameQueryKey(event?.query?.queryKey, queryKeys.countriesForSearch())) onStoreChange()
    })
  }, [locale, queryClient])

  const countries = useSyncExternalStore(
    subscribe,
    () => {
      if (typeof queryClient.getQueryData !== 'function') return undefined
      const catalog = queryClient.getQueryData<Filters>(queryKeys.filterOptions(locale))?.countries
      // An empty filter dictionary is authoritative for navigation, even when
      // the country-only cache still contains labels for a previous response.
      if (source === 'catalog') return catalog
      return catalog?.length ? catalog : queryClient.getQueryData<FilterCountryOption[]>(queryKeys.countriesForSearch())
    },
    () => undefined,
  )

  return { countries, locale }
}
