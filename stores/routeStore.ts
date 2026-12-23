import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { RoutePoint, RouteData, TransportMode, RouteCalculationResult } from '@/types/route';
import type { LatLng } from '@/types/coordinates';
import { RouteValidator } from '@/utils/routeValidator';
import { MAP_ROUTE_STORAGE_KEY } from '@/utils/mapStartupStorage';
import type { TripBikeType } from '@/api/plannedTripsTypes';
import { isTripBikeType, normalizeMapBikeType, routingGeometryKey } from '@/utils/bikeRoutingProfile';
import { DEFAULT_ROUTE_CORRIDOR_METERS, isRouteCorridorMeters, normalizeRouteCorridorMeters, type RouteCorridorMeters } from '@/constants/mapDefaults';

/** Итог попытки поставить точку маршрута: отказ несёт текст причины от валидатора. */
export type RoutePointResult = { ok: true } | { ok: false; error: string };

type RouteEndpointKind = 'start' | 'end';
type RouteEndpointOptions = { clearWaypoints?: boolean; preserveRouteOnReject?: boolean };
type RoutePointInput = Pick<RoutePoint, 'coordinates' | 'address'>;

const createRoutePoint = (input: RoutePointInput, type: RoutePoint['type']): RoutePoint => ({
  ...input,
  id: `point-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
  type,
  timestamp: Date.now(),
});

/**
 * Точка, которую заменит `setEndpoint`: существующий старт или финиш. Пока точка
 * одна, она — старт, и `end` добавляет новую точку, а не заменяет её.
 */
const endpointTarget = (points: RoutePoint[], kind: RouteEndpointKind): RoutePoint | null => {
  if (kind === 'start') return points.find((p) => p.type === 'start') ?? points[0] ?? null;
  if (points.length < 2) return null;
  return points.find((p) => p.type === 'end') ?? points[points.length - 1] ?? null;
};

const probePoint = (coordinates: LatLng): RoutePoint => ({
  id: 'probe',
  coordinates,
  address: '',
  type: 'waypoint',
  timestamp: 0,
});

const validateEndpoint = (points: RoutePoint[], target: RoutePoint | null, coordinates: LatLng) =>
  RouteValidator.canAddPoint(points.filter((point) => point.id !== target?.id), probePoint(coordinates));

interface RouteState {
  // Mode
  mode: 'radius' | 'route';
  transportMode: TransportMode;
  bikeType: TripBikeType;
  setBikeType: (type: TripBikeType) => void;
  routeCorridorMeters: RouteCorridorMeters;
  setRouteCorridorMeters: (meters: RouteCorridorMeters) => void;
  
  // Points
  points: RoutePoint[];
  
  // Calculated route
  route: RouteData | null;
  routeKey: string | null;
  rebuildRevision: number;
  
  // Loading state
  isBuilding: boolean;
  error: string | null;
  
  // Actions
  setMode: (mode: 'radius' | 'route') => void;
  setTransportMode: (mode: TransportMode) => void;
  
  addPoint: (coordinates: LatLng, address: string) => RoutePointResult;
  startRouteTo: (destination: RoutePointInput, origin?: RoutePointInput) => RoutePointResult;
  /**
   * Поставить или заменить старт / финиш маршрута — единый путь для полей
   * адреса, клика по карте и карточки места (#3583, #3598). `end` при пустом
   * маршруте становится стартом: первая точка маршрута всегда старт. Замена
   * проходит ту же проверку дистанции, что и добавление.
   */
  setEndpoint: (kind: RouteEndpointKind, coordinates: LatLng, address: string, options?: RouteEndpointOptions) => RoutePointResult;
  /** Можно ли поставить старт / финиш сюда — та же проверка, что в `setEndpoint`. */
  canSetEndpoint: (kind: RouteEndpointKind, coordinates: LatLng) => boolean;
  removePoint: (id: string) => void;
  updatePoint: (id: string, updates: Partial<RoutePoint>) => void;
  reorderPoints: (points: RoutePoint[]) => void;
  swapStartEnd: () => void;
  clearRoute: () => void;
  clearRouteAndSetMode: (mode: 'radius' | 'route') => void;
  forceRebuild: () => void;
  
  setRoute: (route: RouteData | null) => void;
  publishRouteResult: (result: RouteCalculationResult) => void;
  setBuilding: (isBuilding: boolean) => void;
  setError: (error: string | null) => void;
  
  // Computed
  getStartPoint: () => RoutePoint | null;
  getEndPoint: () => RoutePoint | null;
  getWaypoints: () => RoutePoint[];
}

const currentRouteKey = (state: Pick<RouteState, 'points' | 'transportMode' | 'bikeType'>) =>
  routingGeometryKey(state.transportMode, state.points.map(p => [p.coordinates.lng, p.coordinates.lat]),
    normalizeMapBikeType(state.bikeType));

export const selectBuiltWalk = (state: RouteState): RouteData | null =>
  state.mode === 'route' && state.transportMode === 'foot' && state.points.length === 2 &&
  !state.error && !state.isBuilding && state.route?.isOptimal && !state.route.error &&
  state.routeKey === currentRouteKey(state) ? state.route : null;

/** V2 accepts only a current 2-point route with provider and mode provenance. */
export const selectBuiltModeShare = (state: RouteState): RouteData | null =>
  state.points.length === 2 && state.route?.verifiedOrsMode === state.transportMode
    ? selectDownloadableMapRoute(state) : null;

/** A successful current routed geometry, not selected stops or an estimated fallback. */
export const selectDownloadableMapRoute = (state: RouteState): RouteData | null =>
  state.mode === 'route' && state.points.length >= 2 && !state.error && !state.isBuilding &&
  state.route?.isOptimal && !state.route.error && state.routeKey === currentRouteKey(state) &&
  Number.isFinite(state.route.distance) && state.route.distance > 0 && Array.isArray(state.route.coordinates) && state.route.coordinates.length >= 2 &&
  state.route.coordinates.every(point => !!point && Number.isFinite(point.lat) && Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180) ? state.route : null;

export const useRouteStore = create<RouteState>()(
  persist(
    (set, get) => ({
      // Initial state
      mode: 'radius',
      transportMode: 'car',
      bikeType: 'regular',
      setBikeType: (bikeType) => {
        const state = get();
        if (!isTripBikeType(bikeType) || bikeType === state.bikeType) return;
        set(state.transportMode === 'bike' ? { bikeType, route: null, routeKey: null, error: null } : { bikeType });
      },
      routeCorridorMeters: DEFAULT_ROUTE_CORRIDOR_METERS,
      setRouteCorridorMeters: (meters) => { if (isRouteCorridorMeters(meters)) set({ routeCorridorMeters: meters }); },
      points: [],
      route: null,
      routeKey: null,
      rebuildRevision: 0,
      isBuilding: false,
      error: null,

      // Actions
      setMode: (mode) => set({ mode }),
      
      setTransportMode: (transportMode) => {
        set({ transportMode, route: null });
      },

      addPoint: (coordinates, address) => {
        const points = get().points;
        const type: RoutePoint['type'] = points.length === 0 ? 'start' : 'end';
        const newPoint = createRoutePoint({ coordinates, address }, type);

        // #3598: проверка ДО изменения точек. Раньше при трёх и более точках
        // прежний финиш становился промежуточной ещё до проверки и оставался
        // ею, даже если новую точку отклоняли.
        const validation = RouteValidator.canAddPoint(points, newPoint);
        if (!validation.valid) {
          const error = RouteValidator.getErrorMessage(validation);
          set({ error, isBuilding: false });
          return { ok: false, error };
        }

        // Прежний финиш становится промежуточной точкой.
        const kept = points.length >= 2
          ? points.map((p, i) => (i === points.length - 1 ? { ...p, type: 'waypoint' as const } : p))
          : points;

        set({
          points: [...kept, newPoint],
          route: null,
          error: null,
        });
        return { ok: true };
      },

      startRouteTo: (destination, origin) => {
        const points = origin ? [createRoutePoint(origin, 'start')] : [];
        const point = createRoutePoint(destination, origin ? 'end' : 'start');
        const validation = RouteValidator.canAddPoint(points, point);
        if (!validation.valid) return { ok: false, error: RouteValidator.getErrorMessage(validation) };
        set({ mode: 'route', points: [...points, point], route: null, routeKey: null, error: null, isBuilding: false });
        return { ok: true };
      },

      canSetEndpoint: (kind, coordinates) => {
        const points = get().points;
        return validateEndpoint(points, endpointTarget(points, kind), coordinates).valid;
      },

      setEndpoint: (kind, coordinates, address, options) => {
        const state = get();
        const target = endpointTarget(state.points, kind);
        if (!target) return state.addPoint(coordinates, address);

        const points = kind === 'end' && options?.clearWaypoints && state.points.length > 2
          ? [state.points[0], target]
          : state.points;
        const validation = validateEndpoint(points, target, coordinates);
        if (!validation.valid) {
          const error = RouteValidator.getErrorMessage(validation);
          if (!options?.preserveRouteOnReject) set({ error, isBuilding: false });
          return { ok: false, error };
        }
        set({
          points: points.map((point) => point.id === target.id ? { ...point, coordinates, address } : point),
          route: null,
          error: null,
        });
        return { ok: true };
      },

      removePoint: (id) => {
        const points = get().points.filter(p => p.id !== id);
        
        // Recalculate types
        const updatedPoints = points.map((p, i) => ({
          ...p,
          type: i === 0 ? 'start' as const : 
                i === points.length - 1 ? 'end' as const : 
                'waypoint' as const,
        }));

        set({ 
          points: updatedPoints,
          route: null,
          error: null,
        });
      },

      updatePoint: (id, updates) => {
        set({
          points: get().points.map(p => 
            p.id === id ? { ...p, ...updates } : p
          ),
          route: null,
        });
      },

      reorderPoints: (points) => {
        // Recalculate types after reordering
        const updatedPoints = points.map((p, i) => ({
          ...p,
          type: i === 0 ? 'start' as const : 
                i === points.length - 1 ? 'end' as const : 
                'waypoint' as const,
        }));

        set({ 
          points: updatedPoints,
          route: null,
        });
      },

      swapStartEnd: () => {
        const points = get().points;
        if (points.length < 2) return;
        const swapped = [...points];
        // swap first and last entries
        const first = swapped[0];
        swapped[0] = swapped[swapped.length - 1];
        swapped[swapped.length - 1] = first;
        // Recalculate types
        const updatedPoints = swapped.map((p, i) => ({
          ...p,
          type: i === 0 ? 'start' as const :
                i === swapped.length - 1 ? 'end' as const :
                'waypoint' as const,
        }));
        set({
          points: updatedPoints,
          route: null,
          error: null,
        });
      },

      clearRoute: () => {
        set({
          points: [],
          route: null,
          error: null,
          isBuilding: false,
        });
      },

      clearRouteAndSetMode: (mode) => {
        set({
          mode,
          points: [],
          route: null,
          error: null,
          isBuilding: false,
        });
      },

      forceRebuild: () => {
        const state = get();
        if (state.points.length < 2) return;
        const healthy = state.route?.isOptimal && state.routeKey === currentRouteKey(state);
        set({
          rebuildRevision: state.rebuildRevision + 1,
          route: healthy ? state.route : null,
          error: null,
          isBuilding: true,
        });
      },

      setRoute: (route) => set({ route, routeKey: route ? currentRouteKey(get()) : null, isBuilding: false }),

      publishRouteResult: (result) => {
        const state = get();
        if (!result.routeKey || result.routeKey !== currentRouteKey(state) ||
            result.rebuildRevision !== state.rebuildRevision) return;
        const validGeometry = result.coords.length >= 2 && result.coords.every(([lng, lat]) =>
          Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90);
        if (!validGeometry || !Number.isFinite(result.distance) || !Number.isFinite(result.duration)) return;
        const healthy = state.route?.isOptimal && state.routeKey === result.routeKey;
        if (!result.isOptimal && healthy) {
          set({ error: result.error, isBuilding: false });
          return;
        }
        set({
          route: {
            coordinates: result.coords.map(([lng, lat]) => ({ lng, lat })),
            distance: result.distance,
            duration: result.duration,
            isOptimal: result.isOptimal,
            ...(result.isOptimal && !result.error && result.verifiedOrsMode === state.transportMode
              ? { verifiedOrsMode: result.verifiedOrsMode } : {}),
            error: result.error ?? undefined,
            ...(healthy ? { elevationGain: state.route?.elevationGain, elevationLoss: state.route?.elevationLoss } : {}),
          },
          routeKey: result.routeKey,
          error: result.error,
          isBuilding: false,
        });
      },

      setBuilding: (isBuilding) => set({ isBuilding }),
      
      setError: (error) => set(error ? { error, isBuilding: false } : { error }),

      // Computed getters
      getStartPoint: () => {
        const points = get().points;
        return points.find(p => p.type === 'start') || points[0] || null;
      },

      getEndPoint: () => {
        const points = get().points;
        return points.find(p => p.type === 'end') || points[points.length - 1] || null;
      },

      getWaypoints: () => {
        return get().points.filter(p => p.type === 'waypoint');
      },
    }),
    {
      name: MAP_ROUTE_STORAGE_KEY,
      storage: createJSONStorage(() => {
        if (Platform.OS === 'web') {
          // Web coordinates are handled only by the owner-aware map draft lifecycle.
          // Discard the old unscoped persistence; never assign it to a new viewer.
          try { if (typeof localStorage !== 'undefined') localStorage.removeItem(MAP_ROUTE_STORAGE_KEY); } catch { /* unavailable */ }
          return { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
        }
        return AsyncStorage;
      }),
      // #211 — НЕ персистим mode: карта всегда открывается в режиме «места» (radius),
      // иначе вернувшийся после построения маршрута пользователь попадает в route-режим
      // с отключённым radius-запросом и видит пустую карту до ручного переключения.
      // transportMode и points сохраняем — построенный маршрут не теряется.
      partialize: (state) => ({
        transportMode: state.transportMode,
        bikeType: state.bikeType,
        points: state.points,
      }),
      // Форсим mode='radius' при рехидрации, чтобы и у существующих пользователей
      // со старым persisted mode='route' карта открывалась в режиме «места».
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<RouteState>),
        mode: 'radius' as const,
        bikeType: normalizeMapBikeType((persisted as Partial<RouteState>)?.bikeType),
        routeCorridorMeters: normalizeRouteCorridorMeters((persisted as Partial<RouteState>)?.routeCorridorMeters),
      }),
    }
  )
);
