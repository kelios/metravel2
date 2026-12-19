import type { PlacesCatalogSort } from '@/api/places'
import { parsePlacesCatalogSort, resolvePlacesCategorySelection } from '@/screens/tabs/PlacesScreen.helpers'

const legalText = (value: string, limit: number) => value.length <= limit &&
  !Array.from(value).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)

export function validPlacesMapParameters(params: { category?: unknown; q?: unknown; country?: unknown; sort?: unknown }) {
  const { category, q, country, sort } = params
  if (typeof category !== 'string' || category.length > 2300 ||
      (q !== undefined && (typeof q !== 'string' || !legalText(q, 256))) ||
      (country !== undefined && (typeof country !== 'string' || !legalText(country, 96))) ||
      (sort !== undefined && parsePlacesCatalogSort(sort) !== sort)) return false
  const tokens = resolvePlacesCategorySelection(category) ?? []
  if (tokens.length > 128 || (category !== '' && tokens.length !== category.split(',').length) ||
      tokens.some(token => !legalText(token, 160))) return false
  try { return encodeURIComponent(category + (q ?? '') + (country ?? '')).length <= 6000 }
  catch { return false }
}

// Expo Link has two decoding layers. Protect at this boundary, then protect
// category commas one further time for the existing split-and-decode parser.
export function placesCatalogViewParams(q: string, country: string | null, categories: readonly string[], sort: PlacesCatalogSort) {
  try {
    const category = categories.map(token => encodeURIComponent(token)).join(',')
    if (!validPlacesMapParameters({ category, q, country: country ?? undefined, sort })) return null
    const params = {
      q: encodeURIComponent(q),
      country: encodeURIComponent(country ?? ''),
      category: encodeURIComponent(category), sort,
    }
    const length = Object.entries(params).reduce((sum, [key, val]) =>
      sum + key.length + encodeURIComponent(val).length + 2, '/places?view=map&'.length)
    return length <= 6000 ? params : null
  } catch { return null }
}
