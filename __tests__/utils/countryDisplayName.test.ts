import { countryDisplayName, localizeCountryNameList } from '@/utils/countryDisplayName'

const poland = { country_id: 160, title_ru: 'Польша', country_code: 'pl' }
const belarus = { country_id: 3, title_ru: 'Беларусь', country_code: 'BY' }

describe('countryDisplayName', () => {
  it('keeps the Russian source name', () => {
    expect(countryDisplayName(poland, 'ru')).toBe('Польша')
    expect(countryDisplayName(belarus, 'ru')).toBe('Беларусь')
  })

  it('labels other locales from the ISO code', () => {
    expect(countryDisplayName(poland, 'en')).toBe('Poland')
    expect(countryDisplayName(belarus, 'en')).toBe('Belarus')
    expect(countryDisplayName(poland, 'pl')).toBe('Polska')
    expect(countryDisplayName(belarus, 'uk')).toBe('Білорусь')
  })

  it('falls back to the source name when the code is missing or invalid', () => {
    expect(countryDisplayName({ title_ru: 'Польша' }, 'en')).toBe('Польша')
    expect(countryDisplayName({ title_ru: 'Польша', country_code: 'PL,DE' }, 'en')).toBe('Польша')
    expect(countryDisplayName({ title_ru: 'Польша', country_code: null }, 'en')).toBe('Польша')
  })

  it('localizes a card country list without changing unknown names', () => {
    expect(localizeCountryNameList('Польша, Беларусь', [poland, belarus], 'en')).toBe('Poland, Belarus')
    expect(localizeCountryNameList('Польша, Неизвестная', [poland, belarus], 'en')).toBe('Poland, Неизвестная')
    expect(localizeCountryNameList('Польша', [poland], 'ru')).toBe('Польша')
  })
})
