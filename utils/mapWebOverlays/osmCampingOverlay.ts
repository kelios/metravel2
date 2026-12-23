import { createOverlayRequestLifecycle } from './overlayRequestLifecycle';
import { readOverlayViewport, capOverlayViewport, overlayViewportKey } from './viewportGeometry';
import { fetchOsmCamping, overpassToPoints, type OSMPointFeature } from '@/utils/overpass';
import { getSafeExternalUrl } from '@/utils/safeExternalUrl';
import { translate as i18nT } from '@/i18n'


type LeafletMap = any;

export type OsmCampingOverlayOptions = {
  maxAreaKm2?: number;
  debounceMs?: number;
};

const defaultOpts: Required<OsmCampingOverlayOptions> = {
  maxAreaKm2: 2500, // защитный лимит (примерно 50x50 км)
  debounceMs: 600,
};

export const attachOsmCampingOverlay = (L: any, map: LeafletMap, opts?: OsmCampingOverlayOptions) => {
  const options = { ...defaultOpts, ...(opts || {}) };

  const layerGroup = L.layerGroup();

  let started = false;



  const renderPoints = (points: OSMPointFeature[]) => {
    layerGroup.clearLayers();

    for (const p of points) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;

      let marker: any = null;
      try {
        marker = L.circleMarker([p.lat, p.lng], {
          radius: 6,
          color: 'rgb(31, 122, 31)',
          weight: 2,
          fillColor: 'rgb(52, 199, 89)',
          fillOpacity: 0.7,
        });
      } catch (e: any) {
        console.warn('[OSM Camping Overlay] Invalid marker coordinates, skipping:', {
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          title: p.title,
          error: e?.message || e,
        });
        continue;
      }

      const typeLabel = kindLabelRu(p.tags);
      const operator = p.tags.operator || p.tags['operator:ru'] || p.tags['operator:en'] || '';
      const capacity = p.tags.capacity || '';
      const website = getSafeExternalUrl(p.tags.website || p.tags.url, { allowRelative: false });
      const osmUrl = getSafeExternalUrl(p.osmUrl, { allowRelative: false });

      const metaLines: string[] = [];
      if (operator) metaLines.push(i18nT('shared:utils.mapWebOverlays.osmCampingOverlay.operator_value1_3714d55f', { value1: escapeHtml(operator) }));
      if (capacity) metaLines.push(i18nT('shared:utils.mapWebOverlays.osmCampingOverlay.vmestimost_value1_3c640e03', { value1: escapeHtml(capacity) }));

      const html = `
        <div style="max-width:260px">
          <div style="font-weight:800;margin-bottom:4px">${escapeHtml(p.title)}</div>
          <div style="font-size:12px;opacity:0.8">${escapeHtml(typeLabel)}</div>
          ${metaLines.length ? `<div style="margin-top:6px;font-size:12px;opacity:0.85">${metaLines.map((l) => `<div>${l}</div>`).join('')}</div>` : ''}
          ${website ? `<div style="margin-top:6px"><a href="${escapeAttr(website)}" target="_blank" rel="noopener noreferrer">${i18nT("shared:utils.mapWebOverlays.osmCampingOverlay.div_style_margin_top_6px_a_href_value1_targe_bbf8da6a.text01")}</a></div>` : ''}
          ${osmUrl ? `<div style="margin-top:6px"><a href="${escapeAttr(osmUrl)}" target="_blank" rel="noopener noreferrer">${i18nT("shared:utils.mapWebOverlays.osmCampingOverlay.div_style_margin_top_6px_a_href_value1_targe_256a0746.text01")}</a></div>` : ''}
        </div>
      `;

      try {
        marker.bindPopup(html);
        marker.addTo(layerGroup);
      } catch (e: any) {
        console.warn('[OSM Camping Overlay] Failed to add marker, skipping:', {
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          title: p.title,
          error: e?.message || e,
        });
      }
    }
  };

  const lifecycle = createOverlayRequestLifecycle({
    debounceMs: options.debounceMs,
    readDesired: () => {
      if (!map || !L) return null;
      const rawBBox = readOverlayViewport(map);
      const bbox = rawBBox && capOverlayViewport(rawBBox, options.maxAreaKm2);
      if (!bbox) return null;
      return { key: overlayViewportKey(bbox), value: { bbox } };
    },
    load: async ({ bbox }, signal) => {
      const data = await fetchOsmCamping(bbox, { signal });
      const pts = overpassToPoints(data);
      return () => renderPoints(pts);
    },
    onFailure: (error, busy) => {
      if (busy) console.warn('[OSM Camping Overlay] Overpass API is busy, skipping load.');
      else console.warn('[OSM Camping Overlay] Failed to load data:', (error as { message?: unknown })?.message || error);
      layerGroup.clearLayers();
    },
  });
  const schedule = () => lifecycle.schedule();

  const onMoveEnd = () => schedule();

  const start = () => {
    if (started) return;
    started = true;
    lifecycle.start();

    try {
      if (typeof map.whenReady === 'function') {
        map.whenReady(() => {
          if (!started) return;
          try {
            map.on('moveend', onMoveEnd);
          } catch {
            // noop
          }
          schedule();
        });
      } else {
        map.on('moveend', onMoveEnd);
        schedule();
      }
    } catch {
      // noop
    }
  };

  const stop = () => {
    if (!started) return;
    started = false;

    try {
      map.off?.('moveend', onMoveEnd);
    } catch {
      // noop
    }
    lifecycle.stop();
    layerGroup.clearLayers();
  };

  return {
    layer: layerGroup,
    start,
    stop,
  };
};

const escapeHtml = (s: string) =>
  (s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const escapeAttr = (s: string) => escapeHtml(s).replace(/`/g, '');

const kindLabelRu = (tags: Record<string, string>) => {
  const tourism = tags.tourism;
  const amenity = tags.amenity;

  if (tourism === 'camp_site') return i18nT('shared:utils.mapWebOverlays.osmCampingOverlay.kemping_37890f3f');
  if (tourism === 'camp_pitch') return i18nT('shared:utils.mapWebOverlays.osmCampingOverlay.mesto_pod_palatku_14d849c7');
  if (tourism === 'wilderness_hut') return i18nT('shared:utils.mapWebOverlays.osmCampingOverlay.lesnoy_domik_8c7ccf82');
  if (amenity === 'shelter') return i18nT('shared:utils.mapWebOverlays.osmCampingOverlay.ukrytie_1214da33');

  // fallback
  return tourism || amenity || i18nT('sharedStatic:map.campingFallback');
};
