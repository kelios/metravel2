import { createWeatherProvenanceStore } from '@/utils/mapWeatherProvenance';
// useMapInstance.ts - Hook for managing map instance and layers
import { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import {
  getActiveOverlayLayers,
  getThemedBaseTileUrl,
  getThemedBaseAttribution,
  getThemedBaseMaxZoom,
  getOsmTileCrossOrigin,
} from '@/config/mapWebLayers';
import { createLeafletLayer, attachTileRetry } from '@/utils/mapWebLayers';
import { attachOsmCampingOverlay } from '@/utils/mapWebOverlays/osmCampingOverlay';
import { attachLasyZanocujWfsOverlay } from '@/utils/mapWebOverlays/lasyZanocujWfsOverlay';
import { attachOsmPoiOverlay } from '@/utils/mapWebOverlays/osmPoiOverlay';
import { attachOsmRoutesOverlay } from '@/utils/mapWebOverlays/osmRoutesOverlay';
import { attachOsmFeaturesOverlay } from '@/utils/mapWebOverlays/osmFeaturesOverlay';
import { attachWeatherTempLabelsOverlay } from '@/utils/mapWebOverlays/weatherTempLabelsOverlay';
import { readMapWeatherLabelInsets } from './mapWeatherLabelInsets';
import { useMapOverlaysStore } from '@/stores/mapOverlaysStore';
import type { LeafletControlRef, LeafletOverlayController } from './leafletBridgeTypes';

interface UseMapInstanceProps {
  map: any;
  L: any;
  /**
   * Тёмная тема приложения. Базовая подложка карты на неё больше НЕ реагирует
   * (карта всегда обычная/светлая по требованию пользователя); проп оставлен
   * для обратной совместимости вызова.
   */
  isDark?: boolean;
  /**
   * Монтировать базовую подложку самому (по умолчанию да, как на /map).
   *
   * `false` — подложка уже есть у вызывающего (`MapCanvas` рисует свой
   * `TileLayer`), и хук нужен только ради оверлеев. Своя вторая подложка
   * означала бы двойной запрос тайлов. Подложку MapCanvas при этом нельзя
   * заменить через `MapUiApi.setBaseLayer`, поэтому такой карте не показывают
   * выбор базового слоя.
   */
  manageBaseLayer?: boolean;
  /**
   * Monotonic web startup gate. The owning map flips it once, after its first
   * settled result set has produced the initial view, so placeholder-zoom tiles
   * and overlay requests are never started and immediately discarded.
   */
  layerStartupReady?: boolean;
}

/**
 * Опции базового tile-слоя подложки. Подложка всегда светлая (OSM-прокси, без
 * {s}), независимо от темы приложения.
 *
 * OSM-прокси отдаёт только @1x. Не включаем Leaflet detectRetina: на HiDPI он
 * запрашивает следующий zoom и режет тайлы до 128px, что резко увеличивает
 * нагрузку на прокси и даёт "шахматку" при первичном auto-fit карты.
 */
export const getThemedBaseLayerOptions = (mobile = false) => ({
  attribution: getThemedBaseAttribution(),
  maxZoom: getThemedBaseMaxZoom(),
  // Сглаживаем зум: держим окружающие тайлы в памяти, не перезапрашиваем во время
  // зум-анимации (грузим по её завершении) и плавно проявляем загруженные тайлы.
  // На телефоне (#2451) — мобильные дефолты Leaflet: тайлы догружаются по
  // окончании пана (`updateWhenIdle`), а буфер вдвое меньше, иначе каждый пан
  // держит и декодирует лишние кольца тайлов на слабом CPU/GPU.
  keepBuffer: mobile ? 2 : 4,
  updateWhenZooming: false,
  updateWhenIdle: mobile,
  fadeAnimation: true,
  crossOrigin: getOsmTileCrossOrigin(),
});

const createThemedBaseLayer = (L: any) => {
  if (!L) return null;
  return attachTileRetry(
    L.tileLayer(getThemedBaseTileUrl(), getThemedBaseLayerOptions(Boolean(L.Browser?.mobile))),
  );
};

export function useMapInstance({
  map,
  L,
  manageBaseLayer = true,
  layerStartupReady = true,
}: UseMapInstanceProps) {
  const leafletBaseLayerRef = useRef<any>(null);
  const leafletOverlayLayersRef = useRef<Map<string, any>>(new Map());
  const leafletControlRef: LeafletControlRef = useRef<unknown>(null);
  const hasInitializedLayersRef = useRef(false);
  const weatherProvenanceStore = useMemo(createWeatherProvenanceStore, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    if (!map || !L) return;
    if (typeof map.addLayer !== 'function') return;
    if (!layerStartupReady) return;

    const cleanup = () => {
      try {
        const controllers = leafletControlRef.overlayControllers;
        const overlayLayersSnapshot = new Map(leafletOverlayLayersRef.current);

        const overpassControllerToStop = leafletControlRef.overpassController;
        const poiControllerToStop = leafletControlRef.poiController;
        const routesControllerToStop = leafletControlRef.routesController;
        const wfsControllerToStop = leafletControlRef.wfsController;

        try {
          controllers?.forEach?.((c) => {
            try {
              c?.stop?.();
            } catch {
              // noop
            }
          });
          controllers?.clear?.();
        } catch {
          // noop
        }

        try {
          overlayLayersSnapshot.forEach((layer) => {
            try {
              if (map.hasLayer?.(layer)) map.removeLayer(layer);
            } catch {
              // noop
            }
          });
          overlayLayersSnapshot.clear();
          try {
            leafletOverlayLayersRef.current.clear();
          } catch {
            // noop
          }
        } catch {
          // noop
        }

        try {
          const baseLayer = leafletBaseLayerRef.current;
          if (baseLayer && map.hasLayer?.(baseLayer)) {
            map.removeLayer(baseLayer);
          }
          leafletBaseLayerRef.current = null;
        } catch {
          // noop
        }

        try {
          if (overpassControllerToStop?.layer && map.hasLayer?.(overpassControllerToStop.layer)) {
            map.removeLayer(overpassControllerToStop.layer);
          }
          if (poiControllerToStop?.layer && map.hasLayer?.(poiControllerToStop.layer)) {
            map.removeLayer(poiControllerToStop.layer);
          }
          if (routesControllerToStop?.layer && map.hasLayer?.(routesControllerToStop.layer)) {
            map.removeLayer(routesControllerToStop.layer);
          }
          if (wfsControllerToStop?.layer && map.hasLayer?.(wfsControllerToStop.layer)) {
            map.removeLayer(wfsControllerToStop.layer);
          }
        } catch {
          // noop
        }

        try {
          overpassControllerToStop?.stop?.();
          poiControllerToStop?.stop?.();
          routesControllerToStop?.stop?.();
          wfsControllerToStop?.stop?.();
        } catch {
          // noop
        }

        // Drop ad-hoc controller references so we don't retain stopped
        // controllers across re-initializations.
        leafletControlRef.overpassController = undefined;
        leafletControlRef.poiController = undefined;
        leafletControlRef.routesController = undefined;
        leafletControlRef.wfsController = undefined;
        leafletControlRef.overlayControllers = undefined;
      } catch {
        // noop
      }
    };

    const canInitializeNow = () => {
      try {
        const center = map.getCenter?.();
        if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) return false;

        const zoom = map.getZoom?.();
        if (!Number.isFinite(zoom)) return false;

        const size = map.getSize?.();
        const x = size?.x;
        const y = size?.y;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        return !(x <= 0 || y <= 0);
      } catch {
        return false;
      }
    };

    const setupLayers = () => {
      if (hasInitializedLayersRef.current) return;
      if (!canInitializeNow()) return;

      // Stop/cleanup any previous controllers/layers (defensive)
      const prevControllers = leafletControlRef.overlayControllers;
      if (prevControllers && typeof prevControllers.forEach === 'function') {
        try {
          prevControllers.forEach((c) => {
            try {
              c?.stop?.();
            } catch {
              // noop
            }
          });
        } catch {
          // noop
        }
      }

      const controllers = new Map<string, LeafletOverlayController>();
      leafletControlRef.overlayControllers = controllers;

      // КРИТИЧЕСКОЕ ИСПРАВЛЕНИЕ: НЕ удаляем существующие overlay слои!
      // Линия маршрута уже может быть нарисована в overlay pane
      // Мы только добавляем новые слои, не удаляем старые
      // Clean existing base layer only
      try {
        const baseLayer = leafletBaseLayerRef.current;
        if (baseLayer && map.hasLayer?.(baseLayer)) {
          map.removeLayer(baseLayer);
        }
        leafletBaseLayerRef.current = null;
      } catch {
        // noop
      }

      // Setup base layer (всегда светлая OSM-подложка, независимо от темы UI).
      if (manageBaseLayer) {
        const baseLayer = createThemedBaseLayer(L);
        if (baseLayer) {
          leafletBaseLayerRef.current = baseLayer;
        }
      }

      const overlays: Record<string, any> = {};

      // Активные слои (отфильтрованы по requiresEnv — слои без ключа скрыты).
      const overlayDefs = getActiveOverlayLayers();

      // Setup Overpass layer (camping sites)
      const overpassDef = overlayDefs.find((d) => d.kind === 'osm-overpass-camping');
      let overpassController: ReturnType<typeof attachOsmCampingOverlay> | null = null;
      if (overpassDef) {
        try {
          overpassController = attachOsmCampingOverlay(L, map, {
            maxAreaKm2: 2500,
            debounceMs: 700,
          });
          leafletOverlayLayersRef.current.set(overpassDef.id, overpassController.layer);
          overlays[overpassDef.title] = overpassController.layer;
          leafletControlRef.overpassController = overpassController;

          controllers.set(overpassDef.id, overpassController);
        } catch (e) {
          console.warn('[useMapInstance] Failed to create camping overlay:', e);
        }
      }

      // Setup Overpass layer (POI)
      const poiDef = overlayDefs.find((d) => d.kind === 'osm-overpass-poi');
      let poiController: ReturnType<typeof attachOsmPoiOverlay> | null = null;
      if (poiDef) {
        try {
          poiController = attachOsmPoiOverlay(L, map, {
            maxAreaKm2: 2500,
            debounceMs: 700,
          });
          leafletOverlayLayersRef.current.set(poiDef.id, poiController.layer);
          overlays[poiDef.title] = poiController.layer;
          controllers.set(poiDef.id, poiController);
        } catch (e) {
          console.warn('[useMapInstance] Failed to create POI overlay:', e);
        }
      }

      // Setup Overpass layer (routes)
      const routesDef = overlayDefs.find((d) => d.kind === 'osm-overpass-routes');
      let routesController: ReturnType<typeof attachOsmRoutesOverlay> | null = null;
      if (routesDef) {
        try {
          routesController = attachOsmRoutesOverlay(L, map, {
            maxAreaKm2: 1500,
            debounceMs: 800,
          });
          leafletOverlayLayersRef.current.set(routesDef.id, routesController.layer);
          overlays[routesDef.title] = routesController.layer;
          controllers.set(routesDef.id, routesController);
        } catch (e) {
          console.warn('[useMapInstance] Failed to create routes overlay:', e);
        }
      }

      // Setup generic Overpass feature overlays (nature/sights/service).
      overlayDefs
        .filter((d) => d.kind === 'osm-overpass-features')
        .forEach((def) => {
          try {
            const featuresController = attachOsmFeaturesOverlay(L, map, {
              filters: def.overpassFilters ?? [],
              color: def.markerColor,
              minZoom: def.minZoom,
              layerId: def.id,
              maxAreaKm2: 2500,
              debounceMs: 700,
            });
            leafletOverlayLayersRef.current.set(def.id, featuresController.layer);
            overlays[def.title] = featuresController.layer;
            controllers.set(def.id, featuresController);
          } catch (e) {
            console.warn(`[useMapInstance] Failed to create features overlay ${def.id}:`, e);
          }
        });

      // Setup weather temperature labels overlay (#2661: ячейки/кэш/патчи — utils/mapWeatherLabels.ts)
      const tempLabelsDef = overlayDefs.find((d) => d.kind === 'weather-temp-labels');
      if (tempLabelsDef) {
        try {
          const tempLabelsController = attachWeatherTempLabelsOverlay(L, map, {
            minZoom: tempLabelsDef.minZoom,
            getInsets: () => readMapWeatherLabelInsets(0),
            attribution: tempLabelsDef.attribution,
            onProvenance: weatherProvenanceStore.publish,
          });
          leafletOverlayLayersRef.current.set(tempLabelsDef.id, tempLabelsController.layer);
          overlays[tempLabelsDef.title] = tempLabelsController.layer;
          controllers.set(tempLabelsDef.id, tempLabelsController);
        } catch (e) {
          console.warn('[useMapInstance] Failed to create weather temp labels overlay:', e);
        }
      }

      // Setup WFS layer (Zanocuj w lesie)
      const wfsDef = overlayDefs.find((d) => d.kind === 'wfs-geojson');
      let wfsController: ReturnType<typeof attachLasyZanocujWfsOverlay> | null = null;
      if (wfsDef) {
        try {
          wfsController = attachLasyZanocujWfsOverlay(L, map, wfsDef, {
            maxAreaKm2: 1200,
            debounceMs: 800,
          });
          leafletOverlayLayersRef.current.set(wfsDef.id, wfsController.layer);
          overlays[wfsDef.title] = wfsController.layer;

          controllers.set(wfsDef.id, wfsController);
        } catch (e) {
          console.warn('[useMapInstance] Failed to create WFS overlay:', e);
        }
      }

      // Setup other overlay layers (exclude kinds that have dedicated controllers)
      overlayDefs
        .filter((d) =>
          d.kind !== 'osm-overpass-camping' &&
          d.kind !== 'osm-overpass-poi' &&
          d.kind !== 'osm-overpass-routes' &&
          d.kind !== 'osm-overpass-features' &&
          d.kind !== 'weather-temp-labels' &&
          d.kind !== 'wfs-geojson'
        )
        .forEach((def) => {
          const layer = createLeafletLayer(L, def);
          if (!layer) return;
          leafletOverlayLayersRef.current.set(def.id, layer);
          overlays[def.title] = layer;
        });

      // Add base layer to map
      try {
        const baseLayer = leafletBaseLayerRef.current;
        if (baseLayer && !map.hasLayer?.(baseLayer)) {
          baseLayer.addTo(map);
        }
      } catch (e: any) {
        // If the map is in an invalid sizing/zoom state, Leaflet can throw here.
        // We'll retry on the next map event.
        try {
          if (typeof e?.message === 'string' && e.message.includes('infinite number of tiles')) {
            const baseLayer = leafletBaseLayerRef.current;
            if (baseLayer && map.hasLayer?.(baseLayer)) map.removeLayer(baseLayer);
            leafletBaseLayerRef.current = null;
          }
        } catch {
          // noop
        }
        // Tear down everything created in this aborted pass so the next retry
        // doesn't end up with a duplicate set of overlays/controllers/subscriptions.
        cleanup();
        return;
      }

      // Поднимаем слои, выбранные пользователем (общий persisted store, #1306),
      // а не только `defaultEnabled`. Слои создаются позже, чем экран успевает
      // синхронизировать выбор через `MapUiApi.setOverlayEnabled`: отложенные
      // тоглы там живут ограниченное время, и сохранённый выбор мог не доехать
      // до карты вовсе. Здесь состояние читается ровно в момент создания слоёв.
      const selectedOverlays = useMapOverlaysStore.getState().enabledOverlays;
      overlayDefs.filter((d) => selectedOverlays[d.id] ?? d.defaultEnabled).forEach((def) => {
        const layer = leafletOverlayLayersRef.current.get(def.id);
        if (layer) {
          try {
            layer.addTo(map);
            const overpassController = leafletControlRef.overpassController;
            if (overpassController && overpassController.layer === layer) {
              overpassController.start?.();
            }

            const controllers = leafletControlRef.overlayControllers;
            const controller = controllers?.get?.(def.id);
            if (controller && controller.layer === layer) {
              controller.start?.();
            }
          } catch {
            // noop
          }
        }
      });

      hasInitializedLayersRef.current = true;

      // Cleanup будет вызван через return основного useEffect
      return undefined;
    };

    let lastCleanup: (() => void) | undefined;
    const trySetup = () => {
      if (lastCleanup) return;
      const cleanupFn = setupLayers();
      if (cleanupFn) lastCleanup = cleanupFn;
    };

    trySetup();

    const onLoad = () => trySetup();
    const onResize = () => trySetup();

    try {
      map.on?.('load', onLoad);
      map.on?.('resize', onResize);
      map.on?.('moveend', onResize);
      map.on?.('zoomend', onResize);
    } catch {
      // noop
    }

    return () => {
      try {
        map.off?.('load', onLoad);
        map.off?.('resize', onResize);
        map.off?.('moveend', onResize);
        map.off?.('zoomend', onResize);
      } catch {
        // noop
      }

      hasInitializedLayersRef.current = false;
      lastCleanup?.();
      lastCleanup = undefined;
      cleanup();
    };
  }, [map, L, manageBaseLayer, layerStartupReady, weatherProvenanceStore]);

  // Базовая подложка карты всегда светлая (OSM-прокси) и не реагирует на смену
  // темы приложения — отдельный theme-swap-эффект для подложки больше не нужен.

  return {
    leafletBaseLayerRef,
    leafletOverlayLayersRef,
    leafletControlRef,
    weatherProvenance: weatherProvenanceStore.reader,
  };
}
