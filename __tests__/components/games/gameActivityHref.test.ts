import { gameActivityHref } from '@/components/games/gameActivityHref'

it('builds the own address /games/<slug> for every kind (#4272)', () => {
  expect(gameActivityHref({ id: 'quiz-poland' })).toBe('/games/quiz-poland')
  expect(gameActivityHref({ id: 'gorodskie-sledopyty' })).toBe('/games/gorodskie-sledopyty')
  expect(gameActivityHref({ id: 'raskraska-belarus-polsha' })).toBe('/games/raskraska-belarus-polsha')
  expect(gameActivityHref({ id: 'nesvizh-mir-observations' })).toBe('/games/nesvizh-mir-observations')
})

it('carries the entry source in the address, not in the canonical path', () => {
  expect(gameActivityHref({ id: 'quiz-world' }, { source: 'catalog' })).toBe('/games/quiz-world?from=catalog')
  expect(gameActivityHref({ id: 'raskraska-nesvizh' }, { source: 'article', travelSlug: 'nesvizh' }))
    .toBe('/games/raskraska-nesvizh?from=article&travel=nesvizh')
  expect(gameActivityHref({ id: 'raskraska-nesvizh' }, { source: 'article', travelSlug: null })).toBe('/games/raskraska-nesvizh?from=article')
  // Блок занятий другой поверхности: источник `slot` серверного счётчика.
  expect(gameActivityHref({ id: 'quiz-poland' }, { source: 'slot' })).toBe('/games/quiz-poland?from=slot')
})

it('gives no own page to an activity whose id is not an address: the link leads to the catalog', () => {
  // Будущая игра манифеста без строки в таблице первого выпуска и с зарезервированным id.
  expect(gameActivityHref({ id: 'family' })).toBe('/games')
  expect(gameActivityHref({ id: 'Bad_Id' }, { source: 'catalog' })).toBe('/games')
})
