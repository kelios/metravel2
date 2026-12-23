import { DEFAULT_BOOK_SETTINGS } from '@/types/bookSettings'
import type { TravelForBook } from '@/types/pdf-export'
import type { ParsedRoutePreview } from '@/types/travelRoutes'
import { buildTravelMeta, getMapPageCount } from '@/services/pdf-export/generators/v2/runtime/bookData'
import { planMapPages, mapHasElevation } from '@/services/pdf-export/generators/v2/runtime/mapPagePlan'
import { RuntimeMapRenderer } from '@/services/pdf-export/generators/v2/runtime/renderers/MapPageRenderer'
import { getThemeConfig } from '@/services/pdf-export/themes/PdfThemeConfig'

const makeTravel = (id: number, count: number): TravelForBook => ({
  id, name: String(id),
  travelAddress: Array.from({ length: count }, (_, n) => ({
    id: String(n), address: 'Point ' + n, coord: '',
  })),
})

const elevation: ParsedRoutePreview = {
  linePoints: [{ coord: '50,19' }, { coord: '50.1,19.1' }] as ParsedRoutePreview['linePoints'],
  elevationProfile: [
    { distanceKm: 0, elevationM: 100 },
    { distanceKm: 1, elevationM: 110 },
  ],
}

describe('shared map plan #5259', () => {
  it.each([
    [0, 0, 0], [1, 1, 2], [6, 1, 2], [7, 2, 2],
    [10, 2, 2], [11, 2, 3], [16, 2, 3], [17, 3, 3],
  ])('%d points: count, ordered chunks, actual map HTML and next travel page agree', (count, flatPages, elevationPages) => {
    for (const [preview, expected] of [[null, flatPages], [elevation, elevationPages]] as const) {
      const first = makeTravel(1, count)
      const second = makeTravel(2, 1)
      const settings = { ...DEFAULT_BOOK_SETTINGS, includeGallery: false }
      const mapRoutes = new Map([[first, { routePreview: preview, routeLineCoords: [] }]])
      const [firstMeta, secondMeta] = buildTravelMeta({
        travels: [first, second], settings, mapRoutes, getGalleryPhotosPerPage: () => 1,
      })
      const cards = firstMeta.locations.map((_, n) => '<i data-test-point="' + n + '"></i>')
      const plan = planMapPages(cards, mapHasElevation(preview))
      expect(plan.pageCount).toBe(expected)
      expect(getMapPageCount(count, !!preview)).toBe(expected)
      expect([...plan.firstPageCards, ...plan.continuations.flat()]).toEqual(cards)
      expect(plan.firstPageCards).toHaveLength(preview ? 0 : Math.min(count, 6))
      expect(plan.continuations.every(chunk => chunk.length > 0 && chunk.length <= 10)).toBe(true)
      const html = new RuntimeMapRenderer({ theme: getThemeConfig('minimal') }).render({
        travelName: first.name, pageNumber: firstMeta.mapPage ?? 0,
        snapshotDataUrl: null, mapSvg: '<svg></svg>', locationCards: cards,
        locationCount: count, routePreview: preview,
      })
      expect((html.match(/<section class="pdf-page map-page"/g) ?? []).length).toBe(expected)
      expect((html.match(/data-test-point="\d+"/g) ?? [])).toEqual(cards.map(card => card.match(/data-test-point="\d+"/)![0]))
      expect(secondMeta.startPage).toBe(firstMeta.startPage + 2 + expected)
      expect(firstMeta.mapPage).toBe(count ? firstMeta.startPage + 2 : undefined)
      expect(secondMeta.mapPage).toBe(secondMeta.startPage + 2)
    }
  })
})
