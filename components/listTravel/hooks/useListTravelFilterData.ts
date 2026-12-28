import { useTranslation } from '@/i18n/LocaleProvider';
import { resolveSupportedLocale } from '@/i18n/config';
import { useMemo } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { normalizeNumericArray } from '@/utils/filterQuery'
import { queryKeys } from '@/api/queryKeys'
import { useQueryOwner } from '@/hooks/useQueryOwner'
import { fetchAllFiltersOptimized } from '@/api/miscOptimized'
import { fetchTravelFacets } from '@/api/travelListQueries'
import { buildFacetCounts } from '../utils/filterGroups'
import { normalizeFilterOptions } from '../ListTravelBase.helpers'
import type { FacetCounts } from '../utils/filterGroups'
import type { FilterOptions } from '../utils/listTravelTypes'

export interface UseListTravelFilterOptionsReturn {
  options: FilterOptions | undefined
  filterOptionsLoading: boolean
  hasFilterOptionsError: boolean
  refetchFilterOptions: () => Promise<unknown>
}

/**
 * Filter-options query (categories/transports/countries/…) shared across the
 * catalog. Runs before `useListTravelFilters` because the resolved options feed
 * the filter query params.
 */
export function useListTravelFilterOptions(enabled: boolean, includeChildren = false): UseListTravelFilterOptionsReturn {
  const { i18n } = useTranslation();
  const lang = resolveSupportedLocale([i18n.resolvedLanguage, i18n.language]);
  const {
    data: rawOptions,
    isLoading: filterOptionsLoading,
    isError: hasFilterOptionsQueryError,
    refetch: refetchFilterOptions,
  } = useQuery({
    queryKey: queryKeys.filterOptions(lang),
    queryFn: ({ signal }) => fetchAllFiltersOptimized({ signal, lang }),
    enabled,
    staleTime: 10 * 60 * 1000,
  })

  const options = useMemo(() => normalizeFilterOptions(rawOptions, includeChildren), [rawOptions, includeChildren])
  const hasFilterOptionsError = hasFilterOptionsQueryError && !rawOptions

  return { options, filterOptionsLoading, hasFilterOptionsError, refetchFilterOptions }
}

export interface UseListTravelFacetsProps {
  /** Gate matching the filter-options query (sheet relevant / deep link). */
  enabled: boolean
  search: string
  queryParams: Record<string, unknown>
  /** A non-essential empty-state suggestion should never retry or refetch in the background. */
  probeOnly?: boolean
  /** The request is due but waits for something else (the article answer in site search). */
  deferred?: boolean
}

/**
 * When the counters may be requested. In site search they wait for the article
 * answer; the wait keeps the column loading unless a too short draft means the
 * answer will never come.
 */
export function resolveFacetGate({ needed, isSiteSearch, routePending, search, articleReady, tooShort }: {
  needed: boolean
  isSiteSearch: boolean
  routePending: boolean
  search: string
  articleReady: boolean
  tooShort: boolean
}): Pick<UseListTravelFacetsProps, 'enabled' | 'deferred'> {
  const waiting = isSiteSearch && (routePending || (Boolean(search) && !articleReady))
  return { enabled: needed && !waiting, deferred: needed && waiting && (routePending || !tooShort) }
}

/**
 * Facet counters for the filter sheet. Consumes search+queryParams (not
 * filterOptions) so it isn't serialized behind the options request.
 */
export interface UseListTravelFacetsReturn {
  facetCounts: FacetCounts
  /** True only before the first facet payload. A refetch keeps the previous counts. */
  facetCountsPending: boolean
  facetCountsSettled: boolean
  /** Strict total for exactly this input; retained/error data must not justify suggestions. */
  confirmedTotal: number | undefined
}

export function useListTravelFacets({
  enabled,
  search,
  queryParams,
  probeOnly = false,
  deferred = false,
}: UseListTravelFacetsProps): UseListTravelFacetsReturn {
  const owner = useQueryOwner()
  const { data: facetsData, isPending, isSuccess, isPlaceholderData, isFetching } = useQuery({
    queryKey: [...queryKeys.travelFacets(search, queryParams), owner],
    queryFn: ({ signal }) => fetchTravelFacets(search, queryParams, { signal }),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
    ...(probeOnly ? { retry: false, refetchOnReconnect: false, refetchOnWindowFocus: false } : {}),
  })

  const facetCounts = useMemo(() => buildFacetCounts(facetsData?.facets), [facetsData?.facets])
  // Disabled queries stay pending in React Query without a request. That is not
  // the catalog race: the dictionary may render until the sheet actually asks.
  // A deferred request is already due, so its counts are as pending as in flight.
  const facetCountsPending = (enabled || deferred) && isPending

  return {
    facetCounts,
    facetCountsPending,
    facetCountsSettled: enabled && isSuccess && !isPlaceholderData && !isFetching,
    confirmedTotal: enabled && isSuccess && !isPlaceholderData ? facetsData?.total : undefined,
  }
}

// #5473: summing age facets would count multi-age routes more than once.
// Reuse the main query for a complete selection, otherwise probe its exact
// prospective key after the catalog has settled. A tap can reuse that cache.
export function useCatalogFacets({
  presets, countReady, ...input
}: UseListTravelFacetsProps & { presets: FilterOptions['quick_filters']; countReady: boolean }) {
  const main = useListTravelFacets(input)
  const children = presets?.find(preset => preset.id === 'with_children')?.where
  const ids = children?.kind === 'ids' ? children.ids : []
  const current = normalizeNumericArray(input.queryParams.companions)
  const active = ids.every(id => current.includes(id))
  const ready = ids.length > 0 && countReady && main.facetCountsSettled
  const probe = useListTravelFacets({
    enabled: ready && !active,
    probeOnly: true,
    search: input.search,
    queryParams: { ...input.queryParams, companions: normalizeNumericArray([...current, ...ids]) },
  })
  const source = active ? main : probe
  return { ...main, childrenTotal: ready && source.facetCountsSettled ? source.confirmedTotal : undefined }
}
