import { fetchUnseenRoulette, parseUnseenRoll } from '@/api/rouletteUnseen';
import { useAuthStore, getAuthSessionGeneration } from '@/stores/authStore';
import { getAuthTransitionRevision } from '@/utils/authTransition';
import { getSessionWriteMark } from '@/utils/authTokenStore';
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope';
import { getSecureItem } from '@/utils/secureStorage';
import { shouldUseStoredAuthToken } from '@/utils/authPlatform';

jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: jest.fn() }, getAuthSessionGeneration: jest.fn() }));
jest.mock('@/utils/authTransition', () => ({ getAuthTransitionRevision: jest.fn(), isAuthTransitionBlocked: () => false, authTransitionAbort: () => Object.assign(new Error('changed'), {name:'AbortError'}) }));
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: jest.fn() }));
jest.mock('@/utils/secureStorage', () => ({ getSecureItem: jest.fn() }));
jest.mock('@/utils/authPlatform', () => ({
  ...jest.requireActual('@/utils/authPlatform'),
  shouldUseStoredAuthToken: jest.fn(),
  getApiRequestCredentials: (skip: boolean) => ({ credentials: skip ? 'omit' : 'include' }),
}));
const sample = (id: number) => ({ id, name: 'Route '+id });
const response = (status: number, body: unknown) => ({ status, ok: status===200, json: async()=>body }) as Response;
const originalFetch = global.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuthStore.getState).mockReturnValue({ authReady: true, isAuthenticated: false, userId: null } as ReturnType<typeof useAuthStore.getState>);
  jest.mocked(getAuthSessionGeneration).mockReturnValue(1);
  jest.mocked(getAuthTransitionRevision).mockReturnValue(1);
  jest.mocked(getSessionWriteMark).mockReturnValue(1);
  jest.mocked(shouldUseStoredAuthToken).mockReturnValue(false);
  global.fetch = jest.fn();
});
afterEach(() => { global.fetch = originalFetch; });

it('strictly validates full count, three results, identity and exclusions; old array is not exhaustion', () => {
  expect(parseUnseenRoll({results:[sample(4)],remaining:1},[1,2,3]).results[0].id).toBe(4);
  expect(parseUnseenRoll({results:[],remaining:0},[1,2,3]).remaining).toBe(0);
  for (const payload of [[], {results:[], remaining:1}, {results:[sample(1)],remaining:0},
    {results:[sample(1),sample(1),sample(2)],remaining:4}, {results:[sample(1)],remaining:1},
    {results:[{ id:'4',name:'Route' }],remaining:1}, {results:[sample(4)],remaining:NaN}]) {
    expect(()=>parseUnseenRoll(payload,[1])).toThrow('unavailable');
  }
  expect(()=>parseUnseenRoll({results:[],remaining:0},Array.from({length:201},(_,i)=>i+1))).toThrow('unavailable');
});
it('guest opt-in sends exact current filters and one exclusion list, omits credentials and does not retry pool conflict',async()=>{
  jest.mocked(global.fetch).mockResolvedValue(response(409,{code:'roulette_pool_changed'}));
  await expect(fetchUnseenRoulette({countries:['2'], year:'2025'},[1,2],null,new AbortController().signal,getCatalogMatchScopeKey()!,()=>true)).rejects.toMatchObject({kind:'pool_changed'});
  expect(global.fetch).toHaveBeenCalledTimes(1);
  const [url,init]=jest.mocked(global.fetch).mock.calls[0];
  const query=new URL(String(url)).searchParams;
  expect(query.get('mode')).toBe('unseen');expect(query.get('exclude_ids')).toBe('1,2');
  expect(JSON.parse(query.get('where')!)).toMatchObject({countries:[2],year:'2025',publish:1,moderation:1});
  expect(init).toMatchObject({credentials:'omit'});
  expect(init?.headers).not.toHaveProperty('X-MeTravel-Expected-Owner');
});
it('authenticated request uses captured owner and no guest replay on mismatch',async()=>{
  jest.mocked(useAuthStore.getState).mockReturnValue({authReady:true,isAuthenticated:true,userId:'7'} as ReturnType<typeof useAuthStore.getState>);
  jest.mocked(global.fetch).mockResolvedValue(response(409,{code:'session_owner_mismatch'}));
  await expect(fetchUnseenRoulette({},[3],'7',new AbortController().signal,getCatalogMatchScopeKey()!,()=>true)).rejects.toMatchObject({kind:'session_changed'});
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(jest.mocked(global.fetch).mock.calls[0][1]?.headers).toHaveProperty('X-MeTravel-Expected-Owner','7');
});
it('does not dispatch after native credential retrieval moves the session mark',async()=>{
  jest.mocked(useAuthStore.getState).mockReturnValue({authReady:true,isAuthenticated:true,userId:'7'} as ReturnType<typeof useAuthStore.getState>);
  jest.mocked(shouldUseStoredAuthToken).mockReturnValue(true);
  jest.mocked(getSecureItem).mockImplementation(async()=>{jest.mocked(getSessionWriteMark).mockReturnValue(2);return 'test-token';});
  await expect(fetchUnseenRoulette({},[3],'7',new AbortController().signal,getCatalogMatchScopeKey()!,()=>true)).rejects.toMatchObject({kind:'session_changed'});
  expect(global.fetch).not.toHaveBeenCalled();
});

it.each(['mark','transition'] as const)('rejects a stale captured signed scope before credential read (%s)', async kind => {
  jest.mocked(useAuthStore.getState).mockReturnValue({authReady:true,isAuthenticated:true,userId:'7'} as ReturnType<typeof useAuthStore.getState>);
  jest.mocked(shouldUseStoredAuthToken).mockReturnValue(true);
  const old = getCatalogMatchScopeKey()!;
  if (kind === 'mark') jest.mocked(getSessionWriteMark).mockReturnValue(2);
  else jest.mocked(getAuthTransitionRevision).mockReturnValue(2);
  await expect(fetchUnseenRoulette({},[3],'7',new AbortController().signal,old,()=>true)).rejects.toMatchObject({kind:'session_changed'});
  expect(getSecureItem).not.toHaveBeenCalled();
  expect(global.fetch).not.toHaveBeenCalled();
});

it('refuses unsettled guest identity and a retired view, even when the owner session is otherwise unchanged', async () => {
  const key=getCatalogMatchScopeKey()!;
  await expect(fetchUnseenRoulette({},[],null,new AbortController().signal,key,()=>false)).rejects.toMatchObject({kind:'session_changed'});
  jest.mocked(useAuthStore.getState).mockReturnValue({authReady:false,isAuthenticated:false,userId:null} as ReturnType<typeof useAuthStore.getState>);
  await expect(fetchUnseenRoulette({},[],null,new AbortController().signal,key,()=>true)).rejects.toMatchObject({kind:'session_changed'});
  expect(global.fetch).not.toHaveBeenCalled();
});

it('rejects delayed body after the exact same owner rotates, with one signed request and no replay', async () => {
  jest.mocked(useAuthStore.getState).mockReturnValue({authReady:true,isAuthenticated:true,userId:'7'} as ReturnType<typeof useAuthStore.getState>);
  let release!: (value:unknown)=>void;
  const body=new Promise<unknown>(resolve=>{release=resolve});
  const json=jest.fn(()=>body);
  jest.mocked(global.fetch).mockResolvedValue({status:200,ok:true,json} as Response);
  const old=getCatalogMatchScopeKey()!;
  const pending=fetchUnseenRoulette({},[],'7',new AbortController().signal,old,()=>true);
  await Promise.resolve();
  expect(json).toHaveBeenCalledTimes(1);
  jest.mocked(getSessionWriteMark).mockReturnValue(2);
  release({results:[sample(4)],remaining:1});
  await expect(pending).rejects.toMatchObject({kind:'session_changed'});
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(jest.mocked(global.fetch).mock.calls[0][1]?.headers).toHaveProperty('X-MeTravel-Expected-Owner','7');
});
