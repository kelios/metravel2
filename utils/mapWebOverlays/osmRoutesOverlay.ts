import { createOverlayRequestLifecycle } from './overlayRequestLifecycle';
import { readOverlayViewport, capOverlayViewport, overlayViewportKey } from './viewportGeometry';
import type { OSMLineFeature } from '@/utils/overpass';
import { fetchOsmRoutes, overpassToLines } from '@/utils/overpass';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { getSafeExternalUrl } from '@/utils/safeExternalUrl';
import { fetchBackendOverlay } from './backendOverlaysAdapter';
import { translate as i18nT } from '@/i18n'


type LeafletMap = any;

export type OsmRoutesOverlayOptions = {
  maxAreaKm2?: number;
  debounceMs?: number;
};

const defaultOpts: Required<OsmRoutesOverlayOptions> = {
  maxAreaKm2: 1500,
  debounceMs: 750,
};

const normalizeColor = (input: unknown): string | null => {
  const raw = String(input ?? '').trim();
  if (!raw) return null;

  // Basic sanity checks for common color formats.
  // Allow: #rgb/#rrggbb/#rrggbbaa, rgb()/rgba(), hsl()/hsla(), and named colors.
  const looksLikeHex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw);
  const looksLikeFunc = /^(rgb|rgba|hsl|hsla)\(/i.test(raw);
  const looksLikeName = /^[a-z][a-z0-9\-\s]*$/i.test(raw);
  if (!looksLikeHex && !looksLikeFunc && !looksLikeName) return null;

  // Web: use native CSS parser as final validation.
  try {
    if (typeof window !== 'undefined' && (window as any)?.CSS?.supports) {
      if (!(window as any).CSS.supports('color', raw)) return null;
    }
  } catch {
    // noop
  }

  return raw;
};

const deriveRouteColor = (line: OSMLineFeature): string => {
  const tags = line.tags || {};

  const tagColor =
    normalizeColor(tags.colour) ||
    normalizeColor(tags.color) ||
    normalizeColor((tags as any)['route:colour']) ||
    normalizeColor((tags as any)['route:color']);
  if (tagColor) return tagColor;

  const route = String(tags.route || '').toLowerCase();
  const network = String(tags.network || '').toLowerCase();

  // Prefer semantic colors by route type.
  if (route.includes('bicycle') || route.includes('cycling') || route.includes('mtb')) {
    return DESIGN_TOKENS.colors.info;
  }
  if (route.includes('hiking') || route.includes('foot') || route.includes('walking')) {
    return DESIGN_TOKENS.colors.success;
  }
  if (route.includes('horse')) {
    return DESIGN_TOKENS.colors.accent;
  }

  // Some networks are used for cycling/hiking too.
  if (network.endsWith('cn') || network.endsWith('ncn') || network.endsWith('rcn') || network.endsWith('lcn')) {
    return DESIGN_TOKENS.colors.info;
  }
  if (network.endsWith('wn') || network.endsWith('nwn') || network.endsWith('rwn') || network.endsWith('lwn')) {
    return DESIGN_TOKENS.colors.success;
  }

  // Fallback: keep previous orange-ish appearance but via tokens.
  return DESIGN_TOKENS.colors.warning;
};

export const attachOsmRoutesOverlay = (L: any, map: LeafletMap, opts?: OsmRoutesOverlayOptions) => {
  const options = { ...defaultOpts, ...(opts || {}) };

  const layerGroup = L.layerGroup();

  let started = false;



  const escapeHtml = (s: string) =>
    (s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  const renderLines = (lines: OSMLineFeature[]) => {
    layerGroup.clearLayers();

    for (const line of lines) {
      if (!line.coords?.length || line.coords.length < 2) continue;

      const poly = L.polyline(
        line.coords.map((c: { lat: number; lng: number }) => [c.lat, c.lng]),
        {
          color: deriveRouteColor(line),
          weight: 4,
          opacity: 0.85,
        }
      );

      const routeType = line.tags.route || line.tags.network || '';
      const osmUrl = getSafeExternalUrl(line.osmUrl, { allowRelative: false });
      const html = `
        <div style="max-width:260px">
          <div style="font-weight:800;margin-bottom:4px">${escapeHtml(line.title)}</div>
          ${routeType ? `<div style="font-size:12px;opacity:0.8">${escapeHtml(String(routeType))}</div>` : ''}
          ${osmUrl ? `<div style="margin-top:6px"><a href="${escapeHtml(osmUrl)}" target="_blank" rel="noopener noreferrer">${i18nT("shared:utils.mapWebOverlays.osmRoutesOverlay.div_style_margin_top_6px_a_href_value1_targe_6d82870c.text01")}</a></div>` : ''}
        </div>
      `;

      try {
        poly.bindPopup(html);
      } catch {
        // noop
      }

      poly.addTo(layerGroup);
    }
  };

  const lifecycle = createOverlayRequestLifecycle({
    debounceMs: options.debounceMs,
    readDesired: () => {
      if (!map || !L) return null;
      const rawBBox = readOverlayViewport(map);
      const bbox = rawBBox && capOverlayViewport(rawBBox, options.maxAreaKm2);
      if (!bbox) return null;
      return { key: overlayViewportKey(bbox), value: { bbox, zoom: typeof map?.getZoom === 'function' ? Number(map.getZoom()) : undefined } };
    },
    load: async ({ bbox, zoom }, signal) => {
      const backend = await fetchBackendOverlay({ layer: 'osm-overpass-routes', bbox, zoom, signal });
      if (backend.status === 'ok') return () => renderLines(backend.lines);
      if (backend.status === 'skip') return () => layerGroup.clearLayers();
      if (signal.aborted) return () => {};
      const data = await fetchOsmRoutes(bbox, { signal });
      const lines = overpassToLines(data);
      return () => renderLines(lines);
    },
    onFailure: (error, busy) => {
      if (busy) console.warn('[OSM Routes Overlay] Overpass API is busy, skipping load.');
      else console.warn('[OSM Routes Overlay] Failed to load data:', (error as { message?: unknown })?.message || error);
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
