import { DESIGN_COLORS } from '@/constants/designSystem';
import {
  getOsmNativeTileUrl,
  OSM_PROXY_ATTRIBUTION,
  OSM_PROXY_MAX_ZOOM,
} from '@/config/mapWebLayers';
import type { ThemedColors } from '@/hooks/useTheme';
import { translate as i18nT } from '@/i18n';
import { serializeForInlineScript } from '@/utils/webViewBridge';
import {
  buildInvalidateSchedulerScript,
  buildLeafletWebViewHtml,
  ESCAPE_HTML_FN_SCRIPT,
} from '@/components/map-core/leafletWebViewHtml';
import { QUEST_MAP_PNG_RENDERER_SCRIPT } from './questNativeMapPng';
import {
  ACTIVE_QUEST_MARKER_Z_INDEX_OFFSET,
  formatQuestMarkerAccessibleName,
  type GroupedQuestPoint,
  type QuestStepPoint,
} from './questMapPoints';
import type { QuestMapApp } from './questWizardHelpers';

export const buildQuestNativeMapHtml = ({
    points,
    routeLineTrack,
    routeIsRouted,
    groupedPoints,
    colors,
    interactive,
    questNavProviders,
    connectWaypoints = true,
    routeLineKind,
}: {
    points: readonly QuestStepPoint[];
    routeLineTrack: readonly [number, number][];
    routeIsRouted: boolean;
    groupedPoints: readonly GroupedQuestPoint[];
    colors: ThemedColors;
    interactive: boolean;
    questNavProviders: ReadonlyArray<{ app: QuestMapApp; label: string }>;
    /** False for a driving quest: an empty track must not become a line through every point. */
    connectWaypoints?: boolean;
    routeLineKind?: 'routed' | 'fallback' | 'walk';
}) => {
    const lineKind = routeLineKind ?? (routeIsRouted ? 'routed' : 'fallback');
    return buildLeafletWebViewHtml({
        headStyles: `        #map { background: ${DESIGN_COLORS.questMap.point}; }
        .leaflet-tile-pane { filter: grayscale(0.75) saturate(0.45) contrast(0.95); }
        .leaflet-overlay-pane { z-index: 450 !important; }
        .leaflet-marker-pane { z-index: 650 !important; }
        .qmark {
          background: transparent !important;
          border: none !important;
          display: block !important;
          visibility: visible !important;
        }
        .qmark > div { transform: translateZ(0); }`,
        bodyScript: `        function isValidLatLng(point) {
          return Array.isArray(point) &&
            point.length >= 2 &&
            Number.isFinite(point[0]) &&
            Number.isFinite(point[1]) &&
            point[0] >= -90 && point[0] <= 90 &&
            point[1] >= -180 && point[1] <= 180;
        }

        var rawWaypointPoints = ${serializeForInlineScript(points.map(p => [p.lat, p.lng]))};
        var waypointPoints = rawWaypointPoints.filter(isValidLatLng);
        var rawRouteTrack = ${serializeForInlineScript(routeLineTrack)};
        var routePoints = rawRouteTrack.map(function (point) {
          return Array.isArray(point) && point.length >= 2 ? [Number(point[1]), Number(point[0])] : null;
        }).filter(isValidLatLng);
        var connectWaypoints = ${connectWaypoints ? 'true' : 'false'};
        if (routePoints.length < 2 && connectWaypoints) routePoints = waypointPoints;
        var routeIsRouted = ${routeIsRouted ? 'true' : 'false'};
        var routeLineKind = ${serializeForInlineScript(lineKind)};
        var grouped = ${serializeForInlineScript(groupedPoints.map(group => ({ ...group, accessibleName: formatQuestMarkerAccessibleName(group) })))}.filter(function (point) {
          return Number.isFinite(point.lat) &&
            Number.isFinite(point.lng) &&
            point.lat >= -90 && point.lat <= 90 &&
            point.lng >= -180 && point.lng <= 180;
        });
        var activeMarkerZIndexOffset = ${ACTIVE_QUEST_MARKER_Z_INDEX_OFFSET};
        var navProviders = ${serializeForInlineScript(questNavProviders)};
        var theme = ${serializeForInlineScript({
            warning: colors.warning,
            warningDark: colors.warningDark,
            text: colors.text,
            surface: colors.surface,
            routeLine: DESIGN_COLORS.questMap.route,
            mapPalette: DESIGN_COLORS.questMap,
        })};
        var initialCenter = waypointPoints[0] || routePoints[0] || [53.9, 27.56];

        var mapInteractive = ${interactive ? 'true' : 'false'};
        var map = L.map('map', {
          zoomControl: false,
          preferCanvas: true,
          fadeAnimation: false,
          zoomAnimation: false,
          markerZoomAnimation: false,
          // Превью-карта внутри вертикального ScrollView (interactive=false): гасим
          // все жесты панорамирования/зума в Leaflet, чтобы Android WebView не
          // перехватывал вертикальный свайп страницы. Зум остаётся через нативные
          // кнопки +/− (injectJavaScript), полное взаимодействие — в fullscreen.
          dragging: mapInteractive,
          touchZoom: mapInteractive,
          scrollWheelZoom: mapInteractive,
          doubleClickZoom: mapInteractive,
          boxZoom: mapInteractive,
          keyboard: mapInteractive,
          tap: mapInteractive
        }).setView(initialCenter, routePoints.length > 1 ? 14 : 15);

        var tileLayer = L.tileLayer('${getOsmNativeTileUrl()}', {
          attribution: ${serializeForInlineScript(OSM_PROXY_ATTRIBUTION)},
          maxZoom: ${OSM_PROXY_MAX_ZOOM},
          updateWhenIdle: false,
          updateWhenZooming: false,
          keepBuffer: 1
        });

        var routeHalo = routePoints.length > 1
          ? L.polyline(routePoints, {
              color: theme.mapPalette.halo,
              weight: routeLineKind === 'routed' ? 9 : 7,
              opacity: 0.92,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(map)
          : null;
        var routeLine = routePoints.length > 1
          ? L.polyline(routePoints, {
              color: routeLineKind === 'fallback' ? theme.warningDark : theme.routeLine,
              weight: routeLineKind === 'routed' ? 5 : 4,
              opacity: routeLineKind === 'fallback' ? 0.78 : 0.96,
              dashArray: routeLineKind === 'fallback' ? '8 10' : null,
              lineCap: 'round',
              lineJoin: 'round'
            }).addTo(map)
          : null;

        function iconFor(label, accessibleName, active) {
          var size = active ? 40 : 34;
          var fontSize = active ? 14 : 13;
          var bg = active ? theme.mapPalette.route : theme.mapPalette.point;
          var stroke = active ? theme.mapPalette.route : theme.mapPalette.pointBorder;
          var color = active ? theme.mapPalette.point : theme.mapPalette.pointText;
          var html = '<div style="width:' + size + 'px;height:' + size + 'px;border-radius:9999px;box-sizing:border-box;' +
            'background:' + bg + ';border:2px solid ' + stroke + ';outline:3px solid ' + theme.mapPalette.point + ';color:' + color + ';' +
            'display:flex;align-items:center;justify-content:center;font-weight:800;' +
            'font-size:' + fontSize + 'px;line-height:1;padding:0 4px;' +
            'box-shadow:0 8px 18px rgba(0,0,0,.22)">' + label + '</div>';
          var icon = L.divIcon({ className: 'qmark', html: html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
          var createIcon = icon.createIcon.bind(icon);
          icon.createIcon = function (oldIcon) {
            var element = createIcon(oldIcon);
            element.setAttribute('aria-label', accessibleName);
            return element;
          };
          return icon;
        }

        ${ESCAPE_HTML_FN_SCRIPT}

        function navButtonsHtml(gp) {
          var buttons = navProviders.map(function (provider) {
            return '<button type="button" class="qnav-btn" data-app="' + provider.app +
              '" data-lat="' + gp.lat + '" data-lng="' + gp.lng +
              '" data-title="' + encodeURIComponent(gp.titles[0] || '') + '" ' +
              'style="cursor:pointer;border:1px solid ' + theme.routeLine + ';background:' + theme.surface + ';color:' + theme.text +
              ';border-radius:999px;padding:6px 10px;font-size:12px;font-weight:700;line-height:1">' +
              provider.label + '</button>';
          }).join('');
          return '<div style="margin-top:8px;font-size:12px;font-weight:700;color:' + theme.text +
            '">' + ${serializeForInlineScript(i18nT('quests:components.quests.QuestFullMap.dovesti_menya_cbcbe1c8'))} + '</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;max-width:220px">' +
            buttons + '</div>';
        }

        var markers = grouped.map(function (gp) {
          var marker = L.marker([gp.lat, gp.lng], {
            icon: iconFor(gp.indexes.join(','), gp.accessibleName, false),
            zIndexOffset: gp.zIndexOffset
          }).addTo(map);
          marker.bindPopup(
            '<b>' + gp.indexes.join(', ') + '.</b><br/>' + gp.titles.map(escapeHtml).join(', ') + navButtonsHtml(gp)
          );
          return marker;
        });

        document.addEventListener('click', function (e) {
          var btn = e.target && e.target.closest ? e.target.closest('.qnav-btn') : null;
          if (!btn) return;
          if (!window.ReactNativeWebView) return;
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'quest-map-nav',
            app: btn.getAttribute('data-app'),
            lat: parseFloat(btn.getAttribute('data-lat')),
            lng: parseFloat(btn.getAttribute('data-lng')),
            title: decodeURIComponent(btn.getAttribute('data-title') || '')
          }));
        });

${buildInvalidateSchedulerScript({
    schedulerName: 'scheduleMapRefresh',
    helperName: 'refreshMapLayout',
    mode: 'function-decl',
    emitRegistration: false,
})}

        function visibleMarkerCount() {
          var nodes = document.querySelectorAll('.leaflet-marker-icon.qmark, .qmark.leaflet-marker-icon');
          var visible = 0;
          nodes.forEach(function (node) {
            var rect = node.getBoundingClientRect();
            var computed = window.getComputedStyle(node);
            if (
              rect.width > 0 &&
              rect.height > 0 &&
              computed.display !== 'none' &&
              computed.visibility !== 'hidden' &&
              computed.opacity !== '0'
            ) {
              visible += 1;
            }
          });
          return visible;
        }

        var statusRetryCount = 0;
        function postMapStatus(stage) {
          try {
            if (!window.ReactNativeWebView) return;
            refreshMapLayout(stage);
            var visibleMarkers = visibleMarkerCount();
            var expectedMarkers = grouped.length;
            var settled = stage === 'settled' || stage === 'final' || visibleMarkers >= expectedMarkers || statusRetryCount >= 3;
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'quest-map-status',
              stage: stage,
              points: waypointPoints.length,
              expectedMarkers: expectedMarkers,
              markerNodes: document.querySelectorAll('.qmark').length,
              visibleMarkers: visibleMarkers,
              settled: settled
            }));

            if (!settled && visibleMarkers < expectedMarkers) {
              statusRetryCount += 1;
              scheduleMapRefresh('status-retry');
              setTimeout(function () { postMapStatus('retry'); }, 260);
            }
          } catch (e) {}
        }

        window.__qmZoomIn = function () { try { map.zoomIn(); } catch (e) {} };
        window.__qmZoomOut = function () { try { map.zoomOut(); } catch (e) {} };
${QUEST_MAP_PNG_RENDERER_SCRIPT}

        window.setActiveStep = function (activeIndex) {
          grouped.forEach(function (gp, i) {
            var active = activeIndex != null && gp.indexes.indexOf(activeIndex + 1) !== -1;
            markers[i].setIcon(iconFor(gp.indexes.join(','), gp.accessibleName, active));
            markers[i].setZIndexOffset(active ? activeMarkerZIndexOffset : gp.zIndexOffset);
          });
          if (activeIndex != null && isValidLatLng(waypointPoints[activeIndex])) {
            map.panTo(waypointPoints[activeIndex], { animate: true });
          }
        };

        function hasStableMapSize() {
          try {
            var container = map.getContainer();
            var rect = container.getBoundingClientRect();
            var size = map.getSize();
            return rect.width > 0 && rect.height > 0 && size.x > 0 && size.y > 0;
          } catch (e) {
            return false;
          }
        }

        function ensureTileLayer() {
          try {
            if (!map.hasLayer(tileLayer) && hasStableMapSize()) {
              tileLayer.addTo(map);
              if (routeHalo && !map.hasLayer(routeHalo)) routeHalo.addTo(map);
              if (routeLine && !map.hasLayer(routeLine)) routeLine.addTo(map);
            }
          } catch (e) {}
        }

        scheduleMapRefresh('init');
        window.addEventListener('resize', function() { scheduleMapRefresh('resize'); });
        window.addEventListener('orientationchange', function() { scheduleMapRefresh('orientationchange'); });
        document.addEventListener('visibilitychange', function() {
          if (!document.hidden) scheduleMapRefresh('visibilitychange');
        });
        map.on('moveend zoomend', function() { scheduleMapRefresh('map-change'); });

        // Подгонка границ. На Android WebView контейнер карты в момент выполнения
        // скрипта нередко имеет нулевую высоту (карта ниже сгиба / внутри Suspense),
        // поэтому одиночный fitBounds оставляет карту на zoom 0 (вид всего мира).
        // Повторяем fit после invalidateSize, пока контейнер не получит размер.
        function fitToRoute() {
          try {
            if (waypointPoints.length === 0 && routePoints.length === 0) {
              map.setView([53.9, 27.56], 10);
              ensureTileLayer();
              return true;
            }
            map.invalidateSize();
            if (!hasStableMapSize()) return false;
            var boundsPoints = routePoints.length > 1 ? routePoints.concat(waypointPoints) : waypointPoints;
            var bounds = L.latLngBounds(boundsPoints).pad(0.15);
            if (!bounds.isValid()) {
              map.setView(initialCenter, 15);
              ensureTileLayer();
              return true;
            }
            var nextZoom = map.getBoundsZoom(bounds, false);
            if (Number.isFinite(nextZoom)) {
              map.fitBounds(bounds, { animate: false, maxZoom: 17 });
            } else {
              map.setView(initialCenter, routePoints.length > 1 ? 14 : 15);
            }
            ensureTileLayer();
            scheduleMapRefresh('fit');
            window.setTimeout(function () { postMapStatus('fit'); }, 50);
            return true;
          } catch (e) {
            try {
              map.setView(initialCenter, routePoints.length > 1 ? 14 : 15);
              ensureTileLayer();
            } catch (err) {}
            return false;
          }
        }

        if (!fitToRoute()) {
          var fitTries = 0;
          var fitTimer = setInterval(function () {
            fitTries += 1;
            if (fitToRoute() || fitTries > 20) clearInterval(fitTimer);
          }, 150);
        }
        window.setTimeout(function () { postMapStatus('ready'); }, 250);
        window.setTimeout(function () { postMapStatus('settled'); }, 1000);
        window.setTimeout(function () { postMapStatus('final'); }, 1600);`,
    });
};
