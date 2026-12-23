import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Point } from '@/components/MapPage/Map/types';
import { isValidCoordinate } from '@/utils/coordinateValidator';
import { parseRouteCoordinate } from '@/utils/routeCoordinate';

export type MapFocusIntent = {
  key: string;
  point: Point;
  popupKey?: string;
};

export function decodeMapFocusIntent(point: Point | null, requested: boolean): MapFocusIntent | null {
  if (!requested || !point || typeof point.coord !== 'string') return null;
  const pair = point.coord.split(',');
  if (pair.length !== 2) return null;
  const lat = parseRouteCoordinate(pair[0]);
  const lng = parseRouteCoordinate(pair[1]);
  if (lat === null || lng === null || !isValidCoordinate(lat, lng)) return null;
  // Identity/coordinates/article, never mutable display labels or image metadata.
  const key = JSON.stringify([point.urlPopupKey ?? point.id ?? null, lat, lng, point.urlTravel ?? null]);
  return { key, point, popupKey: point.urlPopupKey };
}

export function useMapFocusIntent(
  intent: MapFocusIntent | null,
  active: boolean,
  ready: boolean,
  dispatchEpoch: object | null,
  dispatch: (intent: MapFocusIntent, isCurrent: () => boolean) => boolean,
  onDispatched: () => void,
): void {
  const identity = useRef<string | null>(null);
  const consumed = useRef<string | null>(null);
  const current = useRef<object | null>(null);
  const key = intent?.key ?? null;
  useLayoutEffect(() => {
    if (identity.current !== key) {
      identity.current = key;
      consumed.current = null;
    }
    const token = active && key ? {} : null;
    current.current = token;
    return () => { if (current.current === token) current.current = null; };
  }, [key, active, dispatchEpoch]);

  useEffect(() => {
    const token = current.current;
    if (!intent || !token || !ready || consumed.current === intent.key) return;
    if (dispatch(intent, () => current.current === token)) {
      consumed.current = intent.key;
      onDispatched();
    }
  }, [intent, active, ready, dispatchEpoch, dispatch, onDispatched]);
}
