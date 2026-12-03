import { buildActiveConditionChips } from '@/components/listTravel/ListTravelBase.helpers'
import { getDistanceSortLabel } from '@/components/listTravel/utils/sortings'

// #3567: «Ближе…» всегда называет точку отсчёта.
describe('distance sort label', () => {
  it('names the chosen city, the user, or the server default explicitly', () => {
    expect(getDistanceSortLabel({ kind: 'city', name: 'Kraków' })).toBe('Ближе · Kraków')
    expect(getDistanceSortLabel({ kind: 'user' })).toBe('Ближе ко мне')
    expect(getDistanceSortLabel(null)).toBe('Ближе к Минску')
  })

  it('sort condition chip uses the same origin-aware label', () => {
    const chips = buildActiveConditionChips({
      debSearch: '',
      filter: { sort: 'distance' } as any,
      onSelect: jest.fn(),
      setSearch: jest.fn(),
      distanceSortLabel: getDistanceSortLabel({ kind: 'city', name: 'Kraków' }),
    })
    expect(chips.find((chip) => chip.key === 'sort')?.label).toContain('Ближе · Kraków')
  })
})
