import {
  NATIVE_BASE_MIN_ZOOM_RESOLVER_GLOBAL,
  NATIVE_BASE_MIN_ZOOM_SCRIPT,
} from '@/components/MapPage/Map/nativeTileBridgeScript';

/**
 * Нижний зум, который посчитает сам WebView: исполняет настоящую преамбулу
 * `NATIVE_BASE_MIN_ZOOM_SCRIPT` в отдельном «окне». Второй копии формулы нет.
 */
export const resolveBaseMinZoom = (width: number, height: number): number => {
  const frame: Record<string, unknown> = { innerWidth: width, innerHeight: height };
  new Function('window', NATIVE_BASE_MIN_ZOOM_SCRIPT)(frame);
  return (frame[NATIVE_BASE_MIN_ZOOM_RESOLVER_GLOBAL] as (w: number, h: number) => number)(width, height);
};
