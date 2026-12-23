import { createWeatherProvenanceStore, type WeatherProvenance, type WeatherProvenanceReader } from '@/utils/mapWeatherProvenance';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';

import { getActiveOverlayLayers, getOwmApiKey, WEATHER_TEMP_LABELS_LAYER_ID } from '@/config/mapWebLayers';
import { useSafeAreaInsetsSafe } from '@/hooks/useSafeAreaInsetsSafe';
import {
  createWeatherLabelsController,
  type WeatherLabelsController,
  type WeatherLabelsPatch,
} from '@/utils/mapWeatherLabels';
import { serializeForInlineScript } from '@/utils/webViewBridge';
import type { NativeViewportSnapshot } from './nativeBridge';
import { readMapWeatherLabelInsets } from './mapWeatherLabelInsets';

export const buildNativeSetWeatherLabelsCommand = (patch: WeatherLabelsPatch, revision?:number) =>
  `window.__metravelSetWeatherLabels && window.__metravelSetWeatherLabels(${serializeForInlineScript(patch)}${revision === undefined ? '' : ',' + revision})`;

export interface NativeWeatherLabelsApi {
  /** Тогл оверлея по id (тот же, что `setOverlayEnabled`); чужие id игнорируются. */
  onOverlayToggle(id: string, enabled: boolean): void;
  /** Каждое `MAP_VIEWPORT` из WebView (до гейта покрытия кластеров). */
  onViewport(viewport: NativeViewportSnapshot | null): void;
  /** WebView (пере)загружен и оверлеи переприменены: отдать подписи заново. */
  onRendererReady(): void;
  onRendererReset(): void;
  onRendererProvenance(revision:number, provenance:WeatherProvenance):void;
  weatherProvenance:WeatherProvenanceReader;
}

/**
 * #2661 — слой «Погода» в приложении: общий контроллер ячеек
 * (`utils/mapWeatherLabels.ts`, тот же, что на web) живёт на стороне RN,
 * запросы к OpenWeatherMap идут сетью приложения, а не из WebView рядом с
 * тайлами; в WebView уходит только патч подписей.
 */
export const useNativeWeatherLabels = ({
  injectMapCommand,
  containerSizeRef,
}: {
  injectMapCommand: (script: string) => void;
  containerSizeRef: MutableRefObject<{ width: number; height: number }>;
}): NativeWeatherLabelsApi => {
  const topSafeInset = useSafeAreaInsetsSafe().top;
  const injectRef = useRef(injectMapCommand);
  injectRef.current = injectMapCommand;
  const topSafeInsetRef = useRef(topSafeInset);
  topSafeInsetRef.current = topSafeInset;
  const enabledRef = useRef(false);
  const viewportRef = useRef<NativeViewportSnapshot | null>(null);
  const controllerRef = useRef<WeatherLabelsController | null>(null);
  const rendererReady = useRef(false);
  const needsResync = useRef(false);
  const revision = useRef(0);
  const provenanceStore = useMemo(createWeatherProvenanceStore, []);

  const api = useMemo<NativeWeatherLabelsApi>(() => {
    const invalidateProvenance = () => { revision.current++; provenanceStore.reset(); };
    const sendPatch = (patch:WeatherLabelsPatch) => {
      // A new document must wait for its own settled viewport. Ordinary pan
      // patches still reach the existing renderer, whose acknowledgements are fenced.
      if (!rendererReady.current || !enabledRef.current || needsResync.current) return;
      invalidateProvenance();
      injectRef.current(buildNativeSetWeatherLabelsCommand(patch, revision.current));
    };
    const getController = () => {
      if (!controllerRef.current) {
        const def = getActiveOverlayLayers().find((layer) => layer.id === WEATHER_TEMP_LABELS_LAYER_ID);
        controllerRef.current = createWeatherLabelsController({
          getApiKey: getOwmApiKey,
          minZoom: def?.minZoom ?? 0,
          onPatch: sendPatch,
        });
      }
      return controllerRef.current;
    };

    const pushView = () => {
      const viewport = viewportRef.current;
      const size = containerSizeRef.current;
      if (!enabledRef.current || !rendererReady.current || !viewport || size.width <= 0 || size.height <= 0) return;
      const view = {
        bbox: viewport.bbox,
        zoom: viewport.zoom,
        widthPx: size.width,
        heightPx: size.height,
        insets: readMapWeatherLabelInsets(topSafeInsetRef.current),
      };
      const controller = getController();
      if (needsResync.current) {
        needsResync.current = false;
        controller.resync(view);
      } else controller.update(view);
    };

    return {
      onOverlayToggle: (id, enabled) => {
        if (id !== WEATHER_TEMP_LABELS_LAYER_ID || enabledRef.current === enabled) return;
        enabledRef.current = enabled;
        if (enabled) pushView();
        else { controllerRef.current?.stop(); invalidateProvenance(); }
      },
      onViewport: (viewport) => {
        const recovering = viewportRef.current === null && !needsResync.current && controllerRef.current !== null;
        viewportRef.current = viewport;
        if (!viewport) { invalidateProvenance(); return; }
        const before = revision.current;
        pushView();
        if (recovering && before === revision.current) sendPatch({ add:[], removeKeys:[] });
      },
      onRendererReady: () => {
        if (rendererReady.current) return;
        rendererReady.current = true;
        if (!enabledRef.current) return;
        needsResync.current = true;
        pushView();
      },
      onRendererReset: () => {
        rendererReady.current = false;
        needsResync.current = true;
        viewportRef.current = null;
        invalidateProvenance();
      },
      onRendererProvenance: (received, provenance) => {
        if (rendererReady.current && enabledRef.current && viewportRef.current && received === revision.current) provenanceStore.publish(provenance);
      },
      weatherProvenance: provenanceStore.reader,
    };
  }, [containerSizeRef, provenanceStore]);

  useEffect(() => () => { controllerRef.current?.stop(); provenanceStore.reset(); }, [provenanceStore]);

  return api;
};
