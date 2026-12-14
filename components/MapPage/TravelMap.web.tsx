import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Platform, Text, View, useWindowDimensions } from 'react-native'

import { useLeafletLoader } from '@/hooks/useLeafletLoader'
import { attachOsmPoiOverlay } from '@/utils/mapWebOverlays/osmPoiOverlay'
import { attachOsmCampingOverlay } from '@/utils/mapWebOverlays/osmCampingOverlay'
import { translate as i18nT } from '@/i18n'
import { useTheme, useThemedColors } from '@/hooks/useTheme'
import MapMarkers from './Map/MapMarkers'
import MarkerClusterGroup from './Map/MarkerClusterGroup'
import RouteLineLayer from './Map/RouteLineLayer'
import { createMapPopupComponent } from './Map/createMapPopupComponent'
import { useLeafletIcons } from './Map/useLeafletIcons'
import { useMapPopupKeyboardFocus } from './Map/useMapPopupKeyboardFocus'
import { EmbeddedLeafletZoomLabels } from './Map/EmbeddedLeafletZoomLabels'
import {
  DEFAULT_CENTER,
  calculatePopupPan,
  computeInitialView,
  extractTravelPoints,
  filterValidLatLngs,
  getPopupSize,
  ignoreTravelMapRuntimeError,
} from './Map/travelMapGeometry'
import { useDockReservePx } from '@/components/layout/bottomChromeInset'
import { LAYOUT } from '@/constants/layout'
import { normalizePoint } from '@/components/map-core/types'
import { getOsmTileUrl, getOsmTileCrossOrigin, OSM_PROXY_ATTRIBUTION, OSM_PROXY_MAX_ZOOM } from '@/config/mapWebLayers'
import type { Point } from './Map/types'
import type { TravelMapPointSelectionProps } from './Map/travelMapSelection'
const IS_WEB = Platform.OS === 'web'
const HIDDEN_DESCRIPTION = { display: 'none' } as const

// Встроенная (compact) travel-карта не должна перехватывать скролл страницы:
// колесо зумит только с зажатым Ctrl/Cmd, обычный скролл уходит странице.
function CtrlWheelZoom({ useMap }: { useMap: () => any }) {
  const map = useMap()
  useEffect(() => {
    if (!map?.scrollWheelZoom) return
    map.scrollWheelZoom.disable()
    const el = map.getContainer?.()
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) map.scrollWheelZoom.enable()
      else map.scrollWheelZoom.disable()
    }
    el.addEventListener('wheel', onWheel, { passive: true })
    return () => el.removeEventListener('wheel', onWheel)
  }, [map])
  return null
}

interface TravelMapProps extends TravelMapPointSelectionProps {
  travelData: any[]
  articleCaptionTravelId?: number
  compact?: boolean
  initialZoom?: number
  height?: number
  enableClustering?: boolean
  resizeTrigger?: number
  enableOverlays?: boolean
  showRouteLine?: boolean
  routeLineCoords?: [number, number][]
  routeLines?: Array<{ coords: [number, number][]; color?: string }>
}

export const TravelMap: React.FC<TravelMapProps> = ({
  travelData = [],
  articleCaptionTravelId,
  highlightedPoint,
  selectedPointId,
  onPointSelect,
  compact = false,
  initialZoom = 11,
  height,
  enableClustering = false,
  resizeTrigger,
  enableOverlays = false,
  showRouteLine = false,
  routeLineCoords: routeLineCoordsProp,
  routeLines: routeLinesProp,
}) => {
  const colors = useThemedColors()
  const dockPx = useDockReservePx()
  const themeContextValue = useTheme()
  const { width: viewportWidth } = useWindowDimensions()

  const safeTravelData = useMemo(
    () => (Array.isArray(travelData) ? travelData.map((item, i) => normalizePoint(item, i)) : []),
    [travelData],
  )

  const mapRef = useRef<any>(null)
  const containerRef = useRef<any>(null)
  const markerByCoordRef = useRef<Map<string, any>>(new Map())
  const highlightedMarkerRef = useRef<any>(null)
  const isClusterFocusPendingRef = useRef(false)
  const mountedRef = useRef(true)
  const [mapReady, setMapReady] = useState(false)
  const hintId = useId()
  const isArticleMap = articleCaptionTravelId != null
  const viewportLabel = isArticleMap ? i18nT('travel:components.MapPage.TravelMap.articleViewportLabel') : undefined
  useEffect(() => {
    const viewport = mapReady && isArticleMap ? mapRef.current?.getContainer() : null
    if (!viewport || !viewportLabel) return
    const attributes = { role: 'region', 'aria-label': viewportLabel, 'aria-describedby': hintId }
    const original = Object.entries(attributes).map(([key, value]) => {
      const previous = viewport.getAttribute(key)
      viewport.setAttribute(key, value)
      return [key, previous] as const
    })
    return () => original.forEach(([key, previous]) => {
      if (previous == null) viewport.removeAttribute(key)
      else viewport.setAttribute(key, previous)
    })
  }, [hintId, isArticleMap, mapReady, viewportLabel])
  // #3594 — same keyboard contract for article-map popups as on /map.
  useMapPopupKeyboardFocus(mapReady ? mapRef.current : null)
  const [markerRegistryVersion, setMarkerRegistryVersion] = useState(0)
  const overlayControllersRef = useRef<Map<string, any>>(new Map())
  const popupCleanupsRef = useRef<Set<() => void>>(new Set())

  // Сбрасываем кэш маркеров при смене данных ДО перерегистрации детьми через ref-колбэк,
  // иначе highlight-эффект достанет устаревший маркер и вызовет openPopup на снятом слое.
  const lastTravelDataRef = useRef(safeTravelData)
  if (lastTravelDataRef.current !== safeTravelData) {
    lastTravelDataRef.current = safeTravelData
    markerByCoordRef.current.clear()
  }

  useEffect(() => {
    mountedRef.current = true
    // Контейнеры стабильны на всё время жизни компонента — захватываем ссылки для cleanup.
    const popupCleanups = popupCleanupsRef.current
    const markerByCoord = markerByCoordRef.current
    const overlayControllers = overlayControllersRef.current
    return () => {
      mountedRef.current = false
      // Снимаем observer'ы/listener'ы открытых попапов до обнуления mapRef.
      popupCleanups.forEach((fn) => {
        try {
          fn()
        } catch {
          ignoreTravelMapRuntimeError()
        }
      })
      popupCleanups.clear()
      mapRef.current = null
      // Освобождаем ссылки на снятые Leaflet-слои/оверлеи, чтобы не держать их после unmount.
      markerByCoord.clear()
      overlayControllers.clear()
    }
  }, [])

  const clearHighlightedMarker = useCallback(() => {
    const marker = highlightedMarkerRef.current
    if (!marker) return
    highlightedMarkerRef.current = null
    try {
      marker.setZIndexOffset?.(0)
      const el = marker.getElement?.() || marker._icon
      if (el) {
        el.classList?.remove?.('metravel-travel-highlighted-marker')
        el.style.filter = ''
        el.style.transition = ''
      }
    } catch {
      ignoreTravelMapRuntimeError()
    }
  }, [])

  const { L, RL: rl, loading: leafletLoading, ready: leafletReady } = useLeafletLoader({
    enabled: IS_WEB,
    useIdleCallback: true,
  })

  const customIcons = useLeafletIcons(L)

  // Все точки маршрута (линии + маркеры) — для подгонки рамки и расчёта стартового вида.
  const allMapPoints = useMemo<[number, number][]>(() => {
    const points: [number, number][] = []
    if (Array.isArray(routeLinesProp) && routeLinesProp.length > 0) {
      for (const line of routeLinesProp) {
        if (Array.isArray(line?.coords)) points.push(...filterValidLatLngs(line.coords))
      }
    }
    if (Array.isArray(routeLineCoordsProp) && routeLineCoordsProp.length > 0) {
      points.push(...filterValidLatLngs(routeLineCoordsProp))
    }
    points.push(...extractTravelPoints(safeTravelData))
    return points
  }, [safeTravelData, routeLineCoordsProp, routeLinesProp])

  // Стартовый center/zoom считаем из bounds всех точек ДО первого рендера, чтобы
  // первый кадр уже показывал все маркеры в рамке (а не отдалённый zoom 11 по первой точке).
  const initialView = useMemo(
    () => computeInitialView(allMapPoints, DEFAULT_CENTER, initialZoom),
    [allMapPoints, initialZoom],
  )
  const center = initialView.center

  const hintCenter = useMemo(() => ({ lat: center[0], lng: center[1] }), [center])

  const PopupComponent = useMemo(() => {
    if (!rl) return null
    return createMapPopupComponent({
      colors,
      themeContextValue,
      userLocation: null,
      articleCaptionTravelId,
      compactLayout: compact,
      // Desktop: split-layout закрепляет фото хедером и скроллит низ под ним, бокс держится
      // в CSS-cap (как на /map). На мобиле compact===true → popupSplit=false (там
      // fullscreenOnMobile overlay), поведение не меняется.
      popupSplit: !compact,
      fullscreenOnMobile: true,
      fullscreenTopInset: LAYOUT.headerHeight,
      fullscreenBottomInset: dockPx,
    })
  }, [articleCaptionTravelId, colors, compact, dockPx, rl, themeContextValue])

  const handlePopupOpen = useCallback((e: any) => {
    const popupEl: HTMLElement | null = e?.popup?.getElement?.()
    const map = mapRef.current
    const mapEl: HTMLElement | null = map?.getContainer?.()
    if (!popupEl || !mapEl || typeof window === 'undefined') return

    // Cap the popup to the embedded map's OWN height (не 100dvh окна): на странице
    // путешествия карта — невысокая секция, иначе карточка вырастает выше карты и её
    // верх (ФОТО) обрезается краем контейнера.
    const mapBoxHeight = mapEl.getBoundingClientRect().height
    if (mapBoxHeight > 0) {
      popupEl.style.setProperty('--metravel-popup-max-h', `${Math.max(240, Math.round(mapBoxHeight - 32))}px`)
    }

    const run = () => {
      try {
        const { dx, dy } = calculatePopupPan(popupEl, mapEl)
        if (!dx && !dy) return
        map?.panBy?.([dx, dy], { animate: true, duration: 0.35 } as any)
      } catch {
        ignoreTravelMapRuntimeError()
      }
    }

    let rafId = 0
    const scheduleRun = () => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        rafId = requestAnimationFrame(run)
      })
    }
    scheduleRun()

    let resizeObserver: ResizeObserver | null = null
    let cleanupTimer: ReturnType<typeof setTimeout> | null = null
    const cleanup = () => {
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
      resizeObserver?.disconnect()
      resizeObserver = null
      if (cleanupTimer) {
        clearTimeout(cleanupTimer)
        cleanupTimer = null
      }
      map?.off?.('popupclose', cleanup)
      // Снимаем себя из набора активных cleanup'ов — чтобы unmount не дёргал повторно.
      popupCleanupsRef.current.delete(cleanup)
    }
    // Регистрируем cleanup, чтобы гарантированно снять observer/listener при unmount карты,
    // если попап не успел закрыться (popupclose) до размонтирования.
    popupCleanupsRef.current.add(cleanup)

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => scheduleRun())
      resizeObserver.observe(popupEl)
      const popupContentEl = popupEl.querySelector('.leaflet-popup-content')
      if (popupContentEl instanceof HTMLElement) resizeObserver.observe(popupContentEl)
    }

    map?.on?.('popupclose', cleanup)
    cleanupTimer = setTimeout(cleanup, 1000)
  }, [])

  const popupProps = useMemo(() => {
    const { maxWidth, minWidth, autoPanPaddingTopLeft, autoPanPaddingBottomRight } = getPopupSize(
      viewportWidth,
      compact,
    )
    return {
      autoPan: true,
      closeOnClick: false,
      keepInView: true,
      className: 'metravel-place-popup',
      maxWidth,
      minWidth,
      autoPanPaddingTopLeft,
      autoPanPaddingBottomRight,
      eventHandlers: { popupopen: handlePopupOpen },
    }
  }, [compact, handlePopupOpen, viewportWidth])

  const routeLineCoords = useMemo<[number, number][]>(() => {
    if (!showRouteLine) return []
    if (Array.isArray(routeLineCoordsProp) && routeLineCoordsProp.length >= 2) {
      return filterValidLatLngs(routeLineCoordsProp)
    }
    if (safeTravelData.length < 2) return []
    return extractTravelPoints(safeTravelData)
  }, [showRouteLine, routeLineCoordsProp, safeTravelData])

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
    if (routeLineCoords.length >= 2) return [{ coords: routeLineCoords }]
    return []
  }, [showRouteLine, routeLineCoords, routeLinesProp])

  const hasRenderableMapData = safeTravelData.length > 0 || normalizedRouteLines.length > 0

  useEffect(() => {
    isClusterFocusPendingRef.current = Boolean(enableClustering && highlightedPoint)
  }, [enableClustering, highlightedPoint])

  useEffect(() => {
    if (!mapRef.current) return
    if (enableClustering || !highlightedPoint) {
      clearHighlightedMarker()
      return
    }
    try {
      const marker = markerByCoordRef.current.get(highlightedPoint.coord)
      if (marker) {
        const map = mapRef.current
        if (typeof map.setView === 'function') {
          map.setView(marker.getLatLng(), 14, { animate: true })
        }
        if (highlightedMarkerRef.current !== marker) clearHighlightedMarker()
        highlightedMarkerRef.current = marker
        marker.setZIndexOffset?.(1000)
        const el = marker.getElement?.() || marker._icon
        if (el) {
          el.classList?.add?.('metravel-travel-highlighted-marker')
          el.style.transition = 'filter 160ms ease, opacity 160ms ease'
          el.style.filter = 'drop-shadow(0 12px 18px rgba(15,23,42,0.32)) saturate(1.18) brightness(1.08)'
        }
      }
    } catch (err) {
      console.warn('[TravelMap] Failed to highlight point:', err)
    }
  }, [clearHighlightedMarker, enableClustering, highlightedPoint, markerRegistryVersion])

  useEffect(() => {
    if (!IS_WEB || !mapRef.current || resizeTrigger === undefined) return
    const map = mapRef.current
    const invalidate = () => {
      try {
        map?.invalidateSize?.({ animate: true, pan: false })
      } catch {
        ignoreTravelMapRuntimeError()
      }
    }
    const rafId =
      typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(invalidate) : undefined
    const timer = setTimeout(invalidate, 300)
    return () => {
      if (rafId !== undefined) cancelAnimationFrame(rafId)
      clearTimeout(timer)
    }
  }, [resizeTrigger])

  useEffect(() => {
    if (!mapReady || !mapRef.current) return
    const map = mapRef.current
    const invalidate = () => {
      try {
        map?.invalidateSize?.({ animate: false, pan: false })
      } catch {
        ignoreTravelMapRuntimeError()
      }
    }
    invalidate()
    const timer = setTimeout(invalidate, 200)
    return () => clearTimeout(timer)
  }, [mapReady])

  // Синхронная подгонка карты под рамку всех точек. Вызывается из whenReady (первый кадр),
  // при смене данных и при resizeTrigger (раскрытие секции/ресайз) — без setTimeout(300),
  // чтобы маркеры не оставались вне вьюпорта.
  const fitToBounds = useCallback(() => {
    const map = mapRef.current
    if (!map || !L || typeof map.fitBounds !== 'function') return
    if (allMapPoints.length === 0) return
    try {
      if (allMapPoints.length === 1) {
        // Единственная точка — fitBounds дал бы нулевую рамку; центрируем с разумным зумом.
        map.setView(L.latLng(allMapPoints[0][0], allMapPoints[0][1]), initialZoom, {
          animate: false,
        })
        return
      }
      const leafletPoints = allMapPoints.map(([lat, lng]) => L.latLng(lat, lng))
      const bounds = L.latLngBounds(leafletPoints)
      map.fitBounds(bounds.pad(0.15), { animate: false, maxZoom: 15 })
    } catch {
      ignoreTravelMapRuntimeError()
    }
  }, [L, allMapPoints, initialZoom])

  useEffect(() => {
    if (!mapReady) return
    // A card can open/resize the collapsed map in the same commit that asks the
    // cluster plugin to reveal its marker. Re-fitting all points would hide it.
    if (isClusterFocusPendingRef.current) return
    // resizeTrigger в зависимостях: после ресайза/повторного раскрытия секции
    // карта перецентрируется на bounds (invalidateSize-эффект уже пересчитал размер).
    fitToBounds()
  }, [mapReady, fitToBounds, resizeTrigger])

  useEffect(() => {
    if (!IS_WEB || !mapReady || !mapRef.current || !L) return
    if (!enableOverlays || compact) return

    const map = mapRef.current
    const controllers = overlayControllersRef.current

    const removeAll = () => {
      controllers.forEach((controller) => {
        try {
          controller.stop?.()
          if (controller.layer && map) map.removeLayer(controller.layer)
        } catch {
          ignoreTravelMapRuntimeError()
        }
      })
      controllers.clear()
    }
    removeAll()

    try {
      const poi = attachOsmPoiOverlay(L, map, {
        maxAreaKm2: 2500,
        debounceMs: 700,
        categories: ['attractions', 'viewpoints', 'culture'],
      })
      if (poi?.layer) {
        poi.layer.addTo(map)
        controllers.set('osm-poi', poi)
        poi.start()
      }
    } catch {
      ignoreTravelMapRuntimeError()
    }

    try {
      const camping = attachOsmCampingOverlay(L, map, { maxAreaKm2: 2500, debounceMs: 700 })
      if (camping?.layer) {
        camping.layer.addTo(map)
        controllers.set('osm-camping', camping)
        camping.start()
      }
    } catch {
      ignoreTravelMapRuntimeError()
    }

    return removeAll
  }, [mapReady, L, enableOverlays, compact])

  const mapHeight = height || (compact ? 400 : 600)
  const mapBorderRadius = compact ? 12 : 16
  const mapContainerStyle = useMemo(
    () => ({ height: mapHeight, borderRadius: mapBorderRadius, backgroundColor: colors.backgroundSecondary }),
    [colors.backgroundSecondary, mapBorderRadius, mapHeight],
  )

  const handleMarkerInstance = useCallback((coord: any, marker: any) => {
    try {
      const key = String(coord ?? '').trim()
      if (!key) return
      const previousMarker = markerByCoordRef.current.get(key)
      if (marker) {
        if (previousMarker === marker) return
        markerByCoordRef.current.set(key, marker)
      } else {
        if (!previousMarker) return
        markerByCoordRef.current.delete(key)
      }
      if (mountedRef.current) setMarkerRegistryVersion((version) => version + 1)
    } catch {
      ignoreTravelMapRuntimeError()
    }
  }, [])

  const handleMarkerClick = useCallback((point: Point) => {
    if (point.id != null) onPointSelect?.(point.id)
  }, [onPointSelect])

  const handleClusteredMarkerClick = useCallback((
    point: Point,
    _coords: { lat: number; lng: number },
    marker?: { openPopup?: () => void },
  ) => {
    handleMarkerClick(point)
    marker?.openPopup?.()
  }, [handleMarkerClick])
  const routePointSelection = useMemo(
    () => ({ selectedPointId, highlightedPoint }),
    [selectedPointId, highlightedPoint],
  )

  if (!leafletReady || leafletLoading) {
    return (
      <View style={[styles.mapContainer, mapContainerStyle, styles.loadingContainer]}>
        <ActivityIndicator size="large" color={colors.primaryDark} />
      </View>
    )
  }

  if (!hasRenderableMapData) {
    return (
      <View style={[styles.mapContainer, mapContainerStyle, styles.emptyContainer]}>
        <ActivityIndicator size="small" color={colors.textMuted} />
      </View>
    )
  }

  if (!L || !rl) return null

  const { MapContainer, TileLayer } = rl
  if (!MapContainer || !TileLayer) return null

  return (
    <View
      ref={containerRef}
      style={[styles.mapContainer, mapContainerStyle]}
      testID="travel-map"
    >
      {isArticleMap && (
        <View nativeID={hintId} testID="travel-map-keyboard-hint" style={HIDDEN_DESCRIPTION}>
          <Text>{i18nT('travel:components.MapPage.TravelMap.articleViewportKeyboardHint')}</Text>
        </View>
      )}
      <MapContainer
        center={center}
        zoom={initialView.zoom}
        maxZoom={enableClustering ? OSM_PROXY_MAX_ZOOM : undefined}
        style={{ width: '100%', height: '100%', minHeight: mapHeight }}
        zoomControl
        scrollWheelZoom={!compact}
        dragging
        ref={(map: any) => {
          if (!mountedRef.current) return
          if (map && !mapRef.current) mapRef.current = map
        }}
        whenReady={() => {
          if (!mountedRef.current) return
          // ref-колбэк react-leaflet обычно вызывается до whenReady, но подстрахуемся:
          // если mapRef ещё не установлен, откладываем флаг на кадр, иначе эффекты по
          // mapReady тихо выйдут на `!mapRef.current` и не перезапустятся (карта без fitBounds).
          if (mapRef.current) {
            // Подгоняем рамку синхронно на первом кадре, чтобы маркеры сразу были видны.
            fitToBounds()
            setMapReady(true)
          } else if (typeof requestAnimationFrame !== 'undefined') {
            requestAnimationFrame(() => {
              if (mountedRef.current && mapRef.current) {
                fitToBounds()
                setMapReady(true)
              }
            })
          } else {
            setMapReady(true)
          }
        }}
      >
        <TileLayer
          url={getOsmTileUrl()}
          attribution={OSM_PROXY_ATTRIBUTION}
          maxZoom={OSM_PROXY_MAX_ZOOM}
          crossOrigin={getOsmTileCrossOrigin()}
          keepBuffer={4}
          updateWhenZooming={false}
          updateWhenIdle={false}
          fadeAnimation
        />

        <EmbeddedLeafletZoomLabels map={mapReady ? mapRef.current : null} />
        {compact && rl.useMap && <CtrlWheelZoom useMap={rl.useMap} />}

        {showRouteLine &&
          rl.useMap &&
          normalizedRouteLines.map((routeLine, index) => (
            <RouteLineLayer
              key={`route-line-${index}-${routeLine.coords.length}`}
              routeLineCoords={routeLine.coords}
              routeColor={routeLine.color}
              colors={colors}
              useMap={rl.useMap}
              L={L}
            />
          ))}

        {customIcons?.meTravel && safeTravelData.length > 0 && !enableClustering && PopupComponent && (
          <MapMarkers
            points={safeTravelData}
            icon={customIcons.meTravel}
            Marker={rl.Marker}
            Popup={rl.Popup}
            PopupContent={PopupComponent}
            popupProps={popupProps}
            onMarkerClick={handleMarkerClick}
            hintCenter={hintCenter}
            useMap={rl.useMap}
            onMarkerInstance={handleMarkerInstance}
          />
        )}

        {customIcons?.meTravel && safeTravelData.length > 0 && enableClustering && PopupComponent && (
          <MarkerClusterGroup
            L={L}
            points={safeTravelData}
            Popup={rl.Popup}
            PopupContent={PopupComponent}
            popupProps={popupProps}
            markerIcon={customIcons.meTravel}
            hintCenter={hintCenter}
            onMarkerClick={handleClusteredMarkerClick}
            useMap={rl.useMap}
            routePointSelection={routePointSelection}
          />
        )}
      </MapContainer>
    </View>
  )
}

const styles: any = {
  mapContainer: {
    width: '100%',
    overflow: IS_WEB ? 'visible' : 'hidden',
    position: 'relative',
  },
  loadingContainer: { alignItems: 'center', justifyContent: 'center' },
  emptyContainer: { alignItems: 'center', justifyContent: 'center' },
}
