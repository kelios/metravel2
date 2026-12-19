import { buildTravelPath } from '@/utils/routePaths'
import { resolveSitePath } from '@/utils/siteLinks'
import type { CatalogPlace } from '@/utils/placesCatalog'

function exactPublicArticle(raw: string | null | undefined): string | undefined {
  const path = resolveSitePath(raw)?.split(/[?#]/, 1)[0]
  const segment = path?.match(/^\/travels\/([^/]+)\/?$/)?.[1]
  if (!segment) return undefined
  try {
    const slug = decodeURIComponent(segment)
    // Do not guess /travels/<id>: it is an SPA fallback, not a public
    // canonical direct-entry link. Do not copy search, share or auth params.
    if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(slug) || /^\d+$/.test(slug)) return undefined
    return buildTravelPath(slug) ?? undefined
  } catch { return undefined }
}

export function toPlacesCatalogMapMarker(place: CatalogPlace) {
  const articleUrl = exactPublicArticle(place.primarySource?.articleUrl) ?? exactPublicArticle(place.urlTravel)
  return {
    id: place.id,
    coord: place.coord,
    address: place.address || place.title,
    categoryId: place.categoryId,
    categoryName: place.categoryName,
    travelImageThumbUrl: place.travelImageThumbUrl,
    articleUrl,
    urlTravel: articleUrl,
    travelId: articleUrl ? place.travelId : null,
  }
}
