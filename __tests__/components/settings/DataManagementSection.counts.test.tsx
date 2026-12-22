import React from 'react'
import { act, render, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import DataManagementSection from '@/components/settings/DataManagementSection'
import { createSettingsStyles } from '@/components/screens/settings/settings.styles'
import { getThemedColors } from '@/constants/designSystem'
import { setActiveQueryClient } from '@/api/activeQueryClient'
import { apiClient } from '@/api/client'
import { queryKeys } from '@/api/queryKeys'
import { invalidateBlockSensitiveQueries } from '@/api/blockSensitiveQueries'

const mockFavorites = jest.fn()
const mockHistory = jest.fn()
const clearFavorites = jest.fn()
const clearHistory = jest.fn()
const auth = { userId: '42', isAuthenticated:true, authReady:true }
jest.mock('@/context/AuthContext', () => ({ useAuth: (selector?: (value: typeof auth)=>unknown) => selector ? selector(auth) : auth }))
jest.mock('expo-router', () => ({ useIsFocused: () => true }))
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => auth.isAuthenticated ? auth.userId : null }))
jest.mock('@/utils/settingsOwnerScope', () => ({
  captureSettingsOwnerScope: (owner: string | null) => owner && auth.isAuthenticated && auth.userId === owner ? {
    owner, isCurrent: () => auth.isAuthenticated && auth.userId === owner,
    beforeFetch: () => { if (!auth.isAuthenticated || auth.userId !== owner) throw new Error('Owner changed') },
  } : null,
}))
jest.mock('@/api/client', () => ({ apiClient: { request: jest.fn() } }))
const request = jest.mocked(apiClient.request)
const dto=(count:number)=>Array.from({length:count},(_,i)=>({id:i+1,name:'synthetic',updated_at:'2026-01-01T00:00:00Z'}))
const colors=getThemedColors(false)
const makeUI=()=> <DataManagementSection colors={colors} styles={createSettingsStyles(colors)} handleClearFavorites={clearFavorites} handleClearHistory={clearHistory}/>
beforeEach(()=>{
  jest.clearAllMocks()
  auth.userId='42'; auth.isAuthenticated=true
  request.mockImplementation((endpoint, options)=>{
    options?.beforeFetch?.()
    const owner=endpoint.split('/')[2]
    return endpoint.endsWith('/history/') ? mockHistory(owner) : mockFavorites(owner)
  })
})
afterEach(()=>setActiveQueryClient(null))
describe('#4464 cold and warm collection counters',()=>{
  it('cold lookup loads 3 favorites and 5 history, warm lookup remains consistent without cleanup',async()=>{
    let finishFavorites!:(rows:unknown[])=>void, finishHistory!:(rows:unknown[])=>void
    mockFavorites.mockReturnValue(new Promise(resolve=>{finishFavorites=resolve}))
    mockHistory.mockReturnValue(new Promise(resolve=>{finishHistory=resolve}))
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    setActiveQueryClient(client)
    const wrapper=({children}:{children:React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>
    const first=await render(makeUI(),{wrapper})
    await waitFor(()=>expect(mockFavorites).toHaveBeenCalledWith('42'))
    await waitFor(()=>expect(mockHistory).toHaveBeenCalledWith('42'))
    expect(first.getAllByText('Загрузка…')).toHaveLength(2)
    expect(first.queryByText('0 шт.')).toBeNull()
    await act(async()=>{finishFavorites(dto(3));finishHistory(dto(5))})
    await first.findByText('3 шт.'); await first.findByText('5 шт.')
    await first.unmount()
    const warm=await render(makeUI(),{wrapper})
    await warm.findByText('3 шт.'); await warm.findByText('5 шт.')
    expect(mockFavorites).toHaveBeenCalledTimes(2)
    expect(mockHistory).toHaveBeenCalledTimes(2)
    expect(clearFavorites).not.toHaveBeenCalled()
    expect(clearHistory).not.toHaveBeenCalled()
  })
  it('uses authoritative 65/77 totals despite 20-row pages and a cached empty array; switches owner', async()=>{
    const page=(count:number)=>({count, next:'https://synthetic.invalid/page2', results:dto(20)})
    let late!: (value:unknown)=>void
    mockFavorites.mockImplementation((owner:string)=>owner==='42' ? Promise.resolve(page(65)) : new Promise(resolve=>{late=resolve}))
    mockHistory.mockImplementation((owner:string)=>owner==='42' ? Promise.resolve(page(77)) : Promise.resolve({count:0,next:null,results:[]}))
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    client.setQueryData(queryKeys.favorites('42'),[])
    client.setQueryData(queryKeys.viewHistory('42'),[])
    setActiveQueryClient(client)
    const ui=await render(makeUI(),{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>})
    expect(ui.queryByText('0 шт.')).toBeNull()
    await ui.findByText('На сервере: 65 (локальные могут не учитываться)')
    await ui.findByText('На сервере: 77 (локальные могут не учитываться)')
    auth.userId='43'
    await ui.rerender(makeUI())
    expect(ui.queryByText(/На сервере: 65/)).toBeNull()
    await ui.findByText('0 шт.')
    await act(async()=>late({count:2,next:null,results:dto(2)}))
    await ui.findByText('2 шт.')
    expect(ui.queryByText(/На сервере: 77/)).toBeNull()
    auth.isAuthenticated=false
    await ui.rerender(makeUI())
    expect(ui.queryByText('2 шт.')).toBeNull()
    expect(ui.getAllByText('количество недоступно')).toHaveLength(2)
    expect(clearFavorites).not.toHaveBeenCalled()
  })
  it('late A response cannot overwrite B and B recovers from identity cache removal',async()=>{
    let lateA!:(value:unknown)=>void
    mockFavorites.mockImplementation((owner:string)=>owner==='42' ? new Promise(resolve=>{lateA=resolve}) : Promise.resolve({count:2,next:null,results:dto(2)}))
    mockHistory.mockImplementation((owner:string)=>Promise.resolve({count:owner==='42'?0:4,next:null,results:dto(owner==='42'?0:4)}))
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    setActiveQueryClient(client)
    const ui=await render(makeUI(),{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>})
    await waitFor(()=>expect(mockFavorites).toHaveBeenCalledWith('42'))
    auth.userId='43'
    await ui.rerender(makeUI())
    await ui.findByText('2 шт.'); await ui.findByText('4 шт.')
    await act(async()=>lateA({count:61,next:'page2',results:dto(20)}))
    expect(ui.queryByText(/На сервере: 61/)).toBeNull()
    await act(async()=>client.removeQueries({queryKey:queryKeys.settingsDataSummary('43','favorite-travels'),exact:true}))
    await waitFor(()=>expect(mockFavorites.mock.calls.filter(([owner])=>owner==='43')).toHaveLength(2))
    await ui.findByText('2 шт.')
    expect(ui.queryByText(/На сервере: 61/)).toBeNull()
  })
  it('refetches both mounted counters on block and never re-adds hidden stale travel ids', async()=>{
    mockFavorites.mockResolvedValue(dto(3))
    mockHistory.mockResolvedValue(dto(5))
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    client.setQueryData(queryKeys.viewHistory('42'), [{id:5,type:'travel',title:'synthetic old history'}])
    setActiveQueryClient(client)
    const ui=await render(makeUI(),{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>})
    await ui.findByText('3 шт.'); await ui.findByText('5 шт.')
    let finishFavorites!:(rows:unknown[])=>void, finishHistory!:(rows:unknown[])=>void
    mockFavorites.mockReturnValueOnce(new Promise(resolve=>{finishFavorites=resolve}))
    mockHistory.mockReturnValueOnce(new Promise(resolve=>{finishHistory=resolve}))
    await act(async()=>invalidateBlockSensitiveQueries(client,'block'))
    await waitFor(()=>expect(mockFavorites).toHaveBeenCalledTimes(2))
    await waitFor(()=>expect(mockHistory).toHaveBeenCalledTimes(2))
    expect(ui.queryByText('0 шт.')).toBeNull()
    await act(async()=>{finishFavorites(dto(2));finishHistory(dto(4))})
    await ui.findByText('2 шт.')
    await ui.findByText('На сервере: 4 (локальные могут не учитываться)')
    expect(ui.queryByText('5 шт.')).toBeNull()
    expect(clearFavorites).not.toHaveBeenCalled()
    expect(clearHistory).not.toHaveBeenCalled()
  })
  it('rejects malformed or contradictory metadata rather than claiming empty', async()=>{
    mockFavorites.mockResolvedValue({count:65,next:null,results:[]})
    mockHistory.mockResolvedValue({count:0,next:null,results:[]})
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    setActiveQueryClient(client)
    const ui=await render(makeUI(),{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>})
    await ui.findByText('количество недоступно'); await ui.findByText('0 шт.')
    expect(ui.getAllByText('0 шт.')).toHaveLength(1)
  })
  it('a failed cold request does not display a false zero, but successful empty does',async()=>{
    mockFavorites.mockRejectedValue(new Error('synthetic unavailable'))
    mockHistory.mockResolvedValue([])
    const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
    setActiveQueryClient(client)
    const ui=await render(makeUI(),{wrapper:({children})=><QueryClientProvider client={client}>{children}</QueryClientProvider>})
    await ui.findByText('количество недоступно')
    await ui.findByText('0 шт.')
    expect(ui.getAllByText('0 шт.')).toHaveLength(1)
  })
})
