/** #5509 — настоящие setView, fitBounds, zoomend и команды RN. В jsdom нет CSS-переходов. */
import * as L from 'leaflet';
import { buildNativeMapHtml } from '@/components/MapPage/Map/nativeMapHtml';
import { buildNativeMapUiApi } from '@/components/MapPage/Map/nativeMapUiApi';
import { buildNativeMapLayersScript } from '@/components/MapPage/Map/nativeMapLayersScript';
import { NATIVE_MAP_VIEW_COMMANDS_SCRIPT } from '@/components/MapPage/Map/nativeMapViewCommandsScript';
import { NATIVE_ROUTE_POINT_MARKERS_SCRIPT } from '@/components/MapPage/Map/nativeRoutePointMarkersScript';
import { getThemedColors } from '@/constants/designSystem';

const html = buildNativeMapHtml({ themeColors: getThemedColors(false), markerShadowColor: 'transparent' });
const start = html.indexOf(NATIVE_MAP_VIEW_COMMANDS_SCRIPT);
const commands = html.slice(start, html.indexOf('// Базовая подложка', start));
const frame = () => new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()));

it.each(['focus', 'fit', 'drag', 'click', 'invalid', 'newGPS', 'zoom', 'background', 'scheduled'] as const)(
  'honours the latest valid camera intent during an animated zoom (%s)', async action => {
    const container = document.createElement('div');
    Object.defineProperties(container, { clientWidth: { value: 390 }, clientHeight: { value: 730 } });
    const map = L.map(container, { zoomControl: false, attributionControl: false, maxZoom: 19 })
      .setView([53.9, 27.56], 10) as L.Map & {
        _zoomAnimated: boolean; _animatingZoom: boolean; _onZoomTransitionEnd: () => void;
        __realUserLocation: number[] | null;
      };
    map._zoomAnimated = true;
    const bridge = {
      requestAnimationFrame: window.requestAnimationFrame.bind(window),
      cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
      __metravelRenderUserLocation: (lat: number, lng: number) => {
        map.__realUserLocation = [lat, lng];
        return true;
      },
    };
    const marker = new Function('L', 'map', 'window', 'markersLayer', 'markerIcon', `
      let __metravelProgrammaticMoveUntil = 0;
      ${NATIVE_ROUTE_POINT_MARKERS_SCRIPT}
      ${commands}
      ${buildNativeMapLayersScript()}
      return __metravelAddPointMarker({ coord: '53.9,27.56' }).marker;
    `)(L, map, bridge, L.layerGroup().addTo(map), L.divIcon()) as L.Marker;
    const api = buildNativeMapUiApi({
      injectMapCommand: script => new Function('window', script)(bridge),
      canFitToResults: true,
      getResultCoords: () => [{ lat: 48, lng: 18 }, { lat: 48.01, lng: 18.01 }],
      setOverlayEnabled: jest.fn(),
    });
    try {
      map.setView([53.9, 27.56], 12);
      if (action !== 'scheduled') await frame();
      api.centerOnUser({ lat: 51, lng: 20 });
      if (action === 'scheduled' || action === 'focus') api.focusOnCoord?.('48,18');
      if (action === 'fit') api.fitToResults();
      if (action === 'drag') map.fire('dragstart');
      if (action === 'click') marker.fire('click');
      if (action === 'zoom') api.zoomIn();
      if (action === 'invalid') api.fitToCoords?.([{ lat: 94, lng: 12 }], { maxZoom: 14 });
      if (action === 'newGPS') api.centerOnUser({ lat: 52, lng: 21 });
      if (action === 'background') bridge.__metravelRenderUserLocation(49, 19);
      if (action === 'scheduled') await frame();
      expect(map._animatingZoom).toBe(true);
      map._onZoomTransitionEnd();
      await frame();
      map._onZoomTransitionEnd();
      const expected = action === 'newGPS' ? [52, 21]
        : action === 'scheduled' || action === 'focus' ? [48, 18]
          : action === 'fit' ? [48.005, 18.005]
            : action === 'invalid' || action === 'background' ? [51, 20] : [53.9, 27.56];
      expect(map.getCenter().lat).toBeCloseTo(expected[0], 3);
      expect(map.getCenter().lng).toBeCloseTo(expected[1], 3);
      if (action === 'zoom') expect(map.getZoom()).toBe(13);
    } finally {
      map.remove();
    }
  },
);
