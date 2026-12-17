import { useCallback, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { queryKeys } from '@/api/queryKeys'
import { useHydrationReady } from '@/hooks/useHydrationReady'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import type { Filters } from '@/types/types'

function sameQueryKey(left: readonly unknown[] | undefined, right: readonly unknown[]): boolean {
  return Array.isArray(left)
    && left.length === right.length
    && left.every((part, index) => Object.is(part, right[index]))
}

/**
 * Country labels on catalog cards. The list memo keeps the card from seeing a
 * parent render when filter options arrive, so the card subscribes to that
 * query itself. It does not fetch: the catalog already owns the request.
 * Until hydration, the snapshot stays empty and the chip matches the Russian SSR text.
 */
export function useCatalogCountryDictionary() {
  const hydrationReady = useHydrationReady()
  const locale = useLocaleRevision()
  const queryClient = useQueryClient()
  const subscribe = useCallback((onStoreChange: () => void) => {
    if (typeof queryClient.getQueryCache !== 'function') return () => {}
    const cache = queryClient.getQueryCache()
    if (typeof cache.subscribe !== 'function') return () => {}
    const key = queryKeys.filterOptions(locale)
    return cache.subscribe((event) => {
      if (sameQueryKey(event?.query?.queryKey, key)) onStoreChange()
    })
  }, [locale, queryClient])

  const countries = useSyncExternalStore(
    subscribe,
    () => (
      hydrationReady && typeof queryClient.getQueryData === 'function'
        ? queryClient.getQueryData<Filters>(queryKeys.filterOptions(locale))?.countries
        : undefined
    ),
    () => undefined,
  )

  return { countries, locale }
}
