/** Native world-scale quest catalogue: real Leaflet, real markercluster, native
 * tile bridge, actual 403-marker-sized payload. No emulator/network fixture. */
jest.unmock('leaflet.markercluster');
import * as leafletNamespace from 'leaflet';
import 'leaflet.markercluster';
import { buildNativeMapLayersScript } from '@/components/MapPage/Map/nativeMapLayersScript';
import { buildNativeTileBridgeScript, NATIVE_BASE_MIN_ZOOM_SCRIPT } from '@/components/MapPage/Map/nativeTileBridgeScript';
import { resolveBaseMinZoom } from '@/__tests__/helpers/nativeBaseMinZoom';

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
      L, map, window, ...layers, L.divIcon({ html: '', iconSize: [48, 58], iconAnchor: [24, 54], className: 'metravel-marker' }),
      (count: number) => L.divIcon({ html: `<span>${count}</span>`, iconSize: [44, 44], iconAnchor: [22, 22] }), () => undefined,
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
    // #4454: the GPS point remains at its actual coordinate. Move the cluster
    // DIV (including its click target), not the Leaflet marker/LatLng.
    let large: any;
    map.eachLayer((layer: any) => {
      if (typeof layer.getChildCount === 'function' && layer.getChildCount() > 100 && layer.getElement()) large = layer;
    });
    expect(large).toBeDefined();
    const label = large.getElement().getAttribute('aria-label');
    const original = large.getLatLng();
    const originalMargin = [large.getElement().style.marginLeft, large.getElement().style.marginTop];
    const originalOther = Array.from(container.querySelectorAll<HTMLElement>('.metravel-catalog-cluster-icon'))
      .filter(node => node !== large.getElement())
      .map(node => [node, node.style.marginLeft, node.style.marginTop] as const);
    (map as any).__realUserLocation = [original.lat, original.lng];
    bridge.__metravelScheduleCatalogClusterLayout();
    await drainFrames();
    const moved = large.getElement() as HTMLElement;
    const dx = parseFloat(moved.style.marginLeft) - parseFloat(originalMargin[0]);
    const dy = parseFloat(moved.style.marginTop) - parseFloat(originalMargin[1]);
    expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(45);
    expect(large.getLatLng().equals(original)).toBe(true);
    expect((map as any).__realUserLocation).toEqual([original.lat, original.lng]);
    expect(moved.getAttribute('aria-label')).toBe(label);
    originalOther.forEach(([node, left, top]) => {
      expect(node.style.marginLeft).toBe(left);
      expect(node.style.marginTop).toBe(top);
    });
    // Pan a collision to the edge, then entirely outside the viewport.
    // Markercluster retains expanded bounds; invisible icons must not be pulled
    // on screen and the GPS/cluster coordinates must remain exact.
    const center = map.getCenter();
    const point = map.latLngToContainerPoint(original);
    map.panBy([point.x - 8, 0], { animate: false });
    await drainFrames();
    const edgePoint = map.latLngToContainerPoint(original);
    const edgeNode = large.getElement() as HTMLElement;
    expect(edgePoint.x).toBeCloseTo(8, 0);
    expect(edgePoint.x + parseFloat(edgeNode.style.marginLeft)).toBeGreaterThanOrEqual(0);
    expect(edgePoint.x + parseFloat(edgeNode.style.marginLeft) + 44).toBeLessThanOrEqual(width);
    map.panBy([64, 0], { animate: false });
    await drainFrames();
    const offscreenNode = large.getElement() as HTMLElement | null;
    if (offscreenNode) expect([offscreenNode.style.marginLeft, offscreenNode.style.marginTop]).toEqual(originalMargin);
    map.panTo(center, { animate: false });
    await drainFrames();
    // The dot disappears when denied/cleared; displaced cluster goes back to
    // the original anchor, including when its last icon instance is retained.
    (map as any).__realUserLocation = null;
    bridge.__metravelScheduleCatalogClusterLayout();
    await drainFrames();
    expect([large.getElement().style.marginLeft, large.getElement().style.marginTop]).toEqual(originalMargin);
    // A real click on the displaced DOM element is verified in browser visual
    // replay; Leaflet's cluster data/click contract remains intact here.
    expect(large.getChildCount()).toBeGreaterThan(100);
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
    // #5467: кадр вокруг человека не теряет дальние квесты и переживает смену размера.
    const contains = (coord: string) => map.getBounds().contains(coord.split(',').map(Number) as [number, number]);
    const focus = [{ coord: '45,18' }, { coord: points[2].coord }, { coord: points[3].coord }];
    bridge.__metravelMapMovedByUser = false;
    bridge.__metravelSetMarkers({ add: [], removeKeys: [], pointsOnly: true, questCatalog: true, fit: { key: 'me', points: focus } });
    await drainFrames();
    expect(focus.every(({ coord }) => contains(coord))).toBe(true);
    expect(contains(points[0].coord)).toBe(false);
    const wholeZoom = map.getBoundsZoom(L.latLngBounds(points.map(({ coord }) => coord.split(',').map(Number) as [number, number])), false, L.point(100, 100));
    expect(map.getMinZoom()).toBeLessThanOrEqual(wholeZoom);
    height = 619;
    map.invalidateSize({ animate: false, pan: false });
    expect(focus.every(({ coord }) => contains(coord))).toBe(true);
    expect(contains(points[0].coord)).toBe(false);
    bridge.__metravelSetMarkers({ add: [], removeKeys: [], pointsOnly: true, questCatalog: true, fit: { key: 'one', points: [{ coord: '45,18' }] } });
    expect(map.getZoom()).toBe(15);
    height = 900;
    map.invalidateSize({ animate: false, pan: false });
    (map as any).__realUserLocation = [lat, lng];
    bridge.__metravelSetMarkers({ replace: filtered, pointsOnly: true, questCatalog: false, fit: null });
    await drainFrames();
    expect(map.hasLayer(group)).toBe(false);
    expect(layers[0].getLayers()).toHaveLength(filtered.length);
    expect(map.options.zoomSnap).toBe(1);
    expect(map.getMinZoom()).toBe(resolveBaseMinZoom(width, height));
    expect(container.querySelectorAll('.metravel-catalog-cluster-icon')).toHaveLength(0);
    (map as any).__realUserLocation = null;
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
    delete bridge.__metravelScheduleCatalogClusterLayout;
  }
});
