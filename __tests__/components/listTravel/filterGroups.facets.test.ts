import { buildTravelFilterGroups } from '@/components/listTravel/utils/filterGroups'
import type { FilterOptions } from '@/components/listTravel/utils/listTravelTypes'

const options = {
  categories: [
    { id: '1', name: 'Food' },
    { id: '2', name: 'Природа' },
  ],
  sortings: [{ id: 'newest', name: 'Сначала новые' }],
} as FilterOptions

const counts = {
  categories: new Map([
    ['1', 0],
    ['2', 4],
  ]),
}

describe('buildTravelFilterGroups facet timing (#3639)', () => {
  it('keeps zero-count categories out of the settled list unless they are selected', () => {
    const hidden = buildTravelFilterGroups({ options, facetCounts: counts, hideCountries: true })
    expect(hidden.find((group) => group.key === 'categories')?.options.map((option) => option.name)).toEqual(['Природа'])

    const selected = buildTravelFilterGroups({
      options,
      facetCounts: counts,
      hideCountries: true,
      selectedFilters: { categories: ['1'] },
    })
    expect(selected.find((group) => group.key === 'categories')?.options.map((option) => option.name)).toEqual(['Food', 'Природа'])
  })

  it('shows the dictionary country label instead of the stored Russian name', () => {
    const groups = buildTravelFilterGroups({
      options: {
        countries: [{ country_id: 3, title_ru: 'Беларусь', country_code: 'BY' }],
      } as FilterOptions,
      countryLabel: (country) => (country.country_code === 'BY' ? 'Belarus' : country.title_ru || ''),
    })
    expect(groups.find((group) => group.key === 'countries')?.options.map((option) => option.name)).toEqual(['Belarus'])
  })

  it('does not paint the dictionary while facet counts are still pending', () => {
    const groups = buildTravelFilterGroups({
      options,
      facetCounts: {},
      facetCountsPending: true,
      hideCountries: true,
      includeSort: true,
    })
    expect(groups.find((group) => group.key === 'categories')?.options).toEqual([])
    expect(groups.find((group) => group.key === 'sort')?.options.map((option) => option.id)).toContain('newest')
  })

  // #4304: группы, которым нужен ответ, вставлялись после него и двигали колонку фильтров.
  it('keeps the places of answer-only groups until the counts arrive', () => {
    const build = (facetCountsPending: boolean) => buildTravelFilterGroups({
      options, facetCounts: {}, facetCountsPending,
      showContentLocaleFilter: true, showDurationRangeFilter: true, showVerifiedTrackFilter: true,
    })
    const answerOnly = ['content_locale', 'duration_range', 'has_verified_track']
    const pending = build(true).filter((group) => answerOnly.includes(group.key))

    expect(pending.map((group) => group.key)).toEqual(answerOnly)
    expect(pending.every((group) => group.options.length === 0)).toBe(true)
    // Ответ без этих значений по-прежнему убирает группу.
    expect(build(false).some((group) => answerOnly.includes(group.key))).toBe(false)
  })
})
