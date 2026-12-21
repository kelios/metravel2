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

describe('regionDisplayName (#4449)', () => {
  // Кэш движка — на модуль, поэтому каждый случай грузит модуль заново.
  const load = () => {
    let mod!: typeof import('@/utils/countryDisplayName')
    jest.isolateModules(() => {
      mod = require('@/utils/countryDisplayName')
    })
    return mod
  }

  it('names the region in the given locale', () => {
    expect(load().regionDisplayName('PL', 'en')).toBe('Poland')
    expect(load().regionDisplayName('PL', 'pl')).toBe('Polska')
  })

  it('returns null instead of the bare code without Intl.DisplayNames (Android Hermes)', () => {
    const intl = Intl as { DisplayNames?: typeof Intl.DisplayNames }
    const displayNames = intl.DisplayNames
    delete intl.DisplayNames
    try {
      expect(load().regionDisplayName('PL', 'pl')).toBeNull()
    } finally {
      intl.DisplayNames = displayNames
    }
  })

  it('returns null when the engine only echoes the code back', () => {
    expect(load().regionDisplayName('XQ', 'en')).toBeNull()
  })
})
