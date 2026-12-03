import { HOME_QUICK_ACTIONS } from '@/components/home/HomeQuickActions.native'

// #3573: «Случайный маршрут» — не первый план. На native главной он живёт в строке
// «Нет идей?» под быстрым подбором (`HomeInspirationSections`), а не в быстрых действиях.
describe('HomeQuickActions (native)', () => {
  it('не дублирует «Случайный маршрут» из блока «Нет идей?»', () => {
    expect(HOME_QUICK_ACTIONS.map((action) => action.route)).toEqual(['/map', '/places', '/quests'])
  })
})
