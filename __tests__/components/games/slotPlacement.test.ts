import { questSlotPlacement, SLOT_PLACEMENTS, slotTarget } from '@/components/games/slot/slotPlacement'

describe('the context of the activities block (#4278, #4281, #4282)', () => {
  it('builds only identifiers the backend accepts (normalize_target_id)', () => {
    expect(slotTarget('quest', 'minsk-1')).toEqual({ type: 'quest', id: 'minsk-1' })
    expect(slotTarget('quest', 'krakow_kids-dragon')).toEqual({ type: 'quest', id: 'krakow_kids-dragon' })
    expect(slotTarget('quest', 'minsk/1')).toBeNull()
    expect(slotTarget('quest', undefined)).toBeNull()

    expect(slotTarget('city', '0012')).toEqual({ type: 'city', id: '12' })
    expect(slotTarget('city', 4)).toEqual({ type: 'city', id: '4' })
    expect(slotTarget('city', '0')).toBeNull()
    expect(slotTarget('city', 'minsk')).toBeNull()
    expect(slotTarget('trip', 77)).toEqual({ type: 'trip', id: '77' })
    expect(slotTarget('trip', 1.5)).toBeNull()

    // Место — только UUID: числовой id маркера карты бэкенд отклонил бы 400.
    expect(slotTarget('place', 'A1B2C3D4-0000-4000-8000-00000000000F'))
      .toEqual({ type: 'place', id: 'a1b2c3d4-0000-4000-8000-00000000000f' })
    expect(slotTarget('place', 'a1b2c3d4000040008000000000000000'))
      .toEqual({ type: 'place', id: 'a1b2c3d4-0000-4000-8000-000000000000' })
    expect(slotTarget('place', 123)).toBeNull()
    expect(slotTarget('place', 'travel-address:5')).toBeNull()
  })

  it('shows the quest block only before the start and on a counted finale, never during the walk', () => {
    expect(questSlotPlacement({ stepId: 'intro', finaleShown: false, questCompleted: false })).toBe('quest_page')
    // Регресс: любой шаг маршрута после интро — прохождение, блока нет.
    expect(questSlotPlacement({ stepId: '1-lions', finaleShown: false, questCompleted: false })).toBeNull()
    expect(questSlotPlacement({ stepId: '5-castle', finaleShown: false, questCompleted: true })).toBeNull()
    expect(questSlotPlacement({ stepId: undefined, finaleShown: false, questCompleted: false })).toBeNull()
    expect(questSlotPlacement({ stepId: null, finaleShown: true, questCompleted: true })).toBe('quest_finale')
    // Частичный финал ведёт к пропущенным точкам, а не к играм.
    expect(questSlotPlacement({ stepId: null, finaleShown: true, questCompleted: false })).toBeNull()
    expect(questSlotPlacement({ stepId: 'intro', finaleShown: true, questCompleted: false })).toBeNull()
  })

  it('adds sets without a binding only in the planner and links back to the article only from the article', () => {
    const universal = Object.entries(SLOT_PLACEMENTS).filter(([, rule]) => rule.universal).map(([placement]) => placement)
    expect(universal).toEqual(['trip_kit'])
    expect(SLOT_PLACEMENTS.article_bottom.entry).toBe('article')
    expect(Object.entries(SLOT_PLACEMENTS).filter(([, rule]) => rule.entry === 'slot').map(([placement]) => placement))
      .toEqual(['quest_page', 'quest_finale', 'city_landing', 'place_card', 'trip_kit'])
    expect(SLOT_PLACEMENTS.place_card.surface).toBe('place')
    expect(SLOT_PLACEMENTS.city_landing.surface).toBe('quest-city')
  })
})
