// services/pdf-export/generators/v2/runtime/atlas/mapSvg.ts
// SVG глобальной карты со всеми точками книги

import type { PdfThemeConfig } from '../../../../themes/PdfThemeConfig'
import { ATLAS_MAP_VIEWBOX, buildAtlasMapViewport, projectAtlasCoordinate, type AtlasBasemap } from './basemap'
import type { AtlasTravelEntry } from './types'
import { translate as i18nT } from '@/i18n'


// Высота булавки в единицах viewBox: от верха головки до острия.
const PIN_HEIGHT = 12

type ProjectedPoint = {
  x: number
  y: number
  travelOrdinal: number
  pointOrdinal: number
  color: string
  label: string
}

function projectAtlasPoints(entries: AtlasTravelEntry[], basemap?: AtlasBasemap | null): {
  points: ProjectedPoint[]
  viewBoxW: number
  viewBoxH: number
} {
  const viewBoxW = ATLAS_MAP_VIEWBOX.width
  const viewBoxH = ATLAS_MAP_VIEWBOX.height
  // Viewport, по которому нарисован растр подложки: булавка стоит на своём месте карты.
  const viewport = basemap?.viewport ?? buildAtlasMapViewport(entries)
  if (!viewport) return { points: [], viewBoxW, viewBoxH }

  const points: ProjectedPoint[] = []
  for (const entry of entries) {
    entry.pointsWithCoords.forEach((point, idx) => {
      if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return
      const { x, y } = projectAtlasCoordinate(viewport, point.lat as number, point.lng as number)
      points.push({
        x,
        y,
        travelOrdinal: entry.travelOrdinal,
        pointOrdinal: idx + 1,
        color: entry.color,
        label: point.address || '',
      })
    })
  }

  return { points, viewBoxW, viewBoxH }
}

export function buildAtlasMapSvg(
  entries: AtlasTravelEntry[],
  theme: PdfThemeConfig,
  basemap?: AtlasBasemap | null,
): string {
  const { colors } = theme
  const { points, viewBoxW, viewBoxH } = projectAtlasPoints(entries, basemap)

  if (!points.length) {
    return `
      <svg viewBox="0 0 ${viewBoxW} ${viewBoxH}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block;" role="img" aria-label="${i18nT("export:services.pdf_export.generators.v2.runtime.atlas.mapSvg.svg_viewbox_0_0_value1_value2_preserveaspect_b036a94b.text01")}">
        <rect x="0" y="0" width="${viewBoxW}" height="${viewBoxH}" rx="6" fill="${colors.surfaceAlt}" />
        <text x="${viewBoxW / 2}" y="${viewBoxH / 2}" text-anchor="middle" font-size="6" fill="${colors.textMuted}">
          ${i18nT("export:services.pdf_export.generators.v2.runtime.atlas.mapSvg.svg_viewbox_0_0_value1_value2_preserveaspect_b036a94b.text02")}
        </text>
      </svg>
    `
  }

  // Маркеры
  const markers = points
    .map((p) => {
      const px = p.x.toFixed(2)
      // Остриё булавки — ровно в точке на карте; головка над ней.
      const top = p.y - PIN_HEIGHT
      return `
        <g>
          <path
            d="M ${px} ${top.toFixed(2)} c -2.4 0 -4.2 1.9 -4.2 4.2 c 0 3.4 4.2 7.8 4.2 7.8 s 4.2 -4.4 4.2 -7.8 c 0 -2.3 -1.8 -4.2 -4.2 -4.2 z"
            fill="${p.color}"
            stroke="#FFFFFF"
            stroke-width="0.6"
          />
          <circle cx="${px}" cy="${(top + 3.1).toFixed(2)}" r="2.6" fill="#FFFFFF" stroke="${p.color}" stroke-width="0.8" />
          <text x="${px}" y="${(top + 3.85).toFixed(2)}" text-anchor="middle" font-size="3" font-weight="800" fill="${p.color}" font-family="Georgia, serif">
            ${p.pointOrdinal}
          </text>
        </g>
      `
    })
    .join('')

  // Декоративный «бумажный» фон карты — мягкие волны и сетка широт
  const decorLines = Array.from({ length: 5 })
    .map((_, i) => {
      const yPos = (viewBoxH / 6) * (i + 1)
      return `<line x1="0" y1="${yPos}" x2="${viewBoxW}" y2="${yPos}" stroke="${colors.borderLight || colors.border}" stroke-width="0.35" stroke-dasharray="1 2" opacity="0.55" />`
    })
    .join('')
  const decorMeridians = Array.from({ length: 5 })
    .map((_, i) => {
      const xPos = (viewBoxW / 6) * (i + 1)
      return `<line x1="${xPos}" y1="0" x2="${xPos}" y2="${viewBoxH}" stroke="${colors.borderLight || colors.border}" stroke-width="0.35" stroke-dasharray="1 2" opacity="0.45" />`
    })
    .join('')

  // Географическая подложка из тайлов; без неё (нет сети, серверная сборка) — бумажный фон.
  const background = basemap
    ? `
      <defs>
        <clipPath id="atlasClip"><rect x="0" y="0" width="${viewBoxW}" height="${viewBoxH}" rx="5" /></clipPath>
      </defs>
      <rect x="0" y="0" width="${viewBoxW}" height="${viewBoxH}" rx="5" fill="${colors.surfaceAlt}" />
      <image href="${basemap.dataUrl}" x="0" y="0" width="${viewBoxW}" height="${viewBoxH}" preserveAspectRatio="none" clip-path="url(#atlasClip)" data-atlas-basemap="1" />
    `
    : `
      <defs>
        <linearGradient id="atlasBg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${colors.surfaceAlt}" />
          <stop offset="100%" stop-color="${colors.accentLight}" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="${viewBoxW}" height="${viewBoxH}" rx="5" fill="url(#atlasBg)" />
      ${decorMeridians}
      ${decorLines}
      <path d="M 0 ${viewBoxH * 0.78} C ${viewBoxW * 0.18} ${viewBoxH * 0.71}, ${viewBoxW * 0.36} ${viewBoxH * 0.85}, ${viewBoxW * 0.55} ${viewBoxH * 0.76} S ${viewBoxW * 0.88} ${viewBoxH * 0.68}, ${viewBoxW} ${viewBoxH * 0.75} L ${viewBoxW} ${viewBoxH} L 0 ${viewBoxH} Z" fill="${colors.surface}" opacity="0.55" />
    `

  return `
    <svg viewBox="0 0 ${viewBoxW} ${viewBoxH}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block;" overflow="hidden" role="img" aria-label="${i18nT("export:services.pdf_export.generators.v2.runtime.atlas.mapSvg.svg_viewbox_0_0_value1_value2_preserveaspect_a325132e.text01")}">
${background}
      ${markers}
    </svg>
  `
}
