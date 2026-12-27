import type { MapOnboardingTargetRegistry } from '@/components/MapPage/MapOnboarding';
import { Suspense, useEffect, useState } from 'react';

import { MapOfflineIndicator } from '@/components/MapPage/MapOfflineIndicator'
import { MapMobileLayout, MapOnboarding } from '@/screens/tabs/mapDeferred'

import { MAP_PANEL_PLACEHOLDER } from './shared'

type MapScreenMobileProps = {
  targetRegistry?: MapOnboardingTargetRegistry
  travelsData: any[]
  hasMore: boolean
  onLoadMore?: () => void
  refetchMapData: () => void
  loading: boolean
  isFetching: boolean
  isPlaceholderData: boolean
  coordinates: any
  routeStart?: { latitude: number; longitude: number } | null
  radiusSummary?: string
  transportMode: any
  buildRouteTo: (item: any) => void
  focusPlace?: (item: any) => void
  travelsCount: number
  centerOnUser: () => void
  onShowAllPlaces?: () => void
  canSearchThisArea?: boolean
  onSearchThisArea?: () => void
  handleSelectSearchTab: () => void
  requestOpenBottomSheet: (tab: any) => void
  filtersPanelProps: any
  handleClearAllFilters: () => void
  hasActiveFilters?: boolean
  activeFilterItems?: ReadonlyArray<{ key: string; label: string }>
  handleRemoveActiveFilter?: (key: string) => void
  handleExpandRadius: () => void
  isConnected: boolean
  /** Позиция плашки «нет сети» под верхним рядом кнопок — см. getMapTopStackOffsets. */
  offlineIndicatorTop: number
  shouldLoadOnboarding: boolean
  skipAutomaticTour?: boolean
  isWeb: boolean
  isMobile: boolean
  selectedPlace?: any | null
  clearSelectedPlace?: () => void
  selectedPlaceUserLocation?: { latitude: number; longitude: number } | null
}

/**
 * Mobile chrome: the maps.me-style top overlay + bottom sheet + FABs, rendered
 * as an absolute overlay ON TOP of the stable map host (see MapScreenShell). The
 * map node is never rendered here, so a breakpoint flip cannot remount it. #217.
 */
export function MapScreenMobile({
  targetRegistry,
  travelsData,
  hasMore,
  onLoadMore,
  refetchMapData,
  loading,
  isFetching,
  isPlaceholderData,
  coordinates,
  routeStart,
  radiusSummary,
  transportMode,
  buildRouteTo,
  focusPlace,
  travelsCount,
  centerOnUser,
  onShowAllPlaces,
  canSearchThisArea,
  onSearchThisArea,
  handleSelectSearchTab,
  requestOpenBottomSheet,
  filtersPanelProps,
  handleClearAllFilters,
  hasActiveFilters,
  activeFilterItems,
  handleRemoveActiveFilter,
  handleExpandRadius,
  isConnected,
  offlineIndicatorTop,
  shouldLoadOnboarding,
  skipAutomaticTour,
  isWeb,
  isMobile,
  selectedPlace,
  clearSelectedPlace,
  selectedPlaceUserLocation,
}: MapScreenMobileProps) {
  const [consentBannerVisible, setConsentBannerVisible] = useState(false)

  useEffect(() => {
    if (!isWeb || typeof document === 'undefined') return
    const body = document.body
    if (!body) return
    const update = () => {
      setConsentBannerVisible(
        body.getAttribute('data-consent-banner-open') === 'true',
      )
    }
    update()
    const observer = new MutationObserver(update)
    observer.observe(body, {
      attributes: true,
      attributeFilter: ['data-consent-banner-open'],
    })
    return () => observer.disconnect()
  }, [isWeb])

  return (
    <>
      <Suspense fallback={MAP_PANEL_PLACEHOLDER}>
        <MapMobileLayout
          targetRegistry={targetRegistry}
          travelsData={travelsData}
          hasMore={hasMore}
          onLoadMore={onLoadMore}
          onRefresh={refetchMapData}
          isLoading={loading || isFetching}
          isRefreshing={isFetching && isPlaceholderData}
          coordinates={coordinates}
          routeStart={routeStart}
          radiusSummary={radiusSummary}
          transportMode={transportMode}
          buildRouteTo={buildRouteTo}
          focusPlace={focusPlace}
          totalCount={travelsCount}
          onCenterOnUser={centerOnUser}
          onShowAllPlaces={onShowAllPlaces}
          canSearchThisArea={canSearchThisArea}
          onSearchThisArea={onSearchThisArea}
          onOpenFilters={() => {
            handleSelectSearchTab()
            requestOpenBottomSheet('filters')
          }}
          filtersPanelProps={filtersPanelProps}
          onResetFilters={handleClearAllFilters}
          hasActiveFilters={hasActiveFilters}
          activeFilterItems={activeFilterItems}
          onRemoveActiveFilter={handleRemoveActiveFilter}
          onExpandRadius={handleExpandRadius}
          selectedPlace={selectedPlace}
          clearSelectedPlace={clearSelectedPlace}
          selectedPlaceUserLocation={selectedPlaceUserLocation}
          userLocation={selectedPlaceUserLocation}
        />
      </Suspense>

      {/* #1812 — позиция приходит из общего стека под тулбаром: прежний хардкод
          56 не знал про safe-area и на устройствах с вырезом клал плашку прямо
          на ряд кнопок. */}
      <MapOfflineIndicator visible={!isConnected} top={offlineIndicatorTop} />

      {/* Онбординг монтируется и на мобильном: вход в тур — строка «Показать
          подсказки по карте» (`map-mobile-help-button`) в карточке «Слои и
          настройки карты» (#2251); без смонтированного тура нажатие ждёт его. */}
      {/* Unmount the delayed tour and its full-screen hit target while a place owns focus. */}
      {shouldLoadOnboarding && !selectedPlace && (
        <Suspense fallback={null}>
          <MapOnboarding
            targetRegistry={targetRegistry}
            layout="phone"
            mobileWebCoachmark={isWeb && isMobile}
            skipAutomaticTour={skipAutomaticTour}
            suspendAutoOpen={isWeb && isMobile && consentBannerVisible}
          />
        </Suspense>
      )}
    </>
  )
}
