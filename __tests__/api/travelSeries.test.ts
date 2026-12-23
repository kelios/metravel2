import { apiClient } from '@/api/client'
import { decodePrivateSeries,decodePublicSeries,decodeSeriesPage,fetchMyTravelSeries,fetchPublicTravelSeries,sendSeriesCommand } from '@/api/travelSeries'

jest.mock('@/api/client',()=>({apiClient:{request:jest.fn()}}))
const id='00000000-0000-4000-8000-000000000001'
const row={id,title:'Synthetic series',author_id:900001,cover_url:'/travel-image/900002/conversions/11111111111111111111111111111111.jpg',members:[
  {id:900002,title:'Synthetic first',slug:'synthetic-first',url:'/travels/synthetic-first',previous_id:null,next_id:900003},
  {id:900003,title:'Synthetic second',slug:'synthetic-second',url:'/travels/synthetic-second',previous_id:900002,next_id:null},
]}
const draft={id,title:'Synthetic series',version:1,published:false,travel_ids:[900002,900003],cover_travel_id:900002}
const scope={owner:'900001',isCurrent:()=>true}
beforeEach(()=>jest.clearAllMocks())

it('accepts only current visible order and canonical member cover/links',()=>{
  expect(decodePublicSeries(row)).toEqual(row)
  expect(decodeSeriesPage({results:[row],next_after:null},{kind:'travel',id:900002},null).results).toEqual([row])
  expect(decodeSeriesPage({results:[],next_after:null},{kind:'author',id:900001},null)).toEqual({results:[],next_after:null})
  expect(decodePrivateSeries(draft)).toEqual(draft)
})
it.each([
  {...row,cover_url:'/travel-image/900004/conversions/11111111111111111111111111111111.jpg'},
  {...row,cover_url:'https://outside.example/image.jpg'},
  {...row,members:[{...row.members[0],next_id:999999},row.members[1]]},
  {...row,members:[{...row.members[0],url:'//outside.example/'},row.members[1]]},
  {...row,members:[row.members[0],row.members[0]]},
  {...row,members:[]},{...row,count:3},
])('rejects malformed or hidden member data without partial success',bad=>expect(()=>decodePublicSeries(bad)).toThrow())
it('rejects invalid discovery scope, cursor or duplicate/out-of-order IDs',()=>{
  expect(()=>decodeSeriesPage({results:[row],next_after:null},{kind:'author',id:900007},null)).toThrow()
  expect(()=>decodeSeriesPage({results:[row],next_after:null},{kind:'travel',id:900007},null)).toThrow()
  expect(()=>decodeSeriesPage({results:[row],next_after:id},{kind:'author',id:900001},null)).toThrow()
  expect(()=>decodeSeriesPage({results:[row,row],next_after:null},{kind:'author',id:900001},null)).toThrow()
  expect(()=>decodeSeriesPage({results:[row],next_after:null},{kind:'author',id:900001},id)).toThrow()
  expect(()=>decodePrivateSeries({...draft,travel_ids:[900002,900002]})).toThrow()
  expect(()=>decodePrivateSeries({...draft,cover_travel_id:900004})).toThrow()
})
it('uses captured expected owner for private and public GET, and guest skips credentials',async()=>{
  jest.mocked(apiClient.request).mockResolvedValueOnce([draft]).mockResolvedValueOnce({results:[row],next_after:null}).mockResolvedValueOnce({results:[row],next_after:null})
  await fetchMyTravelSeries(scope,new AbortController().signal)
  await fetchPublicTravelSeries({kind:'author',id:900001},null,scope,new AbortController().signal)
  await fetchPublicTravelSeries({kind:'travel',id:900002},null,{owner:null,isCurrent:()=>true},new AbortController().signal)
  expect(apiClient.request).toHaveBeenNthCalledWith(1,'/my-travel-series/',expect.objectContaining({method:'GET',headers:{'X-MeTravel-Expected-Owner':'900001'},scopedMutation:true}))
  expect(apiClient.request).toHaveBeenNthCalledWith(2,'/travel-series/?author_id=900001',expect.objectContaining({headers:{'X-MeTravel-Expected-Owner':'900001'},scopedMutation:true}))
  expect(apiClient.request).toHaveBeenNthCalledWith(3,'/travel-series/?travel_id=900002',expect.objectContaining({skipAuth:true}))
  await expect(fetchMyTravelSeries({owner:null,isCurrent:()=>true},new AbortController().signal)).rejects.toMatchObject({name:'AbortError'})
})
it('guards late body and requires an exact acknowledged draft/version without implicit publication',async()=>{
  let current=true
  jest.mocked(apiClient.request).mockImplementationOnce(async()=>{current=false;return [draft]})
  await expect(fetchMyTravelSeries({owner:'900001',isCurrent:()=>current},new AbortController().signal)).rejects.toMatchObject({name:'AbortError'})
  jest.mocked(apiClient.request).mockResolvedValueOnce({...draft,published:true})
  await expect(sendSeriesCommand({kind:'create',draft},scope,new AbortController().signal)).rejects.toThrow()
  jest.mocked(apiClient.request).mockResolvedValueOnce({...draft,version:2,published:true})
  await expect(sendSeriesCommand({kind:'publish',id,version:1},scope,new AbortController().signal)).resolves.toMatchObject({published:true,version:2})
  expect(apiClient.request).toHaveBeenLastCalledWith(`/my-travel-series/${id}/publish/`,expect.objectContaining({method:'POST',body:'{"version":1}',scopedMutation:true}))
})

it.each([
  {...draft,title:'Different title'}, {...draft,travel_ids:[900003,900002]}, {...draft,cover_travel_id:null},
])('rejects a structurally valid but different acknowledged draft',async response=>{
  jest.mocked(apiClient.request).mockResolvedValueOnce(response)
  await expect(sendSeriesCommand({kind:'create',draft},scope,new AbortController().signal)).rejects.toThrow()
})
it('normalizes submitted title exactly before checking server echo',async()=>{
  jest.mocked(apiClient.request).mockResolvedValueOnce(draft)
  await expect(sendSeriesCommand({kind:'create',draft:{...draft,title:'  Synthetic   series ' }},scope,new AbortController().signal)).resolves.toEqual(draft)
  expect(apiClient.request).toHaveBeenLastCalledWith('/my-travel-series/',expect.objectContaining({body:JSON.stringify({title:draft.title,travel_ids:draft.travel_ids,cover_travel_id:draft.cover_travel_id})}))
})
