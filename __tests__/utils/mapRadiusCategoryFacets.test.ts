import { buildMapRadiusQuery } from '@/utils/mapRadiusQuery'
import { decodeMapRadiusCategoryFacets, radiusCategoryCount } from '@/utils/mapRadiusCategoryFacets'
import { normalizeTravelsForMapPayload } from '@/api/map/pointAdapters'

it('opts in on the first shared preload/query page only; later pages remain ordinary', () => {
  const filter = { lat:53.9, lng:27.5, radius:50, categoryTravelAddress:[7], query:'castle' }
  const first = new URLSearchParams(buildMapRadiusQuery(0,30,filter))
  const second = new URLSearchParams(buildMapRadiusQuery(1,30,filter))
  expect(first.get('include_facets')).toBe('1')
  expect(second.has('include_facets')).toBe(false)
  expect(first.get('where')).toBe(second.get('where'))
})

it('only verified complete ID counts replace loaded counts; malformed/absent leave the partial label', () => {
  const facets = decodeMapRadiusCategoryFacets([{ category_id:7, count:121 }, { category_id:8, count:12 }])
  expect(radiusCategoryCount(facets, 7, 30)).toBe(121)
  expect(radiusCategoryCount(facets, 9, 3)).toBe(0)
  expect(radiusCategoryCount(facets, 'name', 3)).toBeUndefined()
  expect(radiusCategoryCount(undefined, 7, 30)).toBe(30)
  expect(decodeMapRadiusCategoryFacets([{ category_id:7, count:1 }, { category_id:7, count:2 }])).toBeUndefined()
  expect(decodeMapRadiusCategoryFacets([{ category_id:'7', count:1 }])).toBeUndefined()
  expect(decodeMapRadiusCategoryFacets([{ category_id:7, count:-1 }])).toBeUndefined()
  expect(decodeMapRadiusCategoryFacets([])).toEqual({})
})

it('facet metadata and total do not become marker rows in the established normalizer', () => {
  const result = normalizeTravelsForMapPayload({ count:121, results:[{ id:1, coord:'53.9,27.5' }],
    category_facets:[{ category_id:7, count:121 }] })
  expect(Object.values(result)).toHaveLength(1)
  expect(result).toHaveProperty('__categoryFacets', { '7':121 })
  expect(result).toHaveProperty('__total', 121)
})
