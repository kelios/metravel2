import React from 'react'
import { Platform, View, useWindowDimensions } from 'react-native'

import type { Travel } from '@/types/types'

import DataFreshnessNotice from '@/components/legal/DataFreshnessNotice'
import { useThemedColors } from '@/hooks/useTheme'
import { METRICS } from '@/constants/layout'
import { TravelDetailsMeasuredFlow } from '@/components/travel/details/TravelDetailsDeferredTransition'
import type { AnchorsMap } from '../TravelDetailsTypes'
import { useTravelDetailsStyles } from '../TravelDetailsStyles'
import { useTravelDetailsMapSectionContentModel } from '../hooks/useTravelDetailsMapSectionContentModel'
import { useTravelDetailsMapSectionModel } from '../hooks/useTravelDetailsMapSectionModel'
import ExcursionsSection from './ExcursionsSection'
import TravelAccessDecisionSection from './TravelAccessDecisionSection'
import TravelRouteMapBlock from './TravelRouteMapBlock'
import TravelWeatherBlock from './TravelWeatherBlock'
import TravelPointsBlock from './TravelPointsBlock'

export const TravelDetailsMapSection: React.FC<{
  travel: Travel
  anchors: AnchorsMap
  canRenderHeavy: boolean
  scrollToMapSection: () => void
  forceOpenKey?: string | null
}> = ({ travel, anchors, canRenderHeavy, scrollToMapSection, forceOpenKey = null }) => {
  const styles = useTravelDetailsStyles()
  const { width } = useWindowDimensions()

  const {
    downloadingRouteId,
    handleDownloadRoute,
    handleMapOpenChange,
    handleMapPointSelect,
    handlePointCardPress,
    hasEmbeddedCoords,
    hasTravelAddressPoints,
    highlightedPoint,
    mapOpenTrigger,
    mapOpened,
    mapResizeTrigger,
    placeHints,
    selectedPointId,
    setWeatherVisible,
    shouldForceRenderExcursions,
    shouldForceRenderMap,
    transportHints,
    weatherVisible,
  } = useTravelDetailsMapSectionModel({
    travel,
    forceOpenKey,
    scrollToMapSection,
    width,
  })

  const {
    hasMapData,
    isLoading,
    isRoutePreviewLoading,
    isRoutePreviewReady,
    keyPointLabels,
    routeFilePoints,
    routePreviewItems,
    setMapSectionRef,
    shouldRender,
    shouldRenderMapContent,
  } = useTravelDetailsMapSectionContentModel({
    anchors,
    canRenderHeavy,
    hasEmbeddedCoords,
    hasTravelAddressPoints,
    mapOpened,
    shouldForceRenderMap,
    travel,
  })

  const colors = useThemedColors()
  const isMobile = width < METRICS.breakpoints.tablet
  return (
    <>
      <DataFreshnessNotice style={{ marginBottom: 12 }} />

      {/* #4356: поле приходит только с фоновым запросом браузера (в SSR его нет),
          поэтому блок может встать в уже показанную секцию. */}
      <TravelDetailsMeasuredFlow testID="travel-access-decision-transition" isMobile={isMobile}>
        <TravelAccessDecisionSection
          travel={travel}
          sectionStyles={styles}
          onShowStart={handlePointCardPress}
        />
      </TravelDetailsMeasuredFlow>

      <TravelDetailsMeasuredFlow
        testID="travel-details-excursions-transition"
        isMobile={isMobile}
      >
        <ExcursionsSection
          travel={travel}
          anchors={anchors}
          styles={styles}
          shouldForceRenderExcursions={shouldForceRenderExcursions}
        />
      </TravelDetailsMeasuredFlow>

      {/* #3419: профили высот появляются после загрузки GPX и растят блок карты
          на тысячи пикселей уже после показа секции. Без своего владельца этот
          рост сдвигал «Точки маршрута» внутри общего слоя раньше, чем внешний
          поток получал новую высоту: у конца страницы браузерной привязке не
          хватало запаса прокрутки, и точки въезжали в экран. Профили дописываются
          под карту, поэтому читателя, который смотрит на карту, рост не уводит. */}
      <TravelDetailsMeasuredFlow
        testID="travel-details-route-map-transition"
        isMobile={isMobile}
        growthOrigin="end"
      >
        <View
          ref={setMapSectionRef}
          {...(Platform.OS === 'web' ? { dataSet: { sectionKey: 'map' } } : {})}
        >
          <TravelRouteMapBlock
            downloadingRouteId={downloadingRouteId}
            handleDownloadRoute={handleDownloadRoute}
            handleMapOpenChange={handleMapOpenChange}
            hasMapData={hasMapData}
            highlightedPoint={highlightedPoint}
            selectedPointId={selectedPointId}
            onPointSelect={handleMapPointSelect}
            isLoading={isLoading}
            isRoutePreviewLoading={isRoutePreviewLoading}
            isRoutePreviewReady={isRoutePreviewReady}
            keyPointLabels={keyPointLabels}
            mapOpenTrigger={mapOpenTrigger}
            mapResizeTrigger={mapResizeTrigger}
            placeHints={placeHints}
            routeFilePoints={routeFilePoints}
            routePreviewItems={routePreviewItems}
            shouldForceRenderMap={shouldForceRenderMap}
            shouldRender={shouldRender}
            shouldRenderMapContent={shouldRenderMapContent}
            styles={styles}
            transportHints={transportHints}
            travel={travel}
          />
        </View>
      </TravelDetailsMeasuredFlow>

      <TravelWeatherBlock
        colors={colors}
        setWeatherVisible={setWeatherVisible}
        styles={styles}
        travel={travel}
        weatherVisible={weatherVisible}
      />

      {/* Порция точек растёт от прежней кнопки в конце списка. Внешний
          слой не должен сдвигать читателя к следующей секции при этом росте. */}
      <TravelDetailsMeasuredFlow
        testID="travel-details-points-transition"
        isMobile={isMobile}
        growthOrigin="end"
      >
        <TravelPointsBlock
          anchors={anchors}
          handlePointCardPress={handlePointCardPress}
          selectedPointId={selectedPointId}
          styles={styles}
          travel={travel}
        />
      </TravelDetailsMeasuredFlow>

    </>
  )
}

export default React.memo(TravelDetailsMapSection)
