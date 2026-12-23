import { createOverlayRequestLifecycle } from './overlayRequestLifecycle';
import { readOverlayViewport, capOverlayViewport, overlayViewportKey } from './viewportGeometry';
import {
  fetchOsmPoi,
  overpassToPoints,
  type OsmPoiCategory,
  type OSMPointFeature,
} from '@/utils/overpass';
import { DESIGN_TOKENS } from '@/constants/designSystem';
import { getSafeExternalUrl } from '@/utils/safeExternalUrl';
import { fetchBackendOverlay } from './backendOverlaysAdapter';
import { translate as i18nT } from '@/i18n'


type LeafletMap = any;

export type OsmPoiOverlayOptions = {
  maxAreaKm2?: number;
  debounceMs?: number;
  categories?: OsmPoiCategory[];
};

const defaultOpts = {
  maxAreaKm2: 2500,
  debounceMs: 650,
} as const;

export const attachOsmPoiOverlay = (L: any, map: LeafletMap, opts?: OsmPoiOverlayOptions) => {
  const options: Required<Pick<OsmPoiOverlayOptions, 'maxAreaKm2' | 'debounceMs'>> & Pick<OsmPoiOverlayOptions, 'categories'> = {
    ...defaultOpts,
    ...(opts || {}),
  };

  const layerGroup = L.layerGroup();

  let started = false;
  let selectedCategories: OsmPoiCategory[] | undefined = Array.isArray(options.categories)
    ? options.categories
    : undefined;



  const escapeHtml = (s: string) =>
    (s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  const escapeAttr = (s: string) => escapeHtml(s).replace(/`/g, '');

  const getCategory = (tags: Record<string, string>): OsmPoiCategory => {
    const tourism = tags.tourism;
    const amenity = tags.amenity;
    const historic = tags.historic;

    if (tourism === 'museum') return 'culture';
    if (tourism === 'viewpoint') return 'viewpoints';
    if (tourism === 'zoo' || tourism === 'theme_park') return 'entertainment';
    if (amenity === 'place_of_worship') return 'religion';
    if (historic) return 'history';
    return 'attractions';
  };

  const getCategoryLabel = (category: OsmPoiCategory) => {
    switch (category) {
      case 'culture': return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.kultura_17ee7ad6');
      case 'viewpoints': return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.vidovye_mesta_c50ae2b5');
      case 'entertainment': return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.razvlecheniya_822b0d67');
      case 'religion': return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.religiya_056aacb8');
      case 'history': return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.istoriya_db827b33');
      default: return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.dostoprimechatelnosti_c4b24c41');
    }
  };

  const getTypeLabel = (tags: Record<string, string>) => {
    const tourism = tags.tourism;
    const amenity = tags.amenity;
    const historic = tags.historic;

    if (tourism === 'museum') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.muzey_97b01f10');
    if (tourism === 'viewpoint') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.smotrovaya_ploschadka_8947d60d');
    if (tourism === 'zoo') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.zoopark_3aa6a7af');
    if (tourism === 'theme_park') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.park_razvlecheniy_e54c9a28');
    if (tourism === 'attraction') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.dostoprimechatelnost_63bce2a7');
    if (amenity === 'place_of_worship') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.hram_1f41c0f1');

    if (historic === 'castle') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.zamok_da0b9042');
    if (historic === 'manor') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.usadba_bad9000a');
    if (historic === 'fort') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.fort_ba4c5955');
    if (historic === 'memorial') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.memorial_b5e9b8c2');
    if (historic === 'monument') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.pamyatnik_1096a2bd');
    if (historic === 'ruins') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.ruiny_be40ce34');
    if (historic === 'archaeological_site') return i18nT('shared:utils.mapWebOverlays.osmPoiOverlay.arheologicheskiy_pamyatnik_ed5ba6e5');

    return tourism || historic || amenity || i18nT('sharedStatic:map.pointFallback');
  };

  const getMarkerColors = (category: OsmPoiCategory) => {
    if (category === 'history') return { stroke: DESIGN_TOKENS.colors.accentDark, fill: DESIGN_TOKENS.colors.accentLight };
    if (category === 'culture') return { stroke: DESIGN_TOKENS.colors.infoDark, fill: DESIGN_TOKENS.colors.infoLight };
    if (category === 'viewpoints') return { stroke: DESIGN_TOKENS.colors.successDark, fill: DESIGN_TOKENS.colors.successLight };
    if (category === 'religion') return { stroke: DESIGN_TOKENS.colors.warningDark, fill: DESIGN_TOKENS.colors.warningLight };
    if (category === 'entertainment') return { stroke: DESIGN_TOKENS.colors.dangerDark, fill: DESIGN_TOKENS.colors.dangerLight };
    return { stroke: DESIGN_TOKENS.colors.warningDark, fill: DESIGN_TOKENS.colors.warningLight };
  };

  const getBadgeColors = (category: OsmPoiCategory) => {
    if (category === 'history') return { bg: DESIGN_TOKENS.colors.accentSoft, fg: DESIGN_TOKENS.colors.accentDark };
    if (category === 'culture') return { bg: DESIGN_TOKENS.colors.infoSoft, fg: DESIGN_TOKENS.colors.infoDark };
    if (category === 'viewpoints') return { bg: DESIGN_TOKENS.colors.successSoft, fg: DESIGN_TOKENS.colors.successDark };
    if (category === 'religion') return { bg: DESIGN_TOKENS.colors.warningSoft, fg: DESIGN_TOKENS.colors.warningDark };
    if (category === 'entertainment') return { bg: DESIGN_TOKENS.colors.dangerSoft, fg: DESIGN_TOKENS.colors.dangerDark };
    return { bg: DESIGN_TOKENS.colors.surfaceMuted, fg: DESIGN_TOKENS.colors.text };
  };

  const getMarkerSizingByZoom = (zoom: number) => {
    if (zoom >= 16) return { outerRadius: 9, innerRadius: 6, outerWeight: 2, innerWeight: 2 };
    if (zoom >= 14) return { outerRadius: 8, innerRadius: 5.5, outerWeight: 2, innerWeight: 2 };
    if (zoom >= 12) return { outerRadius: 7, innerRadius: 5, outerWeight: 2, innerWeight: 2 };
    return { outerRadius: 6, innerRadius: 4.5, outerWeight: 2, innerWeight: 2 };
  };

  const renderPoints = (points: OSMPointFeature[]) => {
    layerGroup.clearLayers();

    const zoom = typeof map?.getZoom === 'function' ? Number(map.getZoom()) : 14;
    const sizing = getMarkerSizingByZoom(Number.isFinite(zoom) ? zoom : 14);

    for (const p of points) {
      if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;

      const category = getCategory(p.tags);
      const categoryLabel = getCategoryLabel(category);
      const typeLabel = getTypeLabel(p.tags);
      const markerColors = getMarkerColors(category);
      const badgeColors = getBadgeColors(category);

      let marker: any = null;
      try {
        const outer = L.circleMarker([p.lat, p.lng], {
          radius: sizing.outerRadius,
          color: DESIGN_TOKENS.colors.surface,
          weight: sizing.outerWeight,
          fillColor: DESIGN_TOKENS.colors.surface,
          fillOpacity: 0.95,
        });

        const inner = L.circleMarker([p.lat, p.lng], {
          radius: sizing.innerRadius,
          color: markerColors.stroke,
          weight: sizing.innerWeight,
          fillColor: markerColors.fill,
          fillOpacity: 0.9,
        });

        marker = L.featureGroup([outer, inner]);
      } catch (e: any) {
        console.warn('[OSM POI Overlay] Invalid marker coordinates, skipping:', {
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          title: p.title,
          error: e?.message || e,
        });
        continue;
      }

      const website = getSafeExternalUrl(p.tags.website || p.tags.url, { allowRelative: false });
      const osmUrl = getSafeExternalUrl(p.osmUrl, { allowRelative: false });
      const wikidata = p.tags.wikidata || '';
      const wikipedia = p.tags.wikipedia || '';

      const desc =
        p.tags['description:ru'] ||
        p.tags.description ||
        p.tags['note:ru'] ||
        p.tags.note ||
        '';
      const shortDesc = desc && desc.length > 220 ? `${desc.slice(0, 220)}…` : desc;

      const wikiUrl = wikipedia
        ? `https://wikipedia.org/wiki/${encodeURIComponent(wikipedia.includes(':') ? wikipedia.split(':').slice(1).join(':') : wikipedia)}`
        : '';
      const wikidataUrl = wikidata ? `https://www.wikidata.org/wiki/${encodeURIComponent(wikidata)}` : '';

      const buttons: string[] = [];
      if (website) {
        buttons.push(
          `<a href="${escapeAttr(website)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 10px;border-radius:10px;border:1px solid ${escapeAttr(DESIGN_TOKENS.colors.border)};color:${escapeAttr(DESIGN_TOKENS.colors.text)};background:${escapeAttr(DESIGN_TOKENS.colors.surface)};text-decoration:none;font-weight:600">${i18nT("shared:utils.mapWebOverlays.osmPoiOverlay.a_href_value1_target_blank_rel_noopener_nore_e07d2e8c.text01")}</a>`,
        );
      }
      if (wikiUrl) {
        buttons.push(
          `<a href="${escapeAttr(wikiUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 10px;border-radius:10px;border:1px solid ${escapeAttr(DESIGN_TOKENS.colors.border)};color:${escapeAttr(DESIGN_TOKENS.colors.text)};background:${escapeAttr(DESIGN_TOKENS.colors.surface)};text-decoration:none;font-weight:600">Wikipedia</a>`,
        );
      } else if (wikidataUrl) {
        buttons.push(
          `<a href="${escapeAttr(wikidataUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 10px;border-radius:10px;border:1px solid ${escapeAttr(DESIGN_TOKENS.colors.border)};color:${escapeAttr(DESIGN_TOKENS.colors.text)};background:${escapeAttr(DESIGN_TOKENS.colors.surface)};text-decoration:none;font-weight:600">Wikidata</a>`,
        );
      }
      if (osmUrl) {
        buttons.push(
          `<a href="${escapeAttr(osmUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 10px;border-radius:10px;border:1px solid ${escapeAttr(DESIGN_TOKENS.colors.border)};color:${escapeAttr(DESIGN_TOKENS.colors.text)};background:${escapeAttr(DESIGN_TOKENS.colors.surface)};text-decoration:none;font-weight:600">OpenStreetMap</a>`,
        );
      }

      const html = `
        <div style="max-width:320px">
          <div style="background:${escapeAttr(DESIGN_TOKENS.colors.surface)};border:1px solid ${escapeAttr(DESIGN_TOKENS.colors.borderLight)};border-radius:14px;padding:12px 12px 10px 12px;box-shadow:${escapeAttr(DESIGN_TOKENS.shadows.light)}">
            <div style="display:flex;gap:10px;align-items:flex-start;justify-content:space-between">
              <div style="min-width:0">
                <div style="font-weight:800;line-height:1.2;font-size:14px;color:${escapeAttr(DESIGN_TOKENS.colors.text)};word-break:break-word">${escapeHtml(p.title)}</div>
                <div style="margin-top:4px;font-size:12px;line-height:1.3;color:${escapeAttr(DESIGN_TOKENS.colors.textMuted)}">${escapeHtml(typeLabel)}</div>
              </div>
              <div style="white-space:nowrap;align-self:flex-start;padding:4px 10px;border-radius:999px;background:${badgeColors.bg};color:${badgeColors.fg};font-size:12px;font-weight:800;line-height:1">${escapeHtml(categoryLabel)}</div>
            </div>

            ${shortDesc ? `<div style="margin-top:8px;font-size:12px;line-height:1.35;color:${escapeAttr(DESIGN_TOKENS.colors.text)};opacity:0.92;word-break:break-word">${escapeHtml(shortDesc)}</div>` : ''}

            ${buttons.length ? `<div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px">${buttons
              .map(
                (b) =>
                  b.replace(
                    'padding:6px 10px',
                    'padding:8px 12px'
                  ).replace(
                    'border-radius:10px',
                    'border-radius:999px'
                  ).replace(
                    'font-weight:600',
                    'font-weight:800;font-size:12px;line-height:1'
                  ),
              )
              .join('')}</div>` : ''}

            <div style="margin-top:${buttons.length ? '10px' : '8px'};padding-top:10px;border-top:1px solid ${escapeAttr(DESIGN_TOKENS.colors.borderLight)};font-size:11px;line-height:1.2;color:${escapeAttr(DESIGN_TOKENS.colors.textSubtle)}">${i18nT("shared:utils.mapWebOverlays.osmPoiOverlay.div_style_max_width_320px_div_style_backgrou_536bbcc4.text01")}</div>
          </div>
        </div>
      `;

      try {
        marker.bindPopup(html);
        marker.addTo(layerGroup);
      } catch (e: any) {
        console.warn('[OSM POI Overlay] Failed to add marker, skipping:', {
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
      return { key: overlayViewportKey(bbox), value: { bbox, zoom: typeof map?.getZoom === 'function' ? Number(map.getZoom()) : undefined, categories: selectedCategories ? [...selectedCategories] : undefined } };
    },
    load: async ({ bbox, zoom, categories }, signal) => {
      const backend = await fetchBackendOverlay({ layer: 'osm-overpass-poi', bbox, zoom, signal });
      if (backend.status === 'ok') return () => renderPoints(backend.points);
      if (backend.status === 'skip') return () => layerGroup.clearLayers();
      if (signal.aborted) return () => {};
      const data = await fetchOsmPoi(bbox, { signal, categories });
      const pts = overpassToPoints(data);
      return () => renderPoints(pts);
    },
    onFailure: (error, busy) => {
      if (busy) console.warn('[OSM POI Overlay] Overpass API is busy, skipping load.');
      else console.warn('[OSM POI Overlay] Failed to load data:', (error as { message?: unknown })?.message || error);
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

  const setCategories = (categories?: OsmPoiCategory[]) => {
    selectedCategories = Array.isArray(categories) ? categories : undefined;
    lifecycle.schedule(true);
  };

  return {
    layer: layerGroup,
    start,
    stop,
    setCategories,
  };
};
