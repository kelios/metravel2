import { isPhoneLayout } from '@/utils/phoneLayout'
import { normalizeCatalogRadius, normalizeCatalogRadiusCity } from '@/utils/catalogCityRadius'
import { normalizeVerifiedTrackSelection } from '@/utils/catalogVerifiedTrack'
import { normalizeDurationRange } from '@/utils/catalogDurationRange'
import { normalizeContentLocaleSelection } from '@/utils/contentLocaleSelection'
import { Platform } from 'react-native'
import { CATALOG_FILTER_PANEL } from '@/components/layout/catalogFilterPanelGeometry'
import { getCatalogViewportGeometry } from '@/components/listTravel/travelCatalogGeometry'
import type { ViewStyle } from 'react-native'
import { getModernFiltersActiveCount } from './filters/filterSelectionDefaults'
import { BREAKPOINTS } from './utils/listTravelConstants'
import type { FilterState } from './utils/listTravelTypes'
import { isQuickFilterDuration } from './utils/quickFilters'
import { normalizeCatalogYear } from './utils/catalogYear'
import { normalizeCatalogSortValue } from './utils/catalogSort'

export function buildCardsGridDynamicStyle(cardsGridStyle: ViewStyle, gapSize: number): ViewStyle[] {
  const styleArray: ViewStyle[] = [cardsGridStyle]

  if (Platform.OS === 'web') {
    styleArray.push({
      gap: gapSize,
      rowGap: gapSize,
      columnGap: gapSize,
    })
  } else {
    styleArray.push({
      marginHorizontal: -(gapSize / 2),
    })
  }

  return styleArray
}

export function getSearchCardImageHeight(effectiveWidth: number): number {
  if (effectiveWidth < BREAKPOINTS.MOBILE) return 220
  if (effectiveWidth < BREAKPOINTS.TABLET) return 240
  if (effectiveWidth < BREAKPOINTS.DESKTOP) return 270
  return 300
}

export type ListDensityMode = 'comfortable' | 'compact'

/**
 * Compact density packs more cards per viewport: single-column mobile layouts
 * switch to a 2-up grid and multi-column layouts gain one extra column. Image
 * height is reduced so each card takes less vertical room.
 */
export function applyListDensity(
  base: {
    gridColumns: number
    isCardsSingleColumn: boolean
    imageHeight: number
  },
  density: ListDensityMode,
): { gridColumns: number; isCardsSingleColumn: boolean; imageHeight: number } {
  if (density !== 'compact') return base

  if (base.isCardsSingleColumn) {
    return {
      gridColumns: 2,
      isCardsSingleColumn: false,
      imageHeight: Math.max(140, Math.round(base.imageHeight * 0.62)),
    }
  }

  return {
    gridColumns: Math.min(base.gridColumns + 1, 4),
    isCardsSingleColumn: false,
    imageHeight: Math.max(150, Math.round(base.imageHeight * 0.78)),
  }
}

/**
 * #1400: web-политика загрузки обложек виртуализированной ленты каталога.
 *
 * `eager` (вместе с `fetchPriority=high` через `isFirst`) остаётся только у
 * реально видимого НАЧАЛЬНОГО ряда — он же LCP-кандидат. Остальные карточки
 * отдаются нативному `loading="lazy"`: FlashList по-прежнему монтирует ряды на
 * drawDistance вперёд, но старт запроса решает браузер по близости к вьюпорту.
 * При быстрой прокрутке это убирает серии canceled-запросов: eager стартовал
 * загрузку синхронно на каждой подмене `src` рециклируемого узла, и следующая
 * подмена её отменяла.
 *
 * После первого скролла (`hasUserScrolled`) eager теряет и первый ряд: его
 * ремоунт на развороте быстрой прокрутки иначе заново стартует обложки, и
 * обратный разворот их отменяет — замер 2026-08-11 давал по одному canceled на
 * каждый проход вниз-вверх только из-за этого. LCP к этому моменту уже
 * зафиксирован начальным показом.
 */
export function getCatalogCardMediaLoading(
  index: number,
  gridColumns: number,
  hasUserScrolled = false,
): 'eager' | 'lazy' {
  if (hasUserScrolled) return 'lazy'
  return index < gridColumns ? 'eager' : 'lazy'
}

export function getSearchCardWidth({
  effectiveWidth,
  gapSize,
  gridColumns,
  contentPadding,
}: {
  effectiveWidth: number
  gapSize: number
  gridColumns: number
  contentPadding: number
}): number | undefined {
  if (Platform.OS !== 'web') return undefined

  const columns = Math.max(gridColumns, 1)
  const totalGap = gapSize * Math.max(columns - 1, 0)
  const paddedWidth = effectiveWidth - contentPadding * 2
  const resolvedWidth = (paddedWidth - totalGap) / columns

  return Number.isFinite(resolvedWidth) && resolvedWidth > 0 ? Math.round(resolvedWidth) : undefined
}

type ResponsiveParams = {
  isDesktopSize: boolean
  isLargePhone: boolean
  isPhone: boolean
  isPortrait: boolean
  isTabletSize: boolean
  rawWidth: number
  useSharedWebFilters?: boolean
}

type ViewportState = {
  contentPadding: number
  effectiveWidth: number
  gapSize: number
  gridColumns: number
  isCardsSingleColumn: boolean
  isDesktop: boolean
  isMobileDevice: boolean
  isTablet: boolean
  resolvedIsPortrait: boolean
  sidebarWidth: number
  sidebarGap: number
  usesOverlaySidebar: boolean
  width: number
}

type SearchParams = {
  max_distance_km?: string | string[]
  from?: string | string[]
  from_lat?: string | string[]
  from_lng?: string | string[]
  categories?: string | string[]
  category__travel__address?: string | string[]
  category_travel_address?: string | string[]
  categoryTravelAddress?: string | string[]
  companions?: string | string[]
  complexity?: string | string[]
  countries?: string | string[]
  duration?: string | string[]
  duration_range?: string | string[]
  has_verified_track?: string | string[]
  content_locale?: string | string[]
  content__locale?: string | string[]
  month?: string | string[]
  over__nights__stay?: string | string[]
  over_nights_stay?: string | string[]
  search?: string | string[]
  sort?: string | string[]
  transports?: string | string[]
  without_car?: string | string[]
  year?: string | string[]
}

export function normalizeListTravelParam(value?: string | string[]) {
  if (Array.isArray(value)) return value.filter(Boolean).join(',')
  return value
}

const parseIdOrNameList = (raw: string): Array<number | string> =>
  raw
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean)
    .map((token) => (/^\d+$/.test(token) ? Number(token) : token))

export function buildListTravelInitialFilter(params: SearchParams) {
  const filter: Record<string, any> = {}
  const categories = normalizeListTravelParam(params.categories)
  const companions = normalizeListTravelParam(params.companions)
  const complexity = normalizeListTravelParam(params.complexity)
  const month = normalizeListTravelParam(params.month)
  const countries = normalizeListTravelParam(params.countries)
  const transports = normalizeListTravelParam(params.transports)
  const year = normalizeListTravelParam(params.year)?.trim()
  const sort = normalizeListTravelParam(params.sort)
  const overNightsStay = normalizeListTravelParam(params.over_nights_stay ?? params.over__nights__stay)
  const categoryTravelAddress = normalizeListTravelParam(
    params.categoryTravelAddress ?? params.category_travel_address ?? params.category__travel__address,
  )

  // Категории в deep-link могут прийти как числовые id (?categories=1,5) или как имя
  // (?categoryTravelAddress=Озеро) — тап по чипу категории на странице путешествия ведёт
  // сюда по имени. Числовые токены оставляем числами, нечисловые — как имя-строку;
  // useListTravelFilters домапит имя→id, когда загрузятся опции фильтров.
  if (categories) filter.categories = parseIdOrNameList(categories)
  if (overNightsStay) filter.over_nights_stay = overNightsStay.split(',').map(Number).filter(Boolean)
  if (categoryTravelAddress) filter.categoryTravelAddress = parseIdOrNameList(categoryTravelAddress)
  // Explicit invalid/relevance links reset an existing sort without adding an active condition.
  if (params.sort !== undefined) filter.sort = normalizeCatalogSortValue(sort)
  if (companions) filter.companions = companions.split(',').map(Number).filter(Boolean)
  if (complexity) filter.complexity = complexity.split(',').map(Number).filter(Boolean)
  if (month) filter.month = month.split(',').map(Number).filter(Boolean)
  // #3567: страна, транспорт и год тоже живут в адресе («Польша + Собака» по ссылке).
  if (countries) filter.countries = countries.split(',').map(Number).filter(Boolean)
  if (transports) filter.transports = transports.split(',').map(Number).filter(Boolean)
  const validYear = normalizeCatalogYear(year)
  if (validYear) filter.year = validYear
  // #3576: быстрые чипы «На полдня / На день» и «Без машины» (#3571).
  const duration = (normalizeListTravelParam(params.duration) ?? '')
    .split(',')
    .map((token) => token.trim())
    .filter(isQuickFilterDuration)
  if (duration.length) filter.duration = Array.from(new Set(duration))
  const verified = normalizeVerifiedTrackSelection(normalizeListTravelParam(params.has_verified_track))
  if (verified !== undefined) filter.has_verified_track = verified
  const ranges = normalizeDurationRange(normalizeListTravelParam(params.duration_range))
  if (ranges.length) filter.duration_range = ranges
  const contentLocales = normalizeContentLocaleSelection(normalizeListTravelParam(params.content_locale ?? params.content__locale))
  if (contentLocales.length) filter.content_locale = contentLocales
  const radius = normalizeCatalogRadius(params.max_distance_km)
  const radiusCity = normalizeCatalogRadiusCity({ name: params.from, lat: params.from_lat, lng: params.from_lng })
  if (radius && radiusCity) { filter.max_distance_km = radius; filter.radius_origin = radiusCity }
  const withoutCar = normalizeListTravelParam(params.without_car)?.trim()
  if (withoutCar === '1' || withoutCar === 'true') filter.without_car = true

  return Object.keys(filter).length > 0 ? filter : undefined
}

/**
 * Lazy web catalog boundaries (the list and its Suspense skeleton) mount after the parent route
 * has hydrated, yet their own hydration-safe responsive hook reports width=0 until they commit.
 * Reusing the parent's live width for that render keeps the first frame in its final geometry
 * instead of a mobile layout that jumps to desktop (#1298, #2759).
 */
export function resolveListTravelRawWidth(responsiveWidth: number, initialViewportWidth?: number) {
  return Platform.OS === 'web' && responsiveWidth <= 0 && (initialViewportWidth ?? 0) > 0
    ? initialViewportWidth!
    : responsiveWidth
}

export function getListTravelViewportState(params: ResponsiveParams): ViewportState {
  // rawWidth уже из useResponsive (hydration-safe): SSR и первый клиентский рендер дают 0,
  // после гидрации — реальную ширину. Прямое чтение window.innerWidth здесь давало
  // расхождение SSR→клиент и React error #418.
  const effectiveResponsiveWidth = params.rawWidth
  const resolvedIsPortrait = params.isPortrait
  const isMobileDevice =
    Platform.OS === 'web'
      ? effectiveResponsiveWidth < BREAKPOINTS.TABLET
      : isPhoneLayout({ ...params, width: effectiveResponsiveWidth }) || (params.isTabletSize && resolvedIsPortrait)
  const useSharedWebFilters = Platform.OS === 'web' && (params.useSharedWebFilters ?? true)
  const filterBreakpoint = useSharedWebFilters ? CATALOG_FILTER_PANEL.embeddedMinWidth : BREAKPOINTS.DESKTOP
  const usesOverlaySidebar =
    Platform.OS === 'web'
      ? effectiveResponsiveWidth < filterBreakpoint
      : isMobileDevice
  const isTablet =
    Platform.OS === 'web'
      ? effectiveResponsiveWidth >= BREAKPOINTS.TABLET && effectiveResponsiveWidth < BREAKPOINTS.DESKTOP
      : params.isTabletSize
  const isDesktop =
    Platform.OS === 'web'
      ? effectiveResponsiveWidth >= BREAKPOINTS.DESKTOP
      : params.isDesktopSize

  const { width, isCardsSingleColumn, sidebarWidth, sidebarGap, effectiveWidth, gapSize, contentPadding, gridColumns } = getCatalogViewportGeometry({
    width: effectiveResponsiveWidth, useSharedWebFilters, usesOverlaySidebar, isTablet, isPortrait: resolvedIsPortrait,
  })

  return {
    contentPadding,
    effectiveWidth,
    gapSize,
    gridColumns,
    isCardsSingleColumn,
    isDesktop,
    isMobileDevice,
    isTablet,
    resolvedIsPortrait,
    sidebarWidth,
    sidebarGap,
    usesOverlaySidebar,
    width,
  }
}

/**
 * The sidebar keeps the sort group only where the catalog toolbar does not sort (#2755):
 * desktop web sorts from the search row, while native never renders the toolbar sort, so a
 * docked native sidebar (tablet / landscape) must keep it, as do the overlay sheet and export.
 */
export function shouldSidebarIncludeSort(params: { usesOverlaySidebar: boolean; isExport: boolean }) {
  return Platform.OS !== 'web' || params.usesOverlaySidebar || params.isExport
}

export function buildListTravelSearchPendingState({
  isInitialLoading,
  isUserIdLoading,
  isNextPageLoading,
  search,
  debSearch,
  isFetching,
  isEmpty,
}: {
  isInitialLoading: boolean
  isUserIdLoading: boolean
  isNextPageLoading: boolean
  search: string
  debSearch: string
  isFetching: boolean
  isEmpty: boolean
}) {
  const showInitialLoading = isInitialLoading || isUserIdLoading
  const showNextPageLoading = isNextPageLoading
  const normalizedSearchValue = search.trim()
  const normalizedDebouncedSearchValue = debSearch.trim()
  const isSearchInputPending = normalizedSearchValue !== normalizedDebouncedSearchValue
  const isSearchFetchPending =
    !showInitialLoading &&
    !showNextPageLoading &&
    normalizedSearchValue.length > 0 &&
    normalizedSearchValue === normalizedDebouncedSearchValue &&
    isFetching
  const isSearchPending = !isUserIdLoading && (isSearchInputPending || isSearchFetchPending)
  const showEmptyState = !isUserIdLoading && !isSearchPending && isEmpty

  return { showInitialLoading, showNextPageLoading, isSearchPending, showEmptyState }
}

export function hasListTravelLeftCleanCatalog(filter: FilterState, search: string): boolean {
  return search.trim().length > 0 || getModernFiltersActiveCount(filter) > 0
}
