import { act, renderHook } from '@testing-library/react-native'
import { createCommittedOwnerActivation, useCommittedSettingsOwnerScope } from '@/hooks/useCommittedSettingsOwnerScope'
import { getCatalogMatchScopeKey } from '@/utils/catalogMatchScope'

let mockMark=1, mockTransition=1
const mockOwner='7'
jest.mock('@/stores/authStore',()=>({useAuthStore:{getState:()=>({authReady:true,isAuthenticated:true,userId:mockOwner}),subscribe:()=>()=>{}},getAuthSessionGeneration:()=>1}))
jest.mock('@/utils/authTokenStore',()=>({getSessionWriteMark:()=>mockMark,subscribeSessionWriteMark:()=>()=>{}}))
jest.mock('@/utils/authTransition',()=>({getAuthTransitionRevision:()=>mockTransition,subscribeAuthTransition:()=>()=>{},isAuthTransitionBlocked:()=>false}))

beforeEach(()=>{mockMark=1;mockTransition=1})

it('retires captured old scope permanently across identical layout activation',()=>{
  const key=getCatalogMatchScopeKey()!
  const old=createCommittedOwnerActivation('7','thread',key)
  const scope=old.lease.getScope()!
  scope.beforeFetch()
  old.retire()
  const replacement=createCommittedOwnerActivation('7','thread',key)
  expect(replacement.lease.getScope()).not.toBe(scope)
  replacement.lease.getScope()!.beforeFetch()
  expect(old.lease.getScope()).toBeNull()
  expect(()=>scope.beforeFetch()).toThrow('Settings owner changed')
  replacement.retire()
})

it.each(['mark','transition'] as const)('old callback cannot acquire same-owner changed %s without rerender',async kind=>{
  const {result,rerender}=await renderHook(({view})=>useCommittedSettingsOwnerScope('7',view),{initialProps:{view:'thread'}})
  const old=result.current
  const transport=old.getScope()!
  if(kind==='mark') mockMark++
  else mockTransition++
  expect(old.getScope()).toBeNull()
  expect(()=>transport.beforeFetch()).toThrow('Settings owner changed')
  await rerender({view:'thread'})
  expect(result.current.getScope()).not.toBeNull()
  expect(old.getScope()).toBeNull()
  const second=result.current
  await rerender({view:'different'})
  await rerender({view:'thread'})
  expect(second.getScope()).toBeNull()
  await act(async()=>result.current.getScope()!.beforeFetch())
})
