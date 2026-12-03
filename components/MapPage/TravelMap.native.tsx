import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'

import { useThemedColors } from '@/hooks/useTheme'
import { useSafeAreaInsetsSafe as useSafeAreaInsets } from '@/hooks/useSafeAreaInsetsSafe'
import { useDockReservePx } from '@/components/layout/bottomChromeInset'
import { LAYOUT } from '@/constants/layout'
import { DESIGN_COLORS } from '@/constants/designSystem'
import { buildTravelMapNativeHtml } from './Map/travelMapNativeHtml'
import { openNativeMapLink } from './Map/openNativeMapLink'
import { normalizePoint } from '@/components/map-core/types'
import MapPlaceBottomCard from '@/components/MapPage/MapPlaceBottomCard'
import ModalToastHost from '@/components/ui/ModalToastHost'
import { buildBirdMarkerHtml } from './Map/mapMarkerStyles'
import type { TravelMapPointSelectionProps } from './Map/travelMapSelection'
import { parseWebViewJsonObject, serializeForInlineScript } from '@/utils/webViewBridge'
import {
  DEFAULT_CENTER,
  extractTravelPoints,
  filterValidLatLngs,
  isValidLatLng,
  parseCoordString,
} from './Map/travelMapGeometry'

interface TravelMapProps extends TravelMapPointSelectionProps {
  travelData: unknown[]
  compact?: boolean
  initialZoom?: number
  height?: number
  enableClustering?: boolean
  resizeTrigger?: number
  enableOverlays?: boolean
  showRouteLine?: boolean
  routeLineCoords?: [number, number][]
  routeLines?: Array<{ coords: [number, number][]; color?: string }>
  showPointPageAction?: boolean
}

type NativePoint = {
  id: string
  coord: string
  address: string
  travelImageThumbUrl?: string
  categoryName?: string
  articleUrl?: string
  urlTravel?: string
  travelId?: number | null
}

// #843 — shared brand «bird» divIcon HTML (same source as web/native /map). Theme-
// independent brand hex, so it is a stable module constant (no WebView reload churn).
const BIRD_MARKER_HTML = buildBirdMarkerHtml()

const withAlpha = (color: string, alpha: number) => {
  if (!color || color.startsWith('rgba') || color.startsWith('rgb')) return color
  if (color.startsWith('#')) {
    const raw = color.replace('#', '')
    const hex = raw.length === 3 ? raw.split('').map((ch) => ch + ch).join('') : raw
    const alphaHex = Math.round(alpha * 255).toString(16).padStart(2, '0')
    return `#${hex}${alphaHex}`
  }
  return color
}

export const TravelMap: React.FC<TravelMapProps> = ({
  travelData = [],
  highlightedPoint,
  selectedPointId,
  onPointSelect,
  compact = false,
  initialZoom = 11,
  height,
  enableClustering = false,
  showPointPageAction = false,
  showRouteLine = false,
  routeLineCoords: routeLineCoordsProp,
  routeLines: routeLinesProp,
  resizeTrigger,
}) => {
  const colors = useThemedColors()
  const insets = useSafeAreaInsets()
  const dockPx = useDockReservePx()
  const [isLoading, setIsLoading] = useState(true)
  const [selectedPoint, setSelectedPoint] = useState<NativePoint | null>(null)
  const webViewRef = useRef<WebView>(null)
  const readyHtmlRef = useRef<string | null>(null)

  const safeTravelData = useMemo<NativePoint[]>(() => {
    if (!Array.isArray(travelData)) return []
    return travelData
      .map((item, i) => normalizePoint(item, i))
      .filter((p) => parseCoordString(p.coord) !== null)
      .map((p) => ({
        id: String(p.id),
        coord: p.coord,
        address: p.address || '',
        travelImageThumbUrl: p.travelImageThumbUrl,
        categoryName: typeof p.categoryName === 'string' ? p.categoryName : undefined,
        articleUrl: showPointPageAction ? p.articleUrl : undefined,
        urlTravel: showPointPageAction ? p.urlTravel : undefined,
        // Id идёт в паре со ссылкой (#1960), иначе карточка разбирала бы url.
        travelId: showPointPageAction ? p.travelId : undefined,
      }))
  }, [showPointPageAction, travelData])
  const pointsById = useMemo(() => new Map(safeTravelData.map((point) => [point.id, point])), [safeTravelData])
  // The article carries focus over the bridge, so its HTML and initial center
  // stay stable when the chosen point changes.
  const legacyHighlightCoord = enableClustering ? null : highlightedPoint?.coord ?? null
  const focusPointId = highlightedPoint && (
    highlightedPoint.pointId == null
      ? safeTravelData.find((point) => point.coord === highlightedPoint.coord)?.id
      : String(highlightedPoint.pointId)
  )
  const currentPointId = selectedPointId === undefined
    ? focusPointId
    : selectedPointId === null ? null : String(selectedPointId)

  const normalizedRouteLines = useMemo(() => {
    if (!showRouteLine) return [] as Array<{ coords: [number, number][]; color?: string }>
    if (Array.isArray(routeLinesProp) && routeLinesProp.length > 0) {
      return routeLinesProp
        .map((line) => ({
          color: line?.color,
          coords: Array.isArray(line?.coords) ? filterValidLatLngs(line.coords) : [],
        }))
        .filter((line) => line.coords.length >= 2)
    }
    if (Array.isArray(routeLineCoordsProp) && routeLineCoordsProp.length >= 2) {
      return [{ coords: filterValidLatLngs(routeLineCoordsProp) }]
    }
    if (safeTravelData.length >= 2) {
      return [{ coords: extractTravelPoints(safeTravelData) }]
    }
    return []
  }, [showRouteLine, routeLinesProp, routeLineCoordsProp, safeTravelData])

  const center = useMemo<[number, number]>(() => {
    if (normalizedRouteLines.length > 0) {
      const first = normalizedRouteLines[0]?.coords?.[0]
      if (Array.isArray(first) && isValidLatLng(first[0], first[1])) return [first[0], first[1]]
    }
    if (legacyHighlightCoord) {
      const parsed = parseCoordString(legacyHighlightCoord)
      if (parsed) return parsed
    }
    if (safeTravelData.length === 0) return DEFAULT_CENTER
    return parseCoordString(safeTravelData[0]?.coord) ?? DEFAULT_CENTER
  }, [normalizedRouteLines, legacyHighlightCoord, safeTravelData])

  const hasRenderableMapData = safeTravelData.length > 0 || normalizedRouteLines.length > 0

  useEffect(() => {
    if (selectedPoint && !pointsById.has(selectedPoint.id)) setSelectedPoint(null)
  }, [pointsById, selectedPoint])

  useEffect(() => {
    const coord = String(legacyHighlightCoord ?? '').trim()
    if (!coord) return
    const point = safeTravelData.find((item) => item.coord === coord)
    if (point) setSelectedPoint(point)
  }, [legacyHighlightCoord, safeTravelData])

  const mapHeight = height || (compact ? 400 : 600)
  const mapBorderRadius = compact ? 12 : 16
  const loaderOverlay = useMemo(() => withAlpha(colors.surface, 0.8), [colors.surface])
  const routeColor = DESIGN_COLORS.routeLine

  const htmlContent = useMemo(
    () =>
      buildTravelMapNativeHtml({
        points: safeTravelData,
        routes: normalizedRouteLines,
        highlightCoord: legacyHighlightCoord,
        enableClustering,
        accentColor: colors.primaryDark,
        accentTextColor: colors.textOnPrimary,
        center,
        initialZoom,
        surfaceColor: colors.surface,
        routeColor,
        birdMarkerHtml: BIRD_MARKER_HTML,
      }),
    [
      safeTravelData,
      normalizedRouteLines,
      legacyHighlightCoord,
      enableClustering,
      center,
      initialZoom,
      colors.primaryDark,
      colors.textOnPrimary,
      colors.surface,
      routeColor,
    ],
  )
  const source = useMemo(() => ({ html: htmlContent }), [htmlContent])
  const focusKey = highlightedPoint?.key ?? null
  const applySelection = useCallback(() => {
    if (!enableClustering || readyHtmlRef.current !== htmlContent) return
    const pointId = currentPointId && pointsById.has(currentPointId) ? currentPointId : null
    const message = serializeForInlineScript(JSON.stringify({
      type: 'POINT_SELECTION',
      pointId,
      focusPointId: focusPointId ?? null,
      focusKey,
    }))
    webViewRef.current?.injectJavaScript(
      `window.dispatchEvent(new MessageEvent('message', { data: ${message} })); true;`,
    )
  }, [currentPointId, enableClustering, focusKey, focusPointId, htmlContent, pointsById])
  useEffect(applySelection, [applySelection])

  const containerStyle = useMemo(
    () => ({ height: mapHeight, borderRadius: mapBorderRadius }),
    [mapHeight, mapBorderRadius],
  )

  // При изменении resizeTrigger (раскрытие ToggleableMap / resize) просим WebView
  // пересчитать размер карты и заново подогнать рамку под все точки.
  useEffect(() => {
    if (resizeTrigger === undefined) return
    if (readyHtmlRef.current !== htmlContent) return
    webViewRef.current?.injectJavaScript(
      "(function(){try{window.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'RESIZE'})}));}catch(e){}})();true;",
    )
  }, [htmlContent, resizeTrigger])

  if (!hasRenderableMapData) {
    return (
      <View style={[styles.container, containerStyle, styles.centered, { backgroundColor: colors.backgroundSecondary }]}>
        <ActivityIndicator size="small" color={colors.textMuted} />
      </View>
    )
  }

  return (
    <View style={[styles.container, containerStyle, { backgroundColor: colors.surface }]}>
      {isLoading && (
        <View style={[styles.loader, { backgroundColor: loaderOverlay }]}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
        </View>
      )}
      <WebView
        ref={webViewRef}
        source={source}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
        onLoadStart={() => {
          readyHtmlRef.current = null
          setIsLoading(true)
        }}
        onLoadEnd={() => {
          readyHtmlRef.current = htmlContent
          setIsLoading(false)
          applySelection()
        }}
        onMessage={async (event) => {
          const parsed = parseWebViewJsonObject(event.nativeEvent.data)
          if (parsed?.type === 'POINT_SELECT') {
            const pointId = parsed.pointId
            const coord = typeof parsed.coord === 'string' ? parsed.coord.trim() : null
            const point = typeof pointId === 'string' || typeof pointId === 'number'
              ? pointsById.get(String(pointId))
              : !enableClustering && coord
                ? safeTravelData.find((item) => item.coord === coord)
                : undefined
            if (point) {
              setSelectedPoint(point)
              onPointSelect?.(point.id)
            }
          } else if (parsed?.type === 'CLEAR_SELECTED_POINT') {
            setSelectedPoint(null)
          } else if (parsed?.type === 'OPEN_URL') {
            // Ссылка на статью/наш сайт — экран приложения, не Safari (#2135).
            await openNativeMapLink(parsed.url).catch(() => undefined)
          }
        }}
        scrollEnabled
      />
      <Modal
        visible={Boolean(selectedPoint)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedPoint(null)}
      >
        <View style={[styles.modalRoot, { backgroundColor: colors.background }]}>
          <MapPlaceBottomCard
            point={selectedPoint}
            userLocation={null}
            onClose={() => setSelectedPoint(null)}
            topInset={(insets?.top ?? 0) + LAYOUT.headerHeight}
            bottomInset={dockPx}
          />
          <ModalToastHost visible={Boolean(selectedPoint)} />
        </View>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  centered: { alignItems: 'center', justifyContent: 'center' },
  webview: { flex: 1, width: '100%' },
  loader: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  modalRoot: {
    flex: 1,
  },
})

export default TravelMap
