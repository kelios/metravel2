import {
  ATLAS_MAP_VIEWBOX,
  buildAtlasBasemap,
  buildAtlasMapViewport,
  projectAtlasCoordinate,
} from '@/services/pdf-export/generators/v2/runtime/atlas/basemap'
import { buildEntries } from '@/services/pdf-export/generators/v2/runtime/atlas/entries'
import { renderAtlasPages } from '@/services/pdf-export/generators/v2/runtime/atlasPages'
import type { TravelSectionMeta } from '@/services/pdf-export/generators/v2/runtime/types'
import { getThemeConfig } from '@/services/pdf-export/themes/PdfThemeConfig'

const BASEMAP_PNG = 'data:image/png;base64,iVBORw0KGgo='

function makeMeta(name: string, locations: Array<[number, number]>): TravelSectionMeta {
  return {
    travel: { id: name, name, countryName: 'Польша', year: '2026', slug: name, gallery: [], travelAddress: [], description: '' } as any,
    hasGallery: false,
    hasMap: true,
    locations: locations.map(([lat, lng], idx) => ({ id: `${name}-${idx}`, address: `${name} ${idx + 1}`, lat, lng, coord: `${lat},${lng}` })),
    startPage: 6,
    mapPage: 8,
  }
}

// Окрестности Кракова и Закопане — как в книге, где атлас печатался без подложки.
const meta = [
  makeMeta('Краков', [[50.0472, 19.9509], [50.2, 19.8], [49.95, 20.3]]),
  makeMeta('Закопане', [[49.2992, 19.9496], [49.2, 20.07], [49.27, 19.98]]),
]
const theme = getThemeConfig('minimal')

function pinTips(html: string): Array<{ x: number; y: number }> {
  // Остриё булавки — головка (M x top) плюс её высота 12.
  return [...html.matchAll(/d="M ([\d.]+) ([\d.-]+) c -2\.4/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) + 12 }))
}

describe('atlas basemap', () => {
  test('один viewport: растр того же соотношения сторон, что и viewBox карты', () => {
    const viewport = buildAtlasMapViewport(buildEntries(meta))!
    expect(viewport.width / viewport.height).toBeCloseTo(ATLAS_MAP_VIEWBOX.width / ATLAS_MAP_VIEWBOX.height, 6)
  })

  test('растр просят без маркеров и с тем же viewport, которым проецируются булавки', async () => {
    const entries = buildEntries(meta)
    const author = jest.fn().mockResolvedValue(BASEMAP_PNG)
    const basemap = await buildAtlasBasemap(entries, author)

    expect(basemap).toEqual({ dataUrl: BASEMAP_PNG, viewport: buildAtlasMapViewport(entries) })
    expect(author).toHaveBeenCalledWith(
      expect.arrayContaining([{ lat: 50.0472, lng: 19.9509 }]),
      { viewport: basemap!.viewport, showMarkers: false, showLabels: false },
    )
  })

  test('нет тайлов или canvas — подложки нет, атлас остаётся на бумажном фоне', async () => {
    const entries = buildEntries(meta)
    await expect(buildAtlasBasemap(entries, jest.fn().mockResolvedValue(null))).resolves.toBeNull()
    await expect(buildAtlasBasemap(entries, jest.fn().mockRejectedValue(new Error('tiles')))).resolves.toBeNull()

    const html = renderAtlasPages({ meta, theme, startPageNumber: 4, basemap: null })[0]
    expect(html).not.toContain('data-atlas-basemap')
    expect(html).toContain('url(#atlasBg)')
  })

  test('страница атласа кладёт растр под булавки, остриё каждой — в проекции её координаты', async () => {
    const entries = buildEntries(meta)
    const basemap = (await buildAtlasBasemap(entries, jest.fn().mockResolvedValue(BASEMAP_PNG)))!
    const html = renderAtlasPages({ meta, theme, startPageNumber: 4, basemap })[0]

    expect(html).toContain(`href="${BASEMAP_PNG}"`)
    expect(html).toContain('data-atlas-basemap="1"')
    expect(html).not.toContain('url(#atlasBg)')
    expect(html.indexOf('data-atlas-basemap')).toBeLessThan(html.indexOf('c -2.4 0'))

    const expected = entries.flatMap((entry) => entry.pointsWithCoords.map((point) =>
      projectAtlasCoordinate(basemap.viewport, point.lat as number, point.lng as number)))
    const tips = pinTips(html)
    expect(tips).toHaveLength(expected.length)
    tips.forEach((tip, idx) => {
      expect(tip.x).toBeCloseTo(expected[idx].x, 1)
      expect(tip.y).toBeCloseTo(expected[idx].y, 1)
      // Головка булавки целиком в кадре карты.
      expect(tip.y - 12).toBeGreaterThanOrEqual(0)
      expect(tip.x).toBeGreaterThan(0)
      expect(tip.x).toBeLessThan(ATLAS_MAP_VIEWBOX.width)
      expect(tip.y).toBeLessThan(ATLAS_MAP_VIEWBOX.height)
    })
  })

  test('булавки проецируются viewport-ом растра, а не пересчитанным заново', () => {
    const entries = buildEntries(meta)
    const own = buildAtlasMapViewport(entries)!
    const shifted = { ...own, centerXPx: own.centerXPx + 160 }
    const html = renderAtlasPages({ meta, theme, startPageNumber: 4, basemap: { dataUrl: BASEMAP_PNG, viewport: shifted } })[0]
    const first = entries[0].pointsWithCoords[0]
    const expected = projectAtlasCoordinate(shifted, first.lat as number, first.lng as number)
    expect(pinTips(html)[0].x).toBeCloseTo(expected.x, 1)
  })
})
