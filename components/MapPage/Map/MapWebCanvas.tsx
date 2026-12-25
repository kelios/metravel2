import { normalizeRouteCorridorMeters } from '@/constants/mapDefaults'
import { useRouteStore } from '@/stores/routeStore'
import { formatDistanceMeters } from '@/utils/distanceCalculator'
import type { RouteResultPublisher } from '@/types/route';
import React, { useCallback, useEffect, useMemo, useRef } from 'react'
import { ActivityIndicator, Platform, Text, View } from 'react-native'

import type { ThemedColors } from '@/hooks/useTheme'

import MapRoute from './MapRoute'
import RoutingMachine from '../RoutingMachine'
import type { Point, PointSetFit } from './types'
import { MapLayers } from './MapLayers'
import { MapLogicComponent } from './MapLogicComponent'
import { RouteMarkersLayer } from './RouteMarkersLayer'
import MapWebPlacesLayer from './MapWebPlacesLayer'
import type { ServerClusterZoomPayload } from './ServerClusterLayer'
import type { MapClustersFilters } from '@/api/map'
import { translate as i18nT } from '@/i18n'


type ReactLeafletNS = typeof import('react-leaflet')

const createMapSkeletonDataUrl = (opacity: number) =>
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">' +
      '<defs>' +
        '<linearGradient id="g" x1="0" y1="0" x2="1" y2="0">' +
          `<stop offset="0" stop-color="rgba(0,0,0,${opacity})" />` +
          `<stop offset="0.5" stop-color="rgba(0,0,0,${opacity + 0.06})" />` +
          `<stop offset="1" stop-color="rgba(0,0,0,${opacity})" />` +
        '</linearGradient>' +
      '</defs>' +
      '<rect width="1200" height="900" rx="24" fill="url(%23g)" />' +
    '</svg>'
  )

const MapRouteViaUseMap: React.FC<{
  useMapHook: () => any
  leaflet: any
  routeCoordinates: Array<{ lat: number; lng: number }>
}> = ({ useMapHook, leaflet, routeCoordinates }) => {
  const map = useMapHook?.()
  if (!map || !leaflet) return null
  return (
    <MapRoute
      map={map}
      leaflet={leaflet}
      routeCoordinates={routeCoordinates as any}
      isOptimal
      disableFitBounds
    />
  )
}

export const MapWebBackground: React.FC<{ opacity: number }> = ({ opacity }) => {
  if (Platform.OS !== 'web') return null
  return (
    <img
      alt=""
      aria-hidden="true"
      width={1200}
      height={900}
      loading="eager"
      decoding="async"
      src={createMapSkeletonDataUrl(opacity)}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        opacity: 1,
        pointerEvents: 'none',
        zIndex: 0,
      }}
    />
  )
}

export const MapLoadingOverlay: React.FC<{
  colors: any
  styles: any
}> = ({ colors, styles }) => (
  <View
    testID="map-loading-overlay"
    style={{
      position: 'absolute',
      inset: 0,
      zIndex: 10,
      ...(Platform.OS === 'web' ? ({ pointerEvents: 'none' } as any) : null),
    } as any}
  >
    <View style={[styles.loader, { position: 'relative', overflow: 'hidden' }] as any}>
      <MapWebBackground opacity={0.12} />
      <View style={{ position: 'relative', zIndex: 1, alignItems: 'center' }}>
        <ActivityIndicator size="large" color={colors.primaryDark} accessibilityLabel={i18nT('map:components.MapPage.Map.MapWebCanvas.zagruzka_karty_a34fdf7a')} />
      </View>
    </View>
  </View>
)

export const NoPointsMessage: React.FC = () => {
  const corridorMeters = useRouteStore(state => normalizeRouteCorridorMeters(state.routeCorridorMeters))
  return (
  <View
    testID="no-points-message"
    style={{ width: 0, height: 0, overflow: 'hidden' }}
    accessible
    accessibilityRole="text"
  >
    <Text>{i18nT('map:components.MapPage.Map.MapWebCanvas.marshrut_postroen_vdol_marshruta_net_dostupn_e78cba4e', { value1: formatDistanceMeters(corridorMeters, { integerFromKm: 1 }) })}</Text>
  </View>
  )
}

export { getClusterZoomFitBoundsOptions } from './clusterFitBounds'

type MapEventHandlers = Record<string, ((event: any) => void) | undefined>

/**
 * #2451 — react-leaflet's `useMapEvents(handlers)` re-subscribes (`map.off` +
 * `map.on`) whenever the handlers object changes identity, and its callers pass
 * an inline object literal, i.e. a fresh one on every render. This wrapper hands
 * react-leaflet one stable proxy per event name (keyed by the set of names) that
 * forwards to the latest handler, so a re-render no longer rewires map events.
 */
export const createStableMapEventsHook = (useMapEventsImpl: (handlers: any) => any) =>
  function useStableMapEvents(handlers: MapEventHandlers) {
    const latestRef = useRef(handlers)
    useEffect(() => {
      latestRef.current = handlers
    })
    const names = Object.keys(handlers ?? {}).sort().join('|')
    const proxies = useMemo(() => {
      const next: Record<string, (event: any) => void> = {}
      for (const name of names ? names.split('|') : []) {
        next[name] = (event: any) => latestRef.current?.[name]?.(event)
      }
      return next
    }, [names])
    return useMapEventsImpl(proxies)
  }

type MapWebLeafletCanvasProps = {
  rl: ReactLeafletNS
  L: any
  colors: ThemedColors
  mode: any
  canRenderMap: boolean
  hasValidReactLeafletHooks: boolean
  mapContainerStyle: any
  mapContainerId: string
  safeCenter: [number, number]
  safeZoom: number
  mapInstanceKey: string
  circleCenterLatLng: { lat: number; lng: number } | null
  radiusInMeters: number | null
  userLocationLatLng: { lat: number; lng: number } | null
  customIcons: any
  mapInstance: any
  handleMapClick: (e: any) => void
  coordinatesLatLng: { lat: number; lng: number }
  disableFitBounds: boolean
  travelData: Point[]
  pointSetFit?: PointSetFit | null
  urlSelectedPlace?: Point | null
  /** #2450 — server total of the radius result set (see MapLogicComponent.travelsTotal). */
  travelsTotal?: number | null
  initialResultsSettled: boolean
  onInitialViewReady: () => void
  fitBoundsPadding: { paddingTopLeft: [number, number]; paddingBottomRight: [number, number] }
  setMapZoom: (zoom: number) => void
  mapRef: any
  setMapInstance: (map: any) => void
  savedMapViewRef: any
  hasInitializedRef: any
  lastModeRef: any
  lastAutoFitKeyRef: any
  leafletBaseLayerRef: any
  leafletOverlayLayersRef: any
  leafletControlRef: any
  hintCenterLatLng: { lat: number; lng: number } | null
  routeLineLatLngObjects: Array<{ lat: number; lng: number }>
  routePoints: any
  routePointsForRouting: [number, number][]
  transportMode: any
  setRoutingLoading?: (loading: boolean) => void
  setErrors: (next: any) => void
  setRoutingError?: (value: string | null) => void
  rebuildRevision?: number
  publishRouteResult?: RouteResultPublisher
  setRouteDistance: (distance: number) => void
  setRouteDuration?: (durationSeconds: number) => void
  setFullRouteCoords: (coords: [number, number][]) => void
  setRouteElevationStats?: (gainMeters: number | null, lossMeters: number | null) => void
  orsApiKey: string | undefined
  /** Inputs of the leaf place layers (#2451): they own viewport + cluster state. */
  pointsOnly: boolean
  radiusCenter: { lat: number; lng: number } | null
  mapClusterFilters?: MapClustersFilters
  categoryFilterUnresolved: boolean
  freezeServerClusters: boolean
  onServerClusterZoom?: (payload: ServerClusterZoomPayload) => void
  PopupComponent: any
  popupAutoPanPadding: any
  handleMarkerZoom: (
    _point: Point,
    coords: { lat: number; lng: number },
    marker?: any,
  ) => void
  suppressLeafletPopupOnSelect?: boolean
  onMarkerInstance: (coord: string, marker: any | null) => void
  onClusterTap?: () => void
  travelMarkerOpacity: number
  /** #1348 — narrow map pane: floor the radius auto-fit instead of fitting the whole circle. */
  compactPane?: boolean
}

const MapWebLeafletCanvasComponent: React.FC<MapWebLeafletCanvasProps> = ({
  rl,
  L,
  colors,
  mode,
  canRenderMap,
  hasValidReactLeafletHooks,
  mapContainerStyle,
  mapContainerId,
  safeCenter,
  safeZoom,
  mapInstanceKey,
  circleCenterLatLng,
  radiusInMeters,
  userLocationLatLng,
  customIcons,
  mapInstance,
  handleMapClick,
  coordinatesLatLng,
  disableFitBounds,
  travelData,
  pointSetFit,
  urlSelectedPlace,
  travelsTotal = null,
  initialResultsSettled,
  onInitialViewReady,
  fitBoundsPadding,
  setMapZoom,
  mapRef,
  setMapInstance,
  savedMapViewRef,
  hasInitializedRef,
  lastModeRef,
  lastAutoFitKeyRef,
  leafletBaseLayerRef,
  leafletOverlayLayersRef,
  leafletControlRef,
  hintCenterLatLng,
  routeLineLatLngObjects,
  routePoints,
  routePointsForRouting,
  transportMode,
  setRoutingLoading,
  setErrors,
  setRoutingError,
  rebuildRevision,
  publishRouteResult,
  setRouteDistance,
  setRouteDuration,
  setFullRouteCoords,
  setRouteElevationStats,
  orsApiKey,
  pointsOnly,
  radiusCenter,
  mapClusterFilters,
  categoryFilterUnresolved,
  freezeServerClusters,
  onServerClusterZoom,
  PopupComponent,
  popupAutoPanPadding,
  handleMarkerZoom,
  suppressLeafletPopupOnSelect = false,
  onMarkerInstance,
  onClusterTap,
  travelMarkerOpacity,
  compactPane = false,
}) => {
  const { MapContainer, Marker, Popup, Tooltip, Circle, TileLayer, useMap, useMapEvents } = rl
  const Polyline = (rl as any)?.Polyline as any

  const stableUseMapEvents = useMemo(
    () => (typeof useMapEvents === 'function' ? createStableMapEventsHook(useMapEvents) : useMapEvents),
    [useMapEvents],
  )

  // Stable RoutingMachine callbacks: inline arrows re-rendered the routing layer
  // on every canvas render.
  const handleRoutingLoading = useCallback(
    (loading: boolean) => {
      try {
        setRoutingLoading?.(loading)
      } catch {
        // noop
      }
    },
    [setRoutingLoading],
  )
  const handleRoutingErrors = useCallback(
    (next: any) => {
      try {
        setErrors(next)
      } catch {
        // noop
      }
      const routingMsg = (next as any)?.routing
      try {
        setRoutingError?.(typeof routingMsg === 'string' && routingMsg.trim() ? routingMsg : null)
      } catch {
        // noop
      }
    },
    [setErrors, setRoutingError],
  )

  if (!canRenderMap || !hasValidReactLeafletHooks) return null

  return (
    <MapContainer
      style={mapContainerStyle}
      id={mapContainerId}
      center={safeCenter}
      zoom={safeZoom}
      maxZoom={19}
      key={mapInstanceKey}
      zoomControl={false}
      preferCanvas={false}
      // iOS Safari: Leaflet's legacy `tap` handler re-synthesizes clicks from
      // touchstart/touchmove and fights native multi-touch, making pinch/pan janky.
      // Disabling it (Leaflet's own iOS recommendation) restores smooth gestures;
      // native click events still fire, so marker/popup taps keep working.
      tap={false}
      touchZoom
    >
      <MapLayers
        TileLayer={TileLayer}
        Circle={Circle}
        Marker={Marker}
        Popup={Popup}
        mode={mode}
        circleCenter={circleCenterLatLng}
        radiusInMeters={radiusInMeters}
        userLocation={userLocationLatLng}
        userLocationIcon={customIcons?.userLocation}
        mapInstance={mapInstance}
      />

      <MapLogicComponent
        mapClickHandler={handleMapClick}
        mode={mode}
        coordinates={coordinatesLatLng}
        // Поверхность со своей целью кадра: позиция уже учтена в ней, второй подгонки нет.
        userLocation={pointSetFit === undefined ? userLocationLatLng : null}
        disableFitBounds={disableFitBounds}
        L={L}
        travelData={travelData}
        fitPoints={pointSetFit?.points}
        travelsTotal={travelsTotal}
        initialResultsSettled={initialResultsSettled}
        onInitialViewReady={onInitialViewReady}
        circleCenter={circleCenterLatLng}
        radiusInMeters={radiusInMeters}
        fitBoundsPadding={fitBoundsPadding}
        setMapZoom={setMapZoom}
        mapRef={mapRef}
        onMapReady={setMapInstance}
        savedMapViewRef={savedMapViewRef}
        hasInitializedRef={hasInitializedRef}
        lastModeRef={lastModeRef}
        lastAutoFitKeyRef={lastAutoFitKeyRef}
        leafletBaseLayerRef={leafletBaseLayerRef}
        leafletOverlayLayersRef={leafletOverlayLayersRef}
        leafletControlRef={leafletControlRef}
        useMap={useMap}
        useMapEvents={stableUseMapEvents}
        hintCenter={hintCenterLatLng}
        compactPane={compactPane}
      />

      {mode === 'route' &&
        Array.isArray(routeLineLatLngObjects) &&
        routeLineLatLngObjects.length >= 2 &&
        (typeof useMap === 'function' && L ? (
          <MapRouteViaUseMap
            useMapHook={useMap as any}
            leaflet={L}
            routeCoordinates={routeLineLatLngObjects}
          />
        ) : typeof Polyline === 'function' ? (
          <Polyline
            positions={routeLineLatLngObjects as any}
            pathOptions={{
              color: colors.primary,
              weight: 6,
              opacity: 1,
              lineJoin: 'round',
              lineCap: 'round',
              interactive: false,
              className: 'metravel-route-line',
            }}
          />
        ) : null)}

      {mode === 'route' ? (
        <RouteMarkersLayer
          Marker={Marker}
          Popup={Popup}
          Tooltip={Tooltip}
          routePoints={routePoints}
          icons={{
            start: customIcons?.start,
            end: customIcons?.end,
          }}
          showTooltips={!suppressLeafletPopupOnSelect}
        />
      ) : null}

      {mode === 'route' &&
      routePointsForRouting.length >= 2 &&
      routePointsForRouting.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])) ? (
        <RoutingMachine
          routePoints={routePointsForRouting}
          transportMode={transportMode}
          setRoutingLoading={handleRoutingLoading}
          setErrors={handleRoutingErrors}
          rebuildRevision={rebuildRevision}
          publishRouteResult={publishRouteResult}
          setRouteDistance={setRouteDistance}
          setRouteDuration={setRouteDuration}
          setFullRouteCoords={setFullRouteCoords}
          setRouteElevationStats={setRouteElevationStats}
          ORS_API_KEY={orsApiKey}
        />
      ) : null}

      {customIcons?.meTravel && PopupComponent ? (
        <MapWebPlacesLayer
          L={L}
          useMap={useMap as any}
          Popup={Popup}
          Tooltip={Tooltip}
          mapInstance={mapInstance}
          fallbackZoom={safeZoom}
          mode={mode}
          pointsOnly={pointsOnly}
          canRenderMap={canRenderMap}
          travelData={travelData}
          urlSelectedPlace={urlSelectedPlace}
          radiusCenter={radiusCenter}
          radiusInMeters={radiusInMeters}
          mapClusterFilters={mapClusterFilters}
          categoryFilterUnresolved={categoryFilterUnresolved}
          freezeServerClusters={freezeServerClusters}
          markerIcon={customIcons.meTravel}
          markerOpacity={travelMarkerOpacity}
          PopupContent={PopupComponent}
          // Mobile web shows the bottom card; no Leaflet popup is bound, so the
          // popup options (they change with pane width) must not reach the layer.
          popupProps={suppressLeafletPopupOnSelect ? undefined : popupAutoPanPadding}
          suppressLeafletPopupOnSelect={suppressLeafletPopupOnSelect}
          hintCenter={hintCenterLatLng}
          onMarkerClick={handleMarkerZoom}
          onMarkerInstance={onMarkerInstance}
          onClusterTap={onClusterTap}
          onServerClusterZoom={onServerClusterZoom}
        />
      ) : null}
    </MapContainer>
  )
}

/**
 * #2451 — memoized: Map.web re-renders for many reasons that do not concern the
 * Leaflet tree (controls, theme of overlays, routing state). With stable props
 * the canvas — and MapLogicComponent / the layers under it — skip those renders.
 */
export const MapWebLeafletCanvas = React.memo(MapWebLeafletCanvasComponent)
