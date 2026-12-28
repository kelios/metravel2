/**
 * MapMobileSheetBody - renders list vs filters provider branch for the mobile bottom sheet.
 * Extracted from MapMobileLayout (no behavior change).
 */
import React, { Suspense } from 'react'

import TravelListPanel from '@/components/MapPage/TravelListPanel'
import { renderMobileFiltersPanel } from './nativeFiltersPanelAdapter'

type UiTab = 'search' | 'route' | 'list'
type SheetState = 'collapsed' | 'quarter' | 'half' | 'seventy' | 'full'

export interface MapMobileSheetBodyProps {
  uiTab: UiTab
  sheetState: SheetState
  travelsData: any[]
  buildRouteTo: (item: any) => void
  onSelectPlace?: (item: any) => void
  totalCount?: number
  hasMore?: boolean
  onLoadMore?: () => void
  onRefresh?: () => void
  isLoading?: boolean
  isRefreshing?: boolean
  /** Центр радиус-запроса — точка отсчёта расстояний списка без GPS (#2776). */
  coordinates: { latitude: number; longitude: number } | null
  routeStart?: { latitude: number; longitude: number } | null
  userLocation?: { latitude: number; longitude: number } | null
  transportMode: 'car' | 'bike' | 'foot'
  onToggleFavorite?: (id: string | number) => void
  favorites?: Set<string | number>
  onResetFilters?: () => void
  onExpandRadius?: () => void
  onOpenList: () => void
  onBackToMap: () => void
  onOpenSearch: () => void
  filtersPanelProps: any
  filtersContextProps: any
  filtersLoadingFallback: React.ReactNode
  onProviderOpenList: () => void
  onRouteAddressDraftChange?: (active: boolean) => void
}

const MapMobileSheetBodyInner: React.FC<MapMobileSheetBodyProps> = ({
  uiTab,
  sheetState,
  travelsData,
  buildRouteTo,
  onSelectPlace,
  totalCount,
  hasMore,
  onLoadMore,
  onRefresh,
  isLoading,
  isRefreshing,
  coordinates,
  routeStart,
  userLocation,
  transportMode,
  onToggleFavorite,
  favorites,
  onResetFilters,
  onExpandRadius,
  onOpenList,
  onBackToMap,
  onOpenSearch,
  filtersPanelProps,
  filtersContextProps,
  filtersLoadingFallback,
  onProviderOpenList,
  onRouteAddressDraftChange,
}) => {
  if (uiTab === 'list') {
    return (
      <TravelListPanel
        categoryOptions={filtersContextProps?.filters?.categoryTravelAddress}
        travelsData={travelsData}
        buildRouteTo={buildRouteTo}
        onSelectPlace={onSelectPlace}
        totalCount={totalCount}
        isMobile={true}
        hasMore={hasMore}
        onLoadMore={onLoadMore}
        onRefresh={onRefresh}
        isLoading={isLoading}
        isRefreshing={isRefreshing}
        currentRadiusKm={filtersContextProps?.filterValue?.radius ?? null}
        userLocation={userLocation ?? null}
        searchCenter={coordinates}
        routeStart={routeStart}
                    routeSearchRetry={filtersContextProps?.routeSearch?.retry}
                    categoryDictionaryRetry={filtersContextProps?.filters?.retryCategoryDictionary}
        transportMode={transportMode}
        onToggleFavorite={onToggleFavorite}
        favorites={favorites}
        useBottomSheetScrollable
        showMobileSummary={false}
        compactPreview={sheetState === 'quarter'}
        onExpandList={onOpenList}
        onClosePanel={onBackToMap}
        onOpenFilters={onOpenSearch}
        onResetFilters={onResetFilters}
        onExpandRadius={onExpandRadius}
      />
    )
  }

  const ProviderComponent = filtersPanelProps?.Component
  const PanelComponent = filtersPanelProps?.Panel
  const providerProps = filtersContextProps

  if (!ProviderComponent || !PanelComponent || !providerProps) {
    return <>{filtersLoadingFallback}</>
  }

  const mergedProviderProps = {
    ...providerProps,
    onOpenList: onProviderOpenList,
    onRouteAddressDraftChange,
  }

  return (
    <Suspense fallback={filtersLoadingFallback}>
      <ProviderComponent {...mergedProviderProps}>
        {renderMobileFiltersPanel(PanelComponent)}
      </ProviderComponent>
    </Suspense>
  )
}

export const MapMobileSheetBody = React.memo(MapMobileSheetBodyInner)
