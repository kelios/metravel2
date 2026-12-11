import { buildActiveConditionChips } from '@/components/listTravel/ListTravelBase.helpers'
import { getDistanceSortLabel } from '@/components/listTravel/utils/sortings'

// #3567: «Ближе…» всегда называет точку отсчёта.
describe('distance sort label', () => {
  it('names the chosen city, the user, or the server default explicitly', () => {
    expect(getDistanceSortLabel({ kind: 'city', name: 'Kraków' })).toBe('Ближе · Kraków')
    expect(getDistanceSortLabel({ kind: 'user' })).toBe('Ближе ко мне')
    expect(getDistanceSortLabel(null)).toBe('Ближе к Минску')
  })

  // #3918: сортировку показывает переключатель тулбара; чипа условия у неё нет.
  it('does not duplicate the sort as an active condition chip', () => {
    const chips = buildActiveConditionChips({
      debSearch: 'Татры',
      filter: { sort: 'distance' } as any,
      onSelect: jest.fn(),
      setSearch: jest.fn(),
    })
    expect(chips.find((chip) => chip.key === 'sort')).toBeUndefined()
    expect(chips.map((chip) => chip.key)).toEqual(['search'])
  })
})
