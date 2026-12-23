import { buildFilterPath } from '@/components/home/homeHeroShared'
import { buildFilterPath as heroBuildFilterPath } from '@/components/home/homeHeroContent'

describe('shared home quick filter serializer', () => {
  it('uses the same function for hero and inspiration and keeps existing ID-list hrefs', () => {
    expect(heroBuildFilterPath).toBe(buildFilterPath)
    expect(buildFilterPath('/search', { categories: [21, 22, 2], countries: [113], sort: 'distance' }))
      .toBe('/search?categories=21,22,2&countries=113&sort=distance')
  })
  it('preserves zero, omits blanks and accepts a readonly list', () => {
    expect(buildFilterPath('/map', { radius: 0, month: [6, 7, 8] as const, empty: [], blanks: [' ', ''], none: undefined }))
      .toBe('/map?radius=0&month=6,7,8')
    expect(buildFilterPath('/search', { empty:' ', months:[] })).toBe('/search')
  })
  it('round-trips the comma-list encoding and reserved scalar characters without adding filters', () => {
    const path = buildFilterPath('/search', { categories: [' 1 ', '2,3'], search: 'Краков & Łódź+ #?', 'key&other': 'x=y' })
    const params = new URL(path, 'https://metravel.by').searchParams
    expect(params.get('categories')?.split(',')).toEqual(['1','2','3'])
    expect(params.get('search')).toBe('Краков & Łódź+ #?')
    expect(params.get('key&other')).toBe('x=y')
    expect(Array.from(params.keys())).toEqual(['categories','search','key&other'])
  })
})
