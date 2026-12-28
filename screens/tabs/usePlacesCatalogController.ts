import { placesCatalogViewParams, validPlacesMapParameters } from '@/utils/placesCatalogView'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react'
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native'
import { Platform } from 'react-native'
import { useLocalSearchParams, useRouter, type Href } from 'expo-router'
import { PLACE_DISCUSSION_PARAM, readPlaceDiscussionParam } from '@/components/places/placeDiscussionUrl'

import type { PlacesCatalogSort } from '@/api/places'
import type { DepartureOriginReport, DepartureOriginSyncProps } from '@/components/listTravel/DepartureOriginSync'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useAuthStore } from '@/stores/authStore'
import { catalogMarkerViewerKey } from '@/hooks/map/useCatalogMarkerViewer'
import { usePlacesCatalogAnalytics } from '@/hooks/usePlacesCatalogAnalytics'
import { useTranslation } from '@/i18n/LocaleProvider'
import { resolveSupportedLocale } from '@/i18n/config'
import { getFormatLocale } from '@/i18n/format'
import { openExternalUrlInNewTab } from '@/utils/externalLinks'
import {
  buildPublicCatalogPlaceMapParams,
  hasCatalogPlaceCoordinates,
  type CatalogPlaceMapSource,
} from '@/utils/catalogPlaceNavigation'
import { isPlacesCountryCode, placesCountryValue, type CatalogPlace } from '@/utils/placesCatalog'
import { normalizeRelatedTravelRoute } from '@/utils/relatedTravel'
import { getSiteBaseUrl } from '@/utils/seo'
import { replaceWebUrlQuery } from '@/utils/webUrlQuery'

import {
  type CategoryCollection,
  DEFAULT_CATEGORY_SELECTION,
  getInterestingCategoryCollections,
  LOAD_MORE_SCROLL_THRESHOLD,
  PLACES_SEARCH_DEBOUNCE_MS,
  getActiveCategoryTitle,
  getCatalogLoadErrorDescription,
  getPlacesCategorySections,
  placesCategoryDisplayLabel,
  placesCategorySourceQualifier,
  findPlacesCategory,
  isPlacesCategoryId,
  isSameCategorySet,
  parsePlacesCatalogSort,
  resolvePlacesCategorySelection,
  toPlacesCatalogSortParam,
  buildPlacesCountryResetHref,
} from './PlacesScreen.helpers'
import { usePlacesCatalogQueries } from './usePlacesCatalogQueries'

type PlacesCatalogControllerInput = {
  isCompact: boolean
  isWide: boolean
  hasMeasuredWidth: boolean
  isFocused?: boolean
}

const isBlankQuery = (value: string) => !value.trim()
const allCategories: string[] = []
const starterCategories = [...DEFAULT_CATEGORY_SELECTION]

function formatSelectedCountry(country: string, locale: string) {
  if (!isPlacesCountryCode(country)) return country
  try {
    return new Intl.DisplayNames(locale, { type: 'region' }).of(country.toUpperCase()) ?? country
  } catch {
    return country
  }
}

export function usePlacesCatalogController({ isCompact, isWide, hasMeasuredWidth, isFocused = true }: PlacesCatalogControllerInput) {
  const router = useRouter()
  const { i18n, t } = useTranslation()
  const locale = resolveSupportedLocale([i18n.resolvedLanguage, i18n.language])
  const params = useLocalSearchParams<{ category?: string; country?: string; q?: string; sort?: string; from?: string; from_lat?: string; from_lng?: string; places_source?: string; discussion?: string; view?: string }>()
  // #3706: адрес читается один раз здесь, а не в каждой карточке — иначе ввод
  // поиска (`q` в адресе) перерисовывал бы все кнопки обсуждения мимо memo.
  const mapRequested = Platform.OS === 'web' && params.view === 'map'
  const invalidMap = mapRequested && !validPlacesMapParameters(params)
  const requestedDiscussionId = readPlaceDiscussionParam(params.discussion)
  const urlParamsKey = JSON.stringify([params.category, params.country, params.q, params.sort])
  const [appliedUrlParamsKey, setAppliedUrlParamsKey] = useState<string | null>(() => Platform.OS !== 'web' ? urlParamsKey : null)
  const urlParamsApplied = appliedUrlParamsKey !== null
  const [query, setQuery] = useState(() => Platform.OS !== 'web' && typeof params.q === 'string' ? params.q : '')
  // В запрос уходит значение после паузы ввода: `useDeferredValue` паузой не
  // был, и каждый набранный символ стоил бэкенду отдельного расчёта (#2184).
  // Очищенный поиск применяется сразу, иначе «Сбросить» слал бы запрос со
  // старым поиском и уже сброшенными фильтрами.
  const appliedQuery = useDebouncedValue(query, PLACES_SEARCH_DEBOUNCE_MS, isBlankQuery).trim()
  const [categoryQuery, setCategoryQuery] = useState('')
  const delayedCategoryQuery = useDeferredValue(categoryQuery)
  // Clear must commit the normal keyboard order with the empty input. Keeping
  // stale search chips for a deferred frame lets Tab focus a chip that is
  // immediately removed when the default sidebar returns (#3803–3805).
  const deferredCategoryQuery = isBlankQuery(categoryQuery) ? '' : delayedCategoryQuery
  // Keep the first web frame neutral. The route effect applies explicit intent
  // after hydration (#2406), including an explicitly empty category parameter.
  const [explicitCategories, setExplicitCategories] = useState(() =>
    Platform.OS === 'web' ? undefined : resolvePlacesCategorySelection(params.category),
  )
  const normalizedQuery = query.trim()
  const selectedCategories = explicitCategories ?? (urlParamsApplied && !normalizedQuery ? starterCategories : allCategories)
  const [scopeRequested, setScopeRequested] = useState(false)
  const [selectedCountry, setSelectedCountry] = useState<string | null>(() =>
    Platform.OS !== 'web' && typeof params.country === 'string' && params.country.trim() ? params.country.trim() : null,
  )
  const [filtersOpen, setFiltersOpenState] = useState(false)
  const [countryMenuVisible, setCountryMenuVisibleState] = useState(false)
  const [sortMenuVisible, setSortMenuVisible] = useState(false)
  // Порядок — условие выдачи из адреса, как поиск и фильтры (#3688): на web
  // первый кадр нейтрален и совпадает с SSG, значение приходит эффектом ниже.
  const [sortMode, setSortMode] = useState<PlacesCatalogSort>(() =>
    Platform.OS === 'web' ? 'default' : parsePlacesCatalogSort(params.sort),
  )
  // #4115: the city and its address sync load with the picker chunk, outside
  // the eager graph. A distance list waits for their first report.
  const [originReport, setOriginReport] = useState<DepartureOriginReport | null>(null)
  const reportOrigin = useCallback((next: DepartureOriginReport | null) => setOriginReport((current) =>
    JSON.stringify(current) === JSON.stringify(next) ? current : next), [])
  const distanceUrlActive = isFocused && sortMode === 'distance' && Platform.OS === 'web'
  const originUrlKey = distanceUrlActive ? JSON.stringify([params.from, params.from_lat, params.from_lng]) : null
  const waitingForLinkedOrigin = sortMode === 'distance' && originReport?.urlKey !== originUrlKey
  const originSync: DepartureOriginSyncProps | null = sortMode === 'distance' || sortMenuVisible
    ? { urlKey: originUrlKey, onReport: reportOrigin }
    : null
  const departureOrigin = originReport?.origin ?? null
  const latitude = departureOrigin?.lat
  const longitude = departureOrigin?.lng
  const originCoordinates = useMemo(() => latitude !== undefined && longitude !== undefined
    ? { lat: latitude, lng: longitude } : undefined, [latitude, longitude])
  const effectiveSort = sortMode === 'distance' && !originCoordinates ? 'default' : sortMode
  const [topBarHeight, setTopBarHeight] = useState(0)

  const handleTopBarLayout = useCallback((event: LayoutChangeEvent) => {
    if (Platform.OS !== 'web') return
    const height = Number(event?.nativeEvent?.layout?.height ?? 0)
    if (height > 0) setTopBarHeight((current) => (Math.abs(current - height) < 1 ? current : height))
  }, [])

  const showCollections = Platform.OS === 'web' && !isCompact && !mapRequested
  // The first web frame matches SSG. Wait for the committed URL state and its
  // debounced search before enabling any list/scope/aggregate request.
  const queryReady = appliedUrlParamsKey === urlParamsKey && appliedQuery === normalizedQuery && !waitingForLinkedOrigin
  // A local category click is optimistic: before router.setParams commits, the
  // query can still be marked ready against the *old* URL. Wait for alignment
  // with the route as well, so web focus doesn't land on temporary facet DOM.
  const categoryNavigationSettled = queryReady && isSameCategorySet(
    explicitCategories ?? allCategories,
    resolvePlacesCategorySelection(params.category) ?? allCategories,
  )
  const interestingCategoryCollections = useMemo(getInterestingCategoryCollections, [])
  const requestCatalogScope = useCallback(() => setScopeRequested(true), [])
  const setCountryMenuVisible = useCallback((next: boolean) => {
    if (next) requestCatalogScope()
    setCountryMenuVisibleState(next)
  }, [requestCatalogScope])
  const setFiltersOpen = useCallback((next: SetStateAction<boolean>) => {
    requestCatalogScope()
    setFiltersOpenState(next)
  }, [requestCatalogScope])
  const {
    categoryLabelFallbacks, categoryScopeStatus, collectionCounts, firstPage, isScopeLoading,
    countryMenuScope, countryMenuStatus, legacyCategoryResolutionPending, legacyCountryFacets,
    placesQuery, resetList, retryCategoryScope, retryCountryMenu, retryScope, scope, scopeStatus, selectedCategoryValues,
  } = usePlacesCatalogQueries({
    q: appliedQuery || undefined,
    categories: selectedCategories,
    country: selectedCountry,
    sort: effectiveSort,
    origin: originCoordinates,
    lang: locale,
    collections: interestingCategoryCollections,
    enabled: queryReady && !invalidMap && !mapRequested,
    mapView: mapRequested,
    showCollections: showCollections && hasMeasuredWidth,
    scopeRequested: !mapRequested && (explicitCategories !== undefined || scopeRequested),
    countryMenuOpen: !mapRequested && countryMenuVisible,
  })

  const visiblePlaces = useMemo(
    () => placesQuery.data?.pages.flatMap((page) => page.places) ?? [],
    [placesQuery.data],
  )
  const clearedDiscussionKey = useRef<string | null>(null)
  const discussionListSettled = queryReady &&
    placesQuery.isSuccess && !placesQuery.isFetching && !placesQuery.isPlaceholderData
  useEffect(() => {
    if (requestedDiscussionId === null) {
      clearedDiscussionKey.current = null
      return
    }
    if (Platform.OS !== 'web' || !isFocused || !discussionListSettled) return
    if (visiblePlaces.some((place) => readPlaceDiscussionParam(place.id) === requestedDiscussionId)) return

    const key = `${urlParamsKey}:${requestedDiscussionId}`
    if (clearedDiscussionKey.current === key) return
    clearedDiscussionKey.current = key
    replaceWebUrlQuery({ [PLACE_DISCUSSION_PARAM]: null })
    router.setParams({ [PLACE_DISCUSSION_PARAM]: undefined })
  }, [discussionListSettled, isFocused, requestedDiscussionId, router, urlParamsKey, visiblePlaces])
  const totalCount = placesQuery.data?.pages[0]?.count ?? 0
  const trackAction = usePlacesCatalogAnalytics({
    source: params.places_source,
    searchKey: JSON.stringify([normalizedQuery, selectedCategories, selectedCountry, effectiveSort, originCoordinates]),
    hasSearch: Boolean(normalizedQuery),
    // A retained tab can refocus with a new URL before the restoration effect
    // commits its filters. Do not report the previous cached search as this visit.
    openReady: appliedUrlParamsKey === urlParamsKey,
    focused: isFocused,
    ready: queryReady,
    fetching: placesQuery.isFetching,
    placeholder: placesQuery.isPlaceholderData,
    success: placesQuery.isSuccess,
    error: placesQuery.isError,
    count: totalCount,
  })
  const catalogTotal = scope?.count ?? 0
  const categoryFacets = useMemo(() => scope?.categoryFacets ?? [], [scope])
  // Меню стран — до фильтра страны. Подпись выбранной страны остаётся на
  // суженном объёме: единственная фасета там и есть выбранная страна.
  const countryFacets = useMemo(() => countryMenuScope?.countryFacets ?? [], [countryMenuScope])
  const countryMenuTotal = countryMenuScope?.count ?? 0
  const countryMenuCountsReady = countryMenuScope !== undefined
  const displayCategories = scope?.categoryFacets ?? firstPage?.categoryFacets ?? categoryFacets
  const displayCountries = legacyCountryFacets ?? scope?.countryFacets ?? firstPage?.countryFacets ?? []
  const currentCountry = selectedCountry
    ? displayCountries.find((country) =>
        placesCountryValue(country).toLowerCase() === selectedCountry.toLowerCase() || country.name === selectedCountry,
      ) ?? (displayCountries.length === 1 ? displayCountries[0] : undefined)
    : undefined
  const selectedCountryLabel = currentCountry?.name ?? (selectedCountry && formatSelectedCountry(selectedCountry, getFormatLocale(locale)))
  const selectedCountryValue = currentCountry ? placesCountryValue(currentCountry) : selectedCountry
  const selectedCategoryLabelParts = useMemo<{ name: string; qualifier?: string }[]>(() => legacyCategoryResolutionPending ? [] : selectedCategoryValues.flatMap((value) => {
    const label = findPlacesCategory(displayCategories, value)?.name ?? categoryLabelFallbacks?.get(value)
    if (!label) return isPlacesCategoryId(value) ? [] : [{ name: value }]
    return [{ name: label, qualifier: Platform.OS === 'web' ? placesCategorySourceQualifier(locale, value, label) : undefined }]
  }), [categoryLabelFallbacks, displayCategories, legacyCategoryResolutionPending, locale, selectedCategoryValues])
  const selectedCategoryLabels = useMemo(
    () => selectedCategoryLabelParts.map(({ name, qualifier }) => placesCategoryDisplayLabel(name, qualifier)),
    [selectedCategoryLabelParts],
  )
  const collectionCards = useMemo(
    () => interestingCategoryCollections.map((collection) => {
      const count = collectionCounts?.[collection.id]
      return { ...collection, count: count ?? 0, countReady: count !== undefined }
    }),
    [collectionCounts, interestingCategoryCollections],
  )
  const categorySections = useMemo(
    () => getPlacesCategorySections(
      legacyCategoryResolutionPending ? [] : categoryFacets,
      deferredCategoryQuery,
      legacyCategoryResolutionPending ? [] : selectedCategoryValues,
      categoryLabelFallbacks,
      Platform.OS === 'web' ? locale : undefined,
    ),
    [categoryFacets, deferredCategoryQuery, selectedCategoryValues, categoryLabelFallbacks, legacyCategoryResolutionPending, locale],
  )
  const filteredCategoryFacets = useMemo(() => [...categorySections.pinned, ...categorySections.matches], [categorySections])

  const syncCategoryParams = useCallback((categories: string[]) => {
    setExplicitCategories(categories)
    router.setParams(categories.length > 0 ? { category: categories.join(',') } : { category: '' })
  }, [router])
  const handleQueryChange = useCallback((next: string) => {
    requestCatalogScope()
    setQuery(next)
    router.setParams(next ? { q: next } : { q: '' })
  }, [router, requestCatalogScope])

  useEffect(() => {
    const nextCategories = resolvePlacesCategorySelection(params.category)
    setExplicitCategories((current) =>
      current && nextCategories && isSameCategorySet(current, nextCategories) ? current : nextCategories,
    )
    const nextCountry = typeof params.country === 'string' && params.country.trim()
      ? params.country.trim()
      : null
    setSelectedCountry((current) => (current === nextCountry ? current : nextCountry))
    const nextQuery = typeof params.q === 'string' ? params.q : ''
    setQuery((current) => (current === nextQuery ? current : nextQuery))
    const nextSort = parsePlacesCatalogSort(params.sort)
    setSortMode((current) => (current === nextSort ? current : nextSort))
    setAppliedUrlParamsKey(urlParamsKey)
  }, [params.category, params.country, params.q, params.sort, urlParamsKey])

  const canLoadMore = queryReady && !placesQuery.isPlaceholderData && placesQuery.hasNextPage
  const loadMorePlaces = useCallback(() => {
    if (canLoadMore && !placesQuery.isFetching) void placesQuery.fetchNextPage({ cancelRefetch: false })
  }, [canLoadMore, placesQuery])
  // После сбоя дозагрузки страницу повторяет только кнопка в подвале списка:
  // автодогрузка по скроллу сама слала бы тяжёлый запрос на каждое движение.
  const loadMoreFailed = placesQuery.isFetchNextPageError
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!canLoadMore || placesQuery.isFetching || loadMoreFailed) return
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent
    const layoutHeight = Number(layoutMeasurement?.height ?? 0)
    const offsetY = Number(contentOffset?.y ?? 0)
    const contentHeight = Number(contentSize?.height ?? 0)
    if (layoutHeight && contentHeight && contentHeight - (layoutHeight + offsetY) <= LOAD_MORE_SCROLL_THRESHOLD) {
      loadMorePlaces()
    }
  }, [canLoadMore, loadMoreFailed, loadMorePlaces, placesQuery.isFetching])
  const handleToggleCategory = useCallback((category: string) => {
    if (legacyCategoryResolutionPending) return
    const next = selectedCategoryValues.includes(category)
      ? selectedCategoryValues.filter((item) => item !== category)
      : [...selectedCategoryValues, category]
    syncCategoryParams(next)
  }, [legacyCategoryResolutionPending, selectedCategoryValues, syncCategoryParams])
  const handleClearCategories = useCallback(() => {
    syncCategoryParams(allCategories)
  }, [syncCategoryParams])
  const handleExpandSearch = useCallback(() => {
    resetList({ categories: undefined })
    handleClearCategories()
  }, [handleClearCategories, resetList])
  const selectCategoryCollection = useCallback((collection: CategoryCollection) => {
    trackAction('collection')
    syncCategoryParams([...collection.categories])
  }, [syncCategoryParams, trackAction])
  const handleSelectCountry = useCallback((country: string | null) => {
    requestCatalogScope()
    setSelectedCountry(country)
    setCountryMenuVisible(false)
    if (country === null && Platform.OS === 'web' && typeof window !== 'undefined') {
      router.replace(buildPlacesCountryResetHref(window.location.href))
    } else {
      router.setParams({ country: country ?? '' })
    }
  }, [router, requestCatalogScope, setCountryMenuVisible])
  const handleSelectSort = useCallback((next: PlacesCatalogSort) => {
    if (next !== sortMode) {
      resetList({ sort: next, origin: next === 'distance' ? originCoordinates : undefined, q: normalizedQuery || undefined })
      setSortMode(next)
      router.setParams({ sort: toPlacesCatalogSortParam(next) })
    }
    setSortMenuVisible(false)
  }, [normalizedQuery, originCoordinates, resetList, router, sortMode])
  const pendingMapOpen = useRef<AbortController | null>(null)
  useEffect(() => () => pendingMapOpen.current?.abort(), [])
  useEffect(() => {
    if (!isFocused) pendingMapOpen.current?.abort()
  }, [isFocused])
  // `source` — материал, выбранный в карточке (#3705). Без него карта получает
  // основной материал места из ответа каталога.
  const openOnMap = useCallback((place: CatalogPlace, source?: CatalogPlaceMapSource) => {
    if (!hasCatalogPlaceCoordinates(place)) return
    pendingMapOpen.current?.abort()
    const auth = useAuthStore.getState()
    // Counted only when the map really opens: a signed-in click can still end in
    // the unavailable-link toast or be superseded by the next click.
    const navigate = (target: CatalogPlace, publicEligible: boolean) => {
      trackAction('open_map')
      router.push({ pathname: '/map', params: buildPublicCatalogPlaceMapParams(target, source, publicEligible) })
    }
    // Until the session is known, the card keeps its complete (pre-#4119) address:
    // it carries only what this card already shows and needs no verification.
    if (source || !auth.authReady) return navigate(place, false)
    if (!auth.isAuthenticated) return navigate(place, true)
    if (!auth.userId) return
    const expectedId = auth.userId
    const viewer = catalogMarkerViewerKey(auth)
    const controller = new AbortController()
    pendingMapOpen.current = controller
    const canNavigate = () => !controller.signal.aborted && catalogMarkerViewerKey() === viewer
    void Promise.resolve(import('@/api/places'))
      .then(async ({ fetchPublicCatalogMarker, PrivateCatalogMarkerError }) => {
        try {
          const marker = await fetchPublicCatalogMarker(place.id, locale, controller.signal, { expectedId, handOff: viewer })
          if (canNavigate()) navigate(marker, true)
        } catch (error) {
          if (canNavigate() && error instanceof PrivateCatalogMarkerError) navigate(place, false)
          else throw error
        }
      })
      .catch(async () => {
        if (!canNavigate()) return
        const { showToast } = await import('@/utils/toast')
        if (canNavigate()) void showToast({ type: 'error', text1: t('places:catalog.placeLinkUnavailable'), position: 'bottom' })
      })
  }, [locale, router, t, trackAction])
  const openTravel = useCallback((url: string) => {
    if (!url) return
    const internalRoute = normalizeRelatedTravelRoute(url)
    if (internalRoute) {
      trackAction('open_travel')
      router.push(internalRoute as Href)
    } else {
      void openExternalUrlInNewTab(url, { allowRelative: true, baseUrl: getSiteBaseUrl() })
        .then((opened) => { if (opened) trackAction('open_travel') })
    }
  }, [router, trackAction])

  const hasActiveFilters = selectedCategories.length > 0 || Boolean(selectedCountry) || Boolean(normalizedQuery)
  const resetAll = useCallback(() => {
    setQuery('')
    setCategoryQuery('')
    setExplicitCategories(allCategories)
    setSelectedCountry(null)
    setCountryMenuVisibleState(false)
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      router.replace(buildPlacesCountryResetHref(window.location.href, true))
    } else {
      router.setParams({ q: '', category: '', country: '' })
    }
  }, [router])
  // Загруженный список остаётся на экране и при сбое фонового обновления или
  // дозагрузки: блок ошибки заменяет его, только когда показать нечего.
  // Restoration can leave a committed URL's query pending/idle before fetching
  // starts. It has no result yet: keep the grid instead of flashing empty (#3387).
  const isInitialLoading = !urlParamsApplied || placesQuery.isPending || (!queryReady && !placesQuery.data)
  const isResultsRefreshing = !isInitialLoading && (!queryReady || placesQuery.isPlaceholderData || placesQuery.isRefetching)
  const hasResultCount = placesQuery.data !== undefined && !isInitialLoading && !isResultsRefreshing
  const resultsStatus: 'loading' | 'error' | 'empty' | 'list' =
    isInitialLoading || (visiblePlaces.length === 0 && isResultsRefreshing)
    ? 'loading'
    : visiblePlaces.length > 0
      ? 'list'
      : placesQuery.isError
        ? 'error'
        : 'empty'

  const viewParams = Platform.OS === 'web' && categoryNavigationSettled &&
    (mapRequested || (placesQuery.isSuccess && !placesQuery.isFetching && !placesQuery.isPlaceholderData && visiblePlaces.length > 0))
    ? placesCatalogViewParams(appliedQuery, selectedCountry, mapRequested ? resolvePlacesCategorySelection(params.category) ?? [] : selectedCategories, effectiveSort)
    : null
  const mapView = urlParamsApplied && mapRequested
  const spatialFilters = useMemo(() => queryReady && categoryNavigationSettled && isFocused && mapView && !invalidMap
    ? { q: appliedQuery, country: selectedCountry, categories: resolvePlacesCategorySelection(params.category) ?? [] } : null,
    [queryReady,categoryNavigationSettled,isFocused,mapView,invalidMap,appliedQuery,selectedCountry,params.category])
  const viewHref: Href | null = viewParams && !invalidMap
    ? {
        pathname: '/places',
        params: { ...viewParams, ...(effectiveSort === 'distance' ? originReport?.urlParams : null), ...(mapView ? {} : { view: 'map' }) },
      }
    : null

  return {
    mapView,
    spatialFilters, spatialLocale: locale,
    invalidMap,
    viewHref,
    requestedDiscussionId,
    activeCategoryTitle: getActiveCategoryTitle(selectedCategoryValues, selectedCategoryLabels),
    appliedQuery,
    catalogTotal,
    countryMenuCountsReady,
    countryMenuStatus,
    countryMenuTotal,
    categoryQuery,
    categoryScopeStatus,
    collectionCards,
    countryFacets,
    countryMenuVisible,
    deferredCategoryQuery,
    filteredCategoryFacets,
    categorySections,
    categoryNavigationSettled,
    categoryLocale: locale,
    filtersOpen,
    firstScreenCount: (isWide ? 3 : isCompact ? 1 : 2) * 2,
    handleClearCategories,
    handleExpandSearch,
    handleQueryChange,
    handleScroll,
    handleSelectCountry,
    handleSelectSort,
    handleToggleCategory,
    handleTopBarLayout,
    hasActiveFilters,
    hasCategorySearch: deferredCategoryQuery.trim().length > 0,
    hasMorePlaces: canLoadMore,
    isInitialLoading,
    urlParamsApplied,
    isResultsRefreshing,
    hasResultCount,
    isScopeLoading,
    scopeStatus,
    retryCategoryScope,
    retryCountryMenu,
    retryScope,
    requestCatalogScope,
    loadErrorDescription: getCatalogLoadErrorDescription(placesQuery.error),
    loadMoreFailed,
    loadMorePlaces,
    openOnMap,
    openTravel,
    placesQuery,
    query,
    resetAll,
    resultsStatus,
    selectCategoryCollection,
    selectedCategories,
    selectedCategoryLabels,
    selectedCategoryLabelParts,
    selectedCategoryValues,
    selectedCountry: selectedCountryValue,
    selectedCountryLabel,
    setCategoryQuery,
    setCountryMenuVisible,
    setFiltersOpen,
    setSortMenuVisible,
    showCollections,
    hasExplicitCategories: explicitCategories !== undefined,
    showCategoryScope: explicitCategories !== undefined || Boolean(normalizedQuery),
    sortMenuVisible,
    sortMode,
    effectiveSort,
    departureOrigin,
    originPickerRequested: sortMode === 'distance' && !waitingForLinkedOrigin && !departureOrigin,
    originSync,
    showLoadedCounts: scope !== undefined,
    topBarHeight,
    totalCount,
    visiblePlaces,
  }
}
