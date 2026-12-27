import { fetchCatalogSpatial, fetchCatalogSpatialLeaf } from '@/api/placesSpatial'
import { TextDecoder, TextEncoder } from 'util'
import { CATALOG_WORLD_VIEWPORT } from '@/utils/placesCatalogSpatial'

jest.mock('@/api/apiOriginConfig',()=>({getApiOriginConfig:()=>({baseUrl:'https://fixture.invalid/api'})}))
const mockFetch=jest.fn<ReturnType<typeof fetch>,Parameters<typeof fetch>>()
const originalFetch=global.fetch
const originalDecoder=global.TextDecoder
const originalEncoder=global.TextEncoder
const readerFrom=(chunks:Uint8Array[])=>({read:jest.fn(async()=>chunks.length?{done:false,value:chunks.shift()!}:{done:true,value:undefined}),cancel:jest.fn(async()=>{}),releaseLock:jest.fn()})
jest.mock('@/utils/authPlatform',()=>({usesWebCookieAuth:()=>true}))
const guest={owner:null,key:'guest-A',isCurrent:()=>true}
const signed={owner:'104',key:'signed-A',isCurrent:()=>true}
const pk='12345678-1234-1234-1234-123456789abc'
const marker={id:7,placeId:pk,lat:50,lng:20}
const raw={bbox:[-180,-90,180,90],zoom:0,total_count:1,valid_count:1,unknown_count:0,visible_count:1,bucket_count:1,max_items:512,clusters:[],markers:[{id:7,lat:50,lng:20,place_id:pk,count:1}]}
const response=(body:unknown,status=200,cache='private, no-store',vary='Authorization, Cookie, X-MeTravel-Expected-Owner',reader=readerFrom([new TextEncoder().encode(JSON.stringify(body))]))=>({status,body:{getReader:()=>reader,cancel:jest.fn(async()=>{})},headers:{get:(key:string)=>key==='Vary'?vary:key==='Cache-Control'?cache:null}} as unknown as Response)
const filters={q:'piwo',country:'PL',categories:['8','3','8']}
beforeEach(()=>{jest.resetAllMocks();global.fetch=mockFetch;global.TextDecoder=TextDecoder as typeof global.TextDecoder;global.TextEncoder=TextEncoder as typeof global.TextEncoder})
afterEach(()=>{global.fetch=originalFetch;global.TextDecoder=originalDecoder;global.TextEncoder=originalEncoder;jest.useRealTimers()})
it('anonymous exact filtered bounded read uses no credentials, no fallback and no retry',async()=>{
  mockFetch.mockResolvedValue(response(raw))
  expect(await fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,guest,new AbortController().signal)).toMatchObject({total:1,visible:1,markers:[marker]})
  const [url,init]=mockFetch.mock.calls[0]
  const parsed=new URL(String(url))
  expect(parsed.pathname).toBe('/api/places/catalog/clusters/')
  expect(parsed.searchParams.get('q')).toBe('piwo')
  expect(parsed.searchParams.get('country')).toBe('PL')
  expect(parsed.searchParams.getAll('category')).toEqual(['3','8'])
  expect(parsed.searchParams.get('bbox')).toBe('-180,-90,180,90')
  expect(init).toMatchObject({credentials:'omit',cache:'no-store',redirect:'error',headers:{Accept:'application/json'}})
  expect(mockFetch).toHaveBeenCalledTimes(1)
})
it('signed receipt requires exact owner header and never downgrades on 401',async()=>{
  mockFetch.mockResolvedValue(response({},401))
  await expect(fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,signed,new AbortController().signal)).rejects.toMatchObject({status:401})
  expect(mockFetch).toHaveBeenCalledTimes(1)
  expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/catalog/clusters/'),expect.objectContaining({cache:'no-store',credentials:'include',headers:{Accept:'application/json','X-MeTravel-Expected-Owner':'104'}}))
})
it.each([['public, max-age=60','Authorization, Cookie, X-MeTravel-Expected-Owner'],['private, no-store','Authorization, Cookie']])('rejects missing cache-scope receipt',async(cache,vary)=>{
  mockFetch.mockResolvedValue(response(raw,200,cache,vary))
  await expect(fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,guest,new AbortController().signal)).rejects.toMatchObject({status:502})
})
it('rejects retired owner before transport and after delayed response',async()=>{
  let current=false
  const scope={...signed,isCurrent:()=>current}
  await expect(fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,scope,new AbortController().signal)).rejects.toMatchObject({status:409})
  expect(mockFetch).not.toHaveBeenCalled()
  current=true
  mockFetch.mockImplementation(async()=>{current=false;return response(raw)})
  await expect(fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,scope,new AbortController().signal)).rejects.toMatchObject({status:409})
})
it('signed selected leaf rejects coordinates/alias before normalizing',async()=>{
  mockFetch.mockResolvedValue(response({id:7,place_id:pk,lat:50.0000001,lng:20,viewer_id:'104'}))
  await expect(fetchCatalogSpatialLeaf(marker,'pl',signed,new AbortController().signal)).rejects.toMatchObject({status:409})
  expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/places/7/?lang=pl&viewer=session'),expect.anything())
})
it('guest selected leaf verifies exact canonical geometry before mapping',async()=>{
  mockFetch.mockResolvedValue(response({id:7,place_id:pk,lat:50,lng:20,title:'Piwo',travel_id:42}))
  expect(await fetchCatalogSpatialLeaf(marker,'pl',guest,new AbortController().signal)).toMatchObject({id:'7',title:'Piwo',travelId:42,latNumber:50,lngNumber:20})
  expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/places/7/?lang=pl'),expect.objectContaining({credentials:'omit'}))
})

it('rejects literal comma category before dispatch because BE splits every repeated category value',async()=>{
  await expect(fetchCatalogSpatial({...filters,categories:['Лес, парк']},CATALOG_WORLD_VIEWPORT,guest,new AbortController().signal)).rejects.toMatchObject({status:400})
  expect(mockFetch).not.toHaveBeenCalled()
})

const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()}
it('actual transport retains abort through stalled body past headers, rejects at deadline and never replays',async()=>{
  jest.useFakeTimers()
  const reader=readerFrom([]);reader.read.mockImplementation(()=>new Promise(()=>{}));
  mockFetch.mockResolvedValue(response(raw,200,undefined,undefined,reader))
  const result=fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,guest,new AbortController().signal)
  const rejected=expect(result).rejects.toMatchObject({name:'AbortError'})
  await flush();expect(reader.read).toHaveBeenCalledTimes(1)
  const signal=mockFetch.mock.calls[0][1]?.signal!;expect(signal.aborted).toBe(false)
  jest.advanceTimersByTime(15_000);await rejected;await flush()
  expect(signal.aborted).toBe(true);expect(reader.cancel).toHaveBeenCalled();expect(mockFetch).toHaveBeenCalledTimes(1)
})
it('retirement while body stalls aborts same fetch and discards late bytes',async()=>{
  let finish!:(value:{done:false;value:Uint8Array})=>void
  const reader=readerFrom([]);reader.read.mockImplementation(()=>new Promise(resolve=>{finish=resolve}));
  mockFetch.mockResolvedValue(response(raw,200,undefined,undefined,reader))
  const abort=new AbortController();const result=fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,guest,abort.signal)
  const rejected=expect(result).rejects.toMatchObject({name:'AbortError'})
  await flush();abort.abort();await rejected
  finish({done:false,value:new TextEncoder().encode(JSON.stringify(raw))});await flush()
  expect(mockFetch.mock.calls[0][1]?.signal?.aborted).toBe(true);expect(reader.cancel).toHaveBeenCalled();expect(reader.read).toHaveBeenCalledTimes(1)
})
it('rejects stream byte quota before decoding or reading remaining chunks, including multi-byte text',async()=>{
  const reader=readerFrom([new TextEncoder().encode('ą'.repeat(1024*1024+1)),new Uint8Array([0])])
  mockFetch.mockResolvedValue(response(raw,200,undefined,undefined,reader))
  await expect(fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,guest,new AbortController().signal)).rejects.toMatchObject({status:502})
  expect(reader.read).toHaveBeenCalledTimes(1);expect(reader.cancel).toHaveBeenCalled();expect(mockFetch).toHaveBeenCalledTimes(1)
})
it('fetch that ignores abort before headers is still bounded and never dispatched twice',async()=>{
  jest.useFakeTimers();mockFetch.mockImplementation(()=>new Promise(()=>{}))
  const pending=fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,guest,new AbortController().signal)
  const rejected=expect(pending).rejects.toMatchObject({name:'AbortError'})
  jest.advanceTimersByTime(15_000);await rejected
  expect(mockFetch.mock.calls[0][1]?.signal?.aborted).toBe(true);expect(mockFetch).toHaveBeenCalledTimes(1)
})
it('valid UTF8 split across network chunks is decoded exactly after bounded collection',async()=>{
  const body={id:7,place_id:pk,lat:50,lng:20,title:'Żółć',travel_id:42}
  const bytes=new TextEncoder().encode(JSON.stringify(body))
  const reader=readerFrom(Array.from(bytes,value=>new Uint8Array([value])))
  mockFetch.mockResolvedValue(response(body,200,undefined,undefined,reader))
  expect(await fetchCatalogSpatialLeaf(marker,'pl',guest,new AbortController().signal)).toMatchObject({title:'Żółć'})
  expect(reader.cancel).not.toHaveBeenCalled();expect(reader.releaseLock).toHaveBeenCalledTimes(1)
})
it('rejects oversized advertised content-length before first byte and cancels body',async()=>{
  const body=response(raw)
  const get=body.headers.get
  const header=jest.spyOn(body.headers,'get').mockImplementation(key=>key==='Content-Length'?String(2*1024*1024+1):get(key))
  const read=jest.spyOn(body.body!,'getReader')
  mockFetch.mockResolvedValue(body)
  await expect(fetchCatalogSpatial(filters,CATALOG_WORLD_VIEWPORT,guest,new AbortController().signal)).rejects.toMatchObject({status:502})
  expect(header).toHaveBeenCalledWith('Content-Length');expect(read).not.toHaveBeenCalled();expect(body.body!.cancel).toHaveBeenCalled()
})
