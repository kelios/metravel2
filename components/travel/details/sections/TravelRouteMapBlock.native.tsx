import React from 'react'
import { Platform, Text, View } from 'react-native'
import Feather from '@expo/vector-icons/Feather'

import { useThemedColors } from '@/hooks/useTheme'
import { MapSkeleton } from '@/components/travel/TravelDetailSkeletons'
import ToggleableMap from '@/components/travel/ToggleableMapSection'
import { TravelMap } from '@/components/MapPage/TravelMap'
import RouteElevationProfile from '@/components/travel/details/sections/RouteElevationProfile'
import type { RouteFilePointItem } from '@/hooks/useRouteFilePreviews'
import type { Travel } from '@/types/types'
import type { TravelMapPointSelectionProps } from '@/components/MapPage/Map/travelMapSelection'

import { useTravelDetailsStyles } from '../TravelDetailsStyles'
import { useTravelRouteMapBlockModel } from '../hooks/useTravelRouteMapBlockModel'
import { translate as i18nT } from '@/i18n'


const SECTION_CONTENT_MARGIN_STYLE = { marginTop: 12 } as const

const MapFallback = () => {
  const styles = useTravelDetailsStyles()
  return (
    <View style={styles.fallback}>
      <MapSkeleton />
    </View>
  )
}

export const TravelRouteMapBlock: React.FC<{
  downloadingRouteId: number | null
  handleDownloadRoute: (file: any) => void
  handleMapOpenChange: (open: boolean) => void
  hasMapData: boolean
  highlightedPoint: TravelMapPointSelectionProps['highlightedPoint'] | null
  selectedPointId?: TravelMapPointSelectionProps['selectedPointId']
  onPointSelect?: TravelMapPointSelectionProps['onPointSelect']
  isLoading: boolean
  isRoutePreviewLoading: boolean
  /** Web reserve readiness; native keeps its existing rendering. */
  isRoutePreviewReady?: boolean
  keyPointLabels: any
  mapOpenTrigger: number
  mapResizeTrigger: number
  placeHints: Array<{ name: string; coord: string }>
  routeFilePoints: RouteFilePointItem[]
  routePreviewItems: any[]
  shouldForceRenderMap: boolean
  shouldRender: boolean
  shouldRenderMapContent: boolean
  styles: any
  transportHints: string[]
  travel: Travel
}> = ({
  downloadingRouteId,
  handleDownloadRoute,
  handleMapOpenChange,
  hasMapData,
  highlightedPoint,
  selectedPointId,
  onPointSelect,
  isLoading,
  isRoutePreviewLoading,
  keyPointLabels,
  mapOpenTrigger,
  mapResizeTrigger,
  placeHints,
  routeFilePoints,
  routePreviewItems,
  shouldForceRenderMap,
  shouldRender,
  shouldRenderMapContent,
  styles,
  transportHints,
  travel,
}) => {
  const {
    routeFileMarkers,
    routeLines,
    routeProfiles,
    shouldShowMapLoadingState,
    shouldShowRouteLine,
  } = useTravelRouteMapBlockModel({
    downloadingRouteId,
    handleDownloadRoute,
    hasMapData,
    isRoutePreviewLoading,
    keyPointLabels,
    routeFilePoints,
    routePreviewItems,
  })
  const colors = useThemedColors()
  const travelMapPoints = React.useMemo(
    () => [
      ...(Array.isArray(travel.travelAddress) ? travel.travelAddress : []),
      ...routeFileMarkers,
    ],
    [routeFileMarkers, travel.travelAddress],
  )

  return (
    <View
      testID="travel-details-map"
      style={[styles.sectionContainer, styles.contentStable, styles.webDeferredSection]}
      collapsable={false}
      accessibilityLabel={i18nT('travel:components.travel.details.sections.TravelRouteMapBlock.karta_marshruta_0bb083af')}
      accessibilityRole={Platform.OS === 'web' ? ('region' as any) : undefined}
    >
      <Text style={styles.sectionHeaderText}>{i18nT('travel:components.travel.details.sections.TravelRouteMapBlock.karta_marshruta_0bb083af')}</Text>
      <View style={SECTION_CONTENT_MARGIN_STYLE}>
        {hasMapData ? (
          <>
            <ToggleableMap
              initiallyOpen
              keepMounted={false}
              isLoading={isLoading && !shouldRender && !shouldForceRenderMap}
              loadingLabel={i18nT('travel:components.travel.details.sections.TravelRouteMapBlock.podgruzhaem_kartu_marshruta_73bd108d')}
              forceOpenTrigger={mapOpenTrigger || undefined}
              onOpenChange={handleMapOpenChange}
            >
              {shouldRenderMapContent ? (
                <TravelMap
                  travelData={travelMapPoints}
                  highlightedPoint={highlightedPoint ?? undefined}
                  selectedPointId={selectedPointId}
                  onPointSelect={onPointSelect}
                  enableClustering
                  resizeTrigger={mapResizeTrigger}
                  compact
                  height={560}
                  showRouteLine={shouldShowRouteLine}
                  routeLines={routeLines}
                />
              ) : (
                <MapFallback />
              )}
            </ToggleableMap>
            {routeProfiles.length > 0
              ? routeProfiles.map((profile) => (
                  <RouteElevationProfile
                    key={profile.key}
                    title={profile.title}
                    lineColor={profile.lineColor}
                    preview={profile.preview}
                    canDownloadTrack
                    onDownloadTrack={profile.onDownloadTrack}
                    isDownloadPending={profile.isDownloadPending}
                    placeHints={placeHints}
                    transportHints={transportHints}
                    keyPointLabels={profile.keyPointLabels}
                  />
                ))
              : null}
          </>
        ) : shouldShowMapLoadingState ? (
          <MapFallback />
        ) : (
          <View style={styles.mapEmptyState}>
            <Feather name="map" size={32} color={colors.textMuted} />
            <Text style={[styles.mapEmptyText, { marginTop: 12 }]}>{i18nT('travel:components.travel.details.sections.TravelRouteMapBlock.marshrut_na_karte_ne_zadan_3baa427b')}</Text>
            <Text
              style={{
                fontSize: 13,
                color: colors.textMuted,
                textAlign: 'center',
                marginTop: 4,
                opacity: 0.8,
              }}
            >
              {i18nT('travel:components.travel.details.sections.TravelRouteMapBlock.avtor_ne_dobavil_liniyu_marshruta_dlya_etogo_636d4fc3')}</Text>
          </View>
        )}
      </View>
    </View>
  )
}

export default React.memo(TravelRouteMapBlock)
