import {
  DEPARTURE_CITIES,
  POPULAR_LIMIT,
  matchDepartureCities,
  normalizeDepartureCityText,
  shortGeocoderCityLabel,
} from '@/utils/departureCities'

describe('departureCities (#3918)', () => {
  it('пустой ввод отдаёт первые популярные города, остальные находятся вводом', () => {
    expect(matchDepartureCities('').map((city) => city.id)).toEqual(
      DEPARTURE_CITIES.slice(0, POPULAR_LIMIT).map((city) => city.id),
    )
    expect(matchDepartureCities('Рига').map((city) => city.id)).toEqual(['riga'])
  })

  it('совпадает по началу названия на любом языке и без диакритики', () => {
    expect(matchDepartureCities('кра').map((city) => city.id)).toEqual(['krakow'])
    expect(matchDepartureCities('krakow').map((city) => city.id)).toEqual(['krakow'])
    expect(matchDepartureCities('Wilno').map((city) => city.id)).toEqual(['vilnius'])
    expect(matchDepartureCities('могилев').map((city) => city.id)).toEqual(['mogilev'])
    expect(matchDepartureCities('wroc').map((city) => city.id)).toEqual(['wroclaw'])
  })

  it('не совпадает с серединой слова и неизвестным городом', () => {
    expect(matchDepartureCities('ков')).toEqual([])
    expect(matchDepartureCities('Гиссен')).toEqual([])
  })

  it('нормализация сводит регистр, ё и польские буквы', () => {
    expect(normalizeDepartureCityText(' Łódź Ё ')).toBe('lodz е')
  })

  it('подпись геокодера — первое и последнее звено', () => {
    expect(
      shortGeocoderCityLabel('Krackow, Löcknitz-Penkun, Vorpommern-Greifswald, Мекленбург — Передняя Померания, 17329, Германия'),
    ).toBe('Krackow, Германия')
    expect(shortGeocoderCityLabel('Kraków')).toBe('Kraków')
    expect(shortGeocoderCityLabel(' , ')).toBe('')
  })
})
