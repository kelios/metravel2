/** @jest-environment node */
const [quest] = require('../../scripts/krakow-dragon-quest-data')

it('uses the calculated full-route distance rather than a stale number in the Wawel intro', () => {
  expect(quest.quest_id).toBe('krakow-dragon')
  expect(quest.intro.story).not.toContain('двух с половиной километров')
  expect(quest.intro.story).toContain('На карте указана ориентировочная длина маршрута со всеми точками.')
  expect(quest.steps.some((step: { point_role: string }) => step.point_role === 'optional')).toBe(true)
})
