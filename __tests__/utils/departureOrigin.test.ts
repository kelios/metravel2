import {
  applyDepartureOriginToSearchParams,
  departureOriginNameFromLabel,
  isSameDepartureOrigin,
  normalizeDepartureOrigin,
  readDepartureOriginFromParams,
} from '@/utils/departureOrigin'

const KRAKOW = { name: 'Kraków', lat: 50.06143, lng: 19.93658 }

describe('departureOrigin (#3567)', () => {
  it('ссылка воспроизводит выбранный город', () => {
    const params = new URLSearchParams('countries=160&page=2')
    expect(applyDepartureOriginToSearchParams(params, KRAKOW)).toBe(true)
    expect(params.get('from')).toBe('Kraków')
    expect(readDepartureOriginFromParams(new URLSearchParams(params.toString()))).toEqual(KRAKOW)
    expect(params.get('countries')).toBe('160')
  })

  it('повторная запись того же города адрес не меняет', () => {
    const params = new URLSearchParams()
    applyDepartureOriginToSearchParams(params, KRAKOW)
    expect(applyDepartureOriginToSearchParams(params, KRAKOW)).toBe(false)
  })

  it('снятие выбора убирает все три ключа и не трогает остальные', () => {
    const params = new URLSearchParams('from=Krak%C3%B3w&from_lat=50.06&from_lng=19.93&sort=distance')
    expect(applyDepartureOriginToSearchParams(params, null)).toBe(true)
    expect(params.toString()).toBe('sort=distance')
  })

  it('без координат или с мусором город не принимается', () => {
    expect(readDepartureOriginFromParams({ from: 'Kraków' })).toBeNull()
    expect(readDepartureOriginFromParams({ from: 'Kraków', from_lat: '95', from_lng: '19' })).toBeNull()
    expect(readDepartureOriginFromParams({ from: '', from_lat: '50', from_lng: '19' })).toBeNull()
    expect(normalizeDepartureOrigin('Kraków')).toBeNull()
  })

  it('читает объект параметров роутера', () => {
    expect(readDepartureOriginFromParams({ from: ['Kraków'], from_lat: '50.06143', from_lng: '19.93658' })).toEqual(KRAKOW)
  })

  it('короткое имя из подписи геокодера', () => {
    expect(departureOriginNameFromLabel('Kraków, województwo małopolskie, Polska')).toBe('Kraków')
  })

  it('сравнение городов', () => {
    expect(isSameDepartureOrigin(KRAKOW, { ...KRAKOW })).toBe(true)
    expect(isSameDepartureOrigin(KRAKOW, null)).toBe(false)
    expect(isSameDepartureOrigin(null, null)).toBe(true)
  })
})
