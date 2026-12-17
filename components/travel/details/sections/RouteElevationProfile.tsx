import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native'
import Svg, { Circle, Line } from 'react-native-svg'
import Feather from '@expo/vector-icons/Feather'

import type { ParsedRoutePreview } from '@/types/travelRoutes'
import { useResponsiveWidth } from '@/hooks/useResponsive'
import { useThemedColors } from '@/hooks/useTheme'
import { createRouteElevationProfileStyles } from './RouteElevationProfile.styles'
import { ChartStaticLayers } from './routeElevationProfile/ChartStaticLayers'
import {
  CHART_HEIGHT,
  CHART_PADDING,
  formatProfileKm,
  formatProfileMeters,
  getLocalPointerX,
} from './RouteElevationProfile.utils'
import {
  findNearestIndex,
  useRouteElevationModel,
  type ChartPoint,
} from './routeElevationProfile/useRouteElevationModel'
import { useRouteTransportLabels } from './routeElevationProfile/useRouteTransportLabels'
import { translate as i18nT } from '@/i18n'

const CHART_RESERVE_STYLE = { height: CHART_HEIGHT } as const
// The shared web media reset uses height:auto, which overrides SVG attributes.
// Keep the rendered chart at the same height as its first-frame reserve.
const WEB_CHART_SIZE_STYLE = { ...CHART_RESERVE_STYLE, minHeight: CHART_HEIGHT, flexShrink: 0 } as const

type Props = {
  title?: string
  lineColor?: string
  preview: ParsedRoutePreview
  onDownloadTrack?: () => void | Promise<void>
  canDownloadTrack?: boolean
  downloadFileFormat?: 'GPX' | 'KML'
  downloadFileName?: string
  isDownloadPending?: boolean
  placeHints?: Array<{ name: string; coord: string }>
  transportHints?: string[]
  keyPointLabels?: {
    startName?: string | null
    peakName?: string | null
    finishName?: string | null
  }
}

export default function RouteElevationProfile({
  title = i18nT('travel:components.travel.details.sections.RouteElevationProfile.profil_vysot_9cf951c1'),
  lineColor,
  preview,
  onDownloadTrack,
  canDownloadTrack = false,
  downloadFileFormat = 'GPX',
  downloadFileName = '',
  isDownloadPending = false,
  placeHints = [],
  transportHints = [],
  keyPointLabels,
}: Props) {
  const transportLabels = useRouteTransportLabels(transportHints)
  // Dictionary ids resolve after the profile's first frame. The chip is mounted
  // at once at minHeight 32, so the name replaces a reserved box. A full-width
  // row is not used: on a 390 plan it pushed the profile onto the 470px ceiling.
  const hasTransportHint = transportHints.some(hint => hint.trim().length > 0)
  const transportText = transportLabels.length > 0
    ? i18nT('travel:components.travel.details.sections.RouteElevationProfile.transport_83487c96', { value1: transportLabels.join(', ') })
    : '\u00a0'
  const colors = useThemedColors()
  const styles = useMemo(
    () => createRouteElevationProfileStyles(colors),
    [colors],
  )
  const chartLineColor = lineColor || colors.primary
  const chartAreaColor = colors.primaryAlpha30
  const [width, setWidth] = useState(0)
  const [activeSampleIndex, setActiveSampleIndex] = useState<number | null>(
    null,
  )
  // #3430: the profile mounts after its GPX loads, long after hydration. Until its
  // own layout reports a width, the viewport bounds the column: a phone draws the
  // compact layout and the chart box from the first frame instead of growing a
  // wide one and collapsing it a frame later (route block 692 → 1402 → 1203 px).
  const viewportWidth = useResponsiveWidth({ clientOnly: true })
  const layoutWidth = width > 0 ? width : viewportWidth
  const isCompactLayout = layoutWidth > 0 && layoutWidth < 520
  const downloadAccessibleName = downloadFileFormat === 'KML'
    ? [i18nT('travel:components.travel.CompactSideBarTravel.skachat_marshrut_4c1eda2d'), 'KML', downloadFileName].filter(Boolean).join(' · ')
    : downloadFileName
      ? i18nT('travel:components.travel.CompactSideBarTravel.downloadNamedGpxRouteFile', { value1: downloadFileName })
      : i18nT('travel:components.travel.details.sections.RouteElevationProfile.skachat_trek_v_gpx_2473cf07')


  const {
    metrics,
    chartPoints,
    polylinePoints,
    areaPath,
    yAxisGuides,
    keyPoints,
    activePoint,
    tooltipText,
    summaryCards,
    profileSummary,
    pointCards,
  } = useRouteElevationModel({
    preview,
    width,
    isCompactLayout,
    activeSampleIndex,
    placeHints,
    keyPointLabels,
  })

  const chartPointsRef = useRef<ChartPoint[]>(chartPoints)
  chartPointsRef.current = chartPoints
  const rafRef = useRef<number | null>(null)
  const pendingXRef = useRef<number | null>(null)

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = Math.round(event.nativeEvent.layout.width)
      setWidth((prev) => (prev === nextWidth ? prev : nextWidth))
    },
    [],
  )

  const updateActivePoint = useCallback((locationX: number) => {
    pendingXRef.current = locationX
    if (rafRef.current != null) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      const x = pendingXRef.current
      if (x == null) return
      const pts = chartPointsRef.current
      if (pts.length < 2) return
      setActiveSampleIndex(findNearestIndex(pts, x))
    })
  }, [])

  const clearActivePoint = useCallback(() => {
    pendingXRef.current = null
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    setActiveSampleIndex(null)
  }, [])

  useEffect(
    () => () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  return (
    <View
      testID="route-elevation-profile"
      style={styles.container}
      onLayout={handleLayout}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.title}>{title}</Text>
          {/* #1671: на узкой раскладке строка итогов повторяла плитки цифра
              в цифру — там остаются только плитки. */}
          {!isCompactLayout ? (
            <Text style={styles.subtitle}>{profileSummary}</Text>
          ) : null}
        </View>
        {hasTransportHint ? (
          <View style={styles.transportSlot}>
            <View style={styles.transportWrap} testID="route-elevation-transport">
              <Feather
                name="navigation"
                size={13}
                color={colors.textMuted}
              />
              <Text style={styles.tagItem} numberOfLines={1}>
                {transportText}</Text>
            </View>
          </View>
        ) : null}
        {canDownloadTrack && onDownloadTrack ? (
          <Pressable
            onPress={() => void onDownloadTrack()}
            accessibilityRole="button"
            accessibilityLabel={downloadAccessibleName}
            accessibilityState={{ disabled: isDownloadPending, busy: isDownloadPending }}
            style={({ pressed }) => [
              styles.downloadBtn,
              pressed && styles.downloadBtnPressed,
              isDownloadPending && styles.downloadBtnDisabled,
            ]}
            disabled={isDownloadPending}
          >
            {isDownloadPending ? (
              <ActivityIndicator size="small" color={colors.primaryDark} />
            ) : (
              <Feather name="download" size={14} color={colors.primaryDark} />
            )}
            <Text style={styles.downloadBtnText}>
              {isDownloadPending ? i18nT('travel:components.travel.details.sections.RouteElevationProfile.skachivanie_0fd86ba2') : downloadFileFormat}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View
        style={[
          styles.summaryGrid,
          isCompactLayout && styles.summaryGridCompact,
        ]}
        testID="route-elevation-summary-cards"
      >
        {summaryCards.map((card) => (
          <View
            key={`${card.label}-${card.value}`}
            style={[
              styles.summaryCard,
              card.accent && styles.summaryCardAccent,
              isCompactLayout && styles.summaryCardCompact,
            ]}
          >
            <View
              style={[
                styles.summaryIconWrap,
                card.accent && styles.summaryIconWrapAccent,
                isCompactLayout && styles.summaryIconWrapCompact,
              ]}
            >
              <Feather
                name={card.icon as React.ComponentProps<typeof Feather>['name']}
                size={14}
                color={card.accent ? colors.primary : colors.textMuted}
              />
            </View>
            <Text style={styles.summaryLabel} numberOfLines={1}>
              {card.label}
            </Text>
            <Text style={styles.summaryValue} numberOfLines={1}>
              {card.value}
            </Text>
          </View>
        ))}
      </View>

      {metrics.hasElevation ? (
        <View style={styles.chartWrap}>
          <View style={styles.chartMetaRow}>
            <View
              style={[
                styles.chartMetaBadge,
                isCompactLayout && styles.chartMetaBadgeCompact,
              ]}
            >
              {!isCompactLayout ? (
                <Text style={styles.chartMetaLabel}>{i18nT('travel:components.travel.details.sections.RouteElevationProfile.min_df119832')}</Text>
              ) : null}
              <Text style={styles.chartMetaValue}>
                {formatProfileMeters(metrics.minElevation ?? 0)}
              </Text>
            </View>
            <View
              style={[
                styles.chartMetaBadge,
                styles.chartMetaBadgePeak,
                isCompactLayout && styles.chartMetaBadgeCompact,
              ]}
            >
              {!isCompactLayout ? (
                <Text style={styles.chartMetaLabel}>{i18nT('travel:components.travel.details.sections.RouteElevationProfile.pik_1ca766ff')}</Text>
              ) : null}
              <Text style={styles.chartMetaValue}>
                {formatProfileMeters(metrics.maxElevation ?? 0)}
              </Text>
            </View>
          </View>
          {activePoint && tooltipText ? (
            <View
              style={[
                styles.tooltip,
                {
                  pointerEvents: 'none',
                  left: Math.max(
                    8,
                    Math.min(
                      activePoint.x - (isCompactLayout ? 44 : 52),
                      width - (isCompactLayout ? 98 : 116),
                    ),
                  ),
                  top: Math.max(8, activePoint.y - (isCompactLayout ? 34 : 44)),
                },
              ]}
            >
              <Text style={styles.tooltipTitle}>{tooltipText.title}</Text>
              {!isCompactLayout ? (
                <Text style={styles.tooltipSubtitle}>
                  {tooltipText.subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
          {width > 0 ? (
            <Svg width={width} height={CHART_HEIGHT} style={Platform.OS === 'web' ? [WEB_CHART_SIZE_STYLE] : undefined}>
              <ChartStaticLayers
                width={width}
                yAxisGuides={yAxisGuides}
                areaPath={areaPath}
                polylinePoints={polylinePoints}
                chartAreaColor={chartAreaColor}
                chartLineColor={chartLineColor}
                borderLightColor={colors.borderLight}
                infoColor={colors.info}
                primaryDarkColor={colors.primaryDark}
                keyPoints={keyPoints}
              />
              {activePoint ? (
                <>
                  <Line
                    x1={activePoint.x}
                    y1={CHART_PADDING}
                    x2={activePoint.x}
                    y2={CHART_HEIGHT - CHART_PADDING}
                    stroke={colors.primary}
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.45}
                  />
                  <Circle
                    cx={activePoint.x}
                    cy={activePoint.y}
                    r={5}
                    fill={colors.surface}
                    stroke={colors.primary}
                    strokeWidth={2}
                  />
                </>
              ) : null}
            </Svg>
          ) : (
            <View style={CHART_RESERVE_STYLE} testID="route-elevation-chart-reserve" />
          )}
          <View style={[styles.yAxisLabels, { pointerEvents: 'none' }]}>
            {yAxisGuides.map((guide) => (
              <Text
                key={`${guide.key}-label`}
                style={[
                  styles.yAxisText,
                  isCompactLayout && styles.yAxisTextCompact,
                  {
                    top: guide.y - 8,
                  },
                ]}
              >
                {guide.label}
              </Text>
            ))}
          </View>
          <View
            style={styles.chartHitArea}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => Platform.OS === 'web'}
            onResponderGrant={(event) =>
              updateActivePoint(event.nativeEvent.locationX)
            }
            onResponderMove={(event) =>
              updateActivePoint(event.nativeEvent.locationX)
            }
            onResponderRelease={clearActivePoint}
            {...(Platform.OS === 'web'
              ? ({
                  onPointerMove: (event: any) => {
                    const nextLocationX = getLocalPointerX(event)
                    if (typeof nextLocationX === 'number') {
                      updateActivePoint(nextLocationX)
                    }
                  },
                  onPointerLeave: clearActivePoint,
                } as any)
              : null)}
          />
          <View style={styles.axisLabels}>
            <Text style={styles.axisText}>{i18nT('travel:components.travel.details.sections.RouteElevationProfile.0_km_2896db8a')}</Text>
            <Text style={styles.axisText}>
              {formatProfileKm(metrics.totalDistanceKm)}
            </Text>
          </View>
        </View>
      ) : null}
      {pointCards.length > 0 ? (
        <View
          style={[
            styles.pointCardsGrid,
            isCompactLayout && styles.pointCardsGridCompact,
          ]}
          testID="route-elevation-point-cards"
        >
          {pointCards.map((point) => (
            <View
              key={point.key}
              style={[
                styles.pointCard,
                isCompactLayout && styles.pointCardCompact,
              ]}
            >
              <View
                style={[
                  styles.pointCardHeader,
                  isCompactLayout && styles.pointCardHeaderCompact,
                ]}
              >
                <Feather
                  name={
                    point.icon as React.ComponentProps<
                      typeof Feather
                    >['name']
                  }
                  size={13}
                  color={
                    point.key === 'peak' ? colors.info : colors.primary
                  }
                />
                <Text style={styles.pointCardLabel}>{point.label}</Text>
              </View>
              {!isCompactLayout ? (
                <Text style={styles.pointCardValue}>{point.value}</Text>
              ) : null}
              <Text
                style={[
                  styles.pointCardCaption,
                  isCompactLayout && styles.pointCardCaptionCompact,
                ]}
                numberOfLines={isCompactLayout ? 1 : 2}
              >
                {isCompactLayout
                  ? point.caption.split(' • ')[0]
                  : point.caption}
              </Text>
              {isCompactLayout ? (
                <Text
                  style={[styles.pointCardValue, styles.pointCardValueCompact]}
                >
                  {point.value}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}
