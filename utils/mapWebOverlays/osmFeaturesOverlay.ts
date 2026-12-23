import { readOverlayViewport, capOverlayViewport, overlayViewportKey } from './viewportGeometry';
import type { OverpassFeatureFilterInput } from '@/utils/overpass';
import {
  buildOsmFeaturesOverpassQL,
  DEFAULT_OVERPASS_ENDPOINT,
  overpassToPoints,
  type OSMPointFeature,
} from '@/utils/overpass';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'


type LeafletMap = any;

export type OsmFeaturesOverlayOptions = {
  filters: OverpassFeatureFilterInput[];
  /** Цвет заливки маркера. */
  color?: string;
  /** Минимальный зум, ниже которого запрос пропускается (с логом). */
  minZoom?: number;
  /** Метка для лога (id слоя). */
  layerId?: string;
  maxAreaKm2?: number;
  debounceMs?: number;
};

const defaultOpts = {
  color: DESIGN_TOKENS.colors.warningDark,
  minZoom: 12,
  maxAreaKm2: 2500,
  debounceMs: 700,
} as const;

const escapeHtml = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

/**
 * Универсальный Overpass-оверлей точечных фич: фильтры + цвет + minZoom-гейт.
 * Попап показывает name и ele (высота, если есть). При зуме ниже minZoom
 * запрос пропускается и пишется лог.
 */
export const attachOsmFeaturesOverlay = (
  L: any,
  map: LeafletMap,
  opts: OsmFeaturesOverlayOptions,
) => {
  const options = {
    color: opts.color ?? defaultOpts.color,
    minZoom: opts.minZoom ?? defaultOpts.minZoom,
    layerId: opts.layerId ?? 'osm-features',
    maxAreaKm2: opts.maxAreaKm2 ?? defaultOpts.maxAreaKm2,
    debounceMs: opts.debounceMs ?? defaultOpts.debounceMs,
    filters: Array.isArray(opts.filters) ? opts.filters : [],
  };

  const layerGroup = L.layerGroup();

  let abort: AbortController | null = null;
  let timer: any = null;
  let lastKey: string | null = null;
  let isLoading = false;
  let nextAllowedAt = 0;
  let backoffMs = 0;
  let started = false;



  const renderPoints = (points: OSMPointFeature[]) => {
    layerGroup.clearLayers();
    for (const p of points) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
      try {
        const marker = L.circleMarker([p.lat, p.lng], {
          radius: 6,
          color: DESIGN_TOKENS.colors.surface,
          weight: 2,
          fillColor: options.color,
          fillOpacity: 0.95,
        });

        const ele = p.tags?.ele;
        const eleNum = ele != null ? Number(ele) : NaN;
        const eleLine = Number.isFinite(eleNum)
          ? `<div style="margin-top:4px;font-size:12px;color:${escapeHtml(DESIGN_TOKENS.colors.textMuted)}">${i18nT("shared:utils.mapWebOverlays.osmFeaturesOverlay.div_style_margin_top_4px_font_size_12px_colo_0325279b.text01", { value2: formatInteger(eleNum) })}</div>`
          : '';

        const html = `<div style="max-width:260px"><div style="font-weight:800;font-size:14px;color:${escapeHtml(
          DESIGN_TOKENS.colors.text,
        )};word-break:break-word">${escapeHtml(p.title)}</div>${eleLine}<div style="margin-top:6px;font-size:11px;color:${escapeHtml(
          DESIGN_TOKENS.colors.textSubtle,
        )}">${i18nT("shared:utils.mapWebOverlays.osmFeaturesOverlay.div_style_max_width_260px_div_style_font_wei_bd4abea5.text01")}</div></div>`;

        marker.bindPopup(html);
        marker.addTo(layerGroup);
      } catch {
        // noop
      }
    }
  };

  const load = async () => {
    if (!map || !L) return;
    if (isLoading) return;

    const zoom = typeof map.getZoom === 'function' ? Number(map.getZoom()) : NaN;
    if (Number.isFinite(zoom) && zoom < options.minZoom) {
      console.warn(
        `[OSM Features Overlay:${options.layerId}] Skipped load: zoom ${zoom} < minZoom ${options.minZoom}`,
      );
      layerGroup.clearLayers();
      lastKey = null;
      return;
    }

    const now = Date.now();
    if (now < nextAllowedAt) return;

    const rawBBox = readOverlayViewport(map);
    if (!rawBBox) return;
    const bbox = capOverlayViewport(rawBBox, options.maxAreaKm2, 'normalize');
    if (!bbox) return;

    const key = overlayViewportKey(bbox);
    if (key === lastKey) return;
    lastKey = key;

    if (!options.filters.length) return;

    abort?.abort();
    abort = new AbortController();
    isLoading = true;

    try {
      const ql = buildOsmFeaturesOverpassQL(bbox, options.filters);
      const res = await fetch(DEFAULT_OVERPASS_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8' },
        body: `data=${encodeURIComponent(ql)}`,
        signal: abort.signal,
      });
      if (!res.ok) throw new Error(`Overpass error ${res.status}`);
      const data = await res.json();
      renderPoints(overpassToPoints(data));
      backoffMs = 0;
      nextAllowedAt = Date.now() + 800;
    } catch (e: any) {
      if (e?.name === 'AbortError') return;
      const msg = String(e?.message || '').toLowerCase();
      const transient = msg.includes('429') || msg.includes('timeout') || msg.includes('too busy');
      if (transient) {
        backoffMs = backoffMs ? Math.min(backoffMs * 2, 30000) : 2000;
        nextAllowedAt = Date.now() + backoffMs;
        console.warn(`[OSM Features Overlay:${options.layerId}] Overpass busy, skipping load.`);
      } else {
        nextAllowedAt = Date.now() + 1500;
        console.warn(`[OSM Features Overlay:${options.layerId}] Failed to load data:`, e?.message || e);
      }
      layerGroup.clearLayers();
    } finally {
      isLoading = false;
    }
  };

  const schedule = () => {
    if (timer) clearTimeout(timer);
    const now = Date.now();
    const delay = Math.max(options.debounceMs, Math.max(0, nextAllowedAt - now));
    timer = setTimeout(load, delay);
  };

  const onMoveEnd = () => schedule();

  const start = () => {
    if (started) return;
    started = true;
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
    abort?.abort();
    abort = null;
    if (timer) clearTimeout(timer);
    timer = null;
    lastKey = null;
    layerGroup.clearLayers();
  };

  return { layer: layerGroup, start, stop };
};
