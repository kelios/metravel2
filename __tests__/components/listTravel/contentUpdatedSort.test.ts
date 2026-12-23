import { CONTENT_UPDATED_SORT_ID,normalizeCatalogSortValue,withDistanceSortOrigin,rememberCatalogSort,readRememberedCatalogSort,resetRememberedCatalogSortForTests } from '@/components/listTravel/utils/catalogSort'
import { buildSortingOptions,getCatalogHeaderSortingOptions } from '@/components/listTravel/utils/sortings'
import { applyCatalogStateToSearchParams } from '@/components/listTravel/utils/catalogUrlQuery'
import { buildListTravelInitialFilter } from '@/components/listTravel/listTravelBaseModel'
import { buildTravelQueryParams } from '@/utils/filterQuery'
import { buildTravelFilterGroups } from '@/components/listTravel/utils/filterGroups'
import { extractSortQueryParams } from '@/api/travelQueryShared'
import { sanitizeCatalogFilter } from '@/components/listTravel/planning/catalogPlanning'

afterEach(resetRememberedCatalogSortForTests)
it('preserves the authoritative server sort, URL, session, and saved criteria without technical aliasing',()=>{
  const sort=CONTENT_UPDATED_SORT_ID
  expect(normalizeCatalogSortValue(sort)).toBe('content_updated_desc')
  expect(normalizeCatalogSortValue('updated_desc')).toBe('updated_desc')
  expect(normalizeCatalogSortValue('unknown_sort')).toBe('')
  const filter=buildListTravelInitialFilter({sort,countries:'3'})!
  expect(filter.sort).toBe(sort)
  const query=buildTravelQueryParams(filter)
  expect(query).toMatchObject({sort,countries:[3]})
  expect(extractSortQueryParams(query)).toMatchObject({sort})
  expect(withDistanceSortOrigin({...query,lat:50,lng:20},{lat:51,lng:21})).not.toHaveProperty('lat')
  const url=new URLSearchParams('sort=updated_desc&countries=3')
  applyCatalogStateToSearchParams(url,{filter,search:''})
  expect(url.get('sort')).toBe(sort)
  rememberCatalogSort(sort);expect(readRememberedCatalogSort()).toBe(sort)
  expect(sanitizeCatalogFilter({sort,countries:[3]})).toEqual({sort,countries:[3]})
})
it('shows the new content sort, not the technical updated sort; public lazy options have released fallback',()=>{
  const ids=(rows:{id:string}[])=>rows.map(row=>row.id)
  expect(ids(buildSortingOptions([{id:'updated_desc'},{id:CONTENT_UPDATED_SORT_ID},{id:'newest'}])))
    .toEqual(['newest',CONTENT_UPDATED_SORT_ID])
  expect(ids(getCatalogHeaderSortingOptions([],{includeProximity:true}))).toContain(CONTENT_UPDATED_SORT_ID)
  expect(ids(getCatalogHeaderSortingOptions([],{includeProximity:false}))).not.toContain(CONTENT_UPDATED_SORT_ID)
  expect(ids(getCatalogHeaderSortingOptions([{id:'newest'}],{includeProximity:true}))).toContain(CONTENT_UPDATED_SORT_ID)
  expect(ids(getCatalogHeaderSortingOptions([{id:CONTENT_UPDATED_SORT_ID}],{includeProximity:false}))).not.toContain(CONTENT_UPDATED_SORT_ID)
  const sortGroup=buildTravelFilterGroups({includeSort:true,includeProximitySort:true}).find(group=>group.key==='sort')
  expect(sortGroup?.options.map(option=>option.id)).toContain(CONTENT_UPDATED_SORT_ID)
  const privateSort=buildTravelFilterGroups({includeSort:true,includeProximitySort:false,options:{sortings:[{id:CONTENT_UPDATED_SORT_ID,name:'content'}]}}).find(group=>group.key==='sort')
  expect(privateSort?.options.map(option=>option.id)).not.toContain(CONTENT_UPDATED_SORT_ID)
})
