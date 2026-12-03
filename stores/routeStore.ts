import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { RoutePoint, RouteData, TransportMode, RouteCalculationResult } from '@/types/route';
import type { LatLng } from '@/types/coordinates';
import { RouteValidator } from '@/utils/routeValidator';
import { MAP_ROUTE_STORAGE_KEY } from '@/utils/mapStartupStorage';

interface RouteState {
  // Mode
  mode: 'radius' | 'route';
  transportMode: TransportMode;
  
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
  
  addPoint: (coordinates: LatLng, address: string) => void;
  /**
   * Поставить или заменить старт / финиш маршрута — единый путь для полей
   * адреса и карточки места (#3583). `end` при пустом маршруте становится
   * стартом: первая точка маршрута всегда старт.
   */
  setEndpoint: (kind: 'start' | 'end', coordinates: LatLng, address: string) => void;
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

const currentRouteKey = (state: Pick<RouteState, 'points' | 'transportMode'>) =>
  state.points.length >= 2
    ? `${state.transportMode}-${state.points.map(p => `${p.coordinates.lng},${p.coordinates.lat}`).join('|')}`
    : '';

export const useRouteStore = create<RouteState>()(
  persist(
    (set, get) => ({
      // Initial state
      mode: 'radius',
      transportMode: 'car',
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
        
        // Determine point type
        let type: 'start' | 'waypoint' | 'end' = 'waypoint';
        if (points.length === 0) {
          type = 'start';
        } else if (points.length === 1) {
          type = 'end';
        } else {
          // Update previous end point to waypoint
          const updatedPoints = points.map((p, i) => 
            i === points.length - 1 ? { ...p, type: 'waypoint' as const } : p
          );
          set({ points: updatedPoints });
        }

        const newPoint: RoutePoint = {
          id: `point-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          coordinates,
          address,
          type,
          timestamp: Date.now(),
        };

        const validation = RouteValidator.canAddPoint(points, newPoint);
        if (!validation.valid) {
          set({ error: RouteValidator.getErrorMessage(validation), isBuilding: false });
          return;
        }

        set({ 
          points: [...get().points, newPoint],
          route: null,
          error: null,
        });
      },

      setEndpoint: (kind, coordinates, address) => {
        const state = get();
        if (kind === 'start') {
          const existingStart = state.getStartPoint();
          if (!existingStart) {
            state.addPoint(coordinates, address);
            return;
          }
          state.updatePoint(existingStart.id, { coordinates, address });
          return;
        }

        const existingEnd = state.getEndPoint();
        if (existingEnd && state.points.length >= 2) {
          state.updatePoint(existingEnd.id, { coordinates, address });
          return;
        }
        state.addPoint(coordinates, address);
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
        if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
          return localStorage;
        }
        return AsyncStorage;
      }),
      // #211 — НЕ персистим mode: карта всегда открывается в режиме «места» (radius),
      // иначе вернувшийся после построения маршрута пользователь попадает в route-режим
      // с отключённым radius-запросом и видит пустую карту до ручного переключения.
      // transportMode и points сохраняем — построенный маршрут не теряется.
      partialize: (state) => ({
        transportMode: state.transportMode,
        points: state.points,
      }),
      // Форсим mode='radius' при рехидрации, чтобы и у существующих пользователей
      // со старым persisted mode='route' карта открывалась в режиме «места».
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as Partial<RouteState>),
        mode: 'radius' as const,
      }),
    }
  )
);
