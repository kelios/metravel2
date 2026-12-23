import type { RouteResultPublisher } from '@/types/route';
/**
 * Route controller - manages route building, points, and actions
 * @module hooks/map/useRouteController
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { CoordinateConverter } from '@/utils/coordinateConverter';
import { CLUSTER_DISABLE_ZOOM } from '@/components/MapPage/Map/clusterFitBounds';
import { useRouteStoreAdapter } from '@/hooks/useRouteStoreAdapter';
import { useRouteStore } from '@/stores/routeStore';
import { useBottomSheetStore } from '@/stores/bottomSheetStore';
import { getLiveUserPosition } from '@/hooks/map/liveUserPosition';
import { useMapPanelStore } from '@/stores/mapPanelStore';
import { logMessage } from '@/utils/logger';
import { showRoutePointAddedToast, showRoutePointRejectedToast } from '@/utils/mapToasts';
import type { MapUiApi } from '@/types/mapUi';
import type { LatLng } from '@/types/coordinates';
import type { RoutePoint } from '@/types/route';
import type { TravelCoords } from '@/types/types';
import { translate as i18nT } from '@/i18n'


interface UseRouteControllerOptions {
  /**
   * Map UI API for controlling map view and popups
   */
  mapUiApi: MapUiApi | null;
  /**
   * Current user/search origin used when building a route from a nearby card.
   */
  originCoordinates?: { latitude: number; longitude: number } | null;
}

interface UseRouteControllerResult {
  /**
   * Current map mode
   */
  mode: 'radius' | 'route';

  /**
   * Set map mode
   */
  setMode: (mode: 'radius' | 'route') => void;

  /**
   * Transport mode
   */
  transportMode: 'car' | 'bike' | 'foot';

  /**
   * Set transport mode
   */
  setTransportMode: (mode: 'car' | 'bike' | 'foot') => void;

  /**
   * Route points (tuples [lng, lat])
   */
  routePoints: [number, number][];

  /**
   * Route store points (with metadata)
   */
  routeStorePoints: RoutePoint[];

  /**
   * Start address
   */
  startAddress: string;

  /**
   * End address
   */
  endAddress: string;

  /**
   * Route distance in meters
   */
  routeDistance: number | null;

  /**
   * Route duration in seconds
   */
  routeDuration: number | null;

  /**
   * Route elevation gain in meters (bike/foot)
   */
  routeElevationGain: number | null;

  /**
   * Route elevation loss in meters (bike/foot)
   */
  routeElevationLoss: number | null;

  /**
   * Full route coordinates
   */
  fullRouteCoords: [number, number][];
  rebuildRevision: number;
  publishRouteResult: RouteResultPublisher;

  /**
   * Set route points
   */
  setRoutePoints: (points: [number, number][], options?: { force?: boolean }) => void;

  /**
   * Set route distance
   */
  setRouteDistance: (distance: number) => void;

  /**
   * Set route duration (seconds)
   */
  setRouteDuration: (durationSeconds: number) => void;

  /**
   * Set full route coordinates
   */
  setFullRouteCoords: (coords: [number, number][]) => void;

  /**
   * Set elevation gain/loss (meters)
   */
  setRouteElevationStats: (gainMeters: number | null, lossMeters: number | null) => void;

  /**
   * Clear route
   */
  handleClearRoute: () => void;

  /**
   * Handle address select
   */
  handleAddressSelect: (address: string, coords: LatLng, isStart: boolean) => boolean;

  /**
   * Handle address clear
   */
  handleAddressClear: (isStart: boolean) => void;

  /**
   * Remove route point
   */
  onRemoveRoutePoint: (id: string) => void;

  /**
   * Swap start and end
   */
  swapStartEnd: () => void;

  /**
   * Is building route
   */
  routingLoading: boolean;

  /**
   * Routing error
   */
  routingError: string | boolean | null;

  /**
   * Set routing loading state
   */
  setRoutingLoading: (loading: boolean) => void;

  /**
   * Set routing error (null to clear)
   */
  setRoutingError: (error: string | null) => void;

  /**
   * Handle map click (for route building)
   */
  handleMapClick: (lng: number, lat: number) => void;

  /**
   * Build route to specific travel item
   */
  buildRouteTo: (item: TravelCoords) => void;

  /**
   * Add a travel item as the next route point without opening place popups.
   */
  addRoutePointFromTravel: (item: RouteFocusItem) => boolean;

  /**
   * Focus the map on a travel item (center + open popup) without switching mode
   */
  focusPlace: (item: RouteFocusItem, popupKey?: string, isCurrent?: () => boolean) => boolean;
}

type RouteFocusItem = Pick<TravelCoords, 'coord' | 'address'> & { name?: string; title?: string };

type FocusTarget = {
  coordStr: string;
  popupCoordCandidates: string[];
  targetCoords: { lat: number; lng: number } | null;
};

function resolveFocusTarget(item: RouteFocusItem): FocusTarget | null {
  if (!item?.coord) return null;
  const rawCoordStr = String(item.coord);
  const cleanedCoordStr = rawCoordStr.replace(/;/g, ',').split(',').map(part => part.trim()).join(',');
  const parsed = CoordinateConverter.fromLooseString(rawCoordStr);
  if (!parsed) return null;
  // Keep the focus string normalized for stable zooming.
  const coordStr = CoordinateConverter.toString(parsed);
  const targetCoords = { lat: parsed.lat, lng: parsed.lng };

  // Popup matching can be sensitive to exact string keys (e.g. full precision).
  // Try a small set of candidates in a stable order.
  const popupCoordCandidates = Array.from(
    new Set([cleanedCoordStr, rawCoordStr, coordStr].filter(Boolean))
  );

  return { coordStr, popupCoordCandidates, targetCoords };
}

/**
 * Manages route building, points, and related actions
 *
 * Features:
 * - Route point management (add, remove, swap)
 * - Map click handling for route building
 * - Build route to specific travel
 * - Auto-build route when points change
 * - Transport mode selection
 *
 * @example
 * ```typescript
 * const {
 *   mode,
 *   setMode,
 *   routePoints,
 *   handleMapClick,
 *   buildRouteTo,
 * } = useRouteController({ mapUiApi });
 * ```
 */
export function useRouteController(
  options: UseRouteControllerOptions
): UseRouteControllerResult {
  const { mapUiApi, originCoordinates } = options;

  // Route store
  const routeStore = useRouteStoreAdapter();
  const {
    mode,
    setMode,
    transportMode,
    setTransportMode,
    routePoints,
    startAddress,
    endAddress,
    routeDistance,
    routeDuration,
    routeElevationGain,
    routeElevationLoss,
    fullRouteCoords,
    rebuildRevision,
    publishRouteResult,
    setRoutePoints,
    setRouteDistance,
    setRouteDuration,
    setFullRouteCoords,
    setRouteElevationStats,
    handleClearRoute,
    handleAddressSelect,
    handleAddressClear,
    points: routeStorePoints,
    isBuilding: routingLoading,
    error: routingError,
    setBuilding,
    setError,
  } = routeStore;

  // Handle map click for route building
  const lastRouteClickRef = useRef<{ lng: number; lat: number; ts: number } | null>(null);
  const popupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Снимаем отложенное открытие попапа при unmount — иначе колбэк дёргает
  // mapUiApi на возможно уже снятой карте после teardown.
  useEffect(() => {
    return () => {
      if (popupTimerRef.current) {
        clearTimeout(popupTimerRef.current);
        popupTimerRef.current = null;
      }
    };
  }, []);

  const addOrReplaceRoutePoint = useCallback(
    (coords: LatLng, address: string) => {
      setMode('route');

      // Read the latest store points (avoid stale closures).
      const currentPoints = useRouteStore.getState().points;

      // Native-like UX: keep only start + end points.
      // 1st click -> start, 2nd click -> end, 3rd click -> replace end.
      // Older routes can have waypoints. Drop them only after accepting the new end.
      const options = currentPoints.length > 2 ? { clearWaypoints: true } : undefined;

      // #3598: тот же путь, что у полей адреса и карточки места. Отказ валидатора
      // (слишком близко к другой точке) показывается, а не подменяется тостом
      // «Точка добавлена», как было раньше.
      const result = useRouteStore
        .getState()
        .setEndpoint(currentPoints.length === 0 ? 'start' : 'end', coords, address, options);
      if (!result.ok) {
        showRoutePointRejectedToast(result.error);
        return false;
      }
      if (currentPoints.length < 2) {
        showRoutePointAddedToast(currentPoints.length + 1, currentPoints.length === 0);
      }
      return true;
    },
    [setMode]
  );

  const handleMapClick = useCallback(
    (lng: number, lat: number) => {
      if (
        !Number.isFinite(lng) ||
        !Number.isFinite(lat) ||
        lng < -180 ||
        lng > 180 ||
        lat < -90 ||
        lat > 90
      ) {
        logMessage('[map] Invalid coordinates received', 'warning', { scope: 'map', lng, lat });
        return;
      }

      if (mode === 'route') {
        // Guard against duplicate click events fired by the map layer.
        const now = Date.now();
        const prev = lastRouteClickRef.current;
        if (
          prev &&
          now - prev.ts < 250 &&
          Math.abs(prev.lng - lng) < 0.000001 &&
          Math.abs(prev.lat - lat) < 0.000001
        ) {
          return;
        }
        lastRouteClickRef.current = { lng, lat, ts: now };

        const coords = { lat, lng };
        const address = CoordinateConverter.formatCoordinates(coords);

        addOrReplaceRoutePoint(coords, address);
      }
    },
    [mode, addOrReplaceRoutePoint]
  );

  const addRoutePointFromTravel = useCallback(
    (item: RouteFocusItem) => {
      const target = resolveFocusTarget(item);
      if (!target?.targetCoords) return false;
      const { coordStr, targetCoords } = target;
      const address = String(
        item.address ||
          item.name ||
          item.title ||
          CoordinateConverter.formatCoordinates(targetCoords),
      );

      const accepted = addOrReplaceRoutePoint(targetCoords, address);

      try {
        mapUiApi?.focusOnCoord?.(coordStr, { zoom: CLUSTER_DISABLE_ZOOM });
      } catch {
        // noop
      }
      return accepted;
    },
    [addOrReplaceRoutePoint, mapUiApi]
  );

  // Build route to travel item
  const buildRouteTo = useCallback(
    (item: TravelCoords) => {
      const target = resolveFocusTarget(item);
      if (!target) return;
      const { coordStr, popupCoordCandidates, targetCoords } = target;
      const bottomSheetStore = useBottomSheetStore.getState();
      const shouldCollapseBottomSheet = bottomSheetStore.state !== 'collapsed';
      // Живые тики GPS не идут в React-состояние (см. hooks/map/liveUserPosition),
      // поэтому старт «от меня» берём из канала — иначе за рулём маршрут строился бы
      // от точки последнего явного запроса геолокации.
      const live = getLiveUserPosition();
      const origin = live
        ? { latitude: live.latitude, longitude: live.longitude }
        : originCoordinates;
      const originCoords =
        origin &&
        Number.isFinite(origin.latitude) &&
        Number.isFinite(origin.longitude)
          ? { lat: origin.latitude, lng: origin.longitude }
          : null;

      const popupOpenDelayMs = shouldCollapseBottomSheet ? 520 : 420;

      if (shouldCollapseBottomSheet) {
        try {
          useMapPanelStore.getState().requestCollapse();
        } catch {
          // noop
        }
      }

      if (targetCoords) {
        // Списки мест могут отдавать name/title сверх базового TravelCoords.
        const labels = item as TravelCoords & { name?: string; title?: string };
        const address = String(item.address || labels.name || labels.title || CoordinateConverter.formatCoordinates(targetCoords));
        const result = useRouteStore.getState().startRouteTo(
          { coordinates: targetCoords, address },
          originCoords ? {
            coordinates: originCoords,
            address: i18nT('map:hooks.map.useRouteController.moe_mestopolozhenie_64cab0dd'),
          } : undefined,
        );
        if (!result.ok) {
          showRoutePointRejectedToast(result.error);
          return;
        }
      }

      try {
        mapUiApi?.focusOnCoord?.(coordStr, { zoom: 14 });
      } catch {
        // noop
      }

      try {
        // Open popup after the map starts moving so user immediately sees the exact point.
        if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
        popupTimerRef.current = setTimeout(() => {
          popupTimerRef.current = null;
          for (const candidate of popupCoordCandidates) {
            try {
              mapUiApi?.openPopupForCoord?.(candidate);
            } catch {
              // noop
            }
          }
        }, popupOpenDelayMs);
      } catch {
        // noop
      }
    },
    [mapUiApi, originCoordinates]
  );

  // Focus the map on a travel item WITHOUT switching mode or touching the route.
  // Used by list-card taps: in radius mode building a route would clear the
  // nearby results (enabledRoute=false) and the target marker would vanish, so
  // the popup could never open. Here we only center + open the popup.
  const focusPlace = useCallback(
    (item: RouteFocusItem, popupKey?: string, isCurrent?: () => boolean) => {
      const target = resolveFocusTarget(item);
      if (!target || (isCurrent && (!target.targetCoords || !isCurrent() || !mapUiApi?.focusOnCoord))) return false;
      const { coordStr, popupCoordCandidates } = target;
      const bottomSheetStore = useBottomSheetStore.getState();
      const shouldCollapseBottomSheet = bottomSheetStore.state !== 'collapsed';
      const popupOpenDelayMs = shouldCollapseBottomSheet ? 520 : 420;

      if (shouldCollapseBottomSheet) {
        try {
          useMapPanelStore.getState().requestCollapse();
        } catch {
          // noop
        }
      }

      let dispatched = false;
      try {
        // Зум фокуса >= CLUSTER_DISABLE_ZOOM, чтобы маркер вышел из кластера и
        // попап реально открылся (кластеризация отключается только на zoom >= 16).
        mapUiApi?.focusOnCoord?.(coordStr, { zoom: CLUSTER_DISABLE_ZOOM });
        dispatched = Boolean(mapUiApi?.focusOnCoord);
      } catch {
        // noop
      }

      if (isCurrent && !dispatched) return false;
      try {
        if (popupTimerRef.current) clearTimeout(popupTimerRef.current);
        popupTimerRef.current = setTimeout(() => {
          popupTimerRef.current = null;
          if (isCurrent && !isCurrent()) return;
          if (popupKey) {
            try {
              mapUiApi?.openPopupForCoord?.(coordStr, popupKey);
            } catch {
              // noop
            }
            return;
          }
          for (const candidate of popupCoordCandidates) {
            try {
              mapUiApi?.openPopupForCoord?.(candidate);
            } catch {
              // noop
            }
          }
        }, popupOpenDelayMs);
      } catch {
        // noop
      }
      return dispatched;
    },
    [mapUiApi]
  );

  return useMemo(() => ({
    mode,
    setMode,
    transportMode,
    setTransportMode,
    routePoints,
    routeStorePoints,
    startAddress,
    endAddress,
    routeDistance,
    routeDuration,
    routeElevationGain,
    routeElevationLoss,
    fullRouteCoords,
    rebuildRevision,
    publishRouteResult,
    setRoutePoints,
    setRouteDistance,
    setRouteDuration,
    setFullRouteCoords,
    setRouteElevationStats,
    handleClearRoute,
    handleAddressSelect,
    handleAddressClear,
    onRemoveRoutePoint: routeStore.removePoint,
    swapStartEnd: routeStore.swapStartEnd,
    routingLoading,
    routingError,
    setRoutingLoading: setBuilding,
    setRoutingError: setError,
    handleMapClick,
    buildRouteTo,
    addRoutePointFromTravel,
    focusPlace,
  }), [
    mode,
    setMode,
    transportMode,
    setTransportMode,
    routePoints,
    routeStorePoints,
    startAddress,
    endAddress,
    routeDistance,
    routeDuration,
    routeElevationGain,
    routeElevationLoss,
    fullRouteCoords,
    rebuildRevision,
    publishRouteResult,
    setRoutePoints,
    setRouteDistance,
    setRouteDuration,
    setFullRouteCoords,
    setRouteElevationStats,
    handleClearRoute,
    handleAddressSelect,
    handleAddressClear,
    routeStore.removePoint,
    routeStore.swapStartEnd,
    routingLoading,
    routingError,
    setBuilding,
    setError,
    handleMapClick,
    buildRouteTo,
    addRoutePointFromTravel,
    focusPlace,
  ]);
}
