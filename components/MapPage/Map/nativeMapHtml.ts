import { nativeMapPalette, NATIVE_MAP_THEME_SCRIPT } from './nativeMapTheme';
import { MAP_METRIC_SCALE_OPTIONS } from './mapMetricScale';
import { DESIGN_COLORS } from '@/constants/designSystem';
import {
  getActiveOverlayLayers,
  getThemedBaseAttribution,
  getThemedBaseMaxZoom,
  getThemedNativeBaseTileUrl,
  type WebMapLayerDefinition,
} from '@/config/mapWebLayers';
import type { ThemedColors } from '@/hooks/useTheme';
import { getActiveLocaleDefinition, translate as i18nT } from '@/i18n';
import { serializeForInlineScript } from '@/utils/webViewBridge';
import { DEFAULT_MAP_CENTER } from '@/constants/mapConfig';
import {
  buildInvalidateSchedulerScript,
  buildLeafletWebViewHtml,
  ESCAPE_HTML_FN_SCRIPT,
} from '@/components/map-core/leafletWebViewHtml';
import {
  NATIVE_BASE_MIN_ZOOM_GLOBAL,
  NATIVE_BASE_MIN_ZOOM_SCRIPT,
  buildNativeTileBridgeScript,
} from './nativeTileBridgeScript';
import {
  buildBirdMarkerHtml,
  buildUserLocationHtml,
  USER_LOCATION_MARKER_COLOR,
  USER_LOCATION_MARKER_SIZE,
} from './mapMarkerStyles';
import { buildNativeWeatherTempLabelsScript } from './nativeWeatherTempLabelsScript';
import { NATIVE_MAP_VIEW_COMMANDS_SCRIPT } from './nativeMapViewCommandsScript';
import { buildNativeMapLayersScript, IOS_CATALOG_LAYOUT_PIN_STYLE } from './nativeMapLayersScript';
import { NATIVE_ROUTE_POINT_MARKERS_SCRIPT } from './nativeRoutePointMarkersScript';
import { NATIVE_ROUTE_CLUSTER_SCRIPT } from './nativeRouteClusterScript';
import {
  LEAFLET_MARKERCLUSTER_CSS,
  LEAFLET_MARKERCLUSTER_JS,
} from '@/utils/leafletMarkerClusterInlineAsset';

// D2: единственный источник центра по умолчанию — `constants/mapConfig.ts`.
const DEFAULT_LAT = DEFAULT_MAP_CENTER.latitude;
const DEFAULT_LNG = DEFAULT_MAP_CENTER.longitude;
const OVERPASS_ENDPOINT =
  process.env.EXPO_PUBLIC_OVERPASS_ENDPOINT || 'https://overpass-api.de/api/interpreter';

export const toNativeOverlayLayerDefinitions = (
  layers: readonly WebMapLayerDefinition[],
) =>
  layers.map((layer) => ({
    id: layer.id,
    kind: layer.kind,
    url: layer.url,
    attribution: layer.attribution,
    opacity: layer.opacity ?? 1,
    minZoom: layer.minZoom ?? 0,
    maxZoom: layer.maxZoom ?? 19,
    zIndex: layer.zIndex ?? 400,
    markerColor: layer.markerColor ?? '',
    overpassFilters: Array.isArray(layer.overpassFilters) ? layer.overpassFilters : [],
    wfsTypeName: layer.wfsParams?.typeName ?? '',
    wfsVersion: layer.wfsParams?.version ?? '2.0.0',
    wfsSrs: layer.wfsParams?.srsName ?? 'EPSG:4326',
    wfsBboxOrder: layer.wfsParams?.bboxOrder ?? 'lonlat',
  }));

const NATIVE_OVERLAY_LAYERS = toNativeOverlayLayerDefinitions(getActiveOverlayLayers());

// #1780 — цвет «вы здесь» задан самим маркером (см. mapMarkerStyles): матовый
// accent сливался с тайлами, а бренд-оранжевый — с POI-пинами. Accuracy-круг
// красится тем же цветом, чтобы точка и её погрешность читались как одно целое.
const USER_LOCATION_COLOR = USER_LOCATION_MARKER_COLOR;
const BIRD_MARKER_HTML = buildBirdMarkerHtml();
const USER_LOCATION_MARKER_HTML = buildUserLocationHtml();
export const buildNativeMapHtml = ({
  themeColors,
  markerShadowColor,
  useIosCatalogLayoutPosition = false,
}: {
  themeColors: ThemedColors;
  markerShadowColor: string;
  useIosCatalogLayoutPosition?: boolean;
}) =>
  buildLeafletWebViewHtml({
    // #2071 — leaflet.markercluster CSS (spiderfy leg, default bubble): точки
    // маршрута планировщика используют свою иконку кластера (`makeClusterIcon`,
    // тот же кружок с числом, что у /map), но плагин сам красит spiderfy-ножки
    // и подложку своими классами `.marker-cluster*`/`.leaflet-cluster-spider-leg`.
    headStyles: `${LEAFLET_MARKERCLUSTER_CSS}
        ${useIosCatalogLayoutPosition ? IOS_CATALOG_LAYOUT_PIN_STYLE : ''}
        .leaflet-popup-content-wrapper { background-color: var(--map-surface); border-radius: 8px; padding: 0; }
        .leaflet-popup-content { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto; }
        .popup-text { padding: 12px; font-size: 13px; line-height: 1.45; }
        .popup-title {
          font-weight: 700;
          color: var(--map-text);
          font-size: 14px;
          line-height: 1.35;
          margin-bottom: 8px;
        }
        .metravel-marker { background: transparent; border: 0; }
        /* #1781 — точка маршрута рисует свой круг сама, дефолтная рамка
           .leaflet-div-icon её бы обвела белым квадратом. */
        .metravel-route-point { background: transparent; border: 0; }
        .metravel-cluster {
          width: 44px;
          height: 44px;
          border-radius: 999px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--map-primary);
          color: var(--map-textOnDark);
          border: 3px solid var(--map-surface);
          box-shadow: 0 4px 12px var(--map-shadow);
          font-weight: 700;
          font-size: 14px;
          line-height: 1;
        }
        .metravel-temp-label {
          background: transparent;
          border: 0;
        }
        @keyframes metravelUserPulse {
          0% { transform: scale(0.6); opacity: 0.5; }
          70% { opacity: 0; }
          100% { transform: scale(2.6); opacity: 0; }
        }`,
    bodyScript: `${LEAFLET_MARKERCLUSTER_JS}
        const MAP_LANGUAGE = ${serializeForInlineScript(getActiveLocaleDefinition().geocoderLanguage)};
        // zoomControl: false — встроенные кнопки +/− Leaflet (верхний левый угол)
        // перекрывали номерной/стартовый маркер маршрута. Зум доступен через
        // плавающие нативные контролы (__metravelMapZoomIn/Out).
${NATIVE_BASE_MIN_ZOOM_SCRIPT}
        const map = L.map('map', {
          zoomControl: false,
          preferCanvas: true,
          fadeAnimation: false,
          // #2453 — анимированный зум: старый уровень масштабируется CSS-ом,
          // пока грузится новый, вместо скачка с полным сбросом подложки.
          // #1561 от анимации не зависит: ключ тайла уникален по seq, minZoom
          // следит за размером через resize, новый уровень тайлов всё так же
          // запрашивается на zoomend (updateWhenZooming: false).
          zoomAnimation: true,
          markerZoomAnimation: true,
          minZoom: window.${NATIVE_BASE_MIN_ZOOM_GLOBAL}
        }).setView([${DEFAULT_LAT}, ${DEFAULT_LNG}], 10);
        // Same metric scale and attribution corner as the web map.
        if (L.control && L.control.scale) L.control.scale(${serializeForInlineScript(MAP_METRIC_SCALE_OPTIONS)}).addTo(map);
        map.__userCenter = [${DEFAULT_LAT}, ${DEFAULT_LNG}];
        // Текущий режим карты ('radius' | 'route'); обновляется при каждом рендере точек.
        // Every empty-map tap reaches RN so transient native chrome (notably the
        // selected-place card above Android WebView) can close. In route mode
        // the same event also adds the next route point in the controller.
        window.__metravelMapMode = 'radius';
        map.on('click', function(e) {
          try {
            if (!e || !e.latlng) return;
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({
                type: 'MAP_CLICK', lat: e.latlng.lat, lng: window.__metravelPersonalBounds
                  ? ((e.latlng.lng + 180) % 360 + 360) % 360 - 180 : e.latlng.lng
              }));
            }
          } catch (err) {}
        });

        // #2453 — ОДНО сообщение вьюпорта на жест: MAP_VIEWPORT с дебаунсом
        // 300 мс после moveend/zoomend (zoomend и следующий за ним moveend
        // сливаются), плюс одно стартовое. Раньше на зум уходили MAP_VIEWPORT
        // сразу, MAP_MOVED через 300 мс и ещё MAP_VIEWPORT после каждого рендера.
        // F-49: \`centerMoved\` — центр сдвинулся относительно последнего такого
        // сообщения (jitter-гард «Искать в этой области»), \`byUser\` — жест.
        // Размер карты от движения не меняется, поэтому invalidateSize здесь нет.
        var __metravelViewportTimer = null;
        var __metravelLastSentCenter = null;
        var __metravelLastViewportKey = null;
        var __metravelWeatherViewportUnstable = false;
        var __metravelUserGesturePending = false;
        var __metravelProgrammaticMoveUntil = 0;
        function __metravelMarkUserGesture() {
          try {
            if (Date.now() < __metravelProgrammaticMoveUntil) return;
            __metravelUserGesturePending = true;
          } catch (e) {}
        }
        // Invalidate weather provenance immediately, without a second coordinate
        // payload or cluster publication. Deduplicate overlapping zoom/move starts.
        function __metravelInvalidateWeatherViewport() {
          if (__metravelViewportTimer) clearTimeout(__metravelViewportTimer);
          __metravelViewportTimer = null;
          if (__metravelWeatherViewportUnstable) return;
          __metravelWeatherViewportUnstable = true;
          if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'WEATHER_VIEWPORT_UNSTABLE' }));
          }
        }
        function __metravelPostViewport(reason) {
          try {
            var c = map.getCenter ? map.getCenter() : null;
            var b = map.getBounds ? map.getBounds() : null;
            var sw = b && b.getSouthWest ? b.getSouthWest() : null;
            var ne = b && b.getNorthEast ? b.getNorthEast() : null;
            var zoom = map.getZoom ? Number(map.getZoom()) : NaN;
            if (!c || !isFinite(c.lat) || !isFinite(c.lng) || !sw || !ne || !isFinite(zoom)) {
              __metravelInvalidateWeatherViewport();
              return;
            }
            var bbox = {
              south: Math.min(sw.lat, ne.lat),
              west: Math.min(sw.lng, ne.lng),
              north: Math.max(sw.lat, ne.lat),
              east: Math.max(sw.lng, ne.lng)
            };
            if (![bbox.south, bbox.west, bbox.north, bbox.east].every(isFinite)) {
              __metravelInvalidateWeatherViewport();
              return;
            }
            var viewportKey = [zoom, bbox.south, bbox.west, bbox.north, bbox.east]
              .map(function(value) { return value.toFixed(6); }).join('|');
            // A gesture that settles back at the same bounds must still reopen
            // weather acknowledgement. The RN coverage gate remains unchanged.
            if (reason !== 'init' && !__metravelWeatherViewportUnstable && viewportKey === __metravelLastViewportKey) return;
            __metravelWeatherViewportUnstable = false;
            __metravelLastViewportKey = viewportKey;
            var payload = {
              type: 'MAP_VIEWPORT',
              lat: c.lat,
              lng: c.lng,
              zoom: zoom,
              bbox: bbox,
              byUser: __metravelUserGesturePending,
              centerMoved: false
            };
            if (reason !== 'init' && (!__metravelLastSentCenter ||
                Math.abs(__metravelLastSentCenter.lat - c.lat) >= 0.0001 ||
                Math.abs(__metravelLastSentCenter.lng - c.lng) >= 0.0001)) {
              payload.centerMoved = true;
              __metravelLastSentCenter = { lat: c.lat, lng: c.lng };
              __metravelUserGesturePending = false;
            }
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify(payload));
            }
          } catch (e) {}
        }
        function __metravelScheduleViewport() {
          if (__metravelViewportTimer) clearTimeout(__metravelViewportTimer);
          __metravelViewportTimer = setTimeout(function() {
            __metravelViewportTimer = null;
            __metravelPostViewport('settle');
          }, 300);
        }
        map.on('dragstart', __metravelMarkUserGesture);
        map.on('zoomstart', __metravelMarkUserGesture);
        map.on('movestart', __metravelInvalidateWeatherViewport);
        map.on('zoomstart', __metravelInvalidateWeatherViewport);
        map.on('moveend', __metravelScheduleViewport);
        map.on('zoomend', __metravelScheduleViewport);

${NATIVE_MAP_VIEW_COMMANDS_SCRIPT}
        // Центрируем только на реальной точке пользователя, если она есть
        // (__metravelRenderUserLocation её выставляет). Дефолтный/viewport center
        // не должен выглядеть как текущее положение пользователя.
        map.__realUserLocation = null;
        window.__metravelMapCenterOnUser = function() {
          try {
            if (arguments.length >= 2) {
              const lat = Number(arguments[0]);
              const lng = Number(arguments[1]);
              if (!window.__metravelRenderUserLocation ||
                  !window.__metravelRenderUserLocation(lat, lng)) return false;
            }
            const target = map.__realUserLocation;
            if (!target) return false;
            __metravelRequestView('gps', function() {
              if (!map.__realUserLocation) return;
              __metravelProgrammaticMoveUntil = Date.now() + 700;
              map.setView(target, Math.max(map.getZoom ? map.getZoom() : 10, 13));
            });
            return true;
          } catch (e) {
            return false;
          }
        };

${buildNativeTileBridgeScript({
  attribution: getThemedBaseAttribution(),
  maxZoom: getThemedBaseMaxZoom(),
  tileUrlTemplate: getThemedNativeBaseTileUrl(),
})}

${buildInvalidateSchedulerScript({
  schedulerName: '__metravelScheduleInvalidate',
  helperName: '__metravelInvalidateMapSize',
  mode: 'window-prop',
})}

        const markersLayer = L.layerGroup().addTo(map);
        const clustersLayer = L.layerGroup().addTo(map);
        const routeLayer = L.layerGroup().addTo(map);
        // Отдельный pane держит «вы здесь» выше POI/cluster markerPane (600), но
        // ниже tooltip/popup (650/700). Порядок добавления layerGroup сам по себе
        // pane не меняет: прежний circleMarker жил в overlayPane (400) и мог быть
        // полностью закрыт обычным маркером.
        const USER_LOCATION_PANE = 'metravel-user-location';
        const userLocationPane = map.createPane(USER_LOCATION_PANE);
        userLocationPane.style.zIndex = '625';
        // preferCanvas renders the accuracy circle into a viewport-sized canvas.
        // Disable DOM hit-testing for the whole visual-only pane so that the
        // canvas cannot block POI/cluster markers in the lower markerPane.
        userLocationPane.style.pointerEvents = 'none';

        // НЕ чистится в __metravelRenderPoints, поэтому GPS-маркер не мигает при
        // обновлении travel-маркеров и серверных кластеров.
        const userLayer = L.layerGroup().addTo(map);

        const USER_LOCATION_COLOR = ${serializeForInlineScript(USER_LOCATION_COLOR)};
        const userLocationIcon = L.divIcon({
          className: 'metravel-pin-marker metravel-pin-marker-user',
          html: ${serializeForInlineScript(USER_LOCATION_MARKER_HTML)},
          iconSize: [${USER_LOCATION_MARKER_SIZE}, ${USER_LOCATION_MARKER_SIZE}],
          iconAnchor: [${USER_LOCATION_MARKER_SIZE / 2}, ${USER_LOCATION_MARKER_SIZE / 2}],
          popupAnchor: [0, ${-USER_LOCATION_MARKER_SIZE / 2 - 1}]
        });

        // Рисует тот же заметный GPS-маркер, что mobile web, и accuracy-круг.
        // map.__realUserLocation коммитится только после успешного добавления обоих
        // слоёв: камера не должна центрироваться на точке, которой визуально нет.
        window.__metravelRenderUserLocation = function(lat, lng) {
          try {
            lat = Number(lat);
            lng = Number(lng);
            if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
              userLayer.clearLayers();
              map.__realUserLocation = null;
              if (window.__metravelScheduleCatalogClusterLayout) window.__metravelScheduleCatalogClusterLayout();
              return false;
            }
            // #5509: после проверки WGS84 выбираем ту же копию мира, что у личных точек.
            lng = __metravelPersonalLongitude(lng);
            const accuracy = L.circle([lat, lng], {
              pane: USER_LOCATION_PANE,
              radius: 60,
              color: USER_LOCATION_COLOR,
              weight: 1,
              opacity: 0.4,
              fillColor: USER_LOCATION_COLOR,
              fillOpacity: 0.12,
              interactive: false
            });
            const dot = L.marker([lat, lng], {
              pane: USER_LOCATION_PANE,
              icon: userLocationIcon,
              // The pane is above POIs, so an interactive icon would steal taps
              // from a coincident marker/cluster. Mobile web uses the same
              // non-interactive location marker contract.
              interactive: false,
              keyboard: false,
              zIndexOffset: 1000
            });
            dot.bindPopup(${serializeForInlineScript(i18nT('map:components.MapPage.Map.nativeWebView.currentLocation'))});
            userLayer.clearLayers();
            accuracy.addTo(userLayer);
            dot.addTo(userLayer);
            map.__realUserLocation = [lat, lng];
            if (window.__metravelScheduleCatalogClusterLayout) window.__metravelScheduleCatalogClusterLayout();
            return true;
          } catch (e) {
            try { userLayer.clearLayers(); } catch (clearError) {}
            map.__realUserLocation = null;
            if (window.__metravelScheduleCatalogClusterLayout) window.__metravelScheduleCatalogClusterLayout();
            return false;
          }
        };

        window.__metravelClearUserLocation = function() {
          if (pendingView && pendingView.kind === 'gps') pendingView.cancel();
          map.__realUserLocation = null;
          try { userLayer.clearLayers(); } catch (e) {}
          if (window.__metravelScheduleCatalogClusterLayout) window.__metravelScheduleCatalogClusterLayout();
        };

        // #843 — shared brand «bird» divIcon. Inline HTML renders reliably in Android
        // WebView (SVG data-URI markers can render invisible). Size/anchor mirror the
        // web useLeafletIcons bird so the tip points at the coordinate and the popup/
        // bottom-card offset is unchanged.
        const markerIcon = L.divIcon({
          className: 'metravel-marker',
          html: ${serializeForInlineScript(BIRD_MARKER_HTML)},
          iconSize: [48, 58],
          iconAnchor: [24, 54],
          popupAnchor: [0, -46]
        });
        function makeClusterIcon(count) {
          var label = Number(count);
          var text = isFinite(label) && label > 999 ? '999+' : String(isFinite(label) && label > 0 ? label : '');
          return L.divIcon({
            className: '',
            html: '<div class="metravel-cluster" aria-hidden="true">' + escapeHtml(text) + '</div>',
            iconSize: [44, 44],
            iconAnchor: [22, 22]
          });
        }

        const ROUTE_COLOR = ${serializeForInlineScript(DESIGN_COLORS.routeLine)};
        let mapTheme = ${serializeForInlineScript(nativeMapPalette(themeColors, markerShadowColor))};

${NATIVE_ROUTE_POINT_MARKERS_SCRIPT}

${NATIVE_ROUTE_CLUSTER_SCRIPT}

        // Экранируем значения точек перед вставкой в HTML popup: поля приходят с бэка
        // и могут содержать <, >, ", ' и & — без эскейпа это XSS в WebView (#113).
${ESCAPE_HTML_FN_SCRIPT}

${buildNativeMapLayersScript({ useIosCatalogLayoutPosition })}

        // ───────────────────────── Оверлеи (web-parity) ─────────────────────────
        // На web эти слои рисует useMapApi (Overpass/WFS/tile). На native повторяем
        // тот же контракт mapUiApi.setOverlayEnabled(id, enabled) — но рендерим
        // внутри WebView. Overpass/WFS — bbox-driven с дебаунсом по moveend.
        var OVERLAY_DEFS = ${serializeForInlineScript(NATIVE_OVERLAY_LAYERS)};
        var OVERPASS_ENDPOINT = ${serializeForInlineScript(OVERPASS_ENDPOINT)};
        var overlayLayers = {};      // id -> L.layerGroup/L.tileLayer
        var overlayControllers = {}; // id -> { start, stop } для bbox-driven слоёв
        var overlayEnabled = {};     // id -> bool
        var overlayAttributionActive = {}; // id -> bool

        function setOverlayAttribution(def, enabled) {
          try {
            if (!def || !def.attribution || !map.attributionControl) return;
            if (enabled && !overlayAttributionActive[def.id]) {
              map.attributionControl.addAttribution(def.attribution);
              overlayAttributionActive[def.id] = true;
            } else if (!enabled && overlayAttributionActive[def.id]) {
              map.attributionControl.removeAttribution(def.attribution);
              overlayAttributionActive[def.id] = false;
            }
          } catch (e) {}
        }

        function overlayBBox() {
          try {
            var b = map.getBounds();
            var sw = b.getSouthWest();
            var ne = b.getNorthEast();
            // Ограничиваем площадь, чтобы Overpass/WFS не падали на «весь мир».
            var south = Math.min(sw.lat, ne.lat);
            var north = Math.max(sw.lat, ne.lat);
            var west = Math.min(sw.lng, ne.lng);
            var east = Math.max(sw.lng, ne.lng);
            return { south: south, west: west, north: north, east: east };
          } catch (e) { return null; }
        }

        function bboxKey(b) {
          var r = function(n) { return Math.round(n * 100) / 100; };
          return r(b.south) + '|' + r(b.west) + '|' + r(b.north) + '|' + r(b.east);
        }

        function makeBboxController(layerGroup, buildQuery, renderFn, debounceMs, opts) {
          var timer = null, lastKey = null, busy = false, ctrl = null, on = false;
          var minZoom = (opts && isFinite(opts.minZoom)) ? opts.minZoom : 0;
          var logId = (opts && opts.logId) ? opts.logId : 'overlay';
          function load() {
            if (busy || !on) return;
            // minZoom-гейт: ниже порога Overpass-запрос пропускаем (с логом).
            var z = (typeof map.getZoom === 'function') ? Number(map.getZoom()) : NaN;
            if (isFinite(z) && z < minZoom) {
              try { console.warn('[Map.ios overlay:' + logId + '] Skipped load: zoom ' + z + ' < minZoom ' + minZoom); } catch (e) {}
              try { layerGroup.clearLayers(); } catch (e) {}
              lastKey = null;
              return;
            }
            var b = overlayBBox();
            if (!b) return;
            var key = bboxKey(b);
            if (key === lastKey) return;
            lastKey = key;
            if (ctrl) { try { ctrl.abort(); } catch (e) {} }
            ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
            busy = true;
            var url = buildQuery(b);
            var opts = ctrl ? { signal: ctrl.signal } : {};
            fetch(url, opts)
              .then(function(res) { return res.ok ? res.json() : null; })
              .then(function(data) { if (data && on) { try { renderFn(layerGroup, data, b); } catch (e) {} } })
              .catch(function() {})
              .then(function() { busy = false; });
          }
          function schedule() { if (timer) clearTimeout(timer); timer = setTimeout(load, debounceMs || 650); }
          function onMove() { schedule(); }
          return {
            start: function() { on = true; lastKey = null; map.on('moveend', onMove); schedule(); },
            stop: function() {
              on = false;
              map.off('moveend', onMove);
              if (ctrl) { try { ctrl.abort(); } catch (e) {} }
              if (timer) clearTimeout(timer);
              lastKey = null;
              try { layerGroup.clearLayers(); } catch (e) {}
            }
          };
        }

        function overpassUrl(ql) {
          return OVERPASS_ENDPOINT + '?data=' + encodeURIComponent(ql);
        }

        function overpassCampingQL(b) {
          return '[out:json][timeout:25];(' +
            'way["amenity"="shelter"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'node["amenity"="shelter"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'way["tourism"="wilderness_hut"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'node["tourism"="wilderness_hut"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'way["tourism"="camp_pitch"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'node["tourism"="camp_pitch"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'relation["tourism"="camp_site"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'way["tourism"="camp_site"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'node["tourism"="camp_site"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            ');out center tags;';
        }

        function overpassPoiQL(b) {
          return '[out:json][timeout:25];(' +
            'node["tourism"~"^(attraction|museum|viewpoint|zoo|theme_park)$"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'way["tourism"~"^(attraction|museum|viewpoint|zoo|theme_park)$"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'node["historic"~"^(castle|manor|fort|ruins|archaeological_site|monument|memorial)$"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'way["historic"~"^(castle|manor|fort|ruins|archaeological_site|monument|memorial)$"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'node["amenity"="place_of_worship"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            'way["amenity"="place_of_worship"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            ');out center tags;';
        }

        // Универсальный features-QL по фильтрам из конфигурации (зеркалит
        // buildOsmFeaturesOverpassQL). Каждый фильтр key/value(+regex) → строки
        // по типам элементов, объединённые ИЛИ. out center tags → точки.
        function overpassFeaturesQL(b, filters) {
          var box = b.south + ',' + b.west + ',' + b.north + ',' + b.east;
          var lines = [];
          var list = Array.isArray(filters) ? filters : [];
          for (var i = 0; i < list.length; i++) {
            var f = list[i];
            if (!f || !f.key || !f.value) continue;
            var selector = f.regex ? ('["' + f.key + '"~"' + f.value + '"]') : ('["' + f.key + '"="' + f.value + '"]');
            var els = (Array.isArray(f.elements) && f.elements.length) ? f.elements : ['node', 'way'];
            for (var j = 0; j < els.length; j++) {
              lines.push(els[j] + selector + '(' + box + ');');
            }
          }
          return '[out:json][timeout:25];(' + lines.join('') + ');out center tags;';
        }

        function overpassRoutesQL(b) {
          return '[out:json][timeout:25];(' +
            'relation["type"="route"]["route"~"^(hiking|bicycle)$"](' + b.south + ',' + b.west + ',' + b.north + ',' + b.east + ');' +
            ');(._;>;);out geom tags;';
        }

        // Overpass node/way с center → точечные маркеры.
        function renderOverpassPoints(layerGroup, data, color) {
          layerGroup.clearLayers();
          var els = (data && Array.isArray(data.elements)) ? data.elements : [];
          for (var i = 0; i < els.length; i++) {
            var el = els[i];
            var lat = (el.type === 'node') ? el.lat : (el.center && el.center.lat);
            var lng = (el.type === 'node') ? el.lon : (el.center && el.center.lon);
            if (!isFinite(lat) || !isFinite(lng)) continue;
            var tags = el.tags || {};
            var title = tags['name:' + MAP_LANGUAGE] || tags.name || tags['name:en'] || tags.tourism || tags.historic || tags.amenity || ${serializeForInlineScript(i18nT('map:components.MapPage.Map.nativeWebView.osmPoint'))};
            var m = L.circleMarker([lat, lng], {
              radius: 6, color: mapTheme.surface, metravelStroke: 'surface', weight: 2, fillColor: color, fillOpacity: 0.95
            });
            m.bindPopup('<div class="popup-text"><div class="popup-title">' + escapeHtml(title) + '</div></div>', { maxWidth: 240 });
            m.addTo(layerGroup);
          }
        }

        // Features-слой: точки с попапом name/ele (высота, если есть).
        function renderOverpassFeatures(layerGroup, data, color) {
          layerGroup.clearLayers();
          var els = (data && Array.isArray(data.elements)) ? data.elements : [];
          for (var i = 0; i < els.length; i++) {
            var el = els[i];
            var lat = (el.type === 'node') ? el.lat : (el.center && el.center.lat);
            var lng = (el.type === 'node') ? el.lon : (el.center && el.center.lon);
            if (!isFinite(lat) || !isFinite(lng)) continue;
            var tags = el.tags || {};
            var title = tags['name:' + MAP_LANGUAGE] || tags.name || tags['name:en'] || tags.tourism || tags.natural || tags.historic || tags.amenity || tags.railway || ${serializeForInlineScript(i18nT('map:components.MapPage.Map.nativeWebView.osmPoint'))};
            var eleNum = tags.ele != null ? Number(tags.ele) : NaN;
            var eleLine = isFinite(eleNum) ? ('<div style="margin-top:4px;font-size:12px;color:#888">' + ${serializeForInlineScript(i18nT('map:components.MapPage.Map.nativeWebView.elevationPrefix'))}.replace('{{value1}}', String(Math.round(eleNum))) + '</div>') : '';
            var m = L.circleMarker([lat, lng], {
              radius: 6, color: mapTheme.surface, metravelStroke: 'surface', weight: 2, fillColor: (color || '#ff9f0a'), fillOpacity: 0.95
            });
            m.bindPopup('<div class="popup-text"><div class="popup-title">' + escapeHtml(title) + '</div>' + eleLine + '</div>', { maxWidth: 260 });
            m.addTo(layerGroup);
          }
        }

        // Overpass relation route с out geom → полилинии по way-сегментам.
        function renderOverpassRoutes(layerGroup, data) {
          layerGroup.clearLayers();
          var els = (data && Array.isArray(data.elements)) ? data.elements : [];
          for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (el.type !== 'way' || !Array.isArray(el.geometry)) continue;
            var pts = [];
            for (var j = 0; j < el.geometry.length; j++) {
              var g = el.geometry[j];
              if (g && isFinite(g.lat) && isFinite(g.lon)) pts.push([g.lat, g.lon]);
            }
            if (pts.length >= 2) {
              L.polyline(pts, { color: '#1f7a1f', weight: 3, opacity: 0.85 }).addTo(layerGroup);
            }
          }
        }

        // WFS GeoJSON (Польша: места палаток). Бьём по абсолютному upstream-URL.
        function wfsUrl(def, b) {
          var sep = def.url.indexOf('?') !== -1 ? '&' : '?';
          var bboxVal = (def.wfsBboxOrder === 'latlon')
            ? (b.south + ',' + b.west + ',' + b.north + ',' + b.east)
            : (b.west + ',' + b.south + ',' + b.east + ',' + b.north);
          var p = 'service=WFS&request=GetFeature&version=' + encodeURIComponent(def.wfsVersion) +
            '&typeNames=' + encodeURIComponent(def.wfsTypeName) +
            '&outputFormat=GEOJSON&srsName=' + encodeURIComponent(def.wfsSrs) +
            '&bbox=' + encodeURIComponent(bboxVal);
          return def.url + sep + p;
        }

        function renderWfsGeoJson(layerGroup, data) {
          layerGroup.clearLayers();
          if (!data || data.type !== 'FeatureCollection') return;
          L.geoJSON(data, {
            style: function() {
              return { color: 'rgb(31,122,31)', weight: 2, fillColor: 'rgb(52,199,89)', fillOpacity: 0.25, opacity: 0.9 };
            },
            onEachFeature: function(feature, layer) {
              var props = (feature && feature.properties) || {};
              var name = props.name || props.Name || props.NAZWA || props.nazwa || ${serializeForInlineScript(i18nT('map:components.MapPage.Map.nativeWebView.forestCamping'))};
              try { layer.bindPopup('<div class="popup-text"><div class="popup-title">' + escapeHtml(String(name)) + '</div></div>'); } catch (e) {}
            }
          }).addTo(layerGroup);
        }

${buildNativeWeatherTempLabelsScript()}

        function buildOverlay(def) {
          if (def.kind === 'tile') {
            var tile = L.tileLayer(def.url, { opacity: def.opacity, maxZoom: def.maxZoom || 19, zIndex: def.zIndex });
            try { if (def.zIndex != null && typeof tile.setZIndex === 'function') tile.setZIndex(def.zIndex); } catch (e) {}
            return { layer: tile, controller: null };
          }
          var group = L.layerGroup();
          var controller = null;
          if (def.kind === 'osm-overpass-camping') {
            controller = makeBboxController(group, function(b) { return overpassUrl(overpassCampingQL(b)); },
              function(g, d) { renderOverpassPoints(g, d, '#34c759'); }, 650, { minZoom: def.minZoom, logId: def.id });
          } else if (def.kind === 'osm-overpass-poi') {
            controller = makeBboxController(group, function(b) { return overpassUrl(overpassPoiQL(b)); },
              function(g, d) { renderOverpassPoints(g, d, '#ff9f0a'); }, 650, { minZoom: def.minZoom, logId: def.id });
          } else if (def.kind === 'osm-overpass-routes') {
            controller = makeBboxController(group, function(b) { return overpassUrl(overpassRoutesQL(b)); },
              function(g, d) { renderOverpassRoutes(g, d); }, 700, { minZoom: def.minZoom, logId: def.id });
          } else if (def.kind === 'osm-overpass-features') {
            var filters = def.overpassFilters;
            var color = def.markerColor;
            controller = makeBboxController(group, function(b) { return overpassUrl(overpassFeaturesQL(b, filters)); },
              function(g, d) { renderOverpassFeatures(g, d, color); }, 700, { minZoom: def.minZoom, logId: def.id });
          } else if (def.kind === 'wfs-geojson') {
            controller = makeBboxController(group, function(b) { return wfsUrl(def, b); },
              function(g, d) { renderWfsGeoJson(g, d); }, 700, { minZoom: def.minZoom, logId: def.id });
          } else if (def.kind === 'weather-temp-labels') {
            controller = makeWeatherTempLabelsController(group);
          }
          return { layer: group, controller: controller };
        }

        // Контракт совпадает с web (useMapApi.setOverlayEnabled): тогл по id.
        window.__metravelSetOverlay = function(id, enabled) {
          try {
            var def = null;
            for (var i = 0; i < OVERLAY_DEFS.length; i++) { if (OVERLAY_DEFS[i].id === id) { def = OVERLAY_DEFS[i]; break; } }
            if (!def) return;
            overlayEnabled[id] = !!enabled;
            if (!overlayLayers[id]) {
              var built = buildOverlay(def);
              overlayLayers[id] = built.layer;
              overlayControllers[id] = built.controller;
            }
            var layer = overlayLayers[id];
            var ctrl = overlayControllers[id];
            if (enabled) {
              if (!map.hasLayer(layer)) layer.addTo(map);
              setOverlayAttribution(def, true);
              if (ctrl) ctrl.start();
            } else {
              if (ctrl) ctrl.stop();
              if (map.hasLayer(layer)) map.removeLayer(layer);
              setOverlayAttribution(def, false);
            }
          } catch (e) {}
        };

${NATIVE_MAP_THEME_SCRIPT}

        // Сообщаем RN, что каркас готов и функция рендера определена.
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'READY' }));
        }
        setTimeout(function() { __metravelPostViewport('init'); }, 0);`,
  });
