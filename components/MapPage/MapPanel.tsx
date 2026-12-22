import type { RouteResultPublisher } from '@/types/route';
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { View, StyleSheet, Platform, Text, ActivityIndicator } from 'react-native';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';
import MapErrorBoundary from './MapErrorBoundary';
import { MapSkeleton } from '@/components/ui/SkeletonLoader';
import Map from '@/components/MapPage/Map';
import MapRouteEngine from '@/components/MapPage/MapRouteEngine';
import type { MapUiApi } from '@/types/mapUi';
import type { MapClustersFilters } from '@/api/map';
import type { MapMovePayload, Point } from './Map/types';
import type { MapPlaceRequestsLayer } from '@/hooks/map/useMapPlaceRequests';
import type { ComponentType } from 'react';
import { translate as i18nT } from '@/i18n'


type LatLng = { latitude: number; longitude: number };

// Start downloading the Map.web chunk as soon as this module evaluates
// (before React renders & Suspense triggers), so it overlaps with Leaflet preload.
const mapWebImport = Platform.OS === 'web'
  ? Promise.resolve(import('@/components/MapPage/Map.web'))
  : null;

const LazyWebMap = React.lazy(() =>
  (mapWebImport ?? Promise.resolve(import('@/components/MapPage/Map.web'))).then((m) => ({ default: (m.default ?? m) as ComponentType<any> }))
);

interface MapPanelProps {
    travelsData: any[];
    /** #2450 — total of the active radius query (server count), for the radius auto-fit. */
    travelsTotal?: number | null;
    /** First map result set is no longer loading; used only by the web tile startup gate. */
    initialResultsSettled?: boolean;
    routeResultsConfirmed?: boolean;
    /** Explicit URL target; web renders it even when absent from server results. */
    urlSelectedPlace?: Point | null;
    placeRequestsLayer?: MapPlaceRequestsLayer;
    coordinates: LatLng | null;
    /** Trusted current user fix, independent from the viewport/query center. */
    userLocation?: LatLng | null;
    /**
     * True when `coordinates` is not a trusted current geolocation fix. Cached,
     * default and explicit viewport anchors must not draw a real "you are here"
     * marker. Explicit origin flag replaces brittle Minsk coordinate-matching.
     */
    coordinatesAreFallback?: boolean;
    routePoints?: [number, number][];
    fullRouteCoords?: [number, number][];
    rebuildRevision?: number;
    publishRouteResult?: RouteResultPublisher;
    placesAlongRoute?: any[];
    mode?: 'radius' | 'route';
    setRoutePoints?: (points: [number, number][]) => void;
    onMapClick?: (lng: number, lat: number) => void;
    transportMode?: 'car' | 'bike' | 'foot';
    setRouteDistance: (distance: number) => void;
    setRouteDuration?: (durationSeconds: number) => void;
    setFullRouteCoords: (coords: [number, number][]) => void;
    setRouteElevationStats?: (gainMeters: number | null, lossMeters: number | null) => void;
    setRoutingLoading?: (loading: boolean) => void;
    setRoutingError?: (error: string | null) => void;
    radius?: string; // Радиус поиска в км
    mapClusterFilters?: MapClustersFilters;
    categoryFilterUnresolved?: boolean;
    onMapUiApiReady?: (api: MapUiApi | null) => void;
    onUserLocationChange?: ((loc: LatLng | null) => void) | undefined;
    onRequestUserLocation?: () => void | Promise<void>;
    onMapMove?: (center: MapMovePayload) => void;
    hideFloatingControls?: boolean;
    onMarkerSelect?: (point: any) => void;
    onMarkerOpened?: (point: any, surface: 'popup' | 'card') => void;
    onMapBackgroundTap?: () => void;
    suppressLeafletPopupOnSelect?: boolean;
}

/** Плейсхолдер для нативных платформ или во время загрузки карты */
function Placeholder({ text = i18nT('map:components.MapPage.MapPanel.karta_dostupna_tolko_v_brauzere_5c48664d'), showSkeleton = false }: { text?: string; showSkeleton?: boolean }) {
    const themeColors = useThemedColors();

    if (showSkeleton) {
        return (
            <View style={[styles.placeholder, { backgroundColor: themeColors.surface }]}>
                <MapSkeleton />
            </View>
        );
    }

    return (
        <View style={[styles.placeholder, { backgroundColor: themeColors.surface }]}>
            <ActivityIndicator size="large" color={themeColors.primary} />
            <Text style={[styles.placeholderText, { color: themeColors.textMuted }]}>{text}</Text>
        </View>
    );
}

const MapPanel: React.FC<MapPanelProps> = ({
                                               travelsData,
                                               travelsTotal = null,
                                               initialResultsSettled = true,
                                               routeResultsConfirmed,
                                               urlSelectedPlace,
                                               placeRequestsLayer,
                                               coordinates,
                                               userLocation,
                                               coordinatesAreFallback,
                                               routePoints = [],
                                               fullRouteCoords = [],
                                               placesAlongRoute = [],
                                               mode = 'radius',
                                               setRoutePoints = () => {},
                                               onMapClick = () => {},
                                               transportMode = 'car',
                                               rebuildRevision,
                                               publishRouteResult,
                                               setRouteDistance,
                                               setRouteDuration,
                                               setFullRouteCoords,
                                               setRouteElevationStats,
                                               setRoutingLoading,
                                               setRoutingError,
                                               radius,
                                               mapClusterFilters,
                                               categoryFilterUnresolved,
                                               onMapUiApiReady,
                                               onUserLocationChange,
                                               onRequestUserLocation,
                                               onMapMove,
                                               hideFloatingControls = false,
                                               onMarkerSelect,
                                               onMarkerOpened,
                                               onMapBackgroundTap,
                                               suppressLeafletPopupOnSelect = false,
	                                           }) => {
	    const isWeb = Platform.OS === 'web';
    const themeColors = useThemedColors();

	    // ✅ ИСПРАВЛЕНИЕ: Уникальный ключ для карты без недетерминированного SSR
    const [mapKeyVersion, setMapKeyVersion] = useState(0);

    const travelProp = useMemo(
        () => ({ data: travelsData, total: travelsTotal ?? null }),
        [travelsData, travelsTotal],
    );
    const nativeTravelProp = useMemo(
        () => ({ data: travelsData, total: travelsTotal ?? null }),
        [travelsData, travelsTotal],
    );

    // Safe coordinates with defaults - MUST be before any early returns
    const safeCoordinates = useMemo(() => {
        if (!coordinates || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)) {
            return { latitude: 53.9006, longitude: 27.559 }; // Default: Minsk
        }
        return coordinates;
    }, [coordinates]);

    // Реальная гео пользователя для нативного маркера «вы здесь». Production
    // callers pass `userLocation` explicitly; the legacy coordinates branch is
    // fail-closed and trusted only with coordinatesAreFallback={false}. Numeric
    // comparison with the Minsk/default center is intentionally forbidden.
    // null → синяя точка не рисуется.
    const resolvedUserLocation = useMemo<LatLng | null>(() => {
        if (userLocation !== undefined) {
            const latitude = Number(userLocation?.latitude);
            const longitude = Number(userLocation?.longitude);
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
            return { latitude, longitude };
        }
        if (coordinatesAreFallback !== false || !coordinates) return null;
        const { latitude, longitude } = coordinates;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
        return { latitude, longitude };
    }, [coordinates, coordinatesAreFallback, userLocation]);

    useEffect(() => {
        if (isWeb) return;
        onUserLocationChange?.(resolvedUserLocation);
    }, [isWeb, onUserLocationChange, resolvedUserLocation]);

    // ✅ ИСПРАВЛЕНИЕ: Функция для обработки ошибок и регенерации ключа карты
    const handleMapError = useCallback(() => {
        console.warn('[MapPanel] Map error occurred, regenerating map key...');
        setMapKeyVersion((prev) => prev + 1);
    }, []);

    // Early returns - AFTER all hooks
    if (!isWeb) {
        return (
            <View style={[styles.mapContainer, { backgroundColor: themeColors.surface }]}>
                {mode === 'route' && (
                    <MapRouteEngine
                        routePoints={routePoints}
                        transportMode={transportMode}
                        rebuildRevision={rebuildRevision}
                        publishRouteResult={publishRouteResult}
                        setRouteDistance={setRouteDistance}
                        setRouteDuration={setRouteDuration}
                        setFullRouteCoords={setFullRouteCoords}
                        setRouteElevationStats={setRouteElevationStats}
                        setRoutingLoading={setRoutingLoading}
                        setRoutingError={setRoutingError}
                    />
                )}
                <Map
                    travel={nativeTravelProp}
                    coordinates={safeCoordinates}
                    userLocation={resolvedUserLocation}
                    routePoints={routePoints}
                    fullRouteCoords={fullRouteCoords}
                    mapClusterFilters={mapClusterFilters}
                    categoryFilterUnresolved={categoryFilterUnresolved}
                    mode={mode}
                    transportMode={transportMode}
                    setRouteDistance={setRouteDistance}
                    setFullRouteCoords={setFullRouteCoords}
                    onMapClick={onMapClick}
                    onMapBackgroundTap={onMapBackgroundTap}
                    onMarkerSelect={onMarkerSelect}
                    onMapMove={onMapMove}
                    onMapUiApiReady={onMapUiApiReady}
                    onRequestUserLocation={onRequestUserLocation}
                />
            </View>
        );
    }

    return (
        <View style={[styles.mapContainer, { backgroundColor: themeColors.surface }]}>
            <MapErrorBoundary onError={handleMapError}>
                <Suspense fallback={<Placeholder text={i18nT('map:components.MapPage.MapPanel.initsializatsiya_karty_f0c55212')} showSkeleton={true} />}>
                  <LazyWebMap
                      key={`map-${mapKeyVersion}`}
                      travel={travelProp}
                      initialResultsSettled={initialResultsSettled}
                      routeResultsConfirmed={routeResultsConfirmed}
                      urlSelectedPlace={urlSelectedPlace}
                      placeRequestsLayer={placeRequestsLayer}
                      coordinates={safeCoordinates}
                      coordinatesAreFallback={coordinatesAreFallback}
                      userLocation={resolvedUserLocation}
                      routePoints={routePoints}
                      fullRouteCoords={fullRouteCoords}
                      placesAlongRoute={placesAlongRoute}
                      mode={mode}
                      setRoutePoints={setRoutePoints}
                      onMapClick={onMapClick}
                      transportMode={transportMode}
                      rebuildRevision={rebuildRevision}
                      publishRouteResult={publishRouteResult}
                      setRouteDistance={setRouteDistance}
                      setRouteDuration={setRouteDuration}
                      setFullRouteCoords={setFullRouteCoords}
                      setRouteElevationStats={setRouteElevationStats}
                      setRoutingLoading={setRoutingLoading}
                      setRoutingError={setRoutingError}
                      radius={radius}
                      mapClusterFilters={mapClusterFilters}
                      categoryFilterUnresolved={categoryFilterUnresolved}
                      onMapUiApiReady={onMapUiApiReady}
                      onUserLocationChange={onUserLocationChange}
                      onRequestUserLocation={onRequestUserLocation}
                      onMapMove={onMapMove}
                      hideFloatingControls={hideFloatingControls}
                      onMarkerSelect={onMarkerSelect}
                      onMarkerOpened={onMarkerOpened}
                      onMapBackgroundTap={onMapBackgroundTap}
                      suppressLeafletPopupOnSelect={suppressLeafletPopupOnSelect}
                  />
                </Suspense>
            </MapErrorBoundary>
        </View>
    );
};

export default React.memo(MapPanel);

const styles = StyleSheet.create({
    mapContainer: {
        flex: 1,
        ...(Platform.OS === 'web'
            ? ({
                  width: '100%',
                  height: '100%',
                  minHeight: 0,
                  position: 'relative',
              } as any)
            : null),
        borderRadius: DESIGN_TOKENS.radii.lg,
        overflow: 'hidden',
        // Native: no shadow and, above all, no elevation (#2219). On Android
        // elevation is Z, and siblings are dispatched by Z before index: the
        // map surface at elevation 8 took the native touch from every control
        // over it (JS still pressed the control) — a tap on «Моё
        // местоположение» also set a route point. Its iOS shadow was dead too:
        // `overflow: hidden` on the same view clips it. The desktop card shadow
        // is drawn by `mapHost` (#2172); the phone map is full-bleed.
        ...(Platform.OS === 'web'
            ? ({
                  boxShadow: DESIGN_TOKENS.shadows.card,
              } as any)
            : null),
    },
    placeholder: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        padding: 32,
        borderRadius: DESIGN_TOKENS.radii.lg,
    },
    placeholderText: {
        fontSize: 15,
        fontWeight: '500',
        textAlign: 'center',
        opacity: 0.8,
    },
});
