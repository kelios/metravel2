// components/MapPage/Map/travelMapNativeHtml.ts
//
// #990 — Pure builder для inline-Leaflet HTML карты travel-деталей (native WebView).
// Вынесено из TravelMap.native.tsx, чтобы (а) переиспользовать общий скелет
// `buildLeafletWebViewHtml`, (б) юнит-тестировать HTML без рендера компонента.
//
// Мост RN: OPEN_URL / POINT_SELECT / CLEAR_SELECTED_POINT + RESIZE / POINT_SELECTION.
// Планировщик — облегчённый whenReady+rAF+250ms fit (НЕ общий [80,240,600]-scheduler
// native/quest): у travel-карты нет офлайн-тайлов/оверлеев, поэтому лёгкого fit
// достаточно — поведение сохранено 1:1 из прежнего inline-HTML.
import { buildLeafletWebViewHtml } from '@/components/map-core/leafletWebViewHtml';
import { LEAFLET_MARKERCLUSTER_CSS, LEAFLET_MARKERCLUSTER_JS } from '@/utils/leafletMarkerClusterInlineAsset';
import { serializeForInlineScript } from '@/utils/webViewBridge';
import {
  getOsmNativeTileUrl,
  OSM_PROXY_ATTRIBUTION,
  OSM_PROXY_MAX_ZOOM,
} from '@/config/mapWebLayers';
import { sanitizeCssValue } from './mapMarkerStyles';
import { NATIVE_ROUTE_CLUSTER_SCRIPT } from './nativeRouteClusterScript';

export interface TravelMapNativeHtmlParams {
  /** JSON-сериализуемые точки (coord/address/...). */
  points: unknown[];
  /** JSON-сериализуемые линии маршрута ({ coords, color? }). */
  routes: unknown[];
  /** Подсвеченная координата или null. */
  highlightCoord: string | null;
  enableClustering?: boolean;
  accentColor?: string;
  accentTextColor?: string;
  center: [number, number];
  initialZoom: number;
  /** Цвет поверхности попапа (themed). */
  surfaceColor: string;
  /** Цвет линии маршрута по умолчанию. */
  routeColor: string;
  /** HTML brand-маркера («птица»). */
  birdMarkerHtml: string;
}

export const buildTravelMapNativeHtml = ({
  points,
  routes,
  highlightCoord,
  enableClustering = false,
  accentColor,
  accentTextColor,
  center,
  initialZoom,
  surfaceColor,
  routeColor,
  birdMarkerHtml,
}: TravelMapNativeHtmlParams): string => {
  // #3203: адрес точки — авторский текст; данные в тексте <script> только через
  // serializeForInlineScript, иначе `</script>` в адресе закрывает наш скрипт.
  const pointsJson = serializeForInlineScript(points);
  const routesJson = serializeForInlineScript(routes);
  const highlightCoordJson = highlightCoord ? serializeForInlineScript(highlightCoord) : 'null';
  const accent = sanitizeCssValue(accentColor, surfaceColor);
  const accentText = sanitizeCssValue(accentTextColor, surfaceColor);

  return buildLeafletWebViewHtml({
    headStyles: `${enableClustering ? LEAFLET_MARKERCLUSTER_CSS : ''}
        .leaflet-popup-content-wrapper { background-color: ${surfaceColor}; border-radius: 8px; padding: 0; }
        .leaflet-popup-content { margin: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto; }
        .metravel-marker { background: transparent; border: 0; }
        .metravel-travel-highlighted-marker { filter: drop-shadow(0 0 5px ${accent}) saturate(1.18) brightness(1.08); }
        .metravel-travel-cluster {
          display: grid; place-items: center; border-radius: 50%;
          background: ${accent}; color: ${accentText}; border: 3px solid ${surfaceColor};
          font: 700 15px/1 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        }`,
    bodyScript: `${enableClustering ? LEAFLET_MARKERCLUSTER_JS : ''}
        const map = L.map('map', { zoomControl: true }).setView([${center[0]}, ${center[1]}], ${initialZoom});
        L.tileLayer('${getOsmNativeTileUrl()}', {
          attribution: ${serializeForInlineScript(OSM_PROXY_ATTRIBUTION)},
          maxZoom: ${OSM_PROXY_MAX_ZOOM}
        }).addTo(map);

        const points = ${pointsJson};
        const routes = ${routesJson};
        const highlightCoord = ${highlightCoordJson};
        const initialZoom = ${initialZoom};
        const bounds = L.latLngBounds();
        let boundsPointCount = 0;
        const articleMap = ${enableClustering};
        const markersById = new Map();
        let highlightedMarker = null;
        let focusKey = null;
        let focusRevision = 0;
        let hasInteractiveViewport = false;

        function makeClusterIcon(count) {
          const label = count > 999 ? '999+' : String(count);
          return L.divIcon({
            className: 'metravel-travel-cluster',
            html: label,
            iconSize: [44, 44],
            iconAnchor: [22, 22]
          });
        }

${enableClustering ? NATIVE_ROUTE_CLUSTER_SCRIPT : ''}
        const clusterGroup = articleMap ? ensureRoutePointClusterGroup(map, {}) : null;

        function sendOpenUrl(rawUrl) {
          try {
            if (!rawUrl) return;
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'OPEN_URL', url: rawUrl }));
            }
          } catch {}
        }
        function sendPointSelect(point) {
          try {
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'POINT_SELECT', pointId: point.id, coord: point.coord }));
            }
          } catch {}
        }
        function sendClearSelectedPoint() {
          try {
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CLEAR_SELECTED_POINT' }));
            }
          } catch {}
        }

        map.on('click', function() {
          sendClearSelectedPoint();
        });

        routes.forEach(function(route) {
          if (!route || !Array.isArray(route.coords) || route.coords.length < 2) return;
          const latlngs = route.coords.map(function(c) { return [c[0], c[1]]; });
          L.polyline(latlngs, { color: route.color || '${routeColor}', weight: 4, opacity: 0.85 }).addTo(map);
          latlngs.forEach(function(ll) { bounds.extend(ll); boundsPointCount++; });
        });

        // #843 — shared brand «bird» divIcon (same source as web/native /map). Inline
        // HTML renders reliably in Android WebView (SVG data-URI markers can render
        // invisible). Size/anchor match useLeafletIcons so the bird tip sits on the coord.
        const markerIcon = L.divIcon({
          className: 'metravel-marker',
          html: ${serializeForInlineScript(birdMarkerHtml)},
          iconSize: [48, 58],
          iconAnchor: [24, 54],
          popupAnchor: [0, -46]
        });

        function updateMarkerHighlight(marker) {
          if (!marker) return;
          const selected = marker === highlightedMarker;
          marker.setZIndexOffset(selected ? 1000 : 0);
          const element = marker.getElement();
          if (!element) return;
          element.classList.toggle('metravel-travel-highlighted-marker', selected);
          element.setAttribute('aria-pressed', String(selected));
        }

        function setHighlightedMarker(marker) {
          if (marker === highlightedMarker) return;
          const previousMarker = highlightedMarker;
          highlightedMarker = marker;
          updateMarkerHighlight(previousMarker);
          updateMarkerHighlight(marker);
        }

        function applyPointSelection(selection) {
          const selected = markersById.get(selection.pointId) || null;
          setHighlightedMarker(selected);
          const nextFocusKey = selected && selection.focusPointId === selection.pointId
            ? selection.focusKey
            : null;
          if (nextFocusKey === focusKey) return;
          focusKey = nextFocusKey;
          const revision = ++focusRevision;
          if (!focusKey) return;
          hasInteractiveViewport = true;
          map.invalidateSize({ animate: false, pan: false });
          map.stop();
          const showMarker = function() {
            if (revision !== focusRevision) return;
            updateMarkerHighlight(selected);
            map.panTo(selected.getLatLng(), { animate: false });
          };
          if (clusterGroup) clusterGroup.zoomToShowLayer(selected, showMarker);
          else showMarker();
        }

        points.forEach(function(point) {
          if (!point.coord) return;
          const parts = point.coord.split(',').map(function(s) { return Number(String(s).trim()); });
          const lat = parts[0];
          const lng = parts[1];
          if (!isFinite(lat) || !isFinite(lng)) return;

          const marker = L.marker([lat, lng], { icon: markerIcon, title: point.address });
          if (articleMap) {
            markersById.set(point.id, marker);
            marker.on('add', function() {
              const element = marker.getElement();
              if (element) element.setAttribute('data-point-id', point.id);
              updateMarkerHighlight(marker);
            });
            addRoutePointMarkerToLayer(marker, map, clusterGroup, false);
          } else {
            marker.addTo(map);
          }
          marker.on('click', function(e) {
            try {
              if (e && e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
              if (articleMap) {
                hasInteractiveViewport = true;
                focusKey = null;
                focusRevision++;
                // RN owns the selection shared with the article list.
              } else {
                map.setView([lat, lng], Math.max(map.getZoom(), 14), { animate: true });
              }
              sendPointSelect(point);
            } catch {}
          });

          if (highlightCoord && point.coord === highlightCoord) {
            highlightedMarker = marker;
            marker.setZIndexOffset(1000);
          }
          bounds.extend([lat, lng]);
          boundsPointCount++;
        });

        // Подгоняем карту под все точки/линии маршрута. invalidateSize ПЕРЕД fitBounds —
        // иначе на первом кадре/при раскрытии секции контейнер ещё нулевого размера и
        // zoom считается неверно (часть маркеров уходит за край экрана).
        function fitMap(animate) {
          try {
            map.invalidateSize({ animate: false, pan: !hasInteractiveViewport });
          } catch (e) {}
          if (hasInteractiveViewport) return;
          if (highlightedMarker) {
            try {
              map.setView(highlightedMarker.getLatLng(), 14, { animate: !!animate });
              return;
            } catch (e) {}
          }
          if (boundsPointCount === 1) {
            // Одиночная точка: fitBounds дал бы нулевую рамку — центрируем с разумным зумом.
            try {
              map.setView(bounds.getCenter(), initialZoom, { animate: !!animate });
              return;
            } catch (e) {}
          }
          if (bounds.isValid()) {
            try {
              map.fitBounds(bounds.pad(0.15), { padding: [40, 40], maxZoom: 15, animate: !!animate });
            } catch (e) {}
          }
        }

        // whenReady гарантирует, что Leaflet знает размер контейнера. rAF + повтор через 250ms —
        // подстраховка для медленного Android WebView, где первый кадр приходит с размером 0.
        map.whenReady(function() {
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(function() { fitMap(false); });
          } else {
            fitMap(false);
          }
          setTimeout(function() { fitMap(false); }, 250);
        });

        // Повторный fit по запросу из RN (раскрытие ToggleableMap / resize контейнера).
        function handleResizeMessage(event) {
          try {
            var data = event && event.data;
            if (typeof data !== 'string') return;
            var parsed = JSON.parse(data);
            if (parsed && parsed.type === 'RESIZE') {
              fitMap(true);
            } else if (articleMap && parsed && parsed.type === 'POINT_SELECTION') {
              applyPointSelection(parsed);
            }
          } catch (e) {}
        }
        document.addEventListener('message', handleResizeMessage);
        window.addEventListener('message', handleResizeMessage);`,
  });
};
