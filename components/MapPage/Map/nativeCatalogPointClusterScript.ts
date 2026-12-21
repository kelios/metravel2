import { translate as i18nT } from '@/i18n';
import { serializeForInlineScript } from '@/utils/webViewBridge';

// Native catalogue owns every quest marker; only their presentation is clustered.
// Unlike the main map's server clusters this group never substitutes or filters
// a quest. Keep clustering through maxZoom so coincident quest pins can spiderfy.
// Markercluster 1.5.x builds its tree against getMinZoom() / getMaxZoom() on add;
// follow the same zoomlevelschange repair as mapClusterGroup.ts when the native
// tile controller changes the catalogue's fit floor (including rotation).
export const buildNativeCatalogPointClusterScript = (): string => `
        var __metravelCatalogGroup = null;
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
            group.addTo(map);
          } else {
            __metravelCatalogGroup = null;
            map.off('zoomlevelschange', __metravelRebuildCatalogClusterTree);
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
