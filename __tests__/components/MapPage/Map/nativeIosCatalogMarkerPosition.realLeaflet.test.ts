/** #4536: actual Leaflet position/cache, markercluster and DOM event wiring.
 * This verifies layout equivalence; only WKWebView device QA verifies AX frame. */
jest.unmock('leaflet.markercluster');
import * as leafletNamespace from 'leaflet';
import 'leaflet.markercluster';
import { buildNativeMapLayersScript } from '@/components/MapPage/Map/nativeMapLayersScript';

const L = ((leafletNamespace as any).default ?? leafletNamespace) as typeof import('leaflet');
const points = [
  { placeKey: 'fixture-a', id: 'fixture-a', coord: '1,1', categoryName: 'Квест' },
  { placeKey: 'fixture-b', id: 'fixture-b', coord: '1.2,1.3', categoryName: 'Квест' },
  { placeKey: 'fixture-c', id: 'fixture-c', coord: '1.2,1.4', categoryName: 'Квест' },
];
const settle = async () => {
  for (let i = 0; i < 5; i += 1) await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
};

it.each([true, false])('only iOS catalogue points use layout positioning (%s), with unchanged Leaflet selection', async enabled => {
  const width = 390, height = 750;
  const container = document.createElement('div');
  Object.defineProperties(container, {
    clientWidth: { value: width }, offsetWidth: { value: width },
    clientHeight: { value: height }, offsetHeight: { value: height },
  });
  container.getBoundingClientRect = () => ({ x: 0, y: 0, width, height, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) }) as DOMRect;
  document.body.appendChild(container);
  const previousAny3d = L.Browser.any3d;
  (L.Browser as { any3d: boolean }).any3d = true;
  const map = L.map(container, { zoomControl: false, fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false, minZoom: 0, maxZoom: 19 }).setView([1.1, 1.2], 10);
  const bridge = window as unknown as Record<string, any>;
  const postMessage = jest.fn();
  bridge.ReactNativeWebView = { postMessage };
  const layers = [L.layerGroup(), L.layerGroup(), L.layerGroup()];
  layers.forEach(layer => layer.addTo(map));
  try {
    new Function('L', 'map', 'window', 'markersLayer', 'clustersLayer', 'routeLayer', 'markerIcon', 'makeClusterIcon', 'disposeRoutePointClusterGroup', buildNativeMapLayersScript({ useIosCatalogLayoutPosition: enabled }))(
      L, map, window, ...layers,
      L.divIcon({ html: '<div aria-hidden="true"></div>', iconSize: [48, 58], iconAnchor: [24, 54], className: 'metravel-marker' }),
      (count: number) => L.divIcon({ html: `<span>${count}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }),
      () => undefined,
    );
    bridge.__metravelSetMarkers({ replace: points, pointsOnly: true, questCatalog: true });
    await settle();
    let group: any;
    map.eachLayer(layer => { if (layer instanceof (L as any).MarkerClusterGroup) group = layer; });
    expect(group.getLayers()).toHaveLength(3);
    const child = group.getLayers().find((marker: L.Marker) => marker.getLatLng().equals([1, 1]));
    group.zoomToShowLayer(child, () => undefined);
    await settle();
    expect(map.hasLayer(child)).toBe(true);
    const check = () => {
      const icon = child.getElement() as HTMLElement;
      const position = (L.DomUtil as any).getPosition(icon);
      expect(icon.getAttribute('role')).toBe('button');
      expect(icon.getAttribute('aria-label')).toBe('Квест');
      expect(icon.tabIndex).toBe(0);
      expect([icon.style.width, icon.style.height, icon.style.marginLeft, icon.style.marginTop]).toEqual(['48px','58px','-24px','-54px']);
      if (enabled) {
        expect([icon.style.left, icon.style.top]).toEqual([`${position.x}px`, `${position.y}px`]);
        expect(icon.style.transform).toBe('none');
        expect(icon.classList.contains('metravel-ios-catalog-layout-pin')).toBe(true);
      } else {
        expect(icon.style.left).toBe('');
        expect(icon.style.top).toBe('');
        expect(icon.style.transform).toContain(`${position.x}px,${position.y}px`);
        expect(icon.classList.contains('metravel-ios-catalog-layout-pin')).toBe(false);
      }
      return icon;
    };
    let icon = check();
    map.setView([1, 1], 12, { animate: false });
    await settle();
    icon = check();
    postMessage.mockClear();
    icon.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ type: 'SELECT_PLACE', placeKey: 'fixture-a', id: 'fixture-a', coord: '1,1' }));
    // Same objects move out of catalogue; regular Leaflet positioning resumes.
    bridge.__metravelSetMarkers({ replace: points, pointsOnly: true, questCatalog: false });
    await settle();
    expect(map.hasLayer(group)).toBe(false);
    expect(layers[0].hasLayer(child)).toBe(true);
    icon = child.getElement() as HTMLElement;
    expect(icon.style.left).toBe('');
    expect(icon.style.top).toBe('');
    expect(icon.style.transform).not.toBe('none');
    expect(icon.classList.contains('metravel-ios-catalog-layout-pin')).toBe(false);
    expect(icon.getAttribute('aria-label')).toBe('Квест');
  } finally {
    map.remove();
    container.remove();
    (L.Browser as { any3d: boolean }).any3d = previousAny3d;
    delete bridge.ReactNativeWebView;
    delete bridge.__metravelScheduleCatalogClusterLayout;
  }
});
