import { useMemo } from 'react'

import type { ParsedRoutePreview } from '@/types/travelRoutes'
import { calculateRouteDistanceKm } from '@/utils/routeFileParser'
import {
  CHART_HEIGHT,
  CHART_PADDING,
  formatProfileKm,
  formatProfileMeters,
  getPeakRoutePoint,
  parseProfileCoord,
  resolveNearestHintName,
} from '../RouteElevationProfile.utils'
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'


export type ChartPoint = {
  index: number
  sample: { distanceKm: number; elevationM: number }
  x: number
  y: number
}

export function findNearestIndex(
  points: ReadonlyArray<{ x: number }>,
  targetX: number,
) {
  if (points.length === 0) return 0
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid].x < targetX) lo = mid + 1
    else hi = mid
  }
  if (
    lo > 0 &&
    Math.abs(points[lo - 1].x - targetX) <= Math.abs(points[lo].x - targetX)
  ) {
    return lo - 1
  }
  return lo
}

type KeyPointLabels = {
  startName?: string | null
  peakName?: string | null
  finishName?: string | null
}

type UseRouteElevationModelArgs = {
  preview: ParsedRoutePreview
  width: number
  isCompactLayout: boolean
  activeSampleIndex: number | null
  placeHints: Array<{ name: string; coord: string }>
  keyPointLabels?: KeyPointLabels
}

export function useRouteElevationModel({
  preview,
  width,
  isCompactLayout,
  activeSampleIndex,
  placeHints,
  keyPointLabels,
}: UseRouteElevationModelArgs) {
  const uiLocale = useLocaleRevision()
  const metrics = useMemo(() => {
    const samples = Array.isArray(preview?.elevationProfile)
      ? preview.elevationProfile
      : []
    const totalDistanceKm = calculateRouteDistanceKm(preview?.linePoints ?? [])

    // Single pass over samples: compute min/max/ascent/descent/peak
    let minElevation = Infinity
    let maxElevation = -Infinity
    let peakSample: (typeof samples)[number] | null = null
    let ascent = 0
    let descent = 0
    let validElevationCount = 0

    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i]
      const e = s.elevationM
      if (!Number.isFinite(e)) continue
      validElevationCount += 1
      if (e < minElevation) minElevation = e
      if (e > maxElevation) {
        maxElevation = e
        peakSample = s
      }
      if (i > 0 && !s.gapBefore) {
        const delta = e - samples[i - 1].elevationM
        if (delta > 0) ascent += delta
        else if (delta < 0) descent += -delta
      }
    }

    const hasElevation = validElevationCount >= 2

    if (!hasElevation) {
      return {
        samples,
        totalDistanceKm,
        hasElevation: false as const,
        minElevation: null as number | null,
        maxElevation: null as number | null,
        elevationRange: 1,
        ascent: 0,
        descent: 0,
        avgClimbMPerKm: null as number | null,
        startSample: null as (typeof samples)[number] | null,
        finishSample: null as (typeof samples)[number] | null,
        peakSample: null as (typeof samples)[number] | null,
      }
    }

    const elevationRange = Math.max(1, maxElevation - minElevation)
    const startSample = samples[0] ?? null
    const finishSample = samples[samples.length - 1] ?? null
    const avgClimbMPerKm = totalDistanceKm > 0 ? ascent / totalDistanceKm : null

    return {
      samples,
      totalDistanceKm,
      hasElevation: true as const,
      minElevation,
      maxElevation,
      elevationRange,
      ascent,
      descent,
      avgClimbMPerKm,
      startSample,
      finishSample,
      peakSample,
    }
  }, [preview])

  const chartGeometry = useMemo(() => {
    const empty = {
      chartPoints: [] as ChartPoint[],
      polylinePoints: '',
      areaPath: '',
      yAxisGuides: [] as Array<{
        key: string
        y: number
        x1: number
        x2: number
        label: string
      }>,
    }
    if (!metrics.hasElevation || width <= 0 || metrics.samples.length < 2) {
      return empty
    }

    const chartW = Math.max(1, width - CHART_PADDING * 2)
    const chartH = CHART_HEIGHT - CHART_PADDING * 2
    const totalDistance = Math.max(0.001, metrics.totalDistanceKm)
    const minElev = metrics.minElevation ?? 0
    const range = metrics.elevationRange
    const baselineY = CHART_HEIGHT - CHART_PADDING

    const chartPoints = new Array(metrics.samples.length)
    let polylineStr = ''
    for (let i = 0; i < metrics.samples.length; i += 1) {
      const sample = metrics.samples[i]
      const x = CHART_PADDING + (sample.distanceKm / totalDistance) * chartW
      const y =
        CHART_PADDING +
        (1 - (sample.elevationM - minElev) / range) * chartH
      chartPoints[i] = { index: i, sample, x, y }
      polylineStr += i === 0 ? `${x},${y}` : ` ${x},${y}`
    }

    const first = chartPoints[0]
    const last = chartPoints[chartPoints.length - 1]
    const areaPath = `M ${first.x} ${baselineY} L ${polylineStr} L ${last.x} ${baselineY} Z`

    const guideCount = isCompactLayout ? 2 : 3
    const yAxisGuides = Array.from({ length: guideCount }, (_, index) => {
      const progress = index / (guideCount - 1)
      const elevation = (metrics.maxElevation ?? 0) - range * progress
      const y = CHART_PADDING + chartH * progress
      return {
        key: `guide-${index}`,
        y,
        x1: CHART_PADDING,
        x2: CHART_PADDING + chartW,
        label: formatProfileMeters(elevation),
      }
    })

    return { chartPoints, polylinePoints: polylineStr, areaPath, yAxisGuides }
  }, [metrics, width, isCompactLayout])

  const locationLabels = useMemo(() => {
    const linePoints = Array.isArray(preview?.linePoints)
      ? preview.linePoints
      : []
    if (linePoints.length < 2) {
      return {
        startName: null as string | null,
        peakName: null as string | null,
        finishName: null as string | null,
      }
    }
    const startCoord = parseProfileCoord(linePoints[0]?.coord ?? '')
    const finishCoord = parseProfileCoord(
      linePoints[linePoints.length - 1]?.coord ?? '',
    )
    const peakPoint = getPeakRoutePoint(linePoints)
    const peakCoord = parseProfileCoord(String(peakPoint?.coord ?? ''))

    const fallback = {
      startName: resolveNearestHintName(startCoord, placeHints),
      peakName: resolveNearestHintName(peakCoord, placeHints),
      finishName: resolveNearestHintName(finishCoord, placeHints),
    }

    return {
      startName: keyPointLabels?.startName ?? fallback.startName,
      peakName: keyPointLabels?.peakName ?? fallback.peakName,
      finishName: keyPointLabels?.finishName ?? fallback.finishName,
    }
  }, [
    keyPointLabels?.finishName,
    keyPointLabels?.peakName,
    keyPointLabels?.startName,
    placeHints,
    preview,
  ])

  const keyPoints = useMemo(() => {
    const samples = Array.isArray(preview?.elevationProfile)
      ? preview.elevationProfile
      : []
    if (!metrics || !metrics.hasElevation || width <= 0 || samples.length < 2)
      return null

    const chartW = Math.max(1, width - CHART_PADDING * 2)
    const chartH = CHART_HEIGHT - CHART_PADDING * 2
    const totalDistance = Math.max(0.001, metrics.totalDistanceKm)
    const minElevation = metrics.minElevation ?? 0

    const toPoint = (
      sample: { distanceKm: number; elevationM: number } | null,
    ) => {
      if (!sample) return null
      const x = CHART_PADDING + (sample.distanceKm / totalDistance) * chartW
      const y =
        CHART_PADDING +
        (1 - (sample.elevationM - minElevation) / metrics.elevationRange) *
          chartH
      return { x, y }
    }

    return {
      start: toPoint(metrics.startSample),
      peak: toPoint(metrics.peakSample),
      finish: toPoint(metrics.finishSample),
    }
  }, [metrics, preview, width])

  const activePoint = useMemo(() => {
    if (activeSampleIndex == null) return null
    return chartGeometry.chartPoints[activeSampleIndex] ?? null
  }, [activeSampleIndex, chartGeometry.chartPoints])

  const tooltipText = useMemo(() => {
    if (!activePoint) return null
    return {
      title: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.value1_value2_0c864cf9', { value1: formatProfileMeters(activePoint.sample.elevationM), value2: formatProfileKm(activePoint.sample.distanceKm) }),
      subtitle:
        activePoint.sample.distanceKm <= 0.05
          ? i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.start_marshruta_12846be4')
          : activePoint.sample.distanceKm >= metrics.totalDistanceKm - 0.05
            ? i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.finish_marshruta_770dfcae')
            : i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.tochka_profilya_3a0b0573'),
    }
  }, [activePoint, metrics.totalDistanceKm])

  // The formatter reads the active locale; the chart stays mounted when it changes.
  const summaryCards = useMemo(() => {
    const copyLocale = { lng: uiLocale }
    if (!metrics.hasElevation) {
      return [
        {
          label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.distantsiya_07dd7e60', copyLocale),
          value: formatProfileKm(metrics.totalDistanceKm),
          icon: 'move',
          accent: true,
        },
        { label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.vysoty_8a1f42c0', copyLocale), value: i18nT('travel:common.notFoundPlural', copyLocale), icon: 'slash', accent: false },
      ]
    }
    // #1671: на узкой раскладке остаются три ключевых значения одним рядом.
    // Мин/макс высота и там продублированы бейджами прямо на графике, а сброс
    // читается из набора и перепада — шесть плиток в две колонки занимали на
    // 390pt половину экрана.
    const keyCards = [
      {
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.distantsiya_07dd7e60', copyLocale),
        value: formatProfileKm(metrics.totalDistanceKm),
        icon: 'move',
        accent: true,
      },
      {
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.nabor_555856df', copyLocale),
        value: `+${formatProfileMeters(metrics.ascent)}`,
        icon: 'trending-up',
        accent: true,
      },
      {
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.perepad_e3dbde8c', copyLocale),
        value: formatProfileMeters(metrics.elevationRange),
        icon: 'activity',
        accent: false,
      },
    ]
    if (isCompactLayout) return keyCards

    const [distance, ascent, range] = keyCards
    return [
      distance,
      ascent,
      {
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.sbros_f5698d08', copyLocale),
        value: `-${formatProfileMeters(metrics.descent)}`,
        icon: 'trending-down',
        accent: false,
      },
      {
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.min_vysota_27ab92fc', copyLocale),
        value: formatProfileMeters(metrics.minElevation ?? 0),
        icon: 'corner-down-left',
        accent: false,
      },
      {
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.maks_vysota_1cd65c2a', copyLocale),
        value: formatProfileMeters(metrics.maxElevation ?? 0),
        icon: 'corner-up-right',
        accent: false,
      },
      range,
    ]
  }, [metrics, isCompactLayout, uiLocale])

  const profileSummary = useMemo(() => {
    if (!metrics.hasElevation) {
      return i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.marshrut_value1_bez_dannyh_o_vysotah_0fa6ac97', { value1: formatProfileKm(metrics.totalDistanceKm) })
    }
    const summaryParts = [
      formatProfileKm(metrics.totalDistanceKm),
      i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.value1_m_nabora_e36ee2c8', { value1: formatInteger(metrics.ascent, uiLocale) }),
      i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.pik_value1_9b073c08', { value1: formatProfileMeters(metrics.maxElevation ?? 0) }),
    ]
    if (Number.isFinite(metrics.avgClimbMPerKm as number)) {
      summaryParts.push(i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.value1_m_km_ce1a520a', { value1: formatInteger(metrics.avgClimbMPerKm as number, uiLocale) }))
    }
    return summaryParts.join(' • ')
  }, [metrics, uiLocale])

  const pointCards = useMemo(() => {
    if (!metrics.hasElevation) return []

    const buildCaption = (
      name: string,
      fallback: string,
      distanceKm?: number | null,
    ) => {
      const parts = [name || fallback]
      if (!isCompactLayout && Number.isFinite(distanceKm as number)) {
        parts.push(formatProfileKm(distanceKm as number))
      }
      return parts.join(' • ')
    }

    return [
      {
        key: 'start',
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.start_b2baf266'),
        icon: 'play',
        value: metrics.startSample
          ? formatProfileMeters(metrics.startSample.elevationM)
          : '—',
        caption: buildCaption(
          locationLabels.startName ?? '',
          isCompactLayout ? i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.nachalo_b67aefa1') : i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.nachalo_marshruta_06b801ed'),
        ),
      },
      {
        key: 'peak',
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.vysshaya_tochka_cb6e8fca'),
        icon: 'triangle',
        value: metrics.peakSample
          ? formatProfileMeters(metrics.peakSample.elevationM)
          : '—',
        caption: buildCaption(
          locationLabels.peakName ?? '',
          isCompactLayout ? i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.vysshaya_tochka_cb6e8fca') : i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.samaya_vysokaya_tochka_ab085f89'),
          metrics.peakSample?.distanceKm ?? null,
        ),
      },
      {
        key: 'finish',
        label: i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.finish_e010718b'),
        icon: 'flag',
        value: metrics.finishSample
          ? formatProfileMeters(metrics.finishSample.elevationM)
          : '—',
        caption: buildCaption(
          locationLabels.finishName ?? '',
          isCompactLayout ? i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.finish_e010718b') : i18nT('travel:components.travel.details.sections.routeElevationProfile.useRouteElevationModel.konets_marshruta_3462dd6a'),
        ),
      },
    ]
  }, [
    isCompactLayout,
    locationLabels.finishName,
    locationLabels.peakName,
    locationLabels.startName,
    metrics,
  ])

  return {
    metrics,
    chartPoints: chartGeometry.chartPoints,
    polylinePoints: chartGeometry.polylinePoints,
    areaPath: chartGeometry.areaPath,
    yAxisGuides: chartGeometry.yAxisGuides,
    keyPoints,
    activePoint,
    tooltipText,
    summaryCards,
    profileSummary,
    pointCards,
  }
}
