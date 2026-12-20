import { articleSlotLineWords, articleSlotSource } from '@/components/games/slot/articleSlotSource'

describe('does the article have activities — without a request (#4275)', () => {
  it('an article outside the first release with no catalog activities has no block', () => {
    expect(articleSlotSource({ id: 42 })).toBeNull()
    expect(articleSlotSource({ id: 42, activities_count: 0 })).toBeNull()
  })

  it('an article of the first release has a block while the catalog count is still zero', () => {
    expect(articleSlotSource({ id: 201, activities_count: 0 })).toEqual({
      travelId: 201, catalogCount: 0, firstRelease: ['coloring', 'route-tasks'],
    })
    expect(articleSlotSource({ id: 133 })?.firstRelease).toEqual(['coloring'])
  })

  it('catalog activities bound to the article open the block', () => {
    expect(articleSlotSource({ id: 42, activities_count: 2 })).toEqual({ travelId: 42, catalogCount: 2, firstRelease: [] })
  })

  it.each([[-1], [1.5], ['3'], [null], [Number.NaN]])('ignores a malformed count %p', (count) => {
    expect(articleSlotSource({ id: 42, activities_count: count })).toBeNull()
  })

  it.each([[undefined], [null], [{}], [{ id: 0 }], [{ id: 'abc' }]])('has no block without an article id: %p', (travel) => {
    expect(articleSlotSource(travel as never)).toBeNull()
  })

  it('reads a numeric id that arrived as a string', () => {
    expect(articleSlotSource({ id: '201' })?.travelId).toBe(201)
  })
})

describe('what the entry line lists before the block is loaded (#4275)', () => {
  it('names the kinds of the first release and the city quest', () => {
    const source = articleSlotSource({ id: 201 })!
    expect(articleSlotLineWords(source, true)).toEqual(['coloring', 'route-tasks', 'quest'])
    expect(articleSlotLineWords(source, false)).toEqual(['coloring', 'route-tasks'])
  })

  it('says «games» when only the number of catalog activities is known', () => {
    expect(articleSlotLineWords(articleSlotSource({ id: 42, activities_count: 3 })!, false)).toEqual(['games'])
  })

  it('does not add «games» to an article of the first release once its activities are in the catalog', () => {
    expect(articleSlotLineWords(articleSlotSource({ id: 133, activities_count: 1 })!, false)).toEqual(['coloring'])
  })
})
