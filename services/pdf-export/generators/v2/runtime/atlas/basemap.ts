// services/pdf-export/generators/v2/runtime/atlas/basemap.ts
// Географическая подложка атласа: один Web Mercator viewport на растр тайлов и на булавки поверх него

import {
  buildCanvasMapViewport,
  projectCanvasMapPoint,
  type CanvasMapViewport,
} from '@/utils/mapSnapshot/viewport'
import type { AtlasTravelEntry } from './types'

/** Координаты SVG карты атласа; растр подложки имеет то же соотношение сторон. */
export const ATLAS_MAP_VIEWBOX = { width: 160, height: 150 } as const

const RASTER_SCALE = 10
const MAX_ZOOM = 14
// Над точкой стоит булавка высотой ~8% карты — запас по краям больше, чем у карты маршрута.
const FIT_PADDING_FACTOR = 1.4

export type AtlasBasemap = {
  dataUrl: string
  viewport: CanvasMapViewport
}

type AtlasRasterAuthor = (
  points: Array<{ lat: number; lng: number }>,
  options: { viewport: CanvasMapViewport; showMarkers: false; showLabels: false },
) => Promise<string | null>

function collectAtlasCoordinates(entries: AtlasTravelEntry[]): Array<{ lat: number; lng: number }> {
  const coordinates: Array<{ lat: number; lng: number }> = []
  for (const entry of entries) {
    for (const point of entry.pointsWithCoords) {
      if (Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
        coordinates.push({ lat: point.lat as number, lng: point.lng as number })
      }
    }
  }
  return coordinates
}

export function buildAtlasMapViewport(entries: AtlasTravelEntry[]): CanvasMapViewport | null {
  const coordinates = collectAtlasCoordinates(entries)
  if (!coordinates.length) return null
  return buildCanvasMapViewport(
    coordinates,
    [],
    ATLAS_MAP_VIEWBOX.width * RASTER_SCALE,
    ATLAS_MAP_VIEWBOX.height * RASTER_SCALE,
    MAX_ZOOM,
    FIT_PADDING_FACTOR,
  )
}

/** Точка в координатах viewBox карты атласа. */
export function projectAtlasCoordinate(viewport: CanvasMapViewport, lat: number, lng: number): { x: number; y: number } {
  const pixel = projectCanvasMapPoint(viewport, lat, lng)
  return {
    x: (pixel.x / viewport.width) * ATLAS_MAP_VIEWBOX.width,
    y: (pixel.y / viewport.height) * ATLAS_MAP_VIEWBOX.height,
  }
}

async function defaultRasterAuthor(
  points: Array<{ lat: number; lng: number }>,
  options: { viewport: CanvasMapViewport; showMarkers: false; showLabels: false },
): Promise<string | null> {
  // Тот же вход, что у карты маршрута: изолированный book-renderer подменяет его заглушкой без тайлов.
  const { generateCanvasMapSnapshot } = await import('@/utils/mapImageGenerator')
  return generateCanvasMapSnapshot(points, options)
}

/**
 * Растр тайлов без маркеров — булавки рисует SVG атласа в той же проекции.
 * null — подложки нет (нет сети/canvas, серверная сборка): атлас рисует бумажный фон.
 */
export async function buildAtlasBasemap(
  entries: AtlasTravelEntry[],
  author: AtlasRasterAuthor = defaultRasterAuthor,
): Promise<AtlasBasemap | null> {
  const viewport = buildAtlasMapViewport(entries)
  if (!viewport) return null
  try {
    const dataUrl = await author(collectAtlasCoordinates(entries), {
      viewport,
      showMarkers: false,
      showLabels: false,
    })
    return dataUrl && dataUrl.startsWith('data:image/') ? { dataUrl, viewport } : null
  } catch {
    return null
  }
}
