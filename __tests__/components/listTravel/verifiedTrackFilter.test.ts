import { hasVerifiedTrackBadge, verifiedTrackWhere } from '@/utils/catalogVerifiedTrack'
import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel'
import { buildTravelQueryParams } from '@/utils/filterQuery'
import { buildFacetCounts, buildTravelFilterGroups } from '@/components/listTravel/utils/filterGroups'
import { applyCatalogStateToSearchParams } from '@/components/listTravel/utils/catalogUrlQuery'
import { sanitizeCatalogFilter } from '@/components/listTravel/planning/catalogPlanning'
import { TRAVEL_LIST_FILTER_PARAM_KEYS } from '@/utils/travelListPreload'
import { normalizeTravelItem } from '@/api/travelsNormalize'

const rows = [{id:'true',count:3},{id:'false',count:8},{id:'unknown',count:2}]
it.each([['true',true],['false',false],['unknown','unknown']])('uses actual backend condition %s, combines and round trips URL', (id,value) => {
  const filter = buildListTravelInitialFilter({has_verified_track:id as string,countries:'3',transports:'2'})!
  expect(filter.has_verified_track).toBe(id)
  expect(buildTravelQueryParams(filter)).toMatchObject({has_verified_track:value,countries:[3],transports:[2],publish:1,moderation:1})
  expect(sanitizeCatalogFilter(filter).has_verified_track).toBe(id)
  const url = new URLSearchParams()
  applyCatalogStateToSearchParams(url,{filter,search:'q'})
  expect(url.get('has_verified_track')).toBe(id)
  applyCatalogStateToSearchParams(url,{filter:{},search:''})
  expect(url.has('has_verified_track')).toBe(false)
  expect(TRAVEL_LIST_FILTER_PARAM_KEYS).toContain('has_verified_track')
})
it('strict authoritative tri-state facets; no inferred positive badge from string or point file count', () => {
  const group=(input:unknown[])=>buildTravelFilterGroups({showVerifiedTrackFilter:true,facetCounts:buildFacetCounts({has_verified_track:input})}).find(g=>g.key==='has_verified_track')
  expect(group(rows)?.options.map(o=>[o.id,o.count])).toEqual(rows.map(r=>[r.id,r.count]))
  expect(group(rows.slice(0,2))).toBeUndefined()
  expect(verifiedTrackWhere('1')).toBeUndefined()
  expect(hasVerifiedTrackBadge(true)).toBe(true)
  expect(hasVerifiedTrackBadge(false)).toBe(false)
  expect(hasVerifiedTrackBadge(null)).toBe(false)
  expect(hasVerifiedTrackBadge('true')).toBe(false)
  expect(hasVerifiedTrackBadge(normalizeTravelItem({id:1,route_track_files_count:6}).has_verified_track)).toBe(false)
  expect(normalizeTravelItem({id:1,has_verified_track:'true'}).has_verified_track).toBeUndefined()
})
