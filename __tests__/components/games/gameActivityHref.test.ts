import { gameActivityHref } from '@/components/games/gameActivityHref'

it('opens a quiz by the id of the first release, or by its catalog id when it has none', () => {
  expect(gameActivityHref({ kind: 'quiz', id: 'quiz-poland', legacyId: 'poland' })).toBe('/games?quiz=poland')
  expect(gameActivityHref({ kind: 'quiz', id: 'new-quiz', legacyId: '' })).toBe('/games?quiz=new-quiz')
})

it('sends every other kind to the catalog until activities have their own pages (#4272)', () => {
  expect(gameActivityHref({ kind: 'deck', id: 'gorodskie-sledopyty', legacyId: 'kids' })).toBe('/games')
  expect(gameActivityHref({ kind: 'coloring', id: 'book', legacyId: 'book' })).toBe('/games')
  expect(gameActivityHref({ kind: 'route-tasks', id: 'route', legacyId: 'route' })).toBe('/games')
})
