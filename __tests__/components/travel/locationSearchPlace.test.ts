import type { AddressSearchResult } from '@/api/addressSearch'
import { toLocationSearchResult } from '@/components/travel/locationSearchPlace'
import { matchCountryId } from '@/utils/geocodeHelpers'

const hit = (extra: Partial<AddressSearchResult> = {}): AddressSearchResult => ({
  id: '0', label: 'Rynek Główny, Kraków, Polska', name: 'Rynek Główny', street: null, locality: 'Kraków',
  countryCode: 'PL', layer: 'street', category: 'highway=pedestrian', lat: 50.0617, lng: 19.9373, ...extra,
})
// Справочник `/api/countries/` на проде: только `country_id` и `title_ru` (21.12.2026).
const COUNTRIES = [{ country_id: 160, title_ru: 'Польша' }, { country_id: 3, title_ru: 'Беларусь' }]

describe('toLocationSearchResult (#4449)', () => {
  it('keeps the chosen object and takes the country name from the reverse geocode', () => {
    const place = toLocationSearchResult(hit(), { address: { country: 'Польша', country_code: 'pl' } })
    expect(place).toEqual({
      place_id: 'address-search:50.0617,19.9373',
      display_name: 'Rynek Główny, Kraków, Polska',
      lat: '50.0617',
      lon: '19.9373',
      name: 'Rynek Główny',
      address: { country: 'Польша', country_code: 'pl', city: 'Kraków' },
    })
    // Мастер и заметка сопоставляют страну со справочником без кодов — по имени.
    expect(matchCountryId(place.address?.country ?? '', COUNTRIES, place.address?.country_code)).toBe(160)
  })

  it('reads the BigDataCloud fallback shape of the reverse geocode', () => {
    const place = toLocationSearchResult(hit(), { countryName: 'Польша', countryCode: 'PL' })
    expect(place.address).toEqual({ country: 'Польша', country_code: 'pl', city: 'Kraków' })
  })

  it('does not invent a country when the reverse geocode has no answer', () => {
    const place = toLocationSearchResult(hit(), null)
    expect(place.address).toEqual({ country_code: 'pl', city: 'Kraków' })
    expect(matchCountryId(place.address?.country ?? '', COUNTRIES, place.address?.country_code)).toBeNull()
  })

  it('drops a neighbouring country name near a border instead of mixing two countries', () => {
    const place = toLocationSearchResult(hit(), { address: { country: 'Беларусь', country_code: 'by' } })
    expect(place.address).toEqual({ country_code: 'pl', city: 'Kraków' })
  })

  it('uses the reverse code when the suggestion has none', () => {
    const place = toLocationSearchResult(hit({ countryCode: null, locality: null }), { address: { country: 'Польша', country_code: 'pl' } })
    expect(place.address).toEqual({ country: 'Польша', country_code: 'pl' })
  })
})
