import { useCountryDictionary } from '@/components/listTravel/useCountryDictionary'

/** A direct home entry has no catalog filter owner. Visible home sections
 * share a country-only request, with no request for Russian metadata. */
export function HomeCountryDictionaryLoader() {
  useCountryDictionary(true)
  return null
}
