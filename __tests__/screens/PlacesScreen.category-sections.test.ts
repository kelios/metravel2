import {
  getPlacesCategorySections,
  placesCategoryDisplayLabel,
  placesCategoryFocusLocation,
  placesCategoryFocusStage,
  placesCategorySourceQualifier,
} from '@/screens/tabs/PlacesScreen.helpers'

const facets = [
  { id: 148, name: 'Browar', count: 8 },
  { id: 98, name: 'Browar', count: 1 },
  { id: 29, name: 'Hotel', count: 42 },
  { id: 87, name: 'Hotel', count: 12 },
  { id: 143, name: 'Kaplica', count: 39 },
  { id: 199, name: 'Kaplica', count: 10 },
  { id: 11, name: 'Wieża', count: 42 },
  { id: 200, name: 'Wieża', count: 3 },
]
const label = (name: string, value: string, locale = 'pl') =>
  placesCategoryDisplayLabel(name, placesCategorySourceQualifier(locale, value, name))

it('disambiguates exact public translated name and ID pairs without changing canonical facets', () => {
  expect(facets.map((facet) => label(facet.name, String(facet.id)))).toEqual([
    'Browar (Бровар)', 'Browar (Пивоварня)', 'Hotel (Гостиница)', 'Hotel (Отель)',
    'Kaplica (Часовня)', 'Kaplica (Каплица)', 'Wieża (Башня)', 'Wieża (Вежа)',
  ])
  expect(label('Browar rzemieślniczy', '148')).toBe('Browar rzemieślniczy')
  expect(label('Browar', '321')).toBe('Browar')
  expect(label('toString', '148')).toBe('toString')
  expect(label('Бровар', '148', 'ru')).toBe('Бровар')
  expect(facets.slice(0, 2).map(({ id, count }) => ({ id, count }))).toEqual([
    { id: 148, count: 8 }, { id: 98, count: 1 },
  ])
})

it('preserves selected count, distinguishes no matches, and finds both the display term and original aliases', () => {
  const active = ['98']
  expect(getPlacesCategorySections(facets, 'xyz_nie_ma_06', active, undefined, 'pl'))
    .toEqual({ pinned: [facets[1]], matchCount: 0, matches: [] })
  expect(getPlacesCategorySections(facets, 'Browar', active, undefined, 'pl'))
    .toEqual({ pinned: [facets[1]], matchCount: 2, matches: [facets[0]] })
  expect(getPlacesCategorySections(facets, 'пИвОварня', active, undefined, 'pl'))
    .toEqual({ pinned: [facets[1]], matchCount: 1, matches: [] })
  expect(getPlacesCategorySections(facets, 'бровар', active, undefined, 'pl'))
    .toEqual({ pinned: [facets[1]], matchCount: 1, matches: [facets[0]] })
})

it('counts an exact out-of-scope active dictionary label as already selected, never as a new option', () => {
  const fallbacks = new Map([['98', 'Browar']])
  expect(getPlacesCategorySections([], 'Пивоварня', ['98', '98'], fallbacks, 'pl')).toEqual({
    pinned: [{ id: 98, name: 'Browar', count: 0 }], matchCount: 1, matches: [],
  })
  expect(getPlacesCategorySections([], 'Browar', ['98'], fallbacks, 'pl').matchCount).toBe(1)
  expect(getPlacesCategorySections([], 'Browar (Пивоварня)', ['98'], fallbacks, 'pl').matchCount).toBe(1)
  expect(getPlacesCategorySections([], 'Brow', ['98'], fallbacks, 'pl').matchCount).toBe(0)
  expect(getPlacesCategorySections([], 'xyz', ['98'], fallbacks, 'pl').matchCount).toBe(0)
  expect(getPlacesCategorySections(facets, 'Browar', ['98'], fallbacks, 'pl').matchCount).toBe(2)
})


it('accepts only the captured Places filter scope and its exact expected category commit', () => {
  const snapshot = (search: string, pathname = '/places', hash = '') =>
    placesCategoryFocusLocation({ pathname, search, hash })
  const before = snapshot('?category=148%2C98&sort=rating&country=PL&q=piwo')
  expect(placesCategoryFocusStage(before, snapshot('?q=piwo&country=PL&sort=rating&category=98%2C148'), ['98']))
    .toBe('before')
  expect(placesCategoryFocusStage(before, snapshot('?country=PL&q=piwo&category=98&sort=rating'), ['98']))
    .toBe('committed')
  expect(placesCategoryFocusStage(before, snapshot('?country=PL&q=piwo&category=98%2C43&sort=rating'), ['98']))
    .toBe('other')
  expect(placesCategoryFocusStage(before, snapshot('?country=BY&q=piwo&category=98&sort=rating'), ['98']))
    .toBe('other')
  expect(placesCategoryFocusStage(before, snapshot('?country=PL&q=piwo&category=98&sort=rating', '/login'), ['98']))
    .toBe('other')
  expect(placesCategoryFocusStage(before, snapshot('?country=PL&q=piwo&category=98&sort=rating', '/places', '#main-content'), ['98']))
    .toBe('other')
  expect(placesCategoryFocusStage(before, snapshot('?country=PL&q=piwo&sort=rating'), []))
    .toBe('committed')
})
