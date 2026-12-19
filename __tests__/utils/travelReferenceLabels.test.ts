import { travelCountryLabel, travelMonthLabel } from '@/utils/travelReferenceLabels'
import { localizeTravelPointCategoryLabel, travelPointDisplayCategoryNames, travelPointReferenceCategoryIds } from '@/utils/travelPointReferenceLabels'

it('uses the display locale for a recognized reference month and single country', () => {
  expect(travelMonthLabel('Март', 'en')).toBe('March')
  expect(travelCountryLabel('Польша', 'pl', 'en')).toBe('Poland')
  expect(travelMonthLabel('Март', 'ru')).toBe('Март')
  expect(travelCountryLabel('Польша', 'pl', 'ru')).toBe('Польша')
  expect(travelMonthLabel('Весенние выходные', 'en')).toBe('Весенние выходные')
  expect(travelCountryLabel('Польша, Беларусь', 'pl', 'en')).toBe('Польша, Беларусь')
})

it('only replaces exact unambiguous reference names using stable dictionary IDs', () => {
  const ids = new Map([['парковка', ['91']], ['усадьба', ['136']], ['спорное', ['1', '2']]])
  const names = new Map([['91', 'Car park'], ['136', 'Manor house'], ['1', 'Ambiguous']])
  expect(localizeTravelPointCategoryLabel('Парковка, Усадьба, Замок Радзивиллов, Спорное', ids, names))
    .toBe('Car park, Manor house, Замок Радзивиллов, Спорное')
})

it('prefers explicit stable category IDs and does not reverse-guess when IDs are missing in the dictionary', () => {
  const ids = new Map([['парковка', ['91']], ['спорное', ['1', '2']]])
  const names = new Map([['91', 'Car park'], ['136', 'Manor house'], ['1', 'Trusted type']])
  const label = (name: string, point: Parameters<typeof travelPointReferenceCategoryIds>[0]) =>
    localizeTravelPointCategoryLabel(name, ids, names, travelPointReferenceCategoryIds(point))
  expect(label('Парковка', { categoryIds: [136] })).toBe('Manor house')
  expect(label('Парковка', { categoryName: { name: 'Парковка', id: 999 } })).toBe('Парковка')
  expect(label('Спорное', { categories: [{ id: 1, name: 'Спорное' }] })).toBe('Trusted type')
  expect(label('Спорное', {})).toBe('Спорное')
  expect(label('Парковка, Авторская подпись', { categoryIds: [91] })).toBe('Парковка, Авторская подпись')
})

it('ignores conflicting, absent and placeholder dictionary names for stable IDs', () => {
  const names = travelPointDisplayCategoryNames([
    { id: '91', name: 'Car park' }, { id: '91', name: 'Other' },
    { id: '136', name: 'Manor house' }, { id: '58', name: '58' },
    { id: '3', name: '' },
  ])
  expect(localizeTravelPointCategoryLabel('Исходное', new Map(), names, ['91'])).toBe('Исходное')
  expect(localizeTravelPointCategoryLabel('Исходное', new Map(), names, ['58'])).toBe('Исходное')
  expect(localizeTravelPointCategoryLabel('Исходное', new Map(), names, ['136'])).toBe('Manor house')
})
