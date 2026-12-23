import { fetchMyTravelSeries,fetchPublicTravelSeries,sendSeriesCommand,reportTravelSeries } from '@/api/travelSeries'
import { fetchStatusWithTimeout,fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { readSecureItem,removeSecureItems } from '@/utils/secureStorage'
import { setAuthInvalidationHandler } from '@/api/client'

jest.mock('@/utils/fetchWithTimeout',()=>({fetchWithTimeout:jest.fn(),fetchStatusWithTimeout:jest.fn()}))
jest.mock('@/utils/secureStorage',()=>({getSecureItem:jest.fn(),readSecureItem:jest.fn(),setSecureItem:jest.fn(),removeSecureItems:jest.fn()}))
jest.mock('@/utils/authPlatform',()=>({ACCESS_TOKEN_STORAGE_KEY:'fixture-token',shouldUseStoredAuthToken:()=>true,usesWebCookieAuth:()=>false,getApiRequestCredentials:()=>({credentials:'omit'})}))
jest.mock('@/utils/logger',()=>({devWarn:jest.fn(),devError:jest.fn()}))
const deferred=<T,>()=>{let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done});return{resolve,promise}}
const command={kind:'create' as const,draft:{title:'Synthetic series',travel_ids:[900002,900003],cover_travel_id:null}}
beforeEach(()=>jest.clearAllMocks())
afterEach(()=>setAuthInvalidationHandler(null))
it.each(['private','public','command','report'] as const)('does not send %s under replacement credential during actual native lookup',async kind=>{
  let current=true
  const entered=deferred<void>(),credential=deferred<{value:string;unavailable:boolean}>()
  jest.mocked(readSecureItem).mockImplementationOnce(()=>{entered.resolve();return credential.promise})
  const scope={owner:'900001',isCurrent:()=>current},signal=new AbortController().signal
  const pending=kind==='private'?fetchMyTravelSeries(scope,signal):kind==='public'?fetchPublicTravelSeries({kind:'author',id:900001},null,scope,signal):kind==='command'?sendSeriesCommand(command,scope,signal):reportTravelSeries('00000000-0000-4000-8000-000000000001','spam','',scope,signal)
  await entered.promise;current=false;credential.resolve({value:'synthetic-B',unavailable:false})
  await expect(pending).rejects.toMatchObject({name:'AbortError'})
  expect(fetchWithTimeout).not.toHaveBeenCalled();expect(fetchStatusWithTimeout).not.toHaveBeenCalled();expect(removeSecureItems).not.toHaveBeenCalled()
})
it('a dispatched series mutation returning stale 401 cannot retry or invalidate replacement session',async()=>{
  let current=true
  const entered=deferred<void>(),result=deferred<Response>(),invalidate=jest.fn()
  setAuthInvalidationHandler(invalidate)
  jest.mocked(readSecureItem).mockResolvedValueOnce({value:'synthetic-A',unavailable:false})
  jest.mocked(fetchWithTimeout).mockImplementationOnce(()=>{entered.resolve();return result.promise})
  const pending=sendSeriesCommand(command,{owner:'900001',isCurrent:()=>current},new AbortController().signal)
  await entered.promise;current=false;result.resolve({ok:false,status:401,text:async()=>'{"detail":"Invalid token"}',headers:{get:()=>null}} as unknown as Response)
  await expect(pending).rejects.toMatchObject({status:401})
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
  expect(fetchWithTimeout).toHaveBeenCalledWith(expect.stringContaining('/my-travel-series/'),expect.objectContaining({method:'POST',headers:expect.objectContaining({Authorization:'Token synthetic-A','X-MeTravel-Expected-Owner':'900001'})}),expect.any(Number),{retry:false})
  expect(fetchStatusWithTimeout).not.toHaveBeenCalled();expect(removeSecureItems).not.toHaveBeenCalled();expect(invalidate).not.toHaveBeenCalled()
})

it('UUID report is a dedicated scoped POST without generic numeric target and refuses guests before fetch',async()=>{
  const id='00000000-0000-4000-8000-000000000001',signal=new AbortController().signal
  await expect(reportTravelSeries(id,'spam','',{owner:null,isCurrent:()=>true},signal)).rejects.toMatchObject({name:'AbortError'})
  expect(fetchWithTimeout).not.toHaveBeenCalled()
  jest.mocked(readSecureItem).mockResolvedValueOnce({value:'synthetic-A',unavailable:false})
  jest.mocked(fetchWithTimeout).mockResolvedValueOnce({ok:true,status:201,text:async()=>JSON.stringify({id:900010,due_at:'2027-01-01T10:00:00Z'}),headers:{get:()=>null}} as unknown as Response)
  await reportTravelSeries(id,'spam','Synthetic report',{owner:'900004',isCurrent:()=>true},signal)
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
  expect(fetchWithTimeout).toHaveBeenCalledWith(expect.stringContaining(`/travel-series/${id}/report/`),expect.objectContaining({method:'POST',headers:expect.objectContaining({'X-MeTravel-Expected-Owner':'900004'}),body:JSON.stringify({reason:'spam',comment:'Synthetic report'})}),expect.any(Number),{retry:false})
})
