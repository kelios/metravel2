/** Native world-scale quest catalogue: real Leaflet, real markercluster, native
 * tile bridge, actual 403-marker-sized payload. No emulator/network fixture. */
jest.unmock('leaflet.markercluster');
import * as leafletNamespace from 'leaflet';
import 'leaflet.markercluster';
import { buildNativeMapLayersScript } from '@/components/MapPage/Map/nativeMapLayersScript';
import { buildNativeTileBridgeScript, NATIVE_BASE_MIN_ZOOM_SCRIPT, resolveBaseMinZoom } from '@/components/MapPage/Map/nativeTileBridgeScript';

const L = ((leafletNamespace as any).default ?? leafletNamespace) as typeof import('leaflet');
const points = [
  { placeKey: 'new-york', id: 'new-york', coord: '40.7,-74', categoryName: 'Квест' },
  { placeKey: 'tokyo', id: 'tokyo', coord: '35.7,139.7', categoryName: 'Квест' },
  ...Array.from({ length: 401 }, (_, index) => ({
    placeKey: `europe-${index}`, id: `europe-${index}`,
    coord: `${45 + (index % 30) * 0.1},${18 + (index % 20) * 0.2}`,
    categoryName: 'Квест',
  })),
];

const drainFrames = async () => {
  // Native queue is limited to 100 markers per frame; leave a bounded turn for
  // the plugin's synchronous add/DOM update and the frame scheduler.
  for (let i = 0; i < 7; i += 1) await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
};

it('fits and centers the world with readable quest clusters, restores sparse filter and radius ownership', async () => {
  const width = 411;
  let height = 619;
  const container = document.createElement('div');
  Object.defineProperties(container, {
    clientWidth: { get: () => width }, offsetWidth: { get: () => width },
    clientHeight: { get: () => height }, offsetHeight: { get: () => height },
  });
  container.getBoundingClientRect = () => ({ x: 0, y: 0, width, height, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) }) as DOMRect;
  document.body.appendChild(container);
  const previousAny3d = L.Browser.any3d;
  // Android WebView supports transforms; jsdom does not report it by default.
  (L.Browser as { any3d: boolean }).any3d = true;
  const map = L.map(container, {
    zoomControl: false, fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false,
    minZoom: resolveBaseMinZoom(width, height), maxZoom: 19,
  }).setView([53.9, 27.5], 10);
  const bridge = window as unknown as Record<string, any>;
  const postMessage = jest.fn();
  bridge.ReactNativeWebView = { postMessage };
  try {
    new Function(NATIVE_BASE_MIN_ZOOM_SCRIPT)();
    new Function('L', 'map', buildNativeTileBridgeScript({ attribution: '© OpenStreetMap', maxZoom: 19, tileUrlTemplate: 'https://example.invalid/{z}/{x}/{y}.png' }))(L, map);
    const layers = [L.layerGroup(), L.layerGroup(), L.layerGroup()];
    layers.forEach((layer) => layer.addTo(map));
    new Function('L', 'map', 'window', 'markersLayer', 'clustersLayer', 'routeLayer', 'markerIcon', 'makeClusterIcon', 'disposeRoutePointClusterGroup', buildNativeMapLayersScript())(
      L, map, window, ...layers, L.divIcon({ html: '', iconSize: [48, 58] }),
      (count: number) => L.divIcon({ html: `<span>${count}</span>` }), () => undefined,
    );
    const images = () => Array.from(container.querySelectorAll<HTMLImageElement>('.leaflet-tile-pane img.leaflet-tile'));
    function settleCurrentTiles() {
      const z = Math.round(map.getZoom());
      const current = images().filter((img) => img.getAttribute('src')?.startsWith(`https://example.invalid/${z}/`));
      expect(current.length).toBeGreaterThan(0);
      // jsdom cannot decode a network image. Deliver the load events for the
      // actual new GridLayer tiles, not a synthetic "map ready" callback.
      current.forEach((img) => img.dispatchEvent(new Event('load')));
      expect(current.every((img) => img.classList.contains('leaflet-tile-loaded'))).toBe(true);
      expect(bridge.__metravelGetTileStats().pending).toBe(0);
      return current;
    }
    const assertGlobal = async () => {
      bridge.__metravelSetMarkers({ replace: points, pointsOnly: true, questCatalog: true });
      await drainFrames();
      expect(points.every(({ coord }) => map.getBounds().contains(coord.split(',').map(Number) as [number, number]))).toBe(true);
      expect(map.getZoom()).toBeGreaterThan(0);
      expect(map.getZoom()).toBeLessThan(resolveBaseMinZoom(width, height));
      settleCurrentTiles();
      const world = map.getPixelWorldBounds(map.getZoom())!;
      expect(Math.abs(map.project(map.getCenter()).y - (world.min.y + world.max.y) / 2)).toBeLessThan(1);
      let group: any;
      map.eachLayer((layer) => { if (layer instanceof (L as any).MarkerClusterGroup) group = layer; });
      expect(group.getLayers()).toHaveLength(403);
      expect(layers[0].getLayers()).toHaveLength(0);
      const markers = Array.from(container.querySelectorAll('.leaflet-marker-icon'));
      expect(markers.length).toBeGreaterThan(0);
      expect(markers.length).toBeLessThan(30);
      expect(markers.some((marker) => Number(marker.textContent) > 100)).toBe(true);
      expect(markers.every((marker) => !!marker.getAttribute('aria-label'))).toBe(true);
      return group;
    };
    const group = await assertGlobal();
    // Subsequent real filter → zoom/floor change → all is the physical failure
    // path; verify cluster tree membership and a selectable individual identity.
    const filtered = [points[2], points[3], points[4]];
    bridge.__metravelSetMarkers({ replace: filtered, pointsOnly: true, questCatalog: true });
    await drainFrames();
    expect(group.getLayers()).toHaveLength(filtered.length);
    settleCurrentTiles();
    const [lat, lng] = filtered[0].coord.split(',').map(Number);
    const child = group.getLayers().find((marker: L.Marker) => marker.getLatLng().equals([lat, lng]));
    group.zoomToShowLayer(child, () => undefined);
    expect(map.hasLayer(child)).toBe(true);
    child.fire('click');
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ type: 'SELECT_PLACE', placeKey: filtered[0].placeKey, id: filtered[0].id, coord: filtered[0].coord }));
    expect(await assertGlobal()).toBe(group);
    height = 900;
    map.invalidateSize({ animate: false, pan: false });
    expect(points.every(({ coord }) => map.getBounds().contains(coord.split(',').map(Number) as [number, number]))).toBe(true);
    bridge.__metravelSetMarkers({ replace: filtered, pointsOnly: true, questCatalog: false });
    await drainFrames();
    expect(map.hasLayer(group)).toBe(false);
    expect(layers[0].getLayers()).toHaveLength(filtered.length);
    expect(map.options.zoomSnap).toBe(1);
    expect(map.getMinZoom()).toBe(resolveBaseMinZoom(width, height));
    const catalogAgain = await assertGlobal();
    // Route mode owns the camera before its later marker-channel update. The
    // old catalog camera must not resume on resize.
    bridge.__metravelSetRoute({ mode: 'route', routePoints: [[50, 20]] });
    expect(map.hasLayer(catalogAgain)).toBe(false);
    expect(map.options.zoomSnap).toBe(1);
    bridge.__metravelSetMarkers({ replace: [], pointsOnly: true, questCatalog: false });
    map.setView([50, 20], 10, { animate: false });
    height = 750;
    map.invalidateSize({ animate: false, pan: true });
    expect(map.getZoom()).toBe(10);
    expect(map.getCenter().lat).toBeCloseTo(50, 1);
  } finally {
    map.remove();
    container.remove();
    (L.Browser as { any3d: boolean }).any3d = previousAny3d;
    delete bridge.ReactNativeWebView;
  }
});
