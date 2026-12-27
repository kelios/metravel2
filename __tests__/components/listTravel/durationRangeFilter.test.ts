import { normalizeDurationRange } from '@/utils/catalogDurationRange'
import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel'
import { buildTravelQueryParams } from '@/utils/filterQuery'
import { buildFacetCounts, buildTravelFilterGroups, catalogFacetVisibility } from '@/components/listTravel/utils/filterGroups'
import { applyCatalogStateToSearchParams } from '@/components/listTravel/utils/catalogUrlQuery'
import { sanitizeCatalogFilter } from '@/components/listTravel/planning/catalogPlanning'
import { TRAVEL_LIST_FILTER_PARAM_KEYS } from '@/utils/travelListPreload'

const rows = [{id:'2-3',count:3},{id:'4-7',count:1},{id:'8-plus',count:0},{id:'unknown',count:8}]
it('sends exact backend range codes alongside country/transport and restores URL/preset', () => {
  const filter = buildListTravelInitialFilter({duration_range:'unknown,4-7,invalid',countries:'1',transports:'2'})!
  expect(filter.duration_range).toEqual(['4-7','unknown'])
  expect(buildTravelQueryParams(filter)).toMatchObject({duration_range:['4-7','unknown'],countries:[1],transports:[2],publish:1,moderation:1})
  expect(sanitizeCatalogFilter(filter).duration_range).toEqual(['4-7','unknown'])
  const url = new URLSearchParams('duration_range=2-3')
  applyCatalogStateToSearchParams(url,{filter,search:''})
  expect(url.get('duration_range')).toBe('4-7,unknown')
  applyCatalogStateToSearchParams(url,{filter:{},search:''})
  expect(url.has('duration_range')).toBe(false)
  expect(TRAVEL_LIST_FILTER_PARAM_KEYS).toContain('duration_range')
})
it('uses authoritative facet counts only and distinguishes unknown from eight-plus', () => {
  expect(normalizeDurationRange([8,'8','8+','null'])).toEqual([])
  const group = (input:unknown[]) => buildTravelFilterGroups({showDurationRangeFilter:true,facetCounts:buildFacetCounts({duration_range:input})}).find(g=>g.key==='duration_range')
  expect(group(rows)?.options.map(o=>[o.id,o.count])).toEqual(rows.map(r=>[r.id,r.count]))
  expect(group(rows.slice(0,3))).toBeUndefined()
  expect(group([...rows.slice(0,3),{id:'unknown',count:null}])).toBeUndefined()
})

it('offers the same ranges under the same country, without exposing other search-only groups (#5474)', () => {
  const facetCounts = buildFacetCounts({ duration_range: rows })
  const groups = (isTravelBy: boolean, isPublicCatalog = true) => buildTravelFilterGroups({
    ...catalogFacetVisibility({ isPublicCatalog, isTravelBy, isSiteSearch: !isTravelBy }),
    hideCountries: isTravelBy, facetCounts,
  }).find(group => group.key === 'duration_range')
  expect(groups(true)?.options.map(option => option.id)).toEqual(rows.map(row => row.id))
  expect(groups(true)).toEqual(groups(false))
  expect(groups(true, false)).toBeUndefined()
  expect(catalogFacetVisibility({ isPublicCatalog: true, isTravelBy: true, isSiteSearch: false }))
    .toMatchObject({ showContentLocaleFilter: false, showVerifiedTrackFilter: false })
  const params = new URLSearchParams('duration_range=2-3,8-plus&transports=1')
  const restored = buildListTravelInitialFilter(Object.fromEntries(params.entries()))!
  expect(buildTravelQueryParams(restored, { isTravelBy: true })).toMatchObject({
    duration_range: ['2-3', '8-plus'], countries: [3], transports: [1],
  })
  applyCatalogStateToSearchParams(params, { filter: {}, search: '' })
  expect(params.toString()).toBe('')
  expect(buildTravelQueryParams({}, { isTravelBy: true })).toEqual({ publish: 1, moderation: 1, countries: [3] })
})
