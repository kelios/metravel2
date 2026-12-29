/** @jest-environment jsdom */
import type { UseMyTravelsResult } from '@/hooks/useMyTravels'

// #4493: actual RNW input + real web React root/QueryClient/timers.
let React: typeof import('react')
let createRoot: typeof import('react-dom/client').createRoot
let QueryClient: typeof import('@tanstack/react-query').QueryClient
let QueryClientProvider: typeof import('@tanstack/react-query').QueryClientProvider
let OwnTravelFilters: typeof import('@/components/screens/profile/OwnTravelFilters').OwnTravelFilters
let useProfileTravelTabList: typeof import('@/components/screens/profile/useProfileTravelTabList').useProfileTravelTabList
let fireEvent: typeof import('@testing-library/dom').fireEvent
let mockFetch: jest.MockedFunction<typeof import('@/api/travelsApi').fetchMyTravels>
let mockViewer = '1'
let useMyTravels: typeof import('@/hooks/useMyTravels').useMyTravels

beforeAll(() => {
  jest.resetModules()
  jest.doMock('react-native', () => jest.requireActual('react-native-web'))
  jest.doMock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockViewer }))
  jest.doMock('@/stores/authStore', () => ({ getAuthSessionGeneration: () => 1, useAuthStore: { getState: () => ({authReady:true,isAuthenticated:true,userId:mockViewer}) } }))
  jest.doMock('@/api/travelsApi', () => ({ fetchMyTravels: jest.fn(), deleteTravel: jest.fn(), unwrapMyTravelsPayload: jest.requireActual('@/api/travelUserQueries').unwrapMyTravelsPayload }))
  jest.doMock('@/utils/toast', () => ({ showToastMessage: jest.fn() }))
  jest.doMock('@/utils/confirmAction', () => ({ confirmAction: jest.fn() }))
  React = require('react')
  ;({createRoot} = require('react-dom/client'))
  ;({QueryClient,QueryClientProvider} = require('@tanstack/react-query'))
  ;({OwnTravelFilters} = require('@/components/screens/profile/OwnTravelFilters'))
  ;({useProfileTravelTabList} = require('@/components/screens/profile/useProfileTravelTabList'))
  ;({useMyTravels} = require('@/hooks/useMyTravels'))
  ;({fireEvent} = require('@testing-library/dom'))
  mockFetch = require('@/api/travelsApi').fetchMyTravels
})

const allTravels: UseMyTravelsResult = {
  myTravels: [], engagementSummary:null, publicationCounts:null,publicationCountsUnavailable:false,
  isLoading:false,isLoadingMore:false,removingTravelId:null,hasMore:false,error:null,nextPageError:null,
  retryNextPage:async()=>{},load:async()=>{},loadMore:async()=>{},remove:async()=>true,
}
const rows=Array.from({length:70},(_,i)=>({id:i+1,name:i<50?`QA Draft ${String(i+1).padStart(2,'0')}`:`QA Published ${String(i-49).padStart(2,'0')}`,slug:`qa-${i+1}`,url:`/travels/qa-${i+1}`,publication_status:i<50?'draft':'published',updated_at:new Date(2026,0,i+1).toISOString()}))
const actEnvironment=globalThis as typeof globalThis & {IS_REACT_ACT_ENVIRONMENT?:boolean}
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(fn:()=>boolean,ms=2200){const t=Date.now();while(!fn()&&Date.now()-t<ms)await delay(15);return fn()}

it('pure text search from real RNW input dispatches before any sort and keeps focus', async () => {
  jest.useRealTimers()
  mockViewer='1'
  mockFetch.mockClear()
  mockFetch.mockImplementation(async ({publicationStatus,query,page=1,perPage=20,sort})=>{
    const selected=rows.filter(row=>(!publicationStatus||publicationStatus.includes(row.publication_status))&&(!query||row.name.toLowerCase().includes(query.toLowerCase())))
    if(sort==='updated_desc')selected.reverse()
    return {results:selected.slice((page-1)*perPage,page*perPage),count:selected.length}
  })
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host)
  let committed: ReturnType<typeof useProfileTravelTabList>|undefined
  const noOp=()=>{}
  function Fixture(){
    const list=useProfileTravelTabList({activeTab:'draftTravels',userId:'1',perPage:20,allTravels,onAfterRemove:noOp})
    React.useLayoutEffect(()=>{committed=list})
    return React.createElement('main',null,list.controls&&React.createElement(OwnTravelFilters,list.controls),React.createElement('div',{'data-testid':'rows'},list.travels.map(x=>React.createElement('p',{key:x.id},x.name))))
  }
  const previousActEnvironment=actEnvironment.IS_REACT_ACT_ENVIRONMENT
  ;actEnvironment.IS_REACT_ACT_ENVIRONMENT=false
  try {
    root.render(React.createElement(QueryClientProvider,{client},React.createElement(Fixture)))
    expect(await until(()=>committed?.travels.length===20)).toBe(true)
    const field=host.querySelector('input')!;expect(field).toBeTruthy();field.focus()
    fireEvent.input(field,{target:{value:'QA Draft 50'}})
    expect(await until(()=>committed?.controls?.text==='QA Draft 50',500)).toBe(true)
    const dispatched=await until(()=>mockFetch.mock.calls.some(([p])=>p.query==='QA Draft 50'&&!p.sort))
    expect(dispatched).toBe(true)
    expect(await until(()=>committed?.travels.length===1&&committed?.travels[0].id===50)).toBe(true)
    expect(document.activeElement).toBe(field)
    expect(mockFetch.mock.calls.filter(([p])=>p.query==='QA Draft 50')).toHaveLength(1)
    fireEvent.input(field,{target:{value:'QA Published 01'}})
    expect(await until(()=>mockFetch.mock.calls.some(([p])=>p.query==='QA Published 01'&&!p.sort))).toBe(true)
    expect(await until(()=>committed?.isLoading===false&&committed?.travels.length===0)).toBe(true)
    expect(document.activeElement).toBe(field)
    expect(await until(()=>!client.getQueryCache().getAll().some(q=>(q.queryKey[4] as {query?:string}|undefined)?.query==='QA Draft 50'))).toBe(true)
  } finally {root.unmount();client.clear();host.remove();actEnvironment.IS_REACT_ACT_ENVIRONMENT=previousActEnvironment}
})


it('a delayed search load cannot rebind a retired owner', async () => {
  jest.useRealTimers()
  mockViewer='1'
  mockFetch.mockClear().mockResolvedValue({results:[rows[49]],count:1})
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
  const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host)
  const previousActEnvironment=actEnvironment.IS_REACT_ACT_ENVIRONMENT
  ;actEnvironment.IS_REACT_ACT_ENVIRONMENT=false
  let model: UseMyTravelsResult|undefined
  function Fixture({owner}:{owner:string}) {
    const current=useMyTravels({userId:owner,perPage:20,includeDrafts:true,query:'QA Draft 50',probeDraftsCount:false})
    React.useLayoutEffect(()=>{model=current})
    const {load}=current
    React.useEffect(()=>{void load()},[load])
    return React.createElement('main',null,current.myTravels.length)
  }
  const render=(owner:string)=>root.render(React.createElement(QueryClientProvider,{client},React.createElement(Fixture,{owner})))
  try {
    render('1')
    expect(await until(()=>mockFetch.mock.calls.some(([p])=>p.user_id==='1'))).toBe(true)
    const retired=model!.load
    mockViewer='2';render('2')
    expect(await until(()=>mockFetch.mock.calls.some(([p])=>p.user_id==='2'))).toBe(true)
    const oldCount=mockFetch.mock.calls.filter(([p])=>p.user_id==='1').length
    await retired();await delay(60)
    expect(mockFetch.mock.calls.filter(([p])=>p.user_id==='1')).toHaveLength(oldCount)
    expect(await until(()=>!client.getQueryCache().getAll().some(q=>q.queryKey[2]==='1'&&q.queryKey[3]==='1'))).toBe(true)
  } finally {root.unmount();client.clear();host.remove();mockViewer='1';actEnvironment.IS_REACT_ACT_ENVIRONMENT=previousActEnvironment}
})
