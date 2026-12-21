import { translate as i18nT } from '@/i18n';
import { serializeForInlineScript } from '@/utils/webViewBridge';
import { USER_LOCATION_MARKER_SIZE } from './mapMarkerStyles';

// Native catalogue owns every quest marker; only their presentation is clustered.
// Unlike the main map's server clusters this group never substitutes or filters
// a quest. Keep clustering through maxZoom so coincident quest pins can spiderfy.
// Markercluster 1.5.x builds its tree against getMinZoom() / getMaxZoom() on add;
// follow the same zoomlevelschange repair as mapClusterGroup.ts when the native
// tile controller changes the catalogue's fit floor (including rotation).
export const buildNativeCatalogPointClusterScript = (): string => `
        var __metravelCatalogGroup = null;
        var __metravelCatalogLayoutScheduled = false;
        var __metravelCatalogHasDisplacedIcons = false;
        var __metravelCatalogLocationRadius = ${USER_LOCATION_MARKER_SIZE / 2};
        var __metravelCatalogLocationGap = __metravelCatalogLocationRadius + 4;
        var __metravelCatalogLayoutEvents = 'moveend zoomend resize layeradd layerremove';
        // #4454: the visual-only location pane (625) intentionally stays above
        // markerPane (600). Move only a colliding catalogue cluster's *entire*
        // icon/hitbox, never its LatLng or the underlying GPS dot. Leaflet owns
        // transform; its divIcon margins are the independent anchor offsets.
        function __metravelCatalogBox(item, x, y) {
          return { left: x - item.width / 2, right: x + item.width / 2,
            top: y - item.height / 2, bottom: y + item.height / 2 };
        }
        function __metravelCatalogOverlap(a, b) {
          return Math.max(0, Math.min(a.right + 2, b.right) - Math.max(a.left - 2, b.left)) *
            Math.max(0, Math.min(a.bottom + 2, b.bottom) - Math.max(a.top - 2, b.top));
        }
        function __metravelSetCatalogIconOffset(item, x, y) {
          var node = item.node;
          var dx = x - item.x, dy = y - item.y;
          node.style.marginLeft = dx ? (item.anchorX * -1 + dx) + 'px' : node.__metravelCatalogMarginLeft;
          node.style.marginTop = dy ? (item.anchorY * -1 + dy) + 'px' : node.__metravelCatalogMarginTop;
          if (dx || dy) __metravelCatalogHasDisplacedIcons = true;
          item.box = __metravelCatalogBox(item, x, y);
        }
        function __metravelLayoutCatalogClusters() {
          __metravelCatalogLayoutScheduled = false;
          if (!__metravelCatalogGroup) return;
          var location = map.__realUserLocation;
          if (!location && !__metravelCatalogHasDisplacedIcons) return;
          __metravelCatalogHasDisplacedIcons = false;
          var user = location ? map.latLngToContainerPoint(location) : null;
          var size = map.getSize();
          var items = [];
          map.eachLayer(function(layer) {
            if (typeof layer.getElement !== 'function' || typeof layer.getLatLng !== 'function') return;
            var node = layer.getElement();
            if (!node || !node.classList.contains('leaflet-marker-icon') ||
                node.classList.contains('metravel-pin-marker-user')) return;
            var cluster = node.classList.contains('metravel-catalog-cluster-icon');
            if (!cluster && !node.classList.contains('metravel-marker')) return;
            var point = map.latLngToContainerPoint(layer.getLatLng());
            var options = layer.options && layer.options.icon && layer.options.icon.options || {};
            var iconSize = L.point(options.iconSize || (cluster ? [44, 44] : [48, 58]));
            var anchor = L.point(options.iconAnchor || (cluster ? [22, 22] : [24, 54]));
            var item = { node: node, cluster: cluster, width: iconSize.x, height: iconSize.y,
              anchorX: anchor.x, anchorY: anchor.y,
              x: point.x + iconSize.x / 2 - anchor.x, y: point.y + iconSize.y / 2 - anchor.y };
            item.box = __metravelCatalogBox(item, item.x, item.y);
            items.push(item);
          });
          // Restore original margins first, including on location loss. This
          // makes every layout independent of the preceding nudge.
          items.forEach(function(item) {
            if (item.cluster) __metravelSetCatalogIconOffset(item, item.x, item.y);
          });
          if (!user || !size || size.x <= 0 || size.y <= 0) return;
          var gpsRadius = __metravelCatalogLocationRadius;
          if (user.x + gpsRadius <= 0 || user.x - gpsRadius >= size.x ||
              user.y + gpsRadius <= 0 || user.y - gpsRadius >= size.y) return;
          items.filter(function(item) { return item.cluster; }).forEach(function(item) {
            // Do not pull expanded-bounds, wholly offscreen cluster icons
            // into the visible viewport.
            if (item.box.right <= 0 || item.box.left >= size.x ||
                item.box.bottom <= 0 || item.box.top >= size.y) return;
            var dx = item.x - user.x, dy = item.y - user.y;
            var distance = Math.sqrt(dx * dx + dy * dy);
            var radius = Math.max(item.width, item.height) / 2;
            var separation = radius + __metravelCatalogLocationGap;
            if (distance >= separation) return;
            var diagonal = Math.SQRT1_2;
            var directions = [[1,0], [0,1], [-1,0], [0,-1],
              [diagonal,diagonal], [-diagonal,diagonal], [-diagonal,-diagonal], [diagonal,-diagonal]];
            if (distance > 0) directions.unshift([dx / distance, dy / distance]);
            var best = null;
            directions.forEach(function(direction) {
              var x = Math.round(user.x + direction[0] * (separation + 1));
              var y = Math.round(user.y + direction[1] * (separation + 1));
              var box = __metravelCatalogBox(item, x, y);
              if (box.left < 0 || box.top < 0 || box.right > size.x || box.bottom > size.y) return;
              // Avoid swapping GPS overlap for another marker's hitbox. If
              // every candidate touches another pin, choose the least overlap
              // while keeping the blue dot distinct and inside the viewport.
              var overlap = items.reduce(function(sum, other) {
                return sum + (other === item ? 0 : __metravelCatalogOverlap(box, other.box));
              }, 0);
              var displacement = (x - item.x) * (x - item.x) + (y - item.y) * (y - item.y);
              if (!best || overlap < best.overlap || (overlap === best.overlap && displacement < best.displacement)) {
                best = { x: x, y: y, overlap: overlap, displacement: displacement };
              }
            });
            if (best) __metravelSetCatalogIconOffset(item, best.x, best.y);
          });
        }
        window.__metravelScheduleCatalogClusterLayout = function() {
          if (!__metravelCatalogGroup || __metravelCatalogLayoutScheduled ||
              (!map.__realUserLocation && !__metravelCatalogHasDisplacedIcons)) return;
          __metravelCatalogLayoutScheduled = true;
          if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(__metravelLayoutCatalogClusters);
          else setTimeout(__metravelLayoutCatalogClusters, 0);
        };
        var __metravelCatalogClusterLabel = ${serializeForInlineScript(i18nT(
          'map:components.MapPage.Map.ClusterLayer.klaster_value1_01722671', { value1: '__COUNT__' },
        ))};
        function __metravelCreateCatalogClusterIcon(cluster) {
          var count = cluster.getChildCount();
          var icon = makeClusterIcon(count);
          var createIcon = icon.createIcon;
          icon.createIcon = function(oldIcon) {
            var node = createIcon.call(this, oldIcon);
            node.setAttribute('aria-label', __metravelCatalogClusterLabel.replace('__COUNT__', String(count)));
            node.classList.add('metravel-catalog-cluster-icon');
            node.__metravelCatalogMarginLeft = node.style.marginLeft;
            node.__metravelCatalogMarginTop = node.style.marginTop;
            window.__metravelScheduleCatalogClusterLayout();
            return node;
          };
          return icon;
        }
        function __metravelRebuildCatalogClusterTree() {
          var group = __metravelCatalogGroup;
          if (!group || !group._map || !group._topClusterLevel || !isFinite(map.getMaxZoom())) return;
          if (group._topClusterLevel._zoom === Math.floor(map.getMinZoom()) - 1 && group._maxZoom === Math.ceil(map.getMaxZoom())) return;
          try {
            var layers = group.getLayers();
            group.clearLayers();
            group.addLayers(layers);
          } catch (e) {}
        }
        function __metravelSetCatalogClustering(enabled) {
          var next = enabled && typeof L.markerClusterGroup === 'function' && isFinite(map.getMaxZoom());
          if (!!__metravelCatalogGroup === !!next) return;
          var previous = __metravelCatalogGroup;
          if (next) {
            var group = L.markerClusterGroup({
              maxClusterRadius: 80,
              spiderfyOnMaxZoom: true,
              spiderfyDistanceMultiplier: 1.5,
              showCoverageOnHover: false,
              zoomToBoundsOnClick: true,
              animate: false,
              iconCreateFunction: __metravelCreateCatalogClusterIcon
            });
            __metravelCatalogGroup = group;
            map.on('zoomlevelschange', __metravelRebuildCatalogClusterTree);
            map.on(__metravelCatalogLayoutEvents, window.__metravelScheduleCatalogClusterLayout);
            group.addTo(map);
          } else {
            __metravelCatalogGroup = null;
            map.off('zoomlevelschange', __metravelRebuildCatalogClusterTree);
            map.off(__metravelCatalogLayoutEvents, window.__metravelScheduleCatalogClusterLayout);
          }
          var target = __metravelCatalogGroup || markersLayer;
          for (var key in __metravelMarkerEntries) {
            var entry = __metravelMarkerEntries[key];
            entry.pointLayer.removeLayer(entry.marker);
            target.addLayer(entry.marker);
            entry.pointLayer = target;
          }
          if (previous) map.removeLayer(previous);
        }`;
