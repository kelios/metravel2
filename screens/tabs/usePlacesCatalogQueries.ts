// #2184: слой данных каталога мест. Правило слоя — «один ресурс каталога = один
// запрос». Каждый запрос `/api/places/catalog/` стоит бэкенду полного расчёта
// (фасеты, группировка, count), поэтому сам по себе уходит только запрос списка,
// а всё, что уже лежит в его ответе, экран читает из кэша:
//
// - «объём без категорий» (итог и фасеты по текущим поиску и стране) — первая
//   страница списка без категорий несёт ровно его, отдельный запрос был дублем;
// - счётчик подборки — `count` списка, открытого по её категориям.
//
// Отдельный запрос объёма нужен, только когда его нет в кэше (прямой заход по
// ссылке с `?category=`: фасеты в ответе списка сужены до совпавших мест), и
// уходит он после успешного ответа списка. #2223: на измеренной web-ширине
// от760px один агрегат category-groups считает все подборки после списка;
// mobile/native не запрашивают его. Открытый список уточняет одну подборку
// отдельно от aggregate-кэша, чтобы поздний агрегат не затёр точный count.

import { useCallback, useMemo } from 'react'
import {
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'

import { fetchPlacesCatalog, fetchPlacesCatalogCategoryGroups, type PlacesCatalogSort } from '@/api/places'
import type { SupportedLocale } from '@/i18n'
import { queryKeys } from '@/api/queryKeys'
import { isPlacesCountryCode, type CatalogFacet, type PlacesCatalogPage } from '@/utils/placesCatalog'
import { heavyReadRetry } from '@/utils/queryRetryPolicy'
import { queryConfigs } from '@/utils/reactQueryConfig'
import { createCategoryNameToIdsMap } from '@/utils/userPointsCategories'

import {
  type CategoryCollection,
  PLACES_PAGE_SIZE,
  findPlacesCategory,
  isPlacesCategoryId,
  isSameCategorySet,
  placesCategoryValue,
} from './PlacesScreen.helpers'

/** Итог и фасеты каталога по поиску и стране, без учёта выбранных категорий. */
export type PlacesCatalogScope = Pick<PlacesCatalogPage, 'count' | 'categoryFacets' | 'countryFacets'>

/** Число мест в подборке: агрегат или успешное уточнение её списка. */
export type PlacesCollectionCounts = Readonly<Record<string, number>>

type DistanceOrigin = { lat: number; lng: number }

type PlacesCatalogListParams = {
  q: string | undefined
  categories: string[] | undefined
  country: string | undefined
  sort: PlacesCatalogSort
  origin?: DistanceOrigin
  lang: SupportedLocale
}

type PlacesCatalogQueriesInput = {
  enabled: boolean
  showCollections: boolean
  mapView?: boolean
  /** False for the implicit starter selection until the user needs facets. */
  scopeRequested?: boolean
  /** Поисковый запрос, уже обрезанный и с паузой ввода: каждое значение — запрос. */
  q: string | undefined
  categories: string[]
  country: string | null
  sort: PlacesCatalogSort
  origin?: DistanceOrigin
  lang: SupportedLocale
  collections: readonly CategoryCollection[]
  /** Меню стран открыто и ему нужен объём поиска без фильтра страны. */
  countryMenuOpen?: boolean
}

const CATALOG_STALE_MS = 5 * 60 * 1000
const CATALOG_GC_MS = 20 * 60 * 1000
const EMPTY_CATEGORY_FACETS: readonly CatalogFacet[] = []

const sameOrigin = (left: unknown, right: DistanceOrigin | undefined) => {
  if (typeof left !== 'object' || left === null || !('lat' in left) || !('lng' in left)) return right === undefined
  return left.lat === right?.lat && left.lng === right?.lng
}

const categoryDictionaryOptions = (locale: SupportedLocale) => ({
  ...queryConfigs.static,
  queryKey: queryKeys.filters(locale),
  queryFn: async () => {
    const { fetchPointCategoryDictionary } = await import('@/utils/pointCategoryDictionaryQuery')
    return fetchPointCategoryDictionary(locale)
  },
})

const toScope = ({ count, categoryFacets, countryFacets }: PlacesCatalogPage): PlacesCatalogScope => ({
  count,
  categoryFacets,
  countryFacets,
})

const catalogScopeOptions = (params: { q?: string; country?: string; lang: SupportedLocale }) => ({
  queryKey: queryKeys.placesCatalogScope(params),
  queryFn: ({ signal }: { signal: AbortSignal }) => fetchPlacesCatalog({ page: 1, perPage: 1, ...params }, signal).then(toScope),
  staleTime: Infinity,
  gcTime: CATALOG_GC_MS,
  ...heavyReadRetry,
  refetchOnWindowFocus: false,
})

/** Раскладывает первую страницу списка по проекциям кэша. */
const primeCatalogProjections = (
  queryClient: QueryClient,
  params: PlacesCatalogListParams,
  page: PlacesCatalogPage,
  collections: readonly CategoryCollection[],
) => {
  const { q, categories, country, lang } = params
  if (!categories) {
    queryClient.setQueryData<PlacesCatalogScope>(queryKeys.placesCatalogScope({ q, country, lang }), toScope(page))
    return
  }
  // Счётчик подборки не зависит от поиска — ответ с `q` его не описывает.
  if (q) return
  const collection = collections.find((item) => isSameCategorySet(categories, item.categories))
  if (!collection) return
  queryClient.setQueryData<PlacesCollectionCounts>(
    queryKeys.placesCatalogCollectionCounts({ country, groups: collections.map(({ id, categories }) => ({ id, categories })), source: 'list' }),
    (current) => ({ ...current, [collection.id]: page.count }),
  )
}

export function usePlacesCatalogQueries({ q, categories, country, sort, origin, lang, collections, enabled, showCollections, mapView = false, scopeRequested = true, countryMenuOpen = false }: PlacesCatalogQueriesInput) {
  const queryClient = useQueryClient()
  const listParams = useMemo<PlacesCatalogListParams>(() => ({
    q,
    categories: categories.length > 0 ? categories : undefined,
    country: country ?? undefined,
    sort,
    ...(sort === 'distance' && origin ? { origin } : {}),
    lang,
  }), [q, categories, country, sort, origin, lang])
  const resetList = useCallback((overrides: Partial<PlacesCatalogListParams>) => {
    const queryKey = queryKeys.placesCatalogList({ ...listParams, ...overrides })
    void queryClient.resetQueries({ queryKey, exact: true })
  }, [listParams, queryClient])

  const placesQuery = useInfiniteQuery({
    queryKey: queryKeys.placesCatalogList(listParams),
    enabled,
    queryFn: async ({ pageParam, signal }) => {
      const page = await fetchPlacesCatalog({ page: pageParam, perPage: PLACES_PAGE_SIZE, ...listParams }, signal)
      if (pageParam === 1 && !signal.aborted) primeCatalogProjections(queryClient, listParams, page, collections)
      return page
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = mapView ? allPages.length * PLACES_PAGE_SIZE : allPages.reduce((sum, page) => sum + page.places.length, 0)
      return loaded < lastPage.count ? allPages.length + 1 : undefined
    },
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[2].sort === sort && previousQuery.queryKey[2].lang === lang
        && (sort !== 'distance' || sameOrigin(previousQuery.queryKey[2].origin, origin))
        ? previousData : undefined,
    staleTime: CATALOG_STALE_MS,
    gcTime: CATALOG_GC_MS,
    ...heavyReadRetry,
    refetchOnWindowFocus: false,
  })

  // Объём ждёт список: пока тот не ответил успешно, второй тяжёлый расчёт рядом
  // не запускается. Без категорий проекцию пишет сам ответ списка, поэтому
  // запрос включён, только пока её нет в кэше: иначе инвалидация корня (блок
  // автора) перечитывала бы объём рядом с первой страницей списка — тот же
  // расчёт дважды. С категориями список объём не описывает, и запрос остаётся
  // включённым, чтобы инвалидация обновила фасеты.
  const scopeParams = useMemo(() => ({ q, country: country ?? undefined, lang }), [q, country, lang])
  const listReady = enabled && placesQuery.isSuccess && !placesQuery.isPlaceholderData
  const hasCategoryFilter = listParams.categories !== undefined
  const scopeQuery = useQuery<PlacesCatalogScope>({
    ...catalogScopeOptions(scopeParams),
    enabled: (query) => scopeRequested && listReady && (hasCategoryFilter || query.state.data === undefined),
  })

  // Фасеты стран в ответе уже сужены выбранной страной (#4045). Меню читает
  // тот же текст поиска без страны и только когда открыто: закрытое меню
  // не запускает второй расчёт на каждый ввод.
  const countryMenuParams = useMemo(() => ({ q, lang }), [q, lang])
  const countryMenuQuery = useQuery<PlacesCatalogScope>({
    ...catalogScopeOptions(countryMenuParams),
    enabled: (query) => enabled && countryMenuOpen && Boolean(country) && listReady && query.state.data === undefined,
  })

  // Old links can name the country rather than carry its code. An empty search
  // cannot name it from the current facets, but the same country without q can.
  const needsLegacyCountryLabel = Boolean(q && country && !isPlacesCountryCode(country) && listReady
    && scopeQuery.data?.countryFacets.length === 0 && !scopeQuery.isFetching)
  const { data: legacyCountryScope } = useQuery<PlacesCatalogScope>({
    ...catalogScopeOptions({ country: scopeParams.country, lang }),
    enabled: needsLegacyCountryLabel,
  })

  const firstPage = placesQuery.isPlaceholderData ? undefined : placesQuery.data?.pages[0]
  const knownCategoryFacets = scopeQuery.data?.categoryFacets ?? firstPage?.categoryFacets ?? EMPTY_CATEGORY_FACETS
  const canReadCategoryDictionary = listReady && scopeRequested && !scopeQuery.isFetching
  // Old links used Russian category names. In other locales a same-spelled
  // facet can belong to a different category, so resolve the Russian name first.
  const hasLegacyCategoryNames = lang !== 'ru' && categories.some((value) => !isPlacesCategoryId(value))
  const legacyCategoryQuery = useQuery({
    ...categoryDictionaryOptions('ru'),
    enabled: canReadCategoryDictionary && hasLegacyCategoryNames,
  })
  const legacyDictionary = legacyCategoryQuery.data
  const legacyCategoryResolutionPending = hasLegacyCategoryNames && !legacyDictionary
  const selectedCategoryValues = useMemo(() => {
    const canonicalIds = lang !== 'ru' && legacyDictionary ? createCategoryNameToIdsMap(legacyDictionary) : undefined
    return [...new Set(categories.flatMap((value) => {
      if (isPlacesCategoryId(value)) return [value]
      const ids = canonicalIds?.get(value.toLowerCase())?.filter(isPlacesCategoryId)
      if (ids?.length) return ids
      const facet = findPlacesCategory(knownCategoryFacets, value)
      return [facet ? placesCategoryValue(facet) : value]
    }))]
  }, [categories, knownCategoryFacets, lang, legacyDictionary])

  // A selected category with zero results is absent from both sets of facets.
  const missingCategoryLabel = canReadCategoryDictionary
    && selectedCategoryValues.some((value) => isPlacesCategoryId(value) && !findPlacesCategory(knownCategoryFacets, value))
  const { data: dictionary } = useQuery({
    ...categoryDictionaryOptions(lang),
    enabled: missingCategoryLabel,
  })
  const categoryLabelFallbacks = useMemo(() => dictionary && new Map(
    dictionary.map(({ id, name }) => [id, name]),
  ), [dictionary])

  const groups = useMemo(() => collections.map(({ id, categories }) => ({ id, categories })), [collections])
  const collectionScope = { country: country ?? undefined, groups }
  // A partial selected-list projection cannot make the aggregate cache fresh.
  // Both scopes include exact groups/country and deliberately exclude search q.
  const collectionCountsQuery = useQuery<PlacesCollectionCounts>({
    queryKey: queryKeys.placesCatalogCollectionCounts({ ...collectionScope, source: 'aggregate' }),
    queryFn: ({ signal }) => fetchPlacesCatalogCategoryGroups(collectionScope, signal),
    enabled: showCollections && listReady,
    staleTime: Infinity,
    gcTime: CATALOG_GC_MS,
    ...heavyReadRetry,
    refetchOnWindowFocus: false,
  })
  const selectedCollectionCountsQuery = useQuery<PlacesCollectionCounts>({
    queryKey: queryKeys.placesCatalogCollectionCounts({ ...collectionScope, source: 'list' }),
    queryFn: skipToken,
    gcTime: CATALOG_GC_MS,
  })

  const currentCollection = listReady && !q && listParams.categories
    ? collections.find(({ categories }) => isSameCategorySet(listParams.categories!, categories))
    : undefined
  const currentCount = currentCollection ? placesQuery.data?.pages[0]?.count : undefined
  const currentRefinement = currentCollection && currentCount !== undefined
    ? { [currentCollection.id]: currentCount }
    : undefined
  // A disabled observer can still hold data or an error for the previous search.
  const scope = enabled ? scopeQuery.data : undefined
  const scopeFailed = enabled && (scopeQuery.isError || (scopeRequested && placesQuery.isError))
  const scopeStatus = scope !== undefined
    ? 'ready' as const
    : scopeFailed
      ? 'error' as const
      : scopeRequested ? 'loading' as const : 'idle' as const
  const retryScope = () => {
    if (!enabled) return
    if (listReady && !scopeQuery.isFetching) void scopeQuery.refetch()
    else if (placesQuery.isError && !placesQuery.isFetching) void placesQuery.refetch()
  }
  // Повтор меню перечитывает только то, что упало у меню: готовый суженный
  // объём рядом не пересчитывается.
  const retryCountryMenu = () => {
    if (!country) return retryScope()
    if (!enabled) return
    if (countryMenuQuery.isError && !countryMenuQuery.isFetching) void countryMenuQuery.refetch()
    else if (placesQuery.isError && !placesQuery.isFetching) void placesQuery.refetch()
  }
  const countryMenuScope = country && enabled ? countryMenuQuery.data : undefined
  const countryMenuStatus = !country
    ? scopeStatus
    : countryMenuScope !== undefined
      ? 'ready' as const
      : countryMenuOpen && (countryMenuQuery.isError || placesQuery.isError)
        ? 'error' as const
        : countryMenuOpen
          ? 'loading' as const
          : 'idle' as const
  return {
    collectionCounts: collectionCountsQuery.data || selectedCollectionCountsQuery.data || currentRefinement
      ? { ...collectionCountsQuery.data, ...selectedCollectionCountsQuery.data, ...currentRefinement }
      : undefined,
    isScopeLoading: scopeStatus === 'loading',
    scopeStatus,
    retryScope,
    legacyCategoryResolutionPending,
    categoryScopeStatus: legacyCategoryResolutionPending && scopeStatus === 'ready'
      ? legacyCategoryQuery.isError ? 'error' as const : 'loading' as const
      : scopeStatus,
    retryCategoryScope: () => {
      if (scopeStatus === 'ready' && legacyCategoryResolutionPending && legacyCategoryQuery.isError) void legacyCategoryQuery.refetch()
      else retryScope()
    },
    placesQuery,
    categoryLabelFallbacks,
    firstPage,
    legacyCountryFacets: needsLegacyCountryLabel ? legacyCountryScope?.countryFacets : undefined,
    countryMenuScope: country ? countryMenuScope : scope,
    countryMenuStatus,
    retryCountryMenu,
    selectedCategoryValues,
    resetList,
    scope,
  }
}
