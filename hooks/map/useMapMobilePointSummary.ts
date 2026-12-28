import { useCallback, useMemo } from 'react'
import { normalizeRouteCorridorMeters } from '@/constants/mapDefaults'
import { useRouteStore } from '@/stores/routeStore'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { formatDistanceMeters } from '@/utils/distanceCalculator'
import { DEFAULT_RADIUS_KM, formatRadiusLabel, formatRadiusValue } from '@/constants/mapConfig'
import { translate as i18nT } from '@/i18n'
import { formatPlaceCountBadge, getPlacesLabel } from '@/components/MapPage/TravelListPanel/helpers'
import { getNextRadiusOption, shouldShowMapEmptyState } from '@/components/MapPage/mapEmptyState'
import { isMapFilterChipsRowVisible } from '@/components/MapPage/mapFilterChips'
import { qualifyMapPointCount, type MapPointCountScope } from '@/utils/mapPointCount'

interface PointSummaryParams {
  activeRadius: string
  radiusSummary?: string
  totalCount?: number
  loadedCount: number
  filtersContextProps?: {
    filterValue?: { radius?: string }
    filters?: { radius?: { id: string; name: string }[]; retryCategoryDictionary?: () => void }
    resultsTotalScope?: MapPointCountScope
    isBusy?: boolean
    onFilterChange?: (field: string, value: unknown) => void
    /** Есть только при сбое поиска мест вдоль маршрута. */
    routeSearch?: { retry: () => void }
  } | null
  routeMode: 'radius' | 'route'
  hasRouteCorridor?: boolean
  sheetState: string
  hasSelectedPlace: boolean
  activePopover: string | null
  activeFilterItems?: ReadonlyArray<{ key: string; label: string }>
  onRemoveActiveFilter?: (key: string) => void
  onShowAllPlaces?: () => void
  /** Категории или текстовый поиск (MapScreen `hasActiveMapFilters`). */
  hasActiveFilters?: boolean
}

/** Existing mobile summary/chip model, shared by every map engine. */
export function useMapMobilePointSummary({
  activeRadius, radiusSummary, totalCount, loadedCount, filtersContextProps,
  routeMode, hasRouteCorridor = false, sheetState, hasSelectedPlace, activePopover,
  activeFilterItems, onRemoveActiveFilter, onShowAllPlaces, hasActiveFilters,
}: PointSummaryParams) {
  const corridorMeters = useRouteStore(state => normalizeRouteCorridorMeters(state.routeCorridorMeters))
  const { isConnected } = useNetworkStatus()
  const radiusKm = Number(activeRadius)
  const radiusBadge = Number.isFinite(radiusKm) && radiusKm > 0 ? formatRadiusLabel(radiusKm) : ''
  const displayCount = totalCount ?? loadedCount
  const listBadge = useMemo(() => {
    if (!displayCount) return ''
    return formatPlaceCountBadge(displayCount)
  }, [displayCount])
  const currentRadiusKm = filtersContextProps?.filterValue?.radius ?? null
  const totalScope = filtersContextProps?.resultsTotalScope ?? (totalCount == null ? 'loaded' : 'radius')
  const listHeaderSummaryText = useMemo(() => {
    const countLabel = formatPlaceCountBadge(displayCount)
    const hasRadiusContext = currentRadiusKm != null && String(currentRadiusKm).trim() !== ''
    const summary = hasRouteCorridor
      ? isConnected ? i18nT('map:routeList.corridorSummary', { countLabel, placesWord: getPlacesLabel(displayCount), corridor: formatDistanceMeters(corridorMeters, { integerFromKm: 1 }) }) : `${countLabel} ${getPlacesLabel(displayCount)}`
      : radiusSummary && hasRadiusContext
      ? `${countLabel} ${getPlacesLabel(displayCount)} · ${radiusSummary}`
      : hasRadiusContext
      ? i18nT('map:components.MapPage.MapMobileLayout.value1_km_9e970651', {
          value1: countLabel, value2: getPlacesLabel(displayCount), value3: formatRadiusValue(currentRadiusKm),
        })
      : `${countLabel} ${getPlacesLabel(displayCount)}`
    return qualifyMapPointCount(summary, totalScope)
  }, [currentRadiusKm, displayCount, radiusSummary, totalScope, hasRouteCorridor, corridorMeters, isConnected])

  const onFilterChange = filtersContextProps?.onFilterChange
  const handleRadiusSelect = useCallback(
    (id: string) => { onFilterChange?.('radius', id) }, [onFilterChange],
  )
  const radiusOptions = filtersContextProps?.filters?.radius
  const nextRadiusOption = useMemo(
    () => getNextRadiusOption(radiusOptions, currentRadiusKm), [radiusOptions, currentRadiusKm],
  )
  // Плашка поверх карты — только при свёрнутой шторке без карточки места и поповера:
  // открытая шторка сама показывает и пустую выдачу, и сбой маршрута с «Повторить».
  const mapToastAllowed = sheetState === 'collapsed' && !hasSelectedPlace && !activePopover
  const showEmptyStateToast = shouldShowMapEmptyState({
    mode: routeMode === 'route' ? 'route' : 'radius',
    totalPoints: displayCount,
    isBusy: Boolean(filtersContextProps?.isBusy),
  }) && mapToastAllowed
  // Сбой `travels/near-route` иначе выглядел бы пустой картой, как «по пути ничего нет».
  const routeSearchRetry = mapToastAllowed ? filtersContextProps?.routeSearch?.retry : undefined
  const dictionaryRetry = routeMode === 'radius' && mapToastAllowed
    ? filtersContextProps?.filters?.retryCategoryDictionary
    : undefined
  const handleExpandRadiusFromToast = useCallback(
    (radiusId: string) => { onFilterChange?.('radius', radiusId) }, [onFilterChange],
  )
  const activeFiltersRowVisible = isMapFilterChipsRowVisible({
    mode: routeMode, items: activeFilterItems, canRemove: !!onRemoveActiveFilter,
  })
  // #2777: сброс виден, только когда сбрасывать есть что — фильтр или радиус не
  // по умолчанию («Карта до 60 км» с главной). При видимых чипах сброс несёт их
  // «Сбросить всё», вторая кнопка того же действия не нужна.
  const hasResettableState =
    Boolean(hasActiveFilters) || String(activeRadius) !== String(DEFAULT_RADIUS_KM)
  const showAllPlacesButton =
    activeFiltersRowVisible || !hasResettableState ? undefined : onShowAllPlaces
  return {
    radiusBadge, listBadge, listHeaderSummaryText, handleRadiusSelect,
    nextRadiusOption, showEmptyStateToast, handleExpandRadiusFromToast, showAllPlacesButton,
    routeSearchRetry, dictionaryRetry,
  }
}
