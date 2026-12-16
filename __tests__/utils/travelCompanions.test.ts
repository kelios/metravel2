import { travelCompanionIds, travelCompanionKinds } from '@/utils/travelCompanions'

describe('public companion IDs (#4250, #4251)', () => {
  it.each([3, 4, 5, 8])('maps child group %i to one child icon', id => {
    expect(travelCompanionKinds([id])).toEqual({ dog: false, child: true })
  })

  it('keeps the two independent signals and deduplicates IDs', () => {
    expect(travelCompanionKinds([9])).toEqual({ dog: true, child: false })
    expect(travelCompanionKinds([8, 3, 8, 9, 9, 10])).toEqual({ dog: true, child: true })
    expect(travelCompanionIds(['9', 9, '4', 10])).toEqual([9, 4])
  })

  it('ignores unknown, absent, malformed, translated and cat data', () => {
    for (const value of [undefined, null, [], 9, [10], [0, 1, 2, 6, 7, 11], ['dog', 'Собака', '09', { name: 'child' }]]) {
      expect(travelCompanionKinds(value)).toEqual({ dog: false, child: false })
    }
  })
})
