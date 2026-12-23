import { MAP_COMPACT_PANE_MAX_WIDTH } from '@/constants/mapDefaults'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type ViewInstance, Platform, StyleSheet, View } from 'react-native'
import { usePathname } from 'expo-router'

import { CoordinateConverter } from '@/utils/coordinateConverter'
import { useTheme, useThemedColors, type ThemedColors } from '@/hooks/useTheme'
import { isValidCoordinate } from '@/utils/coordinateValidator'
import { DEFAULT_MAP_CENTER } from '@/constants/mapConfig'
import { useDockReservePx } from '@/components/layout/bottomChromeInset'
import { LAYOUT } from '@/constants/layout'
import { createMapPopupComponent } from './Map/createMapPopupComponent'
import { useUserLocationSignal } from './Map/userLocationSignal'
import { useBottomSheetStore } from '@/stores/bottomSheetStore'
import { useMapPanelStore } from '@/stores/mapPanelStore'
import { resolveRoutingApiKey } from '@/utils/routingApiKey'
import type { MapMode, MapMovePayload, MapProps, Point } from './Map/types'
import { strToLatLng } from './Map/utils'

import { useMapCleanup } from '@/components/MapPage/Map/useMapCleanup'
import { useLeafletIcons } from './Map/useLeafletIcons'
import { useMapInstance } from './Map/useMapInstance'
import { useMapApi } from './Map/useMapApi'
import MapControls from './Map/MapControls'
import {
  MapLoadingOverlay,
  MapWebBackground,
  MapWebLeafletCanvas,
  NoPointsMessage,
} from './Map/MapWebCanvas'

import { useLeafletLoader } from '@/hooks/useLeafletLoader'
import { useMapPopupAutoPan } from './Map/useMapPopupAutoPan'
import { useMapPopupKeyboardFocus } from './Map/useMapPopupKeyboardFocus'
import { useMapPlaceRequestMarkers } from './Map/useMapPlaceRequestMarkers.web'
import { useMapRenderData } from './Map/useMapRenderData'
import { getMapFitBoundsPadding, readMapSheetReserve, useStablePadding } from './Map/mapFitBoundsPadding'
import { useMapWebLayoutEffects } from './Map/useMapWebLayoutEffects'
import {
  buildRouteLineLatLngObjects,
  getCircleCenter,
  getHintCenterLatLng,
  getSafeCenter,
  normalizeLngLatWithHint as normalizeLngLatWithHintHelper,
} from './Map/mapWebGeometry'
import {
  beginProgrammaticMapMove,
  isProgrammaticMapMoveActive,
  noteUserMapGesture,
} from './Map/programmaticMoveSignal'

type ReactLeafletNS = typeof import('react-leaflet')

const ORS_API_KEY = resolveRoutingApiKey()
const IS_WEB = Platform.OS === 'web'
const DEFAULT_ZOOM = 11
const DEFAULT_MAX_ZOOM = 18
const MARKER_ZOOM_TARGET = 14
const MARKER_REOPEN_TIMEOUT_MS = 500
// Touch tap → synthesized map `click` arrives a few ms after the marker/cluster
// tap. Suppress background-tap dismissal within this window.
const MARKER_TAP_GUARD_MS = 350
// Vertical shift so a selected point is not hidden behind MapPlaceBottomCard when
// no zoom is applied. Approximates the mobile card height + breathing room.
const MOBILE_CARD_OFFSET_PX = 200
const FALLBACK_COORDINATES = DEFAULT_MAP_CENTER

type Props = MapProps

/**
 * Базовая подложка карты всегда светлая (обычный цвет), независимо от темы
 * приложения — по требованию пользователя. Хелпер сохранён для совместимости и
 * всегда возвращает false; тёмными остаются только панели/контролы/маркеры.
 */
export const shouldUseDarkMapTiles = (_theme?: string | null) => false

function safeInvoke(fn: (() => void) | undefined) {
  if (!fn) return
  try {
    fn()
  } catch {
    ignoreOptionalMapRuntimeError()
  }
}

function ignoreOptionalMapRuntimeError() {
  return
}

function getViewportWidth(): number | null {
  if (typeof window === 'undefined' || !Number.isFinite(window.innerWidth)) return null
  return window.innerWidth
}

const MapControlsReactive: React.FC<
  Omit<React.ComponentProps<typeof MapControls>, 'bottomOffset'>
> = (props) => {
  const bottomOffset = useBottomSheetStore((state) => state.getControlsBottomOffset())
  return <MapControls {...props} bottomOffset={bottomOffset} />
}

export const getMarkerFocusPlan = ({
  currentZoom,
  maxZoom,
  bottomSheetState,
}: {
  currentZoom: number
  maxZoom: number
  bottomSheetState: 'collapsed' | 'quarter' | 'half' | 'seventy' | 'full'
}) => {
  const safeCurrentZoom = Number.isFinite(currentZoom) ? currentZoom : DEFAULT_ZOOM
  const safeMaxZoom = Number.isFinite(maxZoom) ? maxZoom : DEFAULT_MAX_ZOOM
  return {
    shouldCollapseSheet: bottomSheetState !== 'collapsed',
    targetZoom: Math.min(Math.max(safeCurrentZoom + 2, MARKER_ZOOM_TARGET), safeMaxZoom || DEFAULT_MAX_ZOOM),
    shouldSkipZoom: safeCurrentZoom >= MARKER_ZOOM_TARGET,
  }
}

const MapPageComponent: React.FC<Props> = (props) => {
  const dockPx = useDockReservePx()
  const {
    travel = { data: [] },
    initialResultsSettled = true,
    routeResultsConfirmed = false,
    urlSelectedPlace,
    coordinates,
    // Intentionally NOT defaulted: trust is explicit and undefined fails closed.
    coordinatesAreFallback,
    userLocation: providedUserLocation,
    onRequestUserLocation,
    routePoints,
    fullRouteCoords,
    onMapClick,
    mode,
    transportMode,
    rebuildRevision,
    publishRouteResult,
    setRouteDistance,
    setRouteDuration,
    setFullRouteCoords,
    setRouteElevationStats,
    setRoutingLoading,
    setRoutingError,
    radius,
    showRadiusCircle = true,
    mapClusterFilters,
    categoryFilterUnresolved = false,
    onUserLocationChange,
    onMapMove,
    hideFloatingControls = false,
    onMarkerSelect,
    onMarkerOpened,
    onMapBackgroundTap,
    suppressLeafletPopupOnSelect = false,
    pointsOnly = false,
    pointSetViewportKey = null,
  } = props
  // Через ref: телеметрия не должна менять identity handleMarkerZoom и слоёв маркеров.
  const onMarkerOpenedRef = useRef(onMarkerOpened)
  onMarkerOpenedRef.current = onMarkerOpened

  const pathname = usePathname()
  const isPrimaryMap = IS_WEB && /^\/map\/?$/.test(pathname)
  const { L, RL: rl, loading: leafletLoading, error: leafletError, ready: leafletReady } =
    useLeafletLoader({
      enabled: IS_WEB,
      // The primary map needs its engine for the first real view. The loader
      // still waits for CSS, and the base layer waits for the settled fit.
      useIdleCallback: !isPrimaryMap,
      fallbackDelay: isPrimaryMap ? 0 : 300,
    })

  const [showInitialLoader, setShowInitialLoader] = useState(!IS_WEB)
  const [errors, setErrors] = useState<any>({ routing: false })
  const [disableFitBounds] = useState(false)
  const [mapInstance, setMapInstance] = useState<any>(null)
  const [initialViewReady, setInitialViewReady] = useState(false)
  // True while a Leaflet marker popup is open. Freezes the server-cluster refetch
  // (useMapClusters) for the duration: a marker tap flies/zooms the map, which
  // would otherwise change the viewport bbox/zoom → refetch clusters → REMOUNT the
  // markers → destroy the just-opened popup ("opens then instantly closes"). Keeping
  // the cluster data stable while a popup is open keeps its marker mounted. Clusters
  // catch up to the settled viewport on popupclose.
  const [isPopupOpen, setIsPopupOpen] = useState(false)

  // Current Leaflet zoom kept in a ref (not state): it is only read as a fallback
  // inside imperative marker/cluster tap handlers when `map.getZoom()` is
  // unavailable. Storing it in state re-rendered the whole map tree on every
  // zoomend (freeze on zoom). The ref is updated by MapLogicComponent's
  // syncZoomFromMap via the `setMapZoom` prop below.
  const mapZoomRef = useRef<number>(DEFAULT_ZOOM)
  const wrapperRef = useRef<ViewInstance | null>(null)
  const setMapZoom = useCallback((zoom: number) => {
    if (!Number.isFinite(zoom)) return

    mapZoomRef.current = zoom
    const wrapperNode = wrapperRef.current as unknown as {
      setAttribute?: (name: string, value: string) => void
    } | null
    wrapperNode?.setAttribute?.('data-map-zoom', String(zoom))
  }, [])

  useEffect(() => {
    if (!IS_WEB) return

    const wrapperNode = wrapperRef.current as unknown as {
      setAttribute?: (name: string, value: string) => void
    } | null
    wrapperNode?.setAttribute?.('data-map-zoom', String(mapZoomRef.current))
  }, [])

  const markerByCoordRef = useRef<Map<string, any>>(new Map())
  const markerReopenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Timestamp of the last marker/cluster tap. A touch tap synthesizes a map
  // `click` (Leaflet's deprecated `tap` handler) that would otherwise fire
  // `onMapBackgroundTap` and dismiss the freshly-selected place card. We ignore
  // background taps within this window after a marker/cluster tap.
  const lastMarkerTapAtRef = useRef(0)

  const colors = useThemedColors()
  useMapPlaceRequestMarkers({
    leaflet: L,
    map: mapInstance,
    layer: isPrimaryMap ? props.placeRequestsLayer : undefined,
    ready: initialViewReady,
    accent: colors.dangerDark,
    foreground: colors.surface,
  })
  const themeContextValue = useTheme()
  const styles = useMemo(() => getStyles(colors), [colors])
  // #2451 — no bottom-sheet subscriptions here: a sheet snap used to re-render the
  // whole map tree. Its height/state are read via getState() inside the handlers.
  const requestBottomSheetCollapse = useMapPanelStore((s) => s.requestCollapse)

  useEffect(() => {
    if (IS_WEB) return
    const timeout = setTimeout(() => setShowInitialLoader(false), 0)
    return () => clearTimeout(timeout)
  }, [])

  const mapContainerStyle = useMemo(() => {
    const base = StyleSheet.flatten(styles.map as any) as any
    if (!IS_WEB) return base
    return { ...(base || {}), position: 'relative', zIndex: 1 }
  }, [styles.map])

  const safeCoordinates = useMemo(() => {
    const source = coordinates && typeof coordinates === 'object' ? coordinates : FALLBACK_COORDINATES
    const zoomValue = (source as any)?.zoom
    const latCandidate = Number((source as any)?.latitude)
    const lngCandidate = Number((source as any)?.longitude)
    const hasValidLatLng = isValidCoordinate(latCandidate, lngCandidate)
    return {
      latitude: hasValidLatLng ? latCandidate : FALLBACK_COORDINATES.latitude,
      longitude: hasValidLatLng ? lngCandidate : FALLBACK_COORDINATES.longitude,
      zoom: Number.isFinite(zoomValue) ? zoomValue : DEFAULT_ZOOM,
    }
  }, [coordinates])

  const mapRef = useRef<any>(null)
  const hasInitializedRef = useRef(false)
  const lastModeRef = useRef<MapMode | null>(null)
  const savedMapViewRef = useRef<{ center: [number, number]; zoom: number } | null>(null)
  const lastAutoFitKeyRef = useRef<string | null>(null)

  const { mapInstanceKeyRef, mapContainerIdRef } = useMapCleanup()

  useEffect(() => {
    return () => {
      mapRef.current = null
      if (markerReopenTimerRef.current) {
        clearTimeout(markerReopenTimerRef.current)
        markerReopenTimerRef.current = null
      }
    }
  }, [])

  // #2450 — server total of the active radius query: the radius auto-fit tightens
  // to the loaded points only when they are the whole result set.
  const travelsTotal = typeof travel?.total === 'number' ? travel.total : null
  const travelData = useMemo(
    () => (Array.isArray(travel?.data) ? travel.data : []),
    [travel?.data],
  )

  const {
    canRenderMap,
    centerOnUserLocation,
    coordinatesLatLng,
    filterCenter,
    filteredTravelData,
    radiusInMeters,
    userLocationLatLng,
  } = useMapRenderData({
    travelData,
    safeCoordinates,
    coordinates,
    providedUserLocation,
    coordinatesAreFallback,
    mapRef,
    markerByCoordRef,
    onUserLocationChange,
    onRequestUserLocation,
    mode,
    radius,
    pointsOnly,
    leafletReady,
    leafletRuntimeReady: Boolean(L && rl),
  })
  const travelMarkerOpacity = mode === 'route' ? 0.7 : 1

  const handleMarkerZoom = useCallback(
    (point: Point, coords: { lat: number; lng: number }, clickedMarker?: any) => {
      const map = mapRef.current
      if (!map) return
      if (!isValidCoordinate(coords.lat, coords.lng)) return

      // Record the marker tap so the synthesized map `click` (touch `tap` handler)
      // does not dismiss the card we are about to open.
      lastMarkerTapAtRef.current = Date.now()
      // Self-induced motion: the cluster viewport snapshot must ignore the
      // moveend/zoomend this pan/zoom fires (avoids mid-animation cluster churn).
      beginProgrammaticMapMove()

      const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : mapZoomRef.current
      const maxZoom = typeof map.getMaxZoom === 'function' ? map.getMaxZoom() : DEFAULT_MAX_ZOOM
      const focusPlan = getMarkerFocusPlan({
        currentZoom,
        maxZoom,
        // The sheet is /map's alone: a surface without one neither reads nor collapses it (#3428).
        bottomSheetState: isPrimaryMap ? useBottomSheetStore.getState().state : 'collapsed',
      })

      if (focusPlan.shouldCollapseSheet) requestBottomSheetCollapse()

      // #2908: одно событие на тап по маркеру, только если хост (экран /map) подписался;
      // способ показа — карточка (mobile web) или попап.
      onMarkerOpenedRef.current?.(point, suppressLeafletPopupOnSelect ? 'card' : 'popup')

      // #207 — mobile-web: surface the point as a bottom card instead of the
      // anchored Leaflet popup. We still pan/zoom toward the point (below) so the
      // marker is not hidden behind the card, but never call openPopup().
      if (suppressLeafletPopupOnSelect) {
        onMarkerSelect?.(point)
        // Close any popup that another path might have opened.
        safeInvoke(() => map?.closePopup?.())
        // Cancel any in-flight cluster-zoom animation so our move wins cleanly.
        safeInvoke(() => map?.stop?.())
        try {
          if (focusPlan.shouldSkipZoom) {
            // Already zoomed in enough (e.g. right after a cluster expand): don't
            // re-zoom, but still center the point with an upward offset so the
            // marker is not hidden behind MapPlaceBottomCard.
            const target = [coords.lat, coords.lng] as [number, number]
            if (typeof map.project === 'function' && typeof map.unproject === 'function') {
              const projected = map.project(target, currentZoom)
              projected.y += MOBILE_CARD_OFFSET_PX / 2
              const shifted = map.unproject(projected, currentZoom)
              map.panTo(shifted, { animate: true, duration: 0.3 } as any)
            } else if (typeof map.panTo === 'function') {
              map.panTo(target, { animate: true, duration: 0.3 } as any)
            }
            return
          }
          if (typeof map.flyTo === 'function') {
            map.flyTo([coords.lat, coords.lng], focusPlan.targetZoom, {
              animate: true,
              duration: 0.35,
            } as any)
          } else if (typeof map.setView === 'function') {
            map.setView([coords.lat, coords.lng], focusPlan.targetZoom, { animate: true } as any)
          }
        } catch {
          ignoreOptionalMapRuntimeError()
        }
        return
      }

      if (clickedMarker) {
        safeInvoke(() => clickedMarker.openPopup?.())
        return
      }

      const markerKey = String(point?.coord ?? '').trim()
      const resolveMarker = () =>
        markerByCoordRef.current.get(markerKey) ??
        markerByCoordRef.current.get(CoordinateConverter.toString(coords)) ??
        clickedMarker

      if (focusPlan.shouldSkipZoom) {
        safeInvoke(() => resolveMarker()?.openPopup?.())
        return
      }

      let reopened = false
      const reopenTimerRef = markerReopenTimerRef
      if (reopenTimerRef.current) {
        clearTimeout(reopenTimerRef.current)
        reopenTimerRef.current = null
      }

      const reopenPopup = () => {
        if (reopenTimerRef.current) {
          clearTimeout(reopenTimerRef.current)
          reopenTimerRef.current = null
        }
        if (reopened) return
        reopened = true
        safeInvoke(() => map?.off?.('moveend', reopenPopup))
        // Bail out if the map was torn down / replaced since scheduling.
        if (mapRef.current !== map) return
        safeInvoke(() => resolveMarker()?.openPopup?.())
      }

      if (typeof map.once === 'function') {
        safeInvoke(() => map.once('moveend', reopenPopup))
        reopenTimerRef.current = setTimeout(reopenPopup, MARKER_REOPEN_TIMEOUT_MS)
      }

      try {
        if (typeof map.flyTo === 'function') {
          map.flyTo([coords.lat, coords.lng], focusPlan.targetZoom, {
            animate: true,
            duration: 0.35,
          } as any)
        } else if (typeof map.setView === 'function') {
          map.setView([coords.lat, coords.lng], focusPlan.targetZoom, { animate: true } as any)
        }
      } catch {
        ignoreOptionalMapRuntimeError()
      }
    },
    [isPrimaryMap, onMarkerSelect, requestBottomSheetCollapse, suppressLeafletPopupOnSelect],
  )

  const applyUserZoom = useCallback((direction: 'in' | 'out') => {
    safeInvoke(() => {
      const map = mapRef.current
      if (!map) return
      // #2790 — жест отменяет ещё не доигравший авто-фит. Иначе zoomOut
      // вычитает единицу из цели фита, а data-map-zoom ещё показывает старт.
      noteUserMapGesture(map)
      map.stop?.()
      if (direction === 'in') map.zoomIn?.()
      else map.zoomOut?.()
    })
  }, [])
  const handleZoomIn = useCallback(() => applyUserZoom('in'), [applyUserZoom])
  const handleZoomOut = useCallback(() => applyUserZoom('out'), [applyUserZoom])

  // Stable identity so React.memo(MarkerClusterGroup) can actually skip re-renders
  // on zoom/pan — an inline closure here would change every render and force the
  // cluster layer to re-evaluate (and previously rebuild) its markers.
  const handleMarkerInstance = useCallback((coord: string, marker: any | null) => {
    if (marker) {
      markerByCoordRef.current.set(coord, marker)
    } else {
      markerByCoordRef.current.delete(coord)
    }
  }, [])

  // Stamped by MarkerClusterGroup on a cluster tap so the synthesized map `click`
  // (touch `tap` handler) does not immediately dismiss the mobile place card.
  const handleClusterTap = useCallback(() => {
    lastMarkerTapAtRef.current = Date.now()
  }, [])

  useEffect(() => {
    if (!errors?.routing) return
    const msg = typeof errors.routing === 'string' ? errors.routing : String(errors.routing)
    const normalized = msg.trim()
    if (!normalized) return
    if (normalized.toLowerCase().includes('signal is aborted')) return

    const shouldWarn = errors.routingCode === 'rate_limit'
    try {
      if (shouldWarn) console.warn('[Map] Routing:', normalized)
      else console.error('[Map] Routing error:', normalized)
    } catch {
      // ignore console invocation failures in restricted runtimes
    }
  }, [errors?.routing, errors?.routingCode])

  const customIcons = useLeafletIcons(L)
  const handleInitialViewReady = useCallback(() => {
    // Monotonic for this MapContainer instance: later loading/refetch states must
    // never detach an already-mounted base layer or recreate overlay controllers.
    setInitialViewReady(true)
  }, [])
  // Базовая подложка карты всегда светлая (обычный цвет), даже в тёмной теме UI.
  const { leafletBaseLayerRef, leafletOverlayLayersRef, leafletControlRef, weatherProvenance } = useMapInstance({
    map: mapInstance,
    L,
    layerStartupReady: initialViewReady,
  })

  // Expose marker index for MapUiApi.openPopupForCoord
  useEffect(() => {
    try {
      leafletControlRef.markerByCoord = markerByCoordRef.current
    } catch {
      ignoreOptionalMapRuntimeError()
    }
  }, [leafletControlRef])

  useMapApi({
    map: mapInstance,
    L,
    onMapUiApiReady: props.onMapUiApiReady,
    travelData: filteredTravelData,
    userLocation: userLocationLatLng,
    routePoints,
    leafletBaseLayerRef,
    leafletOverlayLayersRef,
    leafletControlRef,
    weatherProvenance,
    onRequestUserLocationFocus: centerOnUserLocation,
  })

  // F-49 — report the map center (debounced) on pan/zoom end so the controller
  // can offer "Search this area". We skip near-identical centers to avoid churn.
  const onMapMoveRef = useRef(onMapMove)
  useEffect(() => {
    onMapMoveRef.current = onMapMove
  }, [onMapMove])

  useEffect(() => {
    if (!IS_WEB) return
    const map = mapInstance
    if (!map || typeof map.on !== 'function') return

    let timer: ReturnType<typeof setTimeout> | null = null
    let lastSent: { lat: number; lng: number; zoom: number } | null = null
    let userGesturePending = false

    const emit = () => {
      try {
        const center = map.getCenter?.()
        const lat = Number(center?.lat)
        const lng = Number(center?.lng)
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
        const bounds = map.getBounds?.()
        const southWest = bounds?.getSouthWest?.()
        const northEast = bounds?.getNorthEast?.()
        const zoom = Number(map.getZoom?.())
        // Зум входит в сравнение: кнопки +/- меняют масштаб вокруг центра, центр
        // остаётся тем же, и вьюпорт-событие терялось целиком. Флаг жеста при
        // этом сбрасывается ДО выхода — иначе он протекал на следующее движение
        // и программный settle читался как пан пользователя.
        if (
          lastSent &&
          Math.abs(lastSent.lat - lat) < COORD_EPSILON &&
          Math.abs(lastSent.lng - lng) < COORD_EPSILON &&
          lastSent.zoom === zoom
        ) {
          userGesturePending = false
          return
        }
        lastSent = { lat, lng, zoom }
        const payload: MapMovePayload = { latitude: lat, longitude: lng }
        if (
          southWest &&
          northEast &&
          Number.isFinite(southWest.lat) &&
          Number.isFinite(southWest.lng) &&
          Number.isFinite(northEast.lat) &&
          Number.isFinite(northEast.lng)
        ) {
          payload.bbox = {
            south: Math.min(southWest.lat, northEast.lat),
            west: Math.min(southWest.lng, northEast.lng),
            north: Math.max(southWest.lat, northEast.lat),
            east: Math.max(southWest.lng, northEast.lng),
          }
        }
        if (Number.isFinite(zoom)) {
          payload.zoom = zoom
        }
        if (userGesturePending && !isProgrammaticMapMoveActive()) {
          payload.userInitiated = true
        }
        userGesturePending = false
        onMapMoveRef.current?.(payload)
      } catch {
        ignoreOptionalMapRuntimeError()
      }
    }

    const onMoveEnd = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(emit, 300)
    }
    const markUserGesture = () => {
      if (!isProgrammaticMapMoveActive()) {
        userGesturePending = true
      }
    }

    map.on('dragstart', markUserGesture)
    map.on('zoomstart', markUserGesture)
    map.on('moveend', onMoveEnd)
    return () => {
      if (timer) clearTimeout(timer)
      try {
        map.off?.('dragstart', markUserGesture)
        map.off?.('zoomstart', markUserGesture)
        map.off?.('moveend', onMoveEnd)
      } catch {
        ignoreOptionalMapRuntimeError()
      }
    }
  }, [mapInstance])

  // Track Leaflet popup open/close to freeze the server-cluster refetch while a
  // popup is open (see `isPopupOpen`). Guarded on IS_WEB; native uses the bottom
  // card (React state), which no marker remount can destroy, so this is web-only.
  useEffect(() => {
    if (!IS_WEB) return
    const map = mapInstance
    if (!map || typeof map.on !== 'function') return

    const onPopupOpen = () => setIsPopupOpen(true)
    const onPopupClose = () => setIsPopupOpen(false)

    map.on('popupopen', onPopupOpen)
    map.on('popupclose', onPopupClose)
    return () => {
      try {
        map.off?.('popupopen', onPopupOpen)
        map.off?.('popupclose', onPopupClose)
      } catch {
        ignoreOptionalMapRuntimeError()
      }
      // Never leave the freeze latched after the map instance is torn down.
      setIsPopupOpen(false)
    }
  }, [mapInstance])

  const handleMapClick = useCallback(
    (e: any) => {
      // #207 — tapping the empty map dismisses the mobile place card, BUT a touch
      // tap on a marker/cluster synthesizes a map `click` (Leaflet `tap` handler)
      // that must NOT dismiss the just-selected card. Guard on both the DOM target
      // (tap landed on a marker/cluster icon) and a short time window after the
      // last marker/cluster tap (ghost-click races the icon hit-test).
      const target = e?.originalEvent?.target as HTMLElement | undefined
      const hitMarker =
        typeof target?.closest === 'function' &&
        !!target.closest('.leaflet-marker-icon, .metravel-cluster-icon')
      const withinTapGuard = Date.now() - lastMarkerTapAtRef.current < MARKER_TAP_GUARD_MS
      if (!hitMarker && !withinTapGuard) {
        onMapBackgroundTap?.()
      }
      if (mode !== 'route') return
      try {
        const { lat, lng } = e.latlng
        onMapClick(lng, lat)
      } catch {
        ignoreOptionalMapRuntimeError()
      }
    },
    [mode, onMapClick, onMapBackgroundTap],
  )

  const safeCenter = useMemo<[number, number]>(() => getSafeCenter(coordinates), [coordinates])

  const circleCenter = useMemo<[number, number] | null>(
    () => getCircleCenter(safeCenter),
    [safeCenter],
  )

  const circleCenterLatLng = useMemo(
    () => (showRadiusCircle && circleCenter ? { lat: circleCenter[0], lng: circleCenter[1] } : null),
    [circleCenter, showRadiusCircle],
  )

  const hintCenterLatLng = useMemo(
    () => getHintCenterLatLng(mode, circleCenterLatLng, coordinatesLatLng, pointsOnly),
    [mode, circleCenterLatLng, coordinatesLatLng, pointsOnly],
  )

  const normalizeLngLatWithHint = useCallback(
    (tuple: [number, number]): [number, number] =>
      normalizeLngLatWithHintHelper(tuple, hintCenterLatLng),
    [hintCenterLatLng],
  )

  // Desktop «Показать всё»: подогнать карту под все загруженные точки (fit ко всем
  // маркерам). Тот же расчёт, что и MapUiApi.fitToResults, но локально для плавающих
  // контролов. На мобильном сброс+fit делает верхний overlay (onShowAllPlaces).
  const fitPointResults = useCallback((animate: boolean): boolean => {
    const map = mapRef.current
    if (!map || !L || typeof (L as any).latLngBounds !== 'function') return false
    const data = Array.isArray(filteredTravelData) ? filteredTravelData : []
    if (data.length === 0) return false
    try {
      const latLngs = data
        .map((p) => strToLatLng(String((p as any)?.coord ?? ''), hintCenterLatLng))
        .filter((c): c is [number, number] => Array.isArray(c))
        .map(([lng, lat]) => [lat, lng] as [number, number])
        .filter(([lat, lng]) => isValidCoordinate(lat, lng))
      if (latLngs.length === 0) return false
      beginProgrammaticMapMove()
      const bounds = (L as any).latLngBounds(latLngs.map(([lat, lng]) => (L as any).latLng(lat, lng)))
      map.fitBounds(bounds.pad(0.2), animate
        ? { animate: true, duration: 0.35 }
        : { animate: false, maxZoom: MARKER_ZOOM_TARGET })
      return true
    } catch {
      ignoreOptionalMapRuntimeError()
      return false
    }
  }, [L, filteredTravelData, hintCenterLatLng])
  const handleFitAllTravels = useCallback(() => { fitPointResults(true) }, [fitPointResults])

  const pointSetViewport = useRef({ key: pointSetViewportKey, pending: false })
  useEffect(() => {
    const key = pointsOnly ? pointSetViewportKey : null
    const selection = pointSetViewport.current
    if (selection.key !== key) {
      selection.key = key
      selection.pending = key !== null
    }
    // Cold start is handled by MapLogic. An explicit city change can wait for
    // results, but a newer selection invalidates the previous pending fit.
    if (!selection.pending || !initialViewReady || !mapInstance) return
    if (fitPointResults(false)) selection.pending = false
  }, [pointsOnly, pointSetViewportKey, initialViewReady, mapInstance, fitPointResults])

  const routePointsForRouting = useMemo<[number, number][]>(() => {
    if (!Array.isArray(routePoints) || routePoints.length === 0) return []
    return routePoints.map((p) => normalizeLngLatWithHint(p))
  }, [normalizeLngLatWithHint, routePoints])

  const hasWarnedInvalidCircleRef = useRef(false)
  useEffect(() => {
    if (hasWarnedInvalidCircleRef.current) return
    if (mode !== 'radius' || circleCenter) return
    hasWarnedInvalidCircleRef.current = true
    console.warn('[Map] Skipping radius circle due to invalid center:', {
      rawCoordinates: coordinates,
      safeCenter,
      radius,
    })
  }, [circleCenter, coordinates, mode, radius, safeCenter])

  const noPointsAlongRoute =
    mode === 'route' && routeResultsConfirmed && travelData.length === 0

  const { mapPaneWidth } = useMapWebLayoutEffects({
    wrapperRef,
    mapRef,
    mapInstance,
    setMapInstance,
    mode,
    mapContainerId: mapContainerIdRef.current,
    leafletBaseLayerRef,
    canRenderMap,
    setShowInitialLoader,
  })

  // Radius default view = the whole circle around the user, with breathing room.
  // Desktop: the panel is a flex SIBLING of the map, so only symmetric air. Mobile:
  // the bottom sheet overlays the map, so its current height is reserved at the
  // bottom (`getMapFitBoundsPadding`). The sheet height is read at render time via
  // getState() (#2451 — no subscription) and the object keeps its identity while
  // the numbers are unchanged, so MapLogicComponent effects do not re-run.
  // The sheet is /map's alone (`readMapSheetReserve`, #3397).
  const sheetOverlaysMap =
    isPrimaryMap &&
    (mapPaneWidth > 0
      ? mapPaneWidth <= MAP_COMPACT_PANE_MAX_WIDTH
      : (getViewportWidth() ?? 0) <= MAP_COMPACT_PANE_MAX_WIDTH)
  const readSheetBottomOffset = useCallback(() => readMapSheetReserve(isPrimaryMap), [isPrimaryMap])
  const fitBoundsPadding = useStablePadding(
    getMapFitBoundsPadding(mode, sheetOverlaysMap, readSheetBottomOffset()),
  )

  const handleServerClusterZoom = useCallback(
    (payload: {
      center: [number, number]
      bounds: [[number, number], [number, number]]
      key: string
      items: Point[]
    }) => {
      const map = mapRef.current
      if (!map) return
      lastMarkerTapAtRef.current = Date.now()
      beginProgrammaticMapMove()

      try {
        const [[south, west], [north, east]] = payload.bounds
        if (
          L?.latLngBounds &&
          Number.isFinite(south) &&
          Number.isFinite(west) &&
          Number.isFinite(north) &&
          Number.isFinite(east) &&
          typeof map.fitBounds === 'function'
        ) {
          // Padding is computed at tap time: the sheet may have moved since render.
          const padding = getMapFitBoundsPadding(mode, sheetOverlaysMap, readSheetBottomOffset())
          map.fitBounds(L.latLngBounds([[south, west], [north, east]]), padding as any)
          return
        }

        const [lat, lng] = payload.center
        const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : mapZoomRef.current
        const maxZoom = typeof map.getMaxZoom === 'function' ? map.getMaxZoom() : DEFAULT_MAX_ZOOM
        const targetZoom = Math.min(maxZoom, Math.max(currentZoom + 1, MARKER_ZOOM_TARGET))
        if (typeof map.setView === 'function') {
          map.setView([lat, lng], targetZoom, { animate: true } as any)
        }
      } catch {
        ignoreOptionalMapRuntimeError()
      }
    },
    [L, mode, sheetOverlaysMap, readSheetBottomOffset],
  )

  const useCompactPopupLayout = useMemo(() => {
    if (mapPaneWidth > 0) return mapPaneWidth <= MAP_COMPACT_PANE_MAX_WIDTH
    const viewport = getViewportWidth()
    return viewport !== null && viewport <= MAP_COMPACT_PANE_MAX_WIDTH
  }, [mapPaneWidth])

  // Zoom/locate floating controls. Раньше скрывались на широком десктопе, т.к.
  // те же действия дублировались в плавающем баре MapQuickFilters. После выпила
  // дубль-системы фильтров (этап 2) бар удалён — контролы нужны на любой ширине,
  // кроме мобильного (там их рендерит MapMobileLayout, hideFloatingControls=true).
  const shouldShowFloatingMapControls = !hideFloatingControls

  const { popupAutoPanPadding } = useMapPopupAutoPan({
    mapRef,
    mapPaneWidth,
    popupBottomOffset: readSheetBottomOffset,
  })
  // #3594 — keyboard focus/Escape for marker popups (web only; native uses the bottom card).
  useMapPopupKeyboardFocus(IS_WEB ? mapInstance : null)

  // Keep PopupComponent identity stable across GPS updates: precise coords via the
  // signal's `.current` (no per-tick re-render → no unmount/remount that would wipe
  // internal popup state like the fullscreen viewer). The signal ALSO exposes a
  // coarse `hasLocation()` boolean the popup subscribes to, so «Маршрут» + distance
  // chip appear the moment the first fix arrives (null→present), not only after an
  // unrelated re-render.
  const userLocationSignal = useUserLocationSignal(userLocationLatLng)

  const PopupComponent = useMemo(() => {
    if (!rl) return null
    return createMapPopupComponent({
      colors,
      themeContextValue,
      compactLayout: useCompactPopupLayout,
      fullscreenOnMobile: useCompactPopupLayout,
      // Desktop (non-compact) popup: pin the photo as a fixed header and scroll only
      // the caption/actions/«Ещё» grid beneath it (the popup box stays CSS-capped, so
      // expanding «Ещё» never grows it off-screen / re-pans the map).
      popupSplit: !useCompactPopupLayout,
      fullscreenTopInset: LAYOUT.headerHeight,
      fullscreenBottomInset: dockPx,
      userLocationSignal,
      offerRouteEndpoints: true,
    })
  }, [colors, dockPx, rl, themeContextValue, useCompactPopupLayout, userLocationSignal])

  const shouldShowLoadingOverlay = IS_WEB
    ? !!leafletError || !canRenderMap
    : showInitialLoader || leafletLoading || !!leafletError || !canRenderMap

  const rlSafe = (rl ?? {}) as ReactLeafletNS
  const { useMap, useMapEvents } = rlSafe
  const hasValidReactLeafletHooks =
    !!useMap && typeof useMap === 'function' && !!useMapEvents && typeof useMapEvents === 'function'

  const routeLineLatLngObjects = useMemo(
    () =>
      buildRouteLineLatLngObjects(mode, fullRouteCoords, routePointsForRouting, hintCenterLatLng),
    [fullRouteCoords, hintCenterLatLng, mode, routePointsForRouting],
  )

  return (
    <View ref={wrapperRef} style={styles.wrapper} testID="map-leaflet-wrapper">
      <MapWebBackground opacity={0.18} />

      {shouldShowLoadingOverlay && <MapLoadingOverlay colors={colors} styles={styles} />}
      {noPointsAlongRoute && <NoPointsMessage />}

      <MapWebLeafletCanvas
        rl={rlSafe}
        L={L}
        colors={colors}
        mode={mode}
        canRenderMap={canRenderMap}
        hasValidReactLeafletHooks={hasValidReactLeafletHooks}
        mapContainerStyle={mapContainerStyle}
        mapContainerId={mapContainerIdRef.current}
        safeCenter={safeCenter}
        safeZoom={Number.isFinite(safeCoordinates.zoom) ? Number(safeCoordinates.zoom) : DEFAULT_ZOOM}
        mapInstanceKey={mapInstanceKeyRef.current}
        circleCenterLatLng={circleCenterLatLng}
        radiusInMeters={radiusInMeters}
        userLocationLatLng={userLocationLatLng}
        customIcons={customIcons}
        mapInstance={mapInstance}
        handleMapClick={handleMapClick}
        coordinatesLatLng={coordinatesLatLng}
        disableFitBounds={disableFitBounds}
        travelData={filteredTravelData}
        travelsTotal={travelsTotal}
        initialResultsSettled={initialResultsSettled}
        urlSelectedPlace={urlSelectedPlace}
        onInitialViewReady={handleInitialViewReady}
        fitBoundsPadding={fitBoundsPadding}
        setMapZoom={setMapZoom}
        mapRef={mapRef}
        setMapInstance={setMapInstance}
        savedMapViewRef={savedMapViewRef}
        hasInitializedRef={hasInitializedRef}
        lastModeRef={lastModeRef}
        lastAutoFitKeyRef={lastAutoFitKeyRef}
        leafletBaseLayerRef={leafletBaseLayerRef}
        leafletOverlayLayersRef={leafletOverlayLayersRef}
        leafletControlRef={leafletControlRef}
        hintCenterLatLng={hintCenterLatLng}
        routeLineLatLngObjects={routeLineLatLngObjects}
        routePoints={routePoints}
        routePointsForRouting={routePointsForRouting}
        transportMode={transportMode}
        setRoutingLoading={setRoutingLoading}
        setErrors={setErrors}
        setRoutingError={setRoutingError}
        rebuildRevision={rebuildRevision}
        publishRouteResult={publishRouteResult}
        setRouteDistance={setRouteDistance}
        setRouteDuration={setRouteDuration}
        setFullRouteCoords={setFullRouteCoords}
        setRouteElevationStats={setRouteElevationStats}
        orsApiKey={ORS_API_KEY}
        pointsOnly={pointsOnly || (mode === 'radius' && !!props.placeRequestsLayer?.selectedId && !props.placeRequestsLayer.focus)}
        radiusCenter={filterCenter ?? coordinatesLatLng}
        mapClusterFilters={mapClusterFilters}
        categoryFilterUnresolved={categoryFilterUnresolved}
        freezeServerClusters={isPopupOpen}
        onServerClusterZoom={handleServerClusterZoom}
        PopupComponent={PopupComponent}
        popupAutoPanPadding={popupAutoPanPadding}
        handleMarkerZoom={handleMarkerZoom}
        suppressLeafletPopupOnSelect={suppressLeafletPopupOnSelect}
        onMarkerInstance={handleMarkerInstance}
        onClusterTap={handleClusterTap}
        travelMarkerOpacity={travelMarkerOpacity}
        compactPane={useCompactPopupLayout}
      />

      {shouldShowFloatingMapControls && (
        <MapControlsReactive
          userLocation={userLocationLatLng}
          onCenterUserLocation={centerOnUserLocation}
          onShowAll={mode === 'radius' ? handleFitAllTravels : undefined}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          alignLeft
        />
      )}
    </View>
  )
}

const getStyles = (colors: ThemedColors) =>
  StyleSheet.create({
    wrapper: {
      flex: 1,
      width: '100%',
      height: '100%',
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: colors.backgroundSecondary,
      position: 'relative',
    },
    map: { flex: 1, width: '100%', height: '100%', minHeight: 300 },
    loader: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  })

const COORD_EPSILON = 0.0001

function coordsApproxEqual(a: [number, number], b: [number, number] | undefined) {
  return !!b && Math.abs(a[0] - b[0]) < COORD_EPSILON && Math.abs(a[1] - b[1]) < COORD_EPSILON
}

function userLocationApproxEqual(
  a: Props['userLocation'],
  b: Props['userLocation'],
): boolean {
  if (!a && !b) return true
  if (!a || !b) return false
  return (
    Math.abs(a.latitude - b.latitude) < COORD_EPSILON &&
    Math.abs(a.longitude - b.longitude) < COORD_EPSILON
  )
}

export const arePropsEqual = (prevProps: Props, nextProps: Props): boolean => {
  if (
    Math.abs(prevProps.coordinates.latitude - nextProps.coordinates.latitude) > COORD_EPSILON ||
    Math.abs(prevProps.coordinates.longitude - nextProps.coordinates.longitude) > COORD_EPSILON
  ) {
    return false
  }
  // The trusted user position must reach the map, otherwise the «вы здесь» marker
  // never appears when the fresh fix lands on the cached viewport anchor (opening
  // the map where you already were, or pressing "locate me" twice from one spot) —
  // no other compared prop changes there. Live jitter below COORD_EPSILON (~11 m)
  // still cannot re-render the map, and useMapCoordinates additionally throttles
  // live watch ticks, so a moving user costs at most one re-render per interval.
  if (!userLocationApproxEqual(prevProps.userLocation, nextProps.userLocation)) return false
  if (prevProps.coordinatesAreFallback !== nextProps.coordinatesAreFallback) return false
  if (prevProps.mode !== nextProps.mode || prevProps.transportMode !== nextProps.transportMode) {
    return false
  }

  if (prevProps.rebuildRevision !== nextProps.rebuildRevision) return false
  if (prevProps.publishRouteResult !== nextProps.publishRouteResult) return false

  const prevRP = prevProps.routePoints ?? []
  const nextRP = nextProps.routePoints ?? []
  if (prevRP.length !== nextRP.length) return false
  if (!prevRP.every((p, i) => coordsApproxEqual(p, nextRP[i]))) return false

  const prevFull = prevProps.fullRouteCoords ?? []
  const nextFull = nextProps.fullRouteCoords ?? []
  if (prevFull.length !== nextFull.length) return false
  if (prevFull.length > 0 && !prevFull.every((p, i) => coordsApproxEqual(p, nextFull[i]))) return false

  if (prevProps.radius !== nextProps.radius) return false
  if (prevProps.mapClusterFilters !== nextProps.mapClusterFilters) return false
  if (prevProps.categoryFilterUnresolved !== nextProps.categoryFilterUnresolved) return false
  if (prevProps.pointSetViewportKey !== nextProps.pointSetViewportKey) return false
  if (prevProps.initialResultsSettled !== nextProps.initialResultsSettled) return false
  if (prevProps.routeResultsConfirmed !== nextProps.routeResultsConfirmed) return false
  if (prevProps.urlSelectedPlace !== nextProps.urlSelectedPlace) return false
  if (prevProps.placeRequestsLayer !== nextProps.placeRequestsLayer) return false

  // #207 host-stability (#217): the map is a stable host that never remounts, so a
  // desktop↔mobile resize flips isMobile at the caller, toggling these props (mobile
  // surfaces a bottom card / suppresses the Leaflet popup; desktop keeps the anchored
  // popup). All three are referentially stable per isMobile value at the caller
  // (useMapScreenController), so comparing identity here does not cause a render storm —
  // it just lets the tap semantics switch immediately instead of waiting for a data change.
  if (prevProps.suppressLeafletPopupOnSelect !== nextProps.suppressLeafletPopupOnSelect) return false
  if (prevProps.onMarkerSelect !== nextProps.onMarkerSelect) return false
  if (prevProps.onMapBackgroundTap !== nextProps.onMapBackgroundTap) return false

  if ((prevProps.travel?.total ?? null) !== (nextProps.travel?.total ?? null)) return false
  const prevData = prevProps.travel?.data ?? []
  const nextData = nextProps.travel?.data ?? []
  if (prevData.length !== nextData.length) return false
  if (
    !prevData.every((p, i) => {
      const n = nextData[i]
      return n && p.id === n.id && p.coord === n.coord && p.address === n.address
    })
  ) {
    return false
  }
  return true
}

export default React.memo(MapPageComponent, arePropsEqual)
