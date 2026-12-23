import { deleteTravel } from '@/api/travelsMutations'
import { fetchStatusWithTimeout, fetchWithTimeout } from '@/utils/fetchWithTimeout'
import { readSecureItem, removeSecureItems } from '@/utils/secureStorage'
import { setAuthInvalidationHandler } from '@/api/client'

jest.mock('@/utils/fetchWithTimeout',()=>({fetchWithTimeout:jest.fn(),fetchStatusWithTimeout:jest.fn()}))
jest.mock('@/utils/secureStorage',()=>({getSecureItem:jest.fn(),readSecureItem:jest.fn(),setSecureItem:jest.fn(),removeSecureItems:jest.fn()}))
jest.mock('@/utils/authPlatform',()=>({
  ACCESS_TOKEN_STORAGE_KEY:'fixture-token',shouldUseStoredAuthToken:()=>true,
  usesWebCookieAuth:()=>false,getApiRequestCredentials:()=>({credentials:'omit'}),
}))
jest.mock('@/utils/logger',()=>({devWarn:jest.fn(),devError:jest.fn()}))

const deferred = <T,>() => {
  let resolve!: (value:T)=>void
  const promise=new Promise<T>(done=>{resolve=done})
  return {resolve,promise}
}
const unauthorized = () => ({
  ok:false,status:401,text:async()=>JSON.stringify({detail:'Invalid token'}),headers:{get:()=>null},
}) as unknown as Response

beforeEach(()=>jest.clearAllMocks())
afterEach(()=>setAuthInvalidationHandler(null))

it('never dispatches the destructive request when the owner changes during actual credential lookup',async()=>{
  let generation=1
  const entered=deferred<void>(),credential=deferred<{value:string;unavailable:boolean}>()
  jest.mocked(readSecureItem).mockImplementationOnce(()=>{entered.resolve();return credential.promise})
  const guard=()=>{if(generation!==1)throw Object.assign(new Error('session changed'),{name:'AbortError'})}
  const pending=deleteTravel(900001,{owner:'900001',beforeFetch:guard})
  await entered.promise
  generation=2;credential.resolve({value:'synthetic-B',unavailable:false})
  await expect(pending).rejects.toMatchObject({name:'AbortError'})
  expect(fetchWithTimeout).not.toHaveBeenCalled()
  expect(fetchStatusWithTimeout).not.toHaveBeenCalled()
  expect(removeSecureItems).not.toHaveBeenCalled()
})

it('a dispatched A DELETE returning stale 401 cannot retry or invalidate B',async()=>{
  let current=true
  const entered=deferred<void>(),result=deferred<Response>(),invalidate=jest.fn()
  setAuthInvalidationHandler(invalidate)
  jest.mocked(readSecureItem).mockResolvedValueOnce({value:'synthetic-A',unavailable:false})
  jest.mocked(fetchWithTimeout).mockImplementationOnce(()=>{entered.resolve();return result.promise})
  const pending=deleteTravel(900002,{owner:'900001',beforeFetch:()=>{if(!current)throw new Error('session changed')}})
  await entered.promise
  current=false;result.resolve(unauthorized())
  await expect(pending).rejects.toMatchObject({status:401})
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
  expect(fetchWithTimeout).toHaveBeenCalledWith(expect.stringContaining('/travels/900002/'),expect.objectContaining({method:'DELETE',headers:expect.objectContaining({Authorization:'Token synthetic-A','X-MeTravel-Expected-Owner':'900001'})}),expect.any(Number),{retry:false})
  expect(fetchStatusWithTimeout).not.toHaveBeenCalled()
  expect(removeSecureItems).not.toHaveBeenCalled()
  expect(invalidate).not.toHaveBeenCalled()
})


it('5358 expected A cannot silently become B when backend returns owner mismatch',async()=>{
  const invalidate=jest.fn();setAuthInvalidationHandler(invalidate)
  jest.mocked(readSecureItem).mockResolvedValueOnce({value:'synthetic-B',unavailable:false})
  jest.mocked(fetchWithTimeout).mockResolvedValueOnce({ok:false,status:409,text:async()=>JSON.stringify({code:'session_owner_mismatch',detail:'Session changed'}),headers:{get:()=>null}} as unknown as Response)
  await expect(deleteTravel(900001,{owner:'900001',beforeFetch:()=>undefined})).rejects.toMatchObject({status:409,data:{code:'session_owner_mismatch'}})
  expect(fetchWithTimeout).toHaveBeenCalledTimes(1)
  expect(fetchWithTimeout).toHaveBeenCalledWith(expect.stringContaining('/travels/900001/'),expect.objectContaining({headers:expect.objectContaining({Authorization:'Token synthetic-B','X-MeTravel-Expected-Owner':'900001'})}),expect.any(Number),{retry:false})
  expect(fetchStatusWithTimeout).not.toHaveBeenCalled();expect(removeSecureItems).not.toHaveBeenCalled();expect(invalidate).not.toHaveBeenCalled()
})
