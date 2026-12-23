import { act,cleanup,renderHook } from '@testing-library/react-native/pure';
import { useUnseenRoulette } from '@/components/roulette/useUnseenRoulette';
import { fetchUnseenRoulette, UnseenRollError } from '@/api/rouletteUnseen';
import type { Travel } from '@/types/types';

jest.mock('@/api/rouletteUnseen',()=>({
  fetchUnseenRoulette:jest.fn(), ROULETTE_HISTORY_LIMIT:200,
  UnseenRollError:class extends Error{readonly kind:string; constructor(kind:string){super(kind); this.kind=kind;}},
}));
let mockOwner: string | null = null;
let mockAuthReady = true;
let mockMark=1, mockTransition=1;
jest.mock('@/stores/authStore',()=>({useAuthStore:{subscribe:()=>()=>{},getState:()=>({authReady:mockAuthReady,isAuthenticated:mockOwner!==null,userId:mockOwner})},getAuthSessionGeneration:()=>1}));
jest.mock('@/utils/authTransition',()=>({subscribeAuthTransition:()=>()=>{},getAuthTransitionRevision:()=>mockTransition,isAuthTransitionBlocked:()=>false}));
jest.mock('@/utils/authTokenStore',()=>({getSessionWriteMark:()=>mockMark,subscribeSessionWriteMark:()=>()=>{}}));
const item=(id:number)=>({id,name:'Route '+id}) as Travel;
const params={countries:[1]};
const mockFetch=jest.mocked(fetchUnseenRoulette);

beforeEach(()=>{jest.useFakeTimers({ doNotFake: ['setImmediate'] });mockFetch.mockReset();mockOwner=null;mockAuthReady=true;mockMark=1;mockTransition=1;});
afterEach(async()=>{
  jest.useRealTimers();
  await cleanup();
});

it('does not block ordinary mode without an unseen lease, but requires a current lease when enabled (#4584)', async()=>{
  const {result,rerender}=await renderHook(({enabled})=>useUnseenRoulette(enabled,null,params),{initialProps:{enabled:false}});
  expect(result.current.scope).toBeNull();
  expect(result.current.blocked).toBe(false);
  await act(async()=>{await result.current.spin()});
  expect(mockFetch).not.toHaveBeenCalled();

  mockAuthReady=false;
  await rerender({enabled:true});
  expect(result.current.scope).toBeNull();
  expect(result.current.blocked).toBe(true);
  await act(async()=>{await result.current.spin()});
  expect(mockFetch).not.toHaveBeenCalled();

  await rerender({enabled:false});
  expect(result.current.blocked).toBe(false);
  mockAuthReady=true;
  await rerender({enabled:true});
  expect(result.current.scope).not.toBeNull();
  expect(result.current.blocked).toBe(false);
  mockFetch.mockResolvedValueOnce({results:[item(4)],remaining:1});
  await act(async()=>{const p=result.current.spin();await jest.advanceTimersByTimeAsync(900);await p});
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(result.current.exhausted).toBe(true);
  expect(result.current.blocked).toBe(true);

  await rerender({enabled:false});
  expect(result.current.scope).toBeNull();
  expect(result.current.blocked).toBe(false);
  expect(result.current.seen).toEqual([]);
});

it('commits only presented IDs, uses previous count minus displayed, and resets explicitly',async()=>{
  mockFetch.mockResolvedValueOnce({results:[item(1),item(2),item(3)],remaining:4})
    .mockResolvedValueOnce({results:[item(4)],remaining:1});
  const {result}=await renderHook(()=>useUnseenRoulette(true,null,params));
  const spin=()=>act(async()=>{const p=result.current.spin();await jest.advanceTimersByTimeAsync(900);await p;});
  await spin();
  expect(result.current.seen).toEqual([1,2,3]);expect(result.current.remaining).toBe(1);
  await spin();
  expect(mockFetch.mock.calls[1][1]).toEqual([1,2,3]);
  expect(result.current.exhausted).toBe(true);
  await spin();
  expect(mockFetch).toHaveBeenCalledTimes(2);
  await act(async()=>result.current.reset());
  expect(result.current.seen).toEqual([]);
  expect(result.current.remaining).toBeNull();
});
it('pool change is not exhaustion, retains earlier exclusions and retries only on new click',async()=>{
  mockFetch.mockRejectedValueOnce(new UnseenRollError('pool_changed'));
  const {result}=await renderHook(()=>useUnseenRoulette(true,null,params));
  await act(async()=>{await result.current.spin()});
  expect(result.current.error).toBe('pool_changed');expect(result.current.exhausted).toBe(false);
  expect(result.current.remaining).toBeNull();
  expect(mockFetch).toHaveBeenCalledTimes(1);
});
it('ignores a stale response after filter change/reset and does not retain prior sample IDs',async()=>{
  let resolve!: (value:Awaited<ReturnType<typeof fetchUnseenRoulette>>)=>void;
  mockFetch.mockImplementationOnce(()=>new Promise(r=>{resolve=r;}));
  const {result,rerender}=await renderHook(({where})=>useUnseenRoulette(true,null,where),{initialProps:{where:params}});
  let active!:Promise<void>;
  await act(async()=>{active=result.current.spin();});
  await rerender({where:{countries:[2]}});
  await act(async()=>{resolve({results:[item(1)],remaining:1});await jest.advanceTimersByTimeAsync(900);await active;});
  expect(result.current.results).toEqual([]);expect(result.current.seen).toEqual([]);
  expect(mockFetch.mock.calls[0][3].aborted).toBe(true);
});


it.each(['mark','transition'] as const)('old signed spin cannot acquire a new same-owner %s before the view rerenders', async kind => {
  mockOwner='7';
  const {result,rerender}=await renderHook(()=>useUnseenRoulette(true,'7',params));
  const oldSpin=result.current.spin;
  if (kind==='mark') mockMark++;
  else mockTransition++;
  // Deliberately suppress subscription/rerender to exercise the action boundary.
  await act(async()=>{await oldSpin()});
  expect(mockFetch).not.toHaveBeenCalled();
  await rerender(undefined);
  mockFetch.mockResolvedValueOnce({results:[item(4)],remaining:1});
  await act(async()=>{const p=result.current.spin();await jest.advanceTimersByTimeAsync(900);await p});
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(result.current.seen).toEqual([4]);
});

it('closing/reopening and changing filters retire retained spin and reset callbacks', async()=>{
  const {result,rerender}=await renderHook(({enabled,where})=>useUnseenRoulette(enabled,null,where),{initialProps:{enabled:true,where:params}});
  const oldSpin=result.current.spin, oldReset=result.current.reset;
  await rerender({enabled:false,where:params});
  await rerender({enabled:true,where:params});
  await act(async()=>{await oldSpin()});
  expect(mockFetch).not.toHaveBeenCalled();
  const priorFilterSpin=result.current.spin;
  await rerender({enabled:true,where:{countries:[2]}});
  await act(async()=>{await priorFilterSpin()});
  expect(mockFetch).not.toHaveBeenCalled();
  mockFetch.mockResolvedValueOnce({results:[item(4)],remaining:1});
  await act(async()=>{const p=result.current.spin();await jest.advanceTimersByTimeAsync(900);await p});
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(mockFetch.mock.calls[0][0]).toEqual({countries:[2]});
  await act(async()=>oldReset());
  expect(result.current.seen).toEqual([4]);
});
