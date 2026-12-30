import { checkNativeMapTheme } from '@/__tests__/helpers/nativeMapTheme'
import { getAllHosts } from '@/__tests__/helpers/hostQueries'
// __tests__/components/Map.ios.test.tsx
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { UserPointsMap } from '@/components/UserPoints/UserPointsMap';
import { padViewportBBox } from '@/hooks/map/mapViewportCoverage';

const mockInjectJavaScript = jest.fn();
let mockIsConnected = true;
const mockUseMapClusters = jest.fn(() => ({
  data: { clusters: [], markers: [], totalCount: 0, source: '', generatedAt: '' },
  isLoading: false,
  isFetching: false,
  isError: false,
  isDebouncing: false,
}));

jest.mock('@/hooks/map/useMapClusters', () => ({
  useMapClusters: (...args: unknown[]) => mockUseMapClusters(...args),
}));

// Follow the native resolution used by UserPointsMap on both mobile platforms.
jest.mock('@/components/MapPage/Map', () => jest.requireActual('@/components/MapPage/Map.ios'));

jest.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({
    isConnected: mockIsConnected,
    isInternetReachable: mockIsConnected,
    type: 'wifi',
  }),
}));

jest.mock('react-native-webview', () => {
  const React = require('react');
  const RN = require('react-native');

  const WebView = React.forwardRef((props: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      injectJavaScript: mockInjectJavaScript,
    }));
    return React.createElement(RN.View, props);
  });

  return {
    __esModule: true,
    WebView,
    default: WebView,
  };
});

// #5409 — меняем палитру существующего экрана без перемонтирования.
let mockThemeSurface = '#ffffff';

jest.mock('@/hooks/useTheme', () => {
  const actual = jest.requireActual('@/hooks/useTheme');
  return {
    ...actual,
    useThemedColors: () => ({ ...actual.useThemedColors(), surface: mockThemeSurface }),
  };
});

describe('Map.ios Component', () => {
  let Map: any;

  beforeAll(async () => {
    Map = (await import('@/components/MapPage/Map.ios')).default;
  });

  beforeEach(() => {
    mockThemeSurface = '#ffffff';
    mockIsConnected = true;
    mockInjectJavaScript.mockClear();
    mockUseMapClusters.mockClear();
    mockUseMapClusters.mockReturnValue({
      data: { clusters: [], markers: [], totalCount: 0, source: '', generatedAt: '' },
      isLoading: false,
      isFetching: false,
      isError: false,
      isDebouncing: false,
    });
  });

  const mockTravel = {
    travelAddress: {
      data: [
        {
          id: 1,
          lat: '53.9',
          lng: '27.5',
          coord: '53.9,27.5',
          address: 'Test Address, Minsk',
          travelImageThumbUrl: 'https://example.com/image.jpg',
          categoryName: 'Attraction',
        },
        {
          id: 2,
          lat: '53.8',
          lng: '27.6',
          coord: '53.8,27.6',
          address: 'Another Address',
          travelImageThumbUrl: '',
          categoryName: 'Restaurant',
        },
      ],
    },
  };

  const mockCoordinates = {
    latitude: 53.9,
    longitude: 27.5,
  };

  const getWebViewHtml = (rendered: Awaited<ReturnType<typeof render>>) => {
    const webView = getWebView(rendered);
    return webView.props.source.html as string;
  };

  const getWebView = (rendered: Awaited<ReturnType<typeof render>>) => {
    const webView = getAllHosts(rendered.container, node => node.type === "View").find(
      (node) => typeof node.props?.source?.html === 'string'
    );
    expect(webView).toBeTruthy();
    return webView!;
  };

  // #2453 — данные уходят независимыми каналами (центр/маршрут/кластеры/маркеры).
  const CHANNEL_COMMANDS = [
    '__metravelSetCenter',
    '__metravelSetRoute',
    '__metravelSetClusters',
    '__metravelSetMarkers',
  ];
  const channelCalls = (channel?: string) =>
    mockInjectJavaScript.mock.calls
      .map((call) => call?.[0] as string)
      .filter((script) =>
        typeof script === 'string' &&
        (channel ? script.includes(channel) : CHANNEL_COMMANDS.some((name) => script.includes(name))));

  const getInjectedPayloadScript = async (rendered: Awaited<ReturnType<typeof render>>) => {
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });
    expect(mockInjectJavaScript).toHaveBeenCalled();
    // Последняя команда каждого канала, склеенная в одну строку для проверок.
    return CHANNEL_COMMANDS
      .map((channel) => channelCalls(channel).at(-1) ?? '')
      .join('\n');
  };

  it('should render without crashing', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    expect(getWebViewHtml(rendered)).toContain('<div id="map"></div>');
  });

  it('should render WebView map markup', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    
    expect(getWebViewHtml(rendered)).toContain("L.map('map', {");
    expect(getWebViewHtml(rendered)).toContain('zoomControl: false');
  });

  it('keeps native WebView tiles fresh after Android layout and pan changes', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    const html = getWebViewHtml(rendered);
    expect(html).toContain('updateWhenIdle: false');
    expect(html).toContain('updateWhenZooming: false');
    expect(html).toContain('keepBuffer: 1');
    expect(html).toContain('preferCanvas: true');
    expect(html).toContain('fadeAnimation: false');
    expect(html).toContain("window.__metravelScheduleInvalidate('init')");
    expect(html).toContain("window.addEventListener('resize'");
    // #2453 — размер карты от движения и данных не меняется: каскад
    // invalidateSize больше не висит на moveend/zoomend/renderPoints.
    expect(html).not.toContain("__metravelScheduleInvalidate('moveend')");
    expect(html).not.toContain("__metravelScheduleInvalidate('zoomend')");
    expect(html).not.toContain("__metravelScheduleInvalidate('renderPoints')");
    // #2452 — подложку в онлайне грузит сам WebView по шаблону прокси.
    expect(html).toContain('/proxy/tiles/osm/{z}/{x}/{y}.png');
  });

  it('draws single POI markers with the shared brand bird divIcon (not the teardrop pin)', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    const html = getWebViewHtml(rendered);
    // #843 — bird divIcon replaces the teardrop `.metravel-marker-pin`.
    expect(html).toContain('L.divIcon');
    expect(html).toContain("className: 'metravel-marker'");
    expect(html).toContain('iconSize: [48, 58]');
    expect(html).toContain('iconAnchor: [24, 54]');
    // Inline brand-bird SVG is embedded (serialized), not a teardrop / raster URI.
    expect(html).toContain('0 0 100 100');
    expect(html).not.toContain('metravel-marker-pin');
    expect(html).not.toContain('filter: drop-shadow');
    expect(html).not.toContain('data:image/svg+xml');
  });

  it('should send marker selection through the WebView bridge', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    const html = getWebViewHtml(rendered);
    expect(html).toContain("marker.on('click'");
    expect(html).toContain('L.DomEvent.stopPropagation(event)');
    expect(html).toContain("type: 'SELECT_PLACE'");
    // #2453 — выбор идёт по стабильному placeKey; индекс в массиве не шлётся.
    expect(html).toContain('placeKey: point.placeKey == null ? null : String(point.placeKey)');
    expect(html).not.toContain('index: pointIndex');
    expect(html).toContain('id: point.id == null ? null : String(point.id)');
    expect(html).toContain('coord: point.coord == null ? null : String(point.coord)');
    expect(html).not.toContain("type: 'MAP_CLICK', lat: lat, lng: lng");
    expect(html).not.toContain('marker.bindPopup(popupContent');
  });

  it('should route marker selection messages to onMarkerSelect', async () => {
    const onMarkerSelect = jest.fn();
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} onMarkerSelect={onMarkerSelect} />
    );

    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'SELECT_PLACE', index: 1 }) },
      });
    });

    expect(onMarkerSelect).toHaveBeenCalledWith(mockTravel.travelAddress.data[1]);
  });

  it('ignores a stale keyed marker message after its place is removed', async () => {
    const [removedPoint, currentPoint] = mockTravel.travelAddress.data.map((point) => ({
      ...point,
      placeId: `place-${point.id}`,
    }));
    const onMarkerSelect = jest.fn();
    const rendered = await render(
      <Map
        travel={{ travelAddress: { data: [removedPoint, currentPoint] } }}
        coordinates={mockCoordinates}
        onMarkerSelect={onMarkerSelect}
      />
    );
    const onMessage = getWebView(rendered).props.onMessage;

    await rendered.rerender(
      <Map
        travel={{ travelAddress: { data: [currentPoint] } }}
        coordinates={mockCoordinates}
        onMarkerSelect={onMarkerSelect}
      />
    );
    await act(() => {
      onMessage({
        nativeEvent: { data: JSON.stringify({
          type: 'SELECT_PLACE',
          placeKey: removedPoint.placeId,
          id: String(removedPoint.id),
          coord: removedPoint.coord,
          index: 0,
        }) },
      });
    });
    expect(onMarkerSelect).not.toHaveBeenCalled();

    await act(() => {
      onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'SELECT_PLACE', placeKey: currentPoint.placeId }) },
      });
    });
    expect(onMarkerSelect).toHaveBeenCalledTimes(1);
    expect(onMarkerSelect).toHaveBeenCalledWith(expect.objectContaining({
      id: currentPoint.id,
      placeId: currentPoint.placeId,
    }));
  });

  it('routes an empty-map tap to the native background-dismiss callback', async () => {
    const onMapBackgroundTap = jest.fn();
    const onMapClick = jest.fn();
    const rendered = await render(
      <Map
        travel={mockTravel}
        coordinates={mockCoordinates}
        onMapBackgroundTap={onMapBackgroundTap}
        onMapClick={onMapClick}
      />
    );

    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'MAP_CLICK', lat: 53.91, lng: 27.57 }) },
      });
    });

    expect(onMapBackgroundTap).toHaveBeenCalledTimes(1);
    expect(onMapClick).toHaveBeenCalledWith(27.57, 53.91);
  });

  it('should expose native map controls through the WebView bridge', async () => {
    const onMapUiApiReady = jest.fn();
    const rendered = await render(
      <Map
        travel={mockTravel}
        coordinates={mockCoordinates}
        onMapUiApiReady={onMapUiApiReady}
      />
    );

    const html = getWebViewHtml(rendered);
    expect(html).toContain('window.__metravelMapZoomIn');
    expect(html).toContain('window.__metravelMapZoomOut');
    expect(html).toContain('window.__metravelMapCenterOnUser');
    expect(onMapUiApiReady).toHaveBeenCalledWith(
      expect.objectContaining({
        zoomIn: expect.any(Function),
        zoomOut: expect.any(Function),
        centerOnUser: expect.any(Function),
      }),
    );

    const api = onMapUiApiReady.mock.calls.find(([value]) => value)?.[0];
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    mockInjectJavaScript.mockClear();
    await act(() => {
      api.centerOnUser({ lat: 50.0680351, lng: 19.849518 });
    });
    expect(mockInjectJavaScript).toHaveBeenCalledWith(
      expect.stringContaining(
        'window.__metravelMapCenterOnUser && window.__metravelMapCenterOnUser(50.0680351, 19.849518)',
      ),
    );
  });

  it('#2058: fits the frame to a set of points through the WebView bridge', async () => {
    const onMapUiApiReady = jest.fn();
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} onMapUiApiReady={onMapUiApiReady} />
    );

    expect(getWebViewHtml(rendered)).toContain('window.__metravelMapFitCoords = function');
    const api = onMapUiApiReady.mock.calls.find(([value]) => value)?.[0];
    mockInjectJavaScript.mockClear();
    await act(() => {
      api.fitToCoords([{ lat: 48.14, lng: 11.58 }, { lat: 48.1, lng: 11.6 }], { maxZoom: 14 });
    });
    expect(mockInjectJavaScript).toHaveBeenCalledWith(
      expect.stringContaining(
        'window.__metravelMapFitCoords && window.__metravelMapFitCoords([[48.14,11.58],[48.1,11.6]], 14)',
      ),
    );
  });

  it('#2218: hands consumers the full MapUiApi contract, fitToResults included', async () => {
    const onMapUiApiReady = jest.fn();
    await render(<Map travel={mockTravel} coordinates={mockCoordinates} onMapUiApiReady={onMapUiApiReady} />);
    const api = onMapUiApiReady.mock.calls.find(([value]) => value)?.[0];

    // Всё, что читают поповер «Слои» (FiltersPanelMapSettings) и ядро
    // (useMapController.fitToResults / showAllPlaces): ключ пропал — тест падает.
    for (const key of [
      'zoomIn', 'zoomOut', 'centerOnUser', 'fitToResults', 'fitToCoords', 'focusOnCoord',
      'setOverlayEnabled', 'setBaseLayer', 'exportGpx', 'exportKml',
    ]) {
      expect(typeof api[key]).toBe('function');
    }
    expect(api.capabilities).toEqual({ canCenterOnUser: true, canFitToResults: true, canExportRoute: false });

    mockInjectJavaScript.mockClear();
    await act(() => {
      api.fitToResults();
    });
    expect(mockInjectJavaScript).toHaveBeenCalledTimes(1);
    const fitCoords = jest.fn();
    // Execute the bridge command against its destination function: coordinates,
    // zoom and viewport padding matter, rather than incidental JS formatting.
    new Function('window', mockInjectJavaScript.mock.calls[0][0])({ __metravelMapFitCoords: fitCoords });
    expect(fitCoords).toHaveBeenCalledWith(
      [[53.9, 27.5], [53.8, 27.6]],
      14,
      { topLeft: [50, 50], bottomRight: [50, 50], maxShare: 1 },
    );
  });

  it('#2218: without places fitToResults is unavailable and injects nothing', async () => {
    const onMapUiApiReady = jest.fn();
    await render(
      <Map travel={{ travelAddress: { data: [] } }} coordinates={mockCoordinates} onMapUiApiReady={onMapUiApiReady} />,
    );
    const api = onMapUiApiReady.mock.calls.find(([value]) => value)?.[0];
    expect(api.capabilities.canFitToResults).toBe(false);
    mockInjectJavaScript.mockClear();
    await act(() => {
      api.fitToResults();
    });
    expect(mockInjectJavaScript).not.toHaveBeenCalled();
  });

  it('#2066: focuses on a coordinate through the WebView bridge', async () => {
    const onMapUiApiReady = jest.fn();
    await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} onMapUiApiReady={onMapUiApiReady} />
    );

    expect(onMapUiApiReady).toHaveBeenCalledWith(
      expect.objectContaining({ focusOnCoord: expect.any(Function) }),
    );
    const api = onMapUiApiReady.mock.calls.find(([value]) => value)?.[0];

    mockInjectJavaScript.mockClear();
    await act(() => {
      api.focusOnCoord('48.14,11.58', { zoom: 14 });
    });
    expect(mockInjectJavaScript).toHaveBeenCalledWith(
      expect.stringContaining(
        'window.__metravelMapFitCoords && window.__metravelMapFitCoords([[48.14,11.58]], 14)',
      ),
    );

    mockInjectJavaScript.mockClear();
    await act(() => {
      api.focusOnCoord('48.14,11.58');
    });
    expect(mockInjectJavaScript).toHaveBeenCalledWith(
      expect.stringContaining(
        'window.__metravelMapFitCoords && window.__metravelMapFitCoords([[48.14,11.58]], 14)',
      ),
    );

    mockInjectJavaScript.mockClear();
    await act(() => {
      api.focusOnCoord('abc');
    });
    expect(mockInjectJavaScript).not.toHaveBeenCalled();

    mockInjectJavaScript.mockClear();
    await act(() => {
      api.focusOnCoord('200,300');
    });
    expect(mockInjectJavaScript).not.toHaveBeenCalled();
  });

  it('does not center on the fallback viewport when real user location is absent', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    const html = getWebViewHtml(rendered);
    expect(html).toContain('const target = map.__realUserLocation;');
    expect(html).toContain('if (!target) return false;');
    expect(html).not.toContain('map.__realUserLocation || map.__userCenter');
  });

  it('auto-centers once when a trusted user fix replaces the fallback anchor', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} userLocation={null} />
    );
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });
    mockInjectJavaScript.mockClear();

    const current = { latitude: 52.2297, longitude: 21.0122 };
    await rendered.rerender(
      <Map travel={mockTravel} coordinates={current} userLocation={current} />
    );

    const centerCalls = mockInjectJavaScript.mock.calls.filter(([script]) =>
      String(script).includes('window.__metravelMapCenterOnUser && window.__metravelMapCenterOnUser()')
    );
    expect(centerCalls).toHaveLength(1);

    await rendered.rerender(
      <Map
        travel={mockTravel}
        coordinates={{ latitude: 52.2301, longitude: 21.0128 }}
        userLocation={{ latitude: 52.2301, longitude: 21.0128 }}
      />
    );
    const laterCenterCalls = mockInjectJavaScript.mock.calls.filter(([script]) =>
      String(script).includes('window.__metravelMapCenterOnUser && window.__metravelMapCenterOnUser()')
    );
    expect(laterCenterCalls).toHaveLength(1);
  });

  it('does not auto-center when the current viewport is an explicit different anchor', async () => {
    const rendered = await render(
      <Map
        travel={mockTravel}
        coordinates={mockCoordinates}
        userLocation={{ latitude: 52.2297, longitude: 21.0122 }}
      />
    );
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });

    expect(
      mockInjectJavaScript.mock.calls.some(([script]) =>
        String(script).includes('window.__metravelMapCenterOnUser && window.__metravelMapCenterOnUser()')
      )
    ).toBe(false);
  });

  it('should render route polyline payload in route mode', async () => {
    const rendered = await render(
      <Map
        travel={mockTravel}
        coordinates={mockCoordinates}
        mode="route"
        routePoints={[
          [27.5667, 53.9],
          [19.9368564, 50.0619474],
        ]}
      />
    );

    const injectedScript = await getInjectedPayloadScript(rendered);
    expect(injectedScript).toContain('"mode":"route"');
    expect(injectedScript).toContain('"routePoints":[[53.9,27.5667],[50.0619474,19.9368564]]');
    expect(injectedScript).toContain('"routeLine":[[53.9,27.5667],[50.0619474,19.9368564]]');
    const html = getWebViewHtml(rendered);
    expect(html).toContain('const routeLine = Array.isArray(data.routeLine) ? data.routeLine : routePoints');
    expect(html).toContain('L.polyline(routeLine');
    // #2056: линию рисует drawRouteLines — приблизительная по-прежнему пунктиром 8 8.
    expect(html).toContain('drawRouteLines(routeLine, routeApproximate, routePointMarkers, routeLayer)');
    expect(html).toContain("dashArray: transfer ? spec.transferDashArray : (warn ? '8 8' : null)");
    expect(html).toContain('const marker = L.marker(point, {');
    // #2059: номерная капля планировщика или прежний кружок маршрута /map.
    // #2071: пятый аргумент — активная точка (крупнее, вне кластера).
    expect(html).toContain('icon: routePointIcon(routePointMarkers, index, isStart, isEnd, isActive)');
    expect(html).toContain('makeRoutePointIcon(isStart || isEnd ? 8 : 6');
    expect(html).toContain('draggable: routePointsInteractive');
    expect(html).toContain('map.fitBounds(routePolyline.getBounds()');
    expect(injectedScript).toContain('"routePointMarkers":null');
  });

  it('#2059 keeps planner marker numbers aligned with the points that survive normalization', async () => {
    const onRoutePointMove = jest.fn();
    const onRoutePointPress = jest.fn();
    const rendered = await render(
      <Map
        travel={mockTravel}
        coordinates={mockCoordinates}
        mode="route"
        routePointsInteractive
        onRoutePointMove={onRoutePointMove}
        onRoutePointPress={onRoutePointPress}
        routePoints={[
          [27.5667, 53.9],
          [27.6, 95],
          [19.9368564, 50.0619474],
        ]}
        routePointMarkers={{
          labels: ['1', '2', '3'],
          icon: { className: 'metravel-trip-plan-marker', html: '<b>{{n}}</b>', size: [36, 36], anchor: [18, 36] },
          fontSizes: [8],
          fitPadding: { topLeft: [28, 116], bottomRight: [28, 28], maxShare: 0.4 },
        }}
      />
    );

    const injectedScript = await getInjectedPayloadScript(rendered);
    // Широта 95 на карту не попадает, а номер 2 уходит вместе с ней: третья
    // точка остаётся «3», как в списке.
    expect(injectedScript).toContain('"routePoints":[[53.9,27.5667],[50.0619474,19.9368564]]');
    expect(injectedScript).toContain('"labels":["1","3"]');
    expect(injectedScript).toContain('"fitPadding":{"topLeft":[28,116],"bottomRight":[28,28],"maxShare":0.4}');

    // Второй маркер WebView — третья пара `routePoints`: тап и перетаскивание
    // возвращаются её индексом, а не позицией среди отрисованных маркеров.
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'ROUTE_POINT_TAP', index: 1 }) },
      });
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'ROUTE_POINT_MOVED', index: 1, lat: 50.07, lng: 19.95 }) },
      });
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'ROUTE_POINT_TAP', index: 2 }) },
      });
    });
    expect(onRoutePointPress).toHaveBeenCalledTimes(1);
    expect(onRoutePointPress).toHaveBeenCalledWith(2);
    expect(onRoutePointMove).toHaveBeenCalledWith(2, 50.07, 19.95);
  });

  it('redraws failed base tiles exactly on offline to online recovery', async () => {
    mockIsConnected = false;
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });
    mockInjectJavaScript.mockClear();

    mockIsConnected = true;
    await rendered.rerender(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    // #2452 — redraw серых клеток делает сам WebView при смене режима слоя
    // офлайн → онлайн (см. nativeTileBridge.network.test.ts): RN шлёт ровно одну
    // команду смены режима.
    const reconnectScripts = mockInjectJavaScript.mock.calls
      .map(([script]) => String(script))
      .filter((script) => script.includes('__metravelSetTileNetwork(true'));
    expect(reconnectScripts).toHaveLength(1);
    expect(reconnectScripts[0]).toContain('window.__metravelSetTileNetwork(true)');

    mockInjectJavaScript.mockClear();
    await rendered.rerender(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    expect(
      mockInjectJavaScript.mock.calls.some(([script]) => String(script).includes('__metravelSetTileNetwork'))
    ).toBe(false);
  });

  it('defers an offline to online redraw until the WebView is ready', async () => {
    mockIsConnected = false;
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    const webView = getWebView(rendered);
    mockInjectJavaScript.mockClear();

    mockIsConnected = true;
    await rendered.rerender(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    expect(
      mockInjectJavaScript.mock.calls.some(([script]) => String(script).includes('__metravelSetTileNetwork'))
    ).toBe(false);

    await act(() => {
      webView.props.onLoadEnd();
    });
    // Вторая готовность (READY из моста) не повторяет redraw.
    await act(() => {
      webView.props.onLoadEnd();
    });

    const reconnectScripts = mockInjectJavaScript.mock.calls
      .map(([script]) => String(script))
      .filter((script) => script.includes('__metravelSetTileNetwork'));
    expect(reconnectScripts).toHaveLength(1);
    // Страница могла набрать серых клеток в онлайн-режиме до готовности:
    // redraw принудительный, даже если флаг слоя уже «онлайн».
    expect(reconnectScripts[0]).toContain('window.__metravelSetTileNetwork(true, true)');
  });

  // #5407 — «Моё местоположение» нажали, пока страница карты ещё грузится.
  it('delivers the latest centre once when the page becomes ready', async () => {
    let api: any = null;
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} onMapUiApiReady={(next: any) => { api = next; }} />
    );
    const centers = () => mockInjectJavaScript.mock.calls
      .map(([script]) => String(script)).filter((script) => /CenterOnUser\(-?\d/.test(script));
    api.centerOnUser({ lat: 50.06, lng: 19.94 });
    api.centerOnUser({ lat: 52.23, lng: 21.01 });
    expect(centers()).toHaveLength(0);

    const ready = () => act(() => {
      getWebView(rendered).props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'READY' }) } });
    });
    await ready();
    expect(centers()).toHaveLength(1);
    expect(centers()[0]).toContain('(52.23, 21.01)');

    // The second readiness of the same load sends nothing twice.
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    expect(centers()).toHaveLength(1);

    api.centerOnUser({ lat: 53.9, lng: 27.56 });
    expect(centers()).toHaveLength(2);

    // A later reload keeps its own view: the old press is not replayed.
    await act(() => { getWebView(rendered).props.onLoadStart(); });
    await ready();
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    expect(centers()).toHaveLength(2);
  });

  // Android delivers READY past the event queue, so load-start of the same page may come second.
  // The full marker set is then sent again and the page fits the view to it, so the centre has
  // to follow that set, whether it was pressed before READY or right after it.
  it.each(['before', 'after'] as const)('keeps a centre pressed %s READY when load-start comes late', async (moment) => {
    let api: any = null;
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} pointsOnly onMapUiApiReady={(next: any) => { api = next; }} />
    );
    const press = () => api.centerOnUser({ lat: 52.23, lng: 21.01 });
    if (moment === 'before') press();
    await act(() => {
      getWebView(rendered).props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'READY' }) } });
    });
    if (moment === 'after') press();
    mockInjectJavaScript.mockClear();
    await act(() => { getWebView(rendered).props.onLoadStart(); });
    await act(() => { getWebView(rendered).props.onLoadEnd(); });

    const scripts = mockInjectJavaScript.mock.calls.map(([script]) => String(script));
    const refit = scripts.findIndex((script) => script.includes('__metravelSetMarkers(') && script.includes('"reset":true'));
    const centers = scripts.flatMap((script, index) => (script.includes('CenterOnUser(52.23, 21.01)') ? [index] : []));
    expect(refit).toBeGreaterThan(-1);
    expect(centers).toHaveLength(1);
    expect(centers[0]).toBeGreaterThan(refit);
  });

  // #2172 — collapsing the tablet panel, Split View, Stage Manager and rotation
  // change the map WIDTH at the same height; Leaflet must re-measure then too.
  it('re-measures Leaflet when only the container width changes', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });
    const container = getAllHosts(rendered.container, node => node.type === "View")
      .find((node) => typeof node.props?.onLayout === 'function' && !node.props?.source);
    expect(container).toBeTruthy();
    const layout = async (width: number, height: number) =>
      await act(() => {
        container!.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } });
      });
    const rnLayoutCalls = () =>
      mockInjectJavaScript.mock.calls.filter(([script]) => String(script).includes('"rn-layout"')).length;

    await layout(764, 730);
    expect(rnLayoutCalls()).toBe(1);

    // Same size again: nothing to re-measure.
    await layout(764, 730);
    expect(rnLayoutCalls()).toBe(1);

    // Panel collapsed: +304pt width, same height.
    await layout(1068, 730);
    expect(rnLayoutCalls()).toBe(2);
  });

  it('should include all travel points in the map payload', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    
    const injectedScript = await getInjectedPayloadScript(rendered);
    // #1573: узкая проекция моста отдаёт id строкой — он служит legacy-fallback
    // резолва выбора, а WebView и так возвращал его через String(point.id).
    expect(injectedScript).toContain('"id":"1"');
    expect(injectedScript).toContain('"id":"2"');
  });

  // #1773 — «Мои точки» на iPhone открывались пустым серым холстом: WebView
  // получал ~11 команд renderPoints подряд (готовность приходит дважды, плюс
  // каждое обновление центра пересобирает payload) и на каждой заново строил 869
  // маркеров, поэтому уже приехавшие тайлы не успевали отрисоваться.
  it('не повторяет renderPoints с байт-в-байт тем же payload', async () => {
    const bigTravel = {
      travelAddress: {
        data: Array.from({ length: 840 }, (_, index) => ({
          id: index + 1,
          lat: String(53.5 + (index % 40) * 0.01),
          lng: String(27.2 + Math.floor(index / 40) * 0.01),
          coord: `${53.5 + (index % 40) * 0.01},${27.2 + Math.floor(index / 40) * 0.01}`,
          address: `Точка ${index + 1}`,
          categoryName: 'Attraction',
        })),
      },
    };

    const rendered = await render(<Map travel={bigTravel} coordinates={mockCoordinates} />);
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });
    // Вторая готовность (READY из моста) приходит на том же наборе точек.
    await act(() => {
      webView.props.onLoadEnd();
    });
    await rendered.rerender(<Map travel={bigTravel} coordinates={mockCoordinates} />);

    // #2453 — повтор того же набора даёт пустой diff: маркеры уходят один раз.
    const markerCalls = channelCalls('__metravelSetMarkers');
    expect(markerCalls).toHaveLength(1);
    expect(markerCalls[0]).toContain('"id":"840"');
    expect(channelCalls('__metravelRenderPoints')).toHaveLength(0);
  });

  it('#5467 шлёт новую цель кадра без смены маркеров и не шлёт обновление под тем же ключом', async () => {
    const surface = (pointSetFit: unknown) => (
      <Map travel={mockTravel} coordinates={mockCoordinates} pointsOnly questCatalog pointSetFit={pointSetFit} />
    );
    const rendered = await render(surface(null));
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    expect(channelCalls('__metravelSetMarkers').at(-1)).toContain('"fit":null');

    await rendered.rerender(surface({ key: 'me', points: [{ coord: '53.9,27.5' }], passive: true }));
    const calls = channelCalls('__metravelSetMarkers');
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('"add":[]');
    expect(calls[1]).toContain('"key":"me"');

    await rendered.rerender(surface({ key: 'me', points: [{ coord: '53.91,27.51' }], passive: true }));
    expect(channelCalls('__metravelSetMarkers')).toHaveLength(2);
  });

  it('#5409 keeps the panned Leaflet viewport across two light/dark round trips', async () => {
    const screen = () => <Map travel={{ data: [] }} coordinates={mockCoordinates} />;
    const rendered = await render(screen());
    await checkNativeMapTheme({
      inject: mockInjectJavaScript,
      html: () => getWebViewHtml(rendered),
      load: () => act(() => getWebView(rendered).props.onLoadEnd()),
      switchTheme: async (surface) => {
        mockThemeSurface = surface;
        await rendered.rerender(screen());
      },
    });
  });

  it('resets the renderer on a same-HTML WebView reload or process termination', async () => {
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    const html = getWebViewHtml(rendered);
    const renderPointsCalls = () => channelCalls('__metravelSetMarkers');
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    expect(renderPointsCalls()).toHaveLength(1);
    await act(() => { getWebView(rendered).props.onLoadStart(); });
    mockThemeSurface = '#101014';
    await rendered.rerender(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    expect(getWebViewHtml(rendered)).toBe(html);
    expect(channelCalls('__metravelSetTheme').at(-1)).toContain('#ffffff');
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    expect(channelCalls('__metravelSetTheme').at(-1)).toContain('"surface":"#101014"');
    expect(renderPointsCalls()).toHaveLength(2);
    await act(() => { getWebView(rendered).props.onContentProcessDidTerminate(); });
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    expect(renderPointsCalls()).toHaveLength(3);
    await act(() => { getWebView(rendered).props.onRenderProcessGone(); });
    await act(() => { getWebView(rendered).props.onLoadEnd(); });
    expect(renderPointsCalls()).toHaveLength(4);
  });

  it('requests server clusters from native viewport bbox and filters', async () => {
    const rendered = await render(
      <Map
        travel={mockTravel}
        coordinates={mockCoordinates}
        mapClusterFilters={{ query: 'замок', category: [5] }}
      />
    );

    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onMessage({
        nativeEvent: {
          data: JSON.stringify({
            type: 'MAP_VIEWPORT',
            bbox: { south: 53.1, west: 27.1, north: 54.1, east: 28.1 },
            zoom: 9,
          }),
        },
      });
    });

    // #2450/#2453 — публикуется область с запасом (общий контракт покрытия с web).
    expect(mockUseMapClusters).toHaveBeenLastCalledWith(
      expect.objectContaining({
        bbox: padViewportBBox({ south: 53.1, west: 27.1, north: 54.1, east: 28.1 }),
        zoom: 9,
        filters: { query: 'замок', category: [5] },
        enabled: true,
      }),
    );
  });

  it('#2453: a viewport inside the published area does not touch state', async () => {
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    const webView = getWebView(rendered);
    const sendViewport = async (bbox: Record<string, number>, zoom: number) =>
      await act(() => {
        webView.props.onMessage({
          nativeEvent: { data: JSON.stringify({ type: 'MAP_VIEWPORT', bbox, zoom, lat: 53.6, lng: 27.6 }) },
        });
      });

    await sendViewport({ south: 53.1, west: 27.1, north: 54.1, east: 28.1 }, 9);
    const callsAfterFirst = mockUseMapClusters.mock.calls.length;

    // Небольшой пан внутри запаса на том же зуме: resolveViewportPublication → null,
    // setState не вызывается — компонент не перерисовывается, запроса нет.
    await sendViewport({ south: 53.15, west: 27.15, north: 54.15, east: 28.15 }, 9);
    expect(mockUseMapClusters.mock.calls.length).toBe(callsAfterFirst);

    // Смена округлённого зума публикует новый snapshot.
    await sendViewport({ south: 53.3, west: 27.3, north: 53.8, east: 27.8 }, 10);
    expect(mockUseMapClusters.mock.calls.length).toBeGreaterThan(callsAfterFirst);
    expect(mockUseMapClusters).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 10 }));
  });

  it('#2453: one viewport message routes the moved centre to onMapMove only when it moved', async () => {
    const onMapMove = jest.fn();
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} onMapMove={onMapMove} />);
    const webView = getWebView(rendered);
    const bbox = { south: 53.1, west: 27.1, north: 54.1, east: 28.1 };
    await act(() => {
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'MAP_VIEWPORT', bbox, zoom: 9, lat: 53.6, lng: 27.6, byUser: true, centerMoved: false }) },
      });
    });
    expect(onMapMove).not.toHaveBeenCalled();
    await act(() => {
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'MAP_VIEWPORT', bbox, zoom: 9, lat: 53.7, lng: 27.7, byUser: true, centerMoved: true }) },
      });
    });
    expect(onMapMove).toHaveBeenCalledTimes(1);
    expect(onMapMove).toHaveBeenCalledWith(expect.objectContaining({
      latitude: 53.7,
      longitude: 27.7,
      userInitiated: true,
    }));
  });

  it('#2453: with server data only server markers are drawn, never the whole list', async () => {
    mockUseMapClusters.mockReturnValue({
      data: {
        clusters: [
          {
            id: 'cluster-1',
            center: { lat: 53.95, lng: 27.6 },
            count: 12,
            bounds: { south: 53.8, west: 27.4, north: 54.1, east: 27.8 },
            previewItems: [],
          },
        ],
        markers: [],
        totalCount: 12,
        source: 'server',
        generatedAt: '2026-07-04T00:00:00Z',
      },
      isLoading: false,
      isFetching: false,
      isError: false,
      isDebouncing: false,
    });
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    await getInjectedPayloadScript(rendered);
    const markers = channelCalls('__metravelSetMarkers').at(-1) ?? '';
    expect(markers).toContain('"add":[]');
    expect(markers).toContain('"usesServerClusters":true');
    expect(markers).not.toContain('"coord":"53.9,27.5"');
  });

  it.each(['ios', 'android'] as const)(
    'personal points never enable the public catalogue query on %s',
    async (platform) => {
      const originalPlatform = Platform.OS;
      Platform.OS = platform;
      try {
        const rendered = await render(<UserPointsMap points={[]} />);
        await act(() => {
          getWebView(rendered).props.onMessage({
            nativeEvent: {
              data: JSON.stringify({
                type: 'MAP_VIEWPORT',
                bbox: { south: 53.1, west: 27.1, north: 54.1, east: 28.1 },
                zoom: 9,
              }),
            },
          });
        });
        expect(mockUseMapClusters).toHaveBeenLastCalledWith(
          expect.objectContaining({ enabled: false }),
        );
      } finally {
        Platform.OS = originalPlatform;
      }
    },
  );

  it('pointsOnly preserves supplied marker identities when public catalogue data is cached', async () => {
    // A disabled React Query observer can still expose cached successful data.
    mockUseMapClusters.mockReturnValue({
      data: {
        clusters: [{
          id: 'public-cluster', center: { lat: 53.95, lng: 27.6 }, count: 12,
          bounds: { south: 53.8, west: 27.4, north: 54.1, east: 27.8 },
          previewItems: [],
        }],
        markers: [], totalCount: 12, source: 'server', generatedAt: '2026-10-18T00:00:00Z',
      },
      isLoading: false, isFetching: false, isError: false, isDebouncing: false,
    });
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} pointsOnly />);
    await getInjectedPayloadScript(rendered);
    const markers = channelCalls('__metravelSetMarkers').at(-1) ?? '';
    expect(markers).toContain('"id":"1"');
    expect(markers).toContain('"id":"2"');
    expect(markers).toContain('"usesServerClusters":false');
    expect(channelCalls('__metravelSetClusters').at(-1)).toContain('"add":[]');
  });

  it('only sends the quest catalog flag from explicit radius catalog callers', async () => {
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} pointsOnly />);
    await getInjectedPayloadScript(rendered);
    expect(channelCalls('__metravelSetMarkers').at(-1)).toContain('"questCatalog":false');
    await rendered.rerender(<Map travel={mockTravel} coordinates={mockCoordinates} pointsOnly questCatalog />);
    expect(channelCalls('__metravelSetMarkers').at(-1)).toContain('"questCatalog":true');
    await rendered.rerender(<Map travel={mockTravel} coordinates={mockCoordinates} pointsOnly questCatalog mode="route" />);
    expect(channelCalls('__metravelSetMarkers').at(-1)).toContain('"questCatalog":false');
  });

  it('#2453: a centre change does not re-serialize markers', async () => {
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    await getInjectedPayloadScript(rendered);
    const markerCallsBefore = channelCalls('__metravelSetMarkers').length;
    const centerCallsBefore = channelCalls('__metravelSetCenter').length;

    await rendered.rerender(<Map travel={mockTravel} coordinates={{ latitude: 52.1, longitude: 23.7 }} />);

    expect(channelCalls('__metravelSetCenter').length).toBe(centerCallsBefore + 1);
    expect(channelCalls('__metravelSetCenter').at(-1)).toContain('{"lat":52.1,"lng":23.7}');
    expect(channelCalls('__metravelSetMarkers').length).toBe(markerCallsBefore);
  });

  it('#2453: one new list point is sent as a single add', async () => {
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    await getInjectedPayloadScript(rendered);
    const extra = {
      id: 3,
      lat: '53.7',
      lng: '27.7',
      coord: '53.7,27.7',
      address: 'Third',
      categoryName: 'Attraction',
    };
    await rendered.rerender(
      <Map
        travel={{ travelAddress: { data: [...mockTravel.travelAddress.data, extra] } }}
        coordinates={mockCoordinates}
      />
    );
    const patch = channelCalls('__metravelSetMarkers').at(-1) ?? '';
    expect(patch).toContain('"coord":"53.7,27.7"');
    expect(patch).not.toContain('"coord":"53.9,27.5"');
    expect(patch).toContain('"removeKeys":[]');
    expect(patch).not.toContain('"reset":true');
  });

  it('#2452: captured tiles are written to the cache without any inject back; tainted canvas warns once', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });
    mockInjectJavaScript.mockClear();
    await act(() => {
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'TILE_CAPTURE', gen: 0, tiles: [['10/585/333', 'data:image/png;base64,AAAA']] }) },
      });
      webView.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'TILE_CAPTURE_DISABLED', reason: 'SecurityError' }) } });
      webView.props.onMessage({ nativeEvent: { data: JSON.stringify({ type: 'TILE_CAPTURE_DISABLED', reason: 'SecurityError' }) } });
    });
    expect(mockInjectJavaScript).not.toHaveBeenCalled();
    expect(warn.mock.calls.filter(([text]) => String(text).includes('tile capture disabled'))).toHaveLength(1);
    warn.mockRestore();
  });

  it('#2452: tile requests and cancels go through the fallback bridge, not one inject per tile', async () => {
    const rendered = await render(<Map travel={mockTravel} coordinates={mockCoordinates} />);
    const webView = getWebView(rendered);
    await act(() => {
      webView.props.onLoadEnd();
    });
    mockInjectJavaScript.mockClear();
    await act(() => {
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'TILE_REQ', z: 10, x: 1, y: 2, key: '10/1/2#1', fallback: true }) },
      });
      webView.props.onMessage({
        nativeEvent: { data: JSON.stringify({ type: 'TILE_CANCEL', keys: ['10/1/2#1'] }) },
      });
    });
    // Отменённый тайл не отвечается одиночным __metravelSetTile.
    expect(
      mockInjectJavaScript.mock.calls.some(([script]) => String(script).includes('__metravelSetTile('))
    ).toBe(false);
  });

  it('injects server clusters into the native WebView payload', async () => {
    mockUseMapClusters.mockReturnValue({
      data: {
        clusters: [
          {
            id: 'cluster-1',
            center: { lat: 53.95, lng: 27.6 },
            count: 12,
            bounds: { south: 53.8, west: 27.4, north: 54.1, east: 27.8 },
            previewItems: [],
          },
        ],
        markers: [],
        totalCount: 12,
        source: 'server',
        generatedAt: '2026-07-04T00:00:00Z',
      },
      isLoading: false,
      isFetching: false,
      isError: false,
      isDebouncing: false,
    });
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    const injectedScript = await getInjectedPayloadScript(rendered);
    // Server ids are request-scoped and change for overlapping bbox queries.
    // The native renderer must receive the same stable geometric key as web so
    // an unchanged cluster is not recreated after every pan/refetch (#1347).
    expect(injectedScript).toContain(
      '__metravelSetClusters({"add":[{"key":"53.9500|27.6000|12"',
    );
    expect(injectedScript).toContain('"count":12');
    expect(injectedScript).toContain('"usesServerClusters":true');
    expect(getWebViewHtml(rendered)).toContain('makeClusterIcon');
    expect(getWebViewHtml(rendered)).toContain("__metravelPostViewport('init')");
  });

  it('should handle empty travel data', async () => {
    const emptyTravel = { 
      travelAddress: { 
        data: [] 
      } 
    };
    
    const rendered = await render(
      <Map travel={emptyTravel} coordinates={mockCoordinates} />
    );
    
    // Первая отправка маркеров — сброс страницы даже для пустого набора, чтобы
    // WebView выполнил стартовое позиционирование.
    const markers = await getInjectedPayloadScript(rendered);
    expect(markers).toContain('"add":[]');
    expect(markers).toContain('"reset":true');
  });

  it('should use default coordinates when not provided', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={null} />
    );
    
    const injectedScript = await getInjectedPayloadScript(rendered);
    // D2: центр по умолчанию — `DEFAULT_MAP_CENTER` из `constants/mapConfig.ts`,
    // а не прежний захардкоженный 53.8828449/27.7273595.
    expect(getWebViewHtml(rendered)).toContain('setView([53.9006, 27.559], 10)');
    expect(injectedScript).toContain('__metravelSetCenter({"lat":53.9006,"lng":27.559})');
  });

  it('should parse coordinates correctly', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    
    expect(getWebViewHtml(rendered)).toContain("String(point.coord).split(',').map(Number)");
  });

  it('should not render travel marker callouts inside the native WebView', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    
    const html = getWebViewHtml(rendered);
    expect(html).not.toContain('popup-chip');
    expect(html).not.toContain('Подробнее');
    expect(html).not.toContain('>Маршрут<');
    expect(html).toContain("type: 'SELECT_PLACE'");
  });

  // #1573 — WebView-маркер получает только поля рендера/выбора
  // (placeKey/id/coord/categoryName/sourceCount). Адрес, превью и ссылки живут в
  // RN (MapPlaceBottomCard) и через мост не сериализуются.
  it('sends a narrow marker payload without record-only fields', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );

    const payload = await getInjectedPayloadScript(rendered);
    expect(payload).toContain('"coord":"53.9,27.5"');
    expect(payload).toContain('"placeKey":');
    expect(payload).not.toContain('Test Address, Minsk');
    expect(payload).not.toContain('travelImageThumbUrl');
  });

  it('should display point category in callout', async () => {
    const rendered = await render(
      <Map travel={mockTravel} coordinates={mockCoordinates} />
    );
    
    expect(await getInjectedPayloadScript(rendered)).toContain('Attraction');
  });

  it('should handle missing image gracefully', async () => {
    const travelWithoutImage = {
      travelAddress: {
        data: [{
          ...mockTravel.travelAddress.data[1],
          travelImageThumbUrl: '',
        }],
      },
    };

    const rendered = await render(
      <Map travel={travelWithoutImage} coordinates={mockCoordinates} />
    );

    // Точка без превью всё равно даёт маркер: картинка рисуется в RN, а не в
    // WebView, поэтому её отсутствие не может обнулить payload маркера (#1573).
    const payload = await getInjectedPayloadScript(rendered);
    expect(payload).toContain('"coord":"53.8,27.6"');
    expect(payload).not.toContain('travelImageThumbUrl');
  });
});
