import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { DESIGN_TOKENS } from '@/constants/designSystem';
import { useThemedColors } from '@/hooks/useTheme';

import type { MapUiApi } from '@/types/mapUi';
import type { UserPointsMapProps } from './UserPointsMap';
import { nearestWorldLongitude, wrappedBoundsReference, wrapLongitude } from '@/utils/circularLongitude';
import { buildUserPointsTravelData, getUserPointsCenter, getUserPointsFocusBounds, normalizeUserPoints } from './userPointsMapData';

// На native переиспользуем рабочий WebView+Leaflet стек экрана /map
// (components/MapPage/Map → Map.ios, который Map.android ре-экспортирует).
// Прежняя реализация требовала react-native-maps, которого НЕТ в бандле —
// require падал в try/catch и компонент монтировал пустой <View> (#545
// regression: на устройстве канвас карты пустой, без WebView-узла).
/** Пустая коллекция без геолокации — вид на мир, а не на зашитую столицу (#3135). */
const NATIVE_WORLD_VIEW_CENTER = { lat: 20, lng: 0 };

export const UserPointsMapNative: React.FC<UserPointsMapProps> = ({
  points,
  center,
  locateTarget,
  onViewIntent,
  searchMarker: _searchMarker,
  activePointId,
  onPointPress,
  onMapPress,
  routeLines,
  height,
  initialView,
}) => {
  const colors = useThemedColors();
  const styles = React.useMemo(() => createStyles(colors), [colors]);

  // Резолвим WebView+Leaflet карту экрана /map только на native, чтобы web-бандл
  // userpoints не тянул Map.web (у web уже свой UserPointsMapWeb выше).
  const MapPageNativeMap = React.useMemo<React.ComponentType<any> | null>(() => {
    if (Platform.OS === 'web') return null;
    try {
      const mod = require('@/components/MapPage/Map');
      return (mod?.default ?? mod) as React.ComponentType<any>;
    } catch {
      return null;
    }
  }, []);

  const safePoints = React.useMemo(() => normalizeUserPoints(points), [points]);

  const hasRouteLine = (routeLines ?? []).some(route => Array.isArray(route?.line) && route.line.length >= 2);
  const wrapReference = React.useMemo(() => hasRouteLine ? undefined : wrappedBoundsReference(getUserPointsFocusBounds(safePoints, 1)), [hasRouteLine, safePoints]);
  const travelData = React.useMemo(() => buildUserPointsTravelData(safePoints), [safePoints]);

  const mapCenter = React.useMemo(() => {
    const c = getUserPointsCenter(center ?? initialView, safePoints, !hasRouteLine) ?? NATIVE_WORLD_VIEW_CENTER;
    return { latitude: c.lat, longitude: c.lng };
  }, [center, initialView, hasRouteLine, safePoints]);

  // #5407: досылкой нажатия до готовности WebView владеет сама карта.
  const mapUiApiRef = React.useRef<MapUiApi | null>(null);
  const handleMapUiApiReady = React.useCallback((api: MapUiApi | null) => { mapUiApiRef.current = api; }, []);
  React.useEffect(() => {
    if (locateTarget && !locateTarget.signal?.aborted) {
      const { lat, lng } = locateTarget;
      mapUiApiRef.current?.centerOnUser({ lat, lng });
    }
  }, [locateTarget]);

  const activeCoordinates = React.useMemo(() => {
    const activeId = Number(activePointId);
    if (!Number.isFinite(activeId)) return null;
    const target = safePoints.find((p: any) => Number(p?.id) === activeId);
    if (!target) return null;
    return { latitude: target.latitude, longitude: wrapReference === undefined ? target.longitude : nearestWorldLongitude(target.longitude, wrapReference) };
  }, [activePointId, safePoints, wrapReference]);

  // coordinates обновляет только стартовый якорь. Явный выбор должен
  // вытеснить ещё не применённое центрирование, в том числе до READY.
  const selectedCoord = activeCoordinates
    ? `${activeCoordinates.latitude},${wrapLongitude(activeCoordinates.longitude)}` : undefined;
  React.useEffect(() => {
    if (selectedCoord) mapUiApiRef.current?.focusOnCoord?.(selectedCoord);
  }, [activePointId, selectedCoord]);

  const routePoints = React.useMemo<[number, number][]>(() => {
    const first = (routeLines ?? []).find((r) => Array.isArray(r?.line) && r.line.length >= 2);
    if (!first) return [];
    return first.line.map(([lat, lng]) => [lng, lat] as [number, number]);
  }, [routeLines]);

  const handleMarkerSelect = React.useCallback(
    (point: { id?: number | string }) => {
      const id = Number(point?.id);
      if (!Number.isFinite(id)) return;
      const original = safePoints.find((p: any) => Number(p?.id) === id);
      if (original) onPointPress?.(original);
    },
    [onPointPress, safePoints]
  );

  const handleMapClick = React.useCallback(
    (lng: number, lat: number) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      onMapPress?.({ lat, lng: wrapLongitude(lng) });
    },
    [onMapPress]
  );

  if (!MapPageNativeMap) {
    return <View style={[styles.container, height ? { height } : null]} />;
  }

  return (
    <View style={[styles.container, height ? { height } : null]} onTouchStart={onViewIntent}>
      <MapPageNativeMap
        travel={{ data: travelData }}
        pointsOnly
        personalDisplayLongitudeReference={routePoints.length < 2 ? wrapReference : undefined}
        coordinates={activeCoordinates ?? mapCenter}
        routePoints={routePoints}
        fullRouteCoords={routePoints}
        mode={routePoints.length >= 2 ? 'route' : 'radius'}
        onMapClick={handleMapClick}
        onMarkerSelect={handleMarkerSelect}
        onMapUiApiReady={handleMapUiApiReady}
      />
    </View>
  );
};

const createStyles = (colors: ReturnType<typeof useThemedColors>) =>
  StyleSheet.create({
    container: {
      width: '100%',
      flex: 1,
      borderRadius: DESIGN_TOKENS.radii.sm,
      overflow: 'hidden',
      backgroundColor: colors.backgroundTertiary,
    },
  });
