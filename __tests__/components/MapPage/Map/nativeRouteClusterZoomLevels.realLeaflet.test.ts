/**
 * Native WebView-скрипт кластеров маршрута (`NATIVE_ROUTE_CLUSTER_SCRIPT`) на
 * РЕАЛЬНОМ Leaflet + leaflet.markercluster 1.5.3: после `setMinZoom` (его зовёт
 * `nativeTileBridgeScript` по размеру WebView) дерево кластеров перестраивается.
 * Без перестройки опущенный minZoom оставлял дерево без сеток новых уровней, и
 * `addLayer` следующей точки падал с TypeError (`getNearObject` у undefined) —
 * точка маршрута не добавлялась. Web-аналог — `mapClusterGroupZoomLevels.realLeaflet.test.ts`.
 */
jest.unmock('leaflet.markercluster');

import * as leafletNamespace from 'leaflet';
import 'leaflet.markercluster';

import { NATIVE_ROUTE_CLUSTER_SCRIPT } from '@/components/MapPage/Map/nativeRouteClusterScript';
import { buildTravelMapNativeHtml } from '@/components/MapPage/Map/travelMapNativeHtml';
import { LEAFLET_MARKERCLUSTER_JS } from '@/utils/leafletMarkerClusterInlineAsset';

const L = ((leafletNamespace as any).default ?? leafletNamespace) as typeof import('leaflet');

const createSizedContainer = (width: number, height: number): HTMLElement => {
  const el = document.createElement('div');
  const define = (prop: string, value: number) =>
    Object.defineProperty(el, prop, { get: () => value, configurable: true });
  define('clientWidth', width);
  define('clientHeight', height);
  define('offsetWidth', width);
  define('offsetHeight', height);
  el.getBoundingClientRect = () =>
    ({ x: 0, y: 0, width, height, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}) }) as DOMRect;
  document.body.appendChild(el);
  return el;
};

const loadEnsure = () =>
  new Function(
    'L',
    'makeClusterIcon',
    `${NATIVE_ROUTE_CLUSTER_SCRIPT}\nreturn ensureRoutePointClusterGroup;`,
  )(L, () => L.divIcon({ html: '' })) as (map: any, cluster: unknown) => any;

describe('NATIVE_ROUTE_CLUSTER_SCRIPT: смена minZoom карты после постановки группы', () => {
  it('после опускания minZoom точка добавляется без исключения и видна; слушатель вешается один раз', () => {
    const map = L.map(createSizedContainer(390, 700), {
      zoomControl: false,
      fadeAnimation: false,
      zoomAnimation: false,
      markerZoomAnimation: false,
      maxZoom: 19,
      minZoom: 6,
    }).setView([53.9, 27.56], 14);
    const ensure = loadEnsure();
    const onSpy = jest.spyOn(map, 'on');

    ensure(map, { maxClusterRadius: 80, disableClusteringAtZoom: 15 });
    const group = ensure(map, { maxClusterRadius: 80, disableClusteringAtZoom: 15 });
    expect(onSpy.mock.calls.filter(([event]) => event === 'zoomlevelschange')).toHaveLength(1);

    map.setMinZoom(2);
    const marker = L.marker([53.9, 27.56]);
    expect(() => group.addLayer(marker)).not.toThrow();

    expect(map.hasLayer(marker)).toBe(true);
    map.remove();
  });
});

it('allows article focus to reveal a specific colocated marker without sending a popup event', () => {
  const coord = '53.9,27.56';
  const html = buildTravelMapNativeHtml({
    points: [{ id: 'one', coord }, { id: 'two', coord }, { id: 'three', coord: '53.905,27.57' }],
    routes: [],
    highlightCoord: null,
    enableClustering: true,
    center: [53.9, 27.56],
    initialZoom: 11,
    surfaceColor: '#ffffff',
    routeColor: '#e07840',
    birdMarkerHtml: '<div></div>',
  });
  const source = new DOMParser().parseFromString(html, 'text/html').querySelector('body script')?.textContent ?? '';
  expect(source.includes(LEAFLET_MARKERCLUSTER_JS)).toBe(true);
  expect(source).toContain(NATIVE_ROUTE_CLUSTER_SCRIPT);
  const run = new Function(
    'L',
    'document',
    'window',
    'requestAnimationFrame',
    'setTimeout',
    `${source.replace(LEAFLET_MARKERCLUSTER_JS, '')}\nreturn { map, clusterGroup, markersById };`,
  );
  const container = createSizedContainer(390, 520);
  container.id = 'map';
  const bridgeWindow = Object.assign(new EventTarget(), {
    ReactNativeWebView: { postMessage: jest.fn() },
  });
  const { map, clusterGroup, markersById } = run(
    L,
    new EventTarget(),
    bridgeWindow,
    (callback: () => void) => callback(),
    jest.fn(),
  );
  try {
    const one = markersById.get('one');
    const two = markersById.get('two');
    map.setView([53.9, 27.56], 11, { animate: false });
    expect(clusterGroup.getVisibleParent(one).getChildCount()).toBe(3);
    map.setView([53.9, 27.56], map.getMaxZoom(), { animate: false });
    expect(clusterGroup.getVisibleParent(one).getChildCount()).toBe(2);
    expect(clusterGroup.getVisibleParent(one) === clusterGroup.getVisibleParent(two)).toBe(true);

    bridgeWindow.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify({ type: 'POINT_SELECTION', pointId: 'two', focusPointId: 'two', focusKey: 'first' }),
    }));

    expect(two.getElement()?.getAttribute('aria-pressed')).toBe('true');
    expect(one.getElement()?.getAttribute('aria-pressed')).toBe('false');
    expect(bridgeWindow.ReactNativeWebView.postMessage).not.toHaveBeenCalled();

    // A GPX preview marker has a popup but no matching article row. If RN
    // ignores its selection, the earlier article marker stays highlighted.
    markersById.get('three').fire('click');
    expect(bridgeWindow.ReactNativeWebView.postMessage).toHaveBeenLastCalledWith(
      JSON.stringify({ type: 'POINT_SELECT', pointId: 'three', coord: '53.905,27.57' }),
    );
    expect(two.getElement()?.getAttribute('aria-pressed')).toBe('true');

    one.fire('click');
    expect(bridgeWindow.ReactNativeWebView.postMessage).toHaveBeenLastCalledWith(
      JSON.stringify({ type: 'POINT_SELECT', pointId: 'one', coord }),
    );
    expect(two.getElement()?.getAttribute('aria-pressed')).toBe('true');

    bridgeWindow.dispatchEvent(new MessageEvent('message', {
      data: JSON.stringify({ type: 'POINT_SELECTION', pointId: 'one' }),
    }));
    expect(one.getElement()?.getAttribute('aria-pressed')).toBe('true');
    expect(two.getElement()?.getAttribute('aria-pressed')).toBe('false');
  } finally {
    map.remove();
    container.remove();
  }
});
