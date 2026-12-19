import { DEPARTURE_CITIES, normalizeDepartureCityText } from '@/utils/departureCities'
import { getQuickFilterLabel, type QuickFilterPreset } from './quickFilters'
import type { FilterState } from './listTravelTypes'

// Recognize only a known full city name followed by the exact localized filter
// label. Do not treat arbitrary free text, partial names or multiple cities as a place.
export function getDogSearchSuggestion(
  query: string,
  filter: FilterState,
  presets: QuickFilterPreset[] | undefined,
) {
  const dog = presets?.find(({ id }) => id === 'with_dog')
  if (dog?.where.kind !== 'ids' || dog.where.key !== 'companions' || filter.companions?.length) return null

  const label = getQuickFilterLabel(dog.id)
  const words = query.trim().split(/\s+/u)
  const suffixLength = label.trim().split(/\s+/u).length
  if (words.length <= suffixLength ||
      normalizeDepartureCityText(words.slice(-suffixLength).join(' ')) !== normalizeDepartureCityText(label)) return null

  const city = words.slice(0, -suffixLength).join(' ')
  const normalizedCity = normalizeDepartureCityText(city)
  const matches = DEPARTURE_CITIES.filter(({ name, aliases }) =>
    [name, ...aliases].some((value) => normalizeDepartureCityText(value) === normalizedCity))
  if (matches.length !== 1) return null

  return { city, label, companions: dog.where.ids }
}
