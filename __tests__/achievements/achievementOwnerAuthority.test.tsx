import React from 'react'
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { ApiError } from '@/api/clientErrors'
import { queryKeys } from '@/api/queryKeys'
import type { AchievementOwnerTransport } from '@/api/achievementOwnerTransport'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'
import { scopeAchievementQueryKey, useAchievementOwnerScope } from '@/hooks/useAchievementOwnerScope'
import { useAuthStore } from '@/stores/authStore'
import { MOCK_MY_ACHIEVEMENTS, MOCK_PUBLIC_ACHIEVEMENTS, MOCK_RARE_AWARDS } from '@/api/achievementsMock'
import { MOCK_CHARACTER_STATE, MOCK_PLACE_FIRST_BADGES } from '@/api/gamificationMock'
import type { MyAchievements } from '@/api/achievements'
import type { CharacterState } from '@/api/gamification'
import { useMyAchievements, useMyRareAwards, useOwnPeerAchievements } from '@/hooks/useAchievementsApi'
import { useMyCharacter, useMyGamificationProgress, useMyPlaceFirstBadges, useChooseCharacterPath } from '@/hooks/useGamification'
import { fetchMyAchievements, fetchMyRareAwards, fetchOwnPeerAchievements } from '@/api/achievements'
import { fetchMyCharacter, fetchMyGamificationProgress, fetchMyPlaceFirstBadges, chooseCharacterPath } from '@/api/gamification'
import { trackPathChosen, trackPlaceFirstBadgeEarned } from '@/utils/gamificationAnalytics'
import RecentAwardsTab from '@/components/achievements/RecentAwardsTab'
import AchievementsSection from '@/components/achievements/AchievementsSection'
import RareAwardsSection from '@/components/achievements/RareAwardsSection'
import BadgeUnlockToast from '@/components/achievements/BadgeUnlockToast'
import PlaceFirstBadgeToast from '@/components/achievements/PlaceFirstBadgeToast'

let mockGeneration = 1, mockMark = 1
const mockMarkListeners = new Set<() => void>()
jest.mock('@/stores/authStore', () => ({
  useAuthStore: jest.requireActual('zustand').create(() => ({ isAuthenticated:true,userId:'7',username:'Fixture A',authReady:true })),
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/utils/authTokenStore', () => ({
  getSessionWriteMark: () => mockMark,
  subscribeSessionWriteMark: (listener:()=>void) => { mockMarkListeners.add(listener); return () => { mockMarkListeners.delete(listener) } },
}))
jest.mock('@/utils/authTransition', () => ({
  getAuthTransitionRevision: () => 1, subscribeAuthTransition: () => () => {}, isAuthTransitionBlocked: () => false,
  authTransitionAbort: () => Object.assign(new Error('retired'), {name:'AbortError'}),
}))
jest.mock('@/api/achievements', () => ({ fetchMyAchievements: jest.fn(), fetchMyRareAwards: jest.fn(), fetchOwnPeerAchievements: jest.fn() }))
jest.mock('@/api/gamification', () => ({ ...jest.requireActual('@/api/gamification'),
  fetchMyCharacter: jest.fn(), fetchMyGamificationProgress: jest.fn(), fetchMyPlaceFirstBadges: jest.fn(), chooseCharacterPath: jest.fn(),
}))
jest.mock('@/utils/gamificationAnalytics', () => ({ trackPathChosen:jest.fn(), trackPlaceFirstBadgeEarned:jest.fn() }))
jest.mock('@/components/achievements/BadgeMedal', () => ({ __esModule:true,default:({badge}:{badge:{name:string}})=>{
  const {Text}=require('react-native'); return require('react').createElement(Text,null,badge.name)
} }))
jest.mock('@/components/achievements/BadgeDetailSheet', () => ({ __esModule:true, default:()=>null }))
jest.mock('@/components/achievements/AchievementsGalleryModal', () => ({ __esModule:true,...jest.requireActual('@/components/achievements/AchievementsGalleryModal'),default:()=>null }))
jest.mock('@/components/achievements/RareAwardCard', () => ({ __esModule:true,default:({award}:{award:{title:string}})=>{
 const {Text}=require('react-native'); return require('react').createElement(Text,null,award.title)
} }))
jest.mock('@/components/achievements/RankBar', () => ({ __esModule:true,default:()=>null }))
jest.mock('@/i18n/useLocaleRevision',()=>({useLocaleRevision:()=> 'ru'}))

const empty: MyAchievements = { ...MOCK_MY_ACHIEVEMENTS, earned:[],locked:[],recentlyEarned:[],rareAwards:[],characterDto:null,progressionDto:null }
const earned = (name:string):MyAchievements => {
  const item={...MOCK_MY_ACHIEVEMENTS.earned[0],badge:{...MOCK_MY_ACHIEVEMENTS.earned[0].badge,name}}
  return {...empty,earned:[item],recentlyEarned:[item],rareAwards:[MOCK_RARE_AWARDS[0]]}
}
const deferred = <T,>() => {
  let resolve!: (value:T)=>void, reject!: (error:Error)=>void
  const promise=new Promise<T>((a,b)=>{resolve=a;reject=b})
  return {promise,resolve,reject}
}
const confirm = async (scope:AchievementOwnerTransport, data:MyAchievements | Promise<MyAchievements>) => {
  scope.beforeFetch();const value=await data;scope.beforeFetch();scope.confirmPrimary?.();return value
}
let client:QueryClient
const wrapper=({children}:{children:React.ReactNode})=><QueryClientProvider client={client}>{children}</QueryClientProvider>
const mine=jest.mocked(fetchMyAchievements)
const peers=jest.mocked(fetchOwnPeerAchievements)
const rare=jest.mocked(fetchMyRareAwards)
const char=jest.mocked(fetchMyCharacter)
const progress=jest.mocked(fetchMyGamificationProgress)
const places=jest.mocked(fetchMyPlaceFirstBadges)
const choose=jest.mocked(chooseCharacterPath)
const switchOwner=async (owner:string|null)=>act(async()=>{
  mockGeneration++;mockMark++
  useAuthStore.setState({isAuthenticated:owner!=null,userId:owner,username:owner??'',authReady:true})
  mockMarkListeners.forEach(fn=>fn())
})
beforeEach(()=>{
  jest.clearAllMocks();mine.mockReset();peers.mockReset();rare.mockReset();char.mockReset();progress.mockReset();places.mockReset();choose.mockReset()
  mockGeneration=1;mockMark=1;useAuthStore.setState({isAuthenticated:true,userId:'7',username:'Fixture A',authReady:true})
  client=new QueryClient({defaultOptions:{queries:{retryDelay:0,gcTime:Infinity},mutations:{retry:false}}})
  mine.mockImplementation((_locale,scope)=>confirm(scope, earned('Current award')))
  peers.mockResolvedValue({...MOCK_PUBLIC_ACHIEVEMENTS,peerReceived:[]})
  rare.mockResolvedValue([]);char.mockResolvedValue(MOCK_CHARACTER_STATE);progress.mockResolvedValue({lines:[]});places.mockResolvedValue(MOCK_PLACE_FIRST_BADGES)
})
afterEach(()=>{client.clear()})

it.each([['recent',RecentAwardsTab,'Пока нет новых наград'],['all',AchievementsSection,'Нет подходящих наград.']] as const)
('renders cold %s failure/retry separately from loading and successful zero',async(kind,Panel,_emptyText)=>{
 const pending=deferred<MyAchievements>();mine.mockReturnValue(pending.promise)
 const view=await render(kind==='all'?<AchievementsSection bare/>:<Panel/>,{wrapper})
 expect(view.queryByTestId('achievement-load-error')).toBeNull()
 mine.mockRejectedValue(new ApiError(503,'unavailable'))
 await act(async()=>pending.reject(new ApiError(503,'unavailable')))
 await waitFor(()=>expect(view.getByText('Не удалось загрузить награды.')).toBeTruthy())
 expect(view.queryByText(/Пока нет новых наград/)).toBeNull();expect(view.queryByText('Нет подходящих наград.')).toBeNull()
 mine.mockImplementation((_locale,scope)=>confirm(scope,empty))
 await fireEvent.press(view.getByTestId('achievement-load-retry'))
 await waitFor(()=>expect(view.queryByTestId('achievement-load-error')).toBeNull())
 if(kind==='recent')await waitFor(()=>expect(view.getByText(/Пока нет новых наград/)).toBeTruthy())
 else await waitFor(()=>expect(view.getByText('Нет подходящих наград.')).toBeTruthy())
})

it('retains verified warm award on transient 503 and displays refresh error; guest never sees it',async()=>{
 const view=await render(<RecentAwardsTab/>,{wrapper})
 await waitFor(()=>expect(view.getByText('Current award')).toBeTruthy())
 mine.mockRejectedValue(new ApiError(503,'transient'))
 await act(async()=>{await client.invalidateQueries({queryKey:queryKeys.achievementsMeAll('7')})})
 await waitFor(()=>expect(view.getByText('Не удалось обновить награды. Показаны последние загруженные данные.')).toBeTruthy())
 expect(view.getByText('Current award')).toBeTruthy()
 mine.mockRejectedValue(new ApiError(0,'offline',{offline:true}))
 await fireEvent.press(view.getByTestId('achievement-load-retry'))
 await waitFor(()=>expect(view.getByText('Current award')).toBeTruthy())
 await switchOwner(null)
 expect(view.queryByText('Current award')).toBeNull();expect(view.queryByText('Не удалось загрузить награды.')).toBeNull()
 expect(view.getByText(/Войдите, чтобы видеть свои награды/)).toBeTruthy()
})

const useAll=()=>({ a:useMyAchievements(), b:useMyAchievements(), rare:useMyRareAwards(), character:useMyCharacter(),
  progression:useMyGamificationProgress(), places:useMyPlaceFirstBadges(), peers:useOwnPeerAchievements() })
it('one primary across mounted observers; sibling definitive denial hides all old-epoch data and stale success cannot resurrect; explicit primary retry restores',async()=>{
 const screen=await renderHook(useAll,{wrapper})
 await waitFor(()=>expect(screen.result.current.a.data?.earned[0].badge.name).toBe('Current award'))
 await waitFor(()=>expect(screen.result.current.character.data).toBeDefined())
 expect(mine).toHaveBeenCalledTimes(1)
 expect(screen.result.current.rare.data).toEqual([MOCK_RARE_AWARDS[0]])
 const stale=deferred<MyAchievements>(); mine.mockImplementationOnce((_locale,scope)=>confirm(scope,stale.promise))
 let pending!:Promise<void>
 await act(async()=>{ pending=client.invalidateQueries({queryKey:queryKeys.achievementsMeAll('7')}) })
 await waitFor(()=>expect(mine).toHaveBeenCalledTimes(2))
 places.mockRejectedValue(new ApiError(403,'denied'))
 await act(async()=>{await client.invalidateQueries({queryKey:queryKeys.gamificationPlaceBadgesMe('7')})})
 await waitFor(()=>expect(screen.result.current.a.isError).toBe(true))
 const assertHidden=()=>{ for(const q of Object.values(screen.result.current)) expect(q.data).toBeUndefined() }
 assertHidden();expect(mine).toHaveBeenCalledTimes(2)
 await act(async()=>stale.resolve(earned('Stale award')));await pending
 assertHidden();expect(mine).toHaveBeenCalledTimes(2)
 await screen.unmount();const reopened=await renderHook(useAll,{wrapper})
 expect(reopened.result.current.a.isError).toBe(true)
 for(const q of Object.values(reopened.result.current)) expect(q.data).toBeUndefined()
 // Mock/fallback returns data but never confirms authority. It is not a recovery.
 mine.mockResolvedValueOnce(earned('Mock award'))
 await act(async()=>{await reopened.result.current.a.refetch()})
 expect(reopened.result.current.a.data).toBeUndefined();expect(reopened.result.current.a.isError).toBe(true)
 mine.mockImplementation((_locale,scope)=>confirm(scope,earned('Recovered award')));places.mockResolvedValue([])
 await act(async()=>{await reopened.result.current.a.refetch()})
 await waitFor(()=>expect(reopened.result.current.b.data?.earned[0].badge.name).toBe('Recovered award'))
 expect(reopened.result.current.a.isError).toBe(false)
})

it('same-owner credential rotation and A→B→A never reuse old cache or pending results',async()=>{
 const first=deferred<MyAchievements>();mine.mockImplementationOnce((_locale,scope)=>confirm(scope,first.promise))
 const screen=await renderHook(()=>useMyAchievements(),{wrapper})
 await waitFor(()=>expect(mine).toHaveBeenCalledTimes(1))
 const firstKey=screen.result.current.queryKey
 mine.mockImplementation((_locale,scope)=>confirm(scope,earned('Rotated award')))
 await act(async()=>{mockMark++;mockMarkListeners.forEach(fn=>fn())})
 await waitFor(()=>expect(screen.result.current.data?.earned[0].badge.name).toBe('Rotated award'))
 expect(screen.result.current.queryKey).not.toEqual(firstKey)
 mine.mockImplementation((_locale,scope)=>confirm(scope,earned('B award')));await switchOwner('8')
 await waitFor(()=>expect(screen.result.current.data?.earned[0].badge.name).toBe('B award'))
 mine.mockImplementation((_locale,scope)=>confirm(scope,earned('New A award')));await switchOwner('7')
 await waitFor(()=>expect(screen.result.current.data?.earned[0].badge.name).toBe('New A award'))
 await act(async()=>first.resolve(earned('Retired A award')))
 expect(screen.result.current.data?.earned[0].badge.name).toBe('New A award')
 expect(client.getQueryData(firstKey)).toBeUndefined()
})

it('late path selection cannot update replacement account cache or analytics',async()=>{
 const pending=deferred<CharacterState>();choose.mockImplementationOnce(async(_input,scope)=>{scope.beforeFetch();const result=await pending.promise;scope.beforeFetch();return result})
 const screen=await renderHook(()=>useChooseCharacterPath(),{wrapper})
 await act(async()=>screen.result.current.mutate({pathSlug:'fox'}))
 await waitFor(()=>expect(choose).toHaveBeenCalledTimes(1))
 await switchOwner('8')
 const key=scopeAchievementQueryKey(queryKeys.gamificationCharacterMe('8'),getCatalogMatchScopeKey(),0)
 await act(async()=>pending.resolve(MOCK_CHARACTER_STATE))
 expect(client.getQueryData(key)).toBeUndefined();expect(trackPathChosen).not.toHaveBeenCalled()
})

it.each([new ApiError(401,'expired'),new ApiError(403,'denied'),new ApiError(409,'changed',{code:'session_owner_mismatch'})])('definitive %s differs from warm outage and dedupes explicit primary retry', async error => {
 const result=await renderHook(()=>({one:useMyAchievements(),two:useMyAchievements()}),{wrapper})
 await waitFor(()=>expect(result.result.current.one.data).toBeDefined())
 mine.mockRejectedValue(error)
 await act(async()=>{await client.invalidateQueries({queryKey:queryKeys.achievementsMeAll('7')})})
 await waitFor(()=>expect(result.result.current.one.isError).toBe(true))
 expect(result.result.current.one.data).toBeUndefined();expect(result.result.current.two.data).toBeUndefined()
 const retry=deferred<MyAchievements>();mine.mockImplementation((_locale,scope)=>confirm(scope,retry.promise))
 const count=mine.mock.calls.length
 let first!:ReturnType<typeof result.result.current.one.refetch>,second!:typeof first
 await act(async()=>{first=result.result.current.one.refetch();second=result.result.current.two.refetch()})
 await waitFor(()=>expect(mine).toHaveBeenCalledTimes(count+1))
 await act(async()=>retry.resolve(earned('Recovered')))
 await Promise.all([first,second]);await waitFor(()=>expect(result.result.current.two.data?.earned[0].badge.name).toBe('Recovered'))
})

it('cold offline paused query is not misrepresented as empty and resumes on connection',async()=>{
 onlineManager.setOnline(false)
 try {
  const view=await render(<RecentAwardsTab/>,{wrapper})
  await waitFor(()=>expect(view.getByText('Не удалось загрузить награды.')).toBeTruthy())
  expect(mine).not.toHaveBeenCalled();expect(view.queryByText(/Пока нет новых наград/)).toBeNull()
  await act(async()=>onlineManager.setOnline(true))
  await waitFor(()=>expect(view.getByText('Current award')).toBeTruthy())
 } finally { onlineManager.setOnline(true) }
})

it('a mock recovery already in flight cannot acquire authority from another real primary retry',async()=>{
 const result=await renderHook(useAchievementOwnerScope,{wrapper})
 await act(async()=>{ await expect(result.result.current.run(async()=>{throw new ApiError(403,'denied')},{primary:true})).rejects.toMatchObject({status:403}) })
 expect(result.result.current.denied).toBe(true)
 const late=deferred<string>();let old!:Promise<string>
 await act(async()=>{old=result.result.current.run(()=>late.promise,{primary:true})})
 await act(async()=>{await result.result.current.run(async scope=>{scope.confirmPrimary?.();return 'actual'},{primary:true})})
 expect(result.result.current.denied).toBe(false)
 await act(async()=>{late.resolve('mock');await expect(old).rejects.toMatchObject({name:'AbortError'})})
 expect(result.result.current.denied).toBe(false)
})

it('rare panel exposes cold retry and warm verified data with refresh warning',async()=>{
 mine.mockRejectedValue(new ApiError(503,'cold'))
 const view=await render(<RareAwardsSection bare/>,{wrapper})
 await waitFor(()=>expect(view.getByTestId('achievement-load-error')).toBeTruthy())
 expect(view.queryByText(MOCK_RARE_AWARDS[0].title)).toBeNull()
 mine.mockImplementation((_locale,scope)=>confirm(scope,earned('Recovered')))
 await fireEvent.press(view.getByTestId('achievement-load-retry'))
 await waitFor(()=>expect(view.getByText(MOCK_RARE_AWARDS[0].title)).toBeTruthy())
 mine.mockRejectedValue(new ApiError(503,'warm'))
 await act(async()=>{await client.invalidateQueries({queryKey:queryKeys.achievementsMeAll('7')})})
 await waitFor(()=>expect(view.getByText('Не удалось обновить награды. Показаны последние загруженные данные.')).toBeTruthy())
 expect(view.getByText(MOCK_RARE_AWARDS[0].title)).toBeTruthy()
 mine.mockRejectedValue(new ApiError(403,'denied'))
 await fireEvent.press(view.getByTestId('achievement-load-retry'))
 await waitFor(()=>expect(view.queryByText(MOCK_RARE_AWARDS[0].title)).toBeNull())
 expect(view.getByText('Не удалось загрузить награды.')).toBeTruthy()
})

it('mounted own toasts retire synchronously on owner replacement and definitive denial',async()=>{
 const toastBadge=(name:string,id:number):MyAchievements=>{
   const value=earned(name); const item={...value.earned[0],badge:{...value.earned[0].badge,id}};
   return {...value,earned:[item],recentlyEarned:[item]}
 }
 const place=(id:number,placeName:string)=>[{...MOCK_PLACE_FIRST_BADGES[0],id,placeName,isFresh:true}]
 mine.mockImplementation((_locale,scope)=>confirm(scope,toastBadge('A toast',901)))
 places.mockResolvedValue(place(901,'A place'))
 const view=await render(<><BadgeUnlockToast placement="inline"/><PlaceFirstBadgeToast/><RecentAwardsTab/></>,{wrapper})
 await waitFor(()=>expect(view.getByTestId('badge-unlock-toast')).toBeTruthy())
 await waitFor(()=>expect(view.getByLabelText(/A place/)).toBeTruthy())
 const calls=jest.mocked(trackPlaceFirstBadgeEarned).mock.calls.length
 mine.mockRejectedValue(new ApiError(503,'warm'))
 await act(async()=>{await client.invalidateQueries({queryKey:queryKeys.achievementsMeAll('7')})})
 expect(view.getByTestId('badge-unlock-toast')).toBeTruthy()
 const pending=deferred<MyAchievements>();const pendingPlaces=deferred<ReturnType<typeof place>>()
 mine.mockImplementation((_locale,scope)=>confirm(scope,pending.promise))
 places.mockReturnValue(pendingPlaces.promise)
 await switchOwner('8')
 expect(view.queryByTestId('badge-unlock-toast')).toBeNull()
 expect(view.queryByLabelText(/A place/)).toBeNull()
 await act(async()=>{pending.resolve(toastBadge('B toast',902));pendingPlaces.resolve(place(902,'B place'))})
 await waitFor(()=>expect(view.getByTestId('badge-unlock-toast')).toBeTruthy())
 await waitFor(()=>expect(view.getByLabelText(/B place/)).toBeTruthy())
 expect(trackPlaceFirstBadgeEarned).toHaveBeenCalledTimes(calls+1)
 places.mockRejectedValue(new ApiError(403,'denied'))
 await act(async()=>{await client.invalidateQueries({queryKey:queryKeys.gamificationPlaceBadgesMe('8')})})
 await waitFor(()=>expect(view.queryByTestId('badge-unlock-toast')).toBeNull())
 expect(view.queryByLabelText(/B place/)).toBeNull()
 expect(trackPlaceFirstBadgeEarned).toHaveBeenCalledTimes(calls+1)
})
