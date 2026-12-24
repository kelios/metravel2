// __tests__/achievements/ShareBadgeSheet.test.tsx
// Sprint 12 #386: share-flow медали — выбор канала, копирование, открытие внешних
// каналов ТОЛЬКО через openExternalUrlInNewTab (не window.open/Linking), события
// аналитики (#458), премиум-вариант редких наград (#385).

import React from 'react'
import { Platform, Share } from 'react-native'
import { render, fireEvent, waitFor, act } from '@testing-library/react-native'
import type { Badge } from '@/api/achievements'
import { showToast } from '@/utils/toast'

let mockOwner = '7', mockGeneration = 1
const mockListeners = new Set<() => void>()
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => mockOwner }))
jest.mock('@/stores/authStore', () => ({
  useAuthStore: { getState: () => ({ authReady: true, isAuthenticated: true, userId: mockOwner }), subscribe: (listener: () => void) => { mockListeners.add(listener); return () => mockListeners.delete(listener) } },
  getAuthSessionGeneration: () => mockGeneration,
}))
jest.mock('@/utils/authTokenStore', () => ({getSessionWriteMark: () => 1, subscribeSessionWriteMark: () => () => {}}))
jest.mock('@/utils/authTransition', () => ({getAuthTransitionRevision: () => 1, subscribeAuthTransition: () => () => {}, isAuthTransitionBlocked: () => false, authTransitionAbort: () => Object.assign(new Error('retired'), {name:'AbortError'})}))

jest.mock('expo-linear-gradient', () => {
  const React = require('react')
  const { View } = require('react-native')
  return {
    LinearGradient: ({ children, ...props }: any) =>
      React.createElement(View, props, children),
  }
})

jest.mock('@/components/achievements/BadgeMedal', () => {
  const React = require('react')
  const { View } = require('react-native')
  return function MockBadgeMedal(props: any) {
    return React.createElement(View, { testID: 'badge-medal', ...props })
  }
})

const mockCreateShareCard = jest.fn()
jest.mock('@/api/achievementsShare', () => ({
  createShareCard: (...args: any[]) => mockCreateShareCard(...args),
}))

const mockOpenExternal = jest.fn()
jest.mock('@/utils/externalLinks', () => ({
  openExternalUrlInNewTab: (...args: any[]) => mockOpenExternal(...args),
}))

const mockDownload = jest.fn(() => true)
jest.mock('@/utils/downloadUrlOnWeb', () => ({
  downloadUrlOnWeb: (...args: any[]) => mockDownload(...args),
}))

const mockSetString = jest.fn()
jest.mock('expo-clipboard', () => ({
  setStringAsync: (...args: any[]) => mockSetString(...args),
}))

jest.mock('@/utils/toast', () => ({ ...jest.requireActual('@/utils/toast'), showToast: jest.fn() }))

const mockTrackOpened = jest.fn()
const mockTrackShared = jest.fn()
const mockTrackClick = jest.fn()
jest.mock('@/utils/gamificationAnalytics', () => ({
  trackBadgeShareOpened: (...a: any[]) => mockTrackOpened(...a),
  trackBadgeShared: (...a: any[]) => mockTrackShared(...a),
  trackShareCardClick: (...a: any[]) => mockTrackClick(...a),
}))

import ShareBadgeSheet, { type ShareBadgeSubject } from '@/components/achievements/ShareBadgeSheet'

const badge = (overrides: Partial<Badge> = {}): Badge => ({
  id: 901,
  slug: 'first-wave',
  name: 'Первая волна',
  description: 'Один из первых авторов',
  categorySlug: 'social',
  categoryName: 'Сообщество',
  tier: 'legendary',
  imageUrl: null,
  points: 0,
  isSecret: false,
  order: 1,
  ...overrides,
})

const subject = (overrides: Partial<ShareBadgeSubject> = {}): ShareBadgeSubject => ({
  achievementId: 901,
  slug: 'first-wave',
  badge: badge(),
  ownerName: 'Юлия',
  reason: 'Один из первых авторов',
  ...overrides,
})

const CARD = {
  shareToken: 'tok',
  imageUrl: 'https://cdn/x.png',
  publicUrl: 'https://metravel.by/achievements/901',
  expiresAt: null,
}

beforeEach(() => {
  jest.clearAllMocks()
  mockOwner = '7'; mockGeneration = 1
  mockSetString.mockReset().mockResolvedValue(undefined)
  mockCreateShareCard.mockReset()
  mockOpenExternal.mockReset()
  mockCreateShareCard.mockResolvedValue(CARD)
  mockOpenExternal.mockResolvedValue(true)
})

const waitReady = async (getByTestId: any) =>
  waitFor(() =>
    expect(getByTestId('share-channel-copy')).toBeEnabled(),
  )

describe('ShareBadgeSheet', () => {
  it('tracks open and requests a default-template card', async () => {
    const { getByTestId } = await render(
      <ShareBadgeSheet visible onClose={() => {}} subject={subject()} context="detail" />,
    )
    await waitReady(getByTestId)
    expect(mockTrackOpened).toHaveBeenCalledWith(
      expect.objectContaining({ achievementId: 901, slug: 'first-wave', isRare: false, context: 'detail' }),
    )
    expect(mockCreateShareCard).toHaveBeenCalledWith(
      expect.objectContaining({ achievementId: 901, template: 'default' }), expect.any(Function),
    )
  })

  it('requests a rare-template card and renders the premium ribbon', async () => {
    const { getByTestId, getByText } = await render(
      <ShareBadgeSheet visible onClose={() => {}} subject={subject({ isRare: true })} />,
    )
    await waitReady(getByTestId)
    expect(mockCreateShareCard).toHaveBeenCalledWith(
      expect.objectContaining({ template: 'rare' }), expect.any(Function),
    )
    expect(getByText('Редкая награда')).toBeTruthy()
  })

  it('copies a UTM-tagged public link and tracks the share', async () => {
    const { getByTestId } = await render(
      <ShareBadgeSheet visible onClose={() => {}} subject={subject()} />,
    )
    await waitReady(getByTestId)
    await fireEvent.press(getByTestId('share-channel-copy'))
    await waitFor(() => expect(mockSetString).toHaveBeenCalled())
    const link = mockSetString.mock.calls[0][0] as string
    expect(link).toContain('https://metravel.by/achievements/901')
    expect(link).toContain('utm_source=copy')
    expect(link).toContain('utm_medium=referral')
    expect(mockTrackShared).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'copy', achievementId: 901 }),
    )
  })

  it('opens Telegram only via openExternalUrlInNewTab', async () => {
    const { getByTestId } = await render(
      <ShareBadgeSheet visible onClose={() => {}} subject={subject()} />,
    )
    await waitReady(getByTestId)
    await fireEvent.press(getByTestId('share-channel-telegram'))
    await waitFor(() => expect(mockOpenExternal).toHaveBeenCalled())
    const url = mockOpenExternal.mock.calls[0][0] as string
    expect(url).toContain('https://t.me/share/url')
    expect(decodeURIComponent(url)).toContain('utm_source=telegram')
    expect(mockTrackShared).toHaveBeenCalledWith(
      expect.objectContaining({ channel: 'telegram' }),
    )
  })

  it('opens Facebook sharer via openExternalUrlInNewTab', async () => {
    const { getByTestId } = await render(
      <ShareBadgeSheet visible onClose={() => {}} subject={subject()} />,
    )
    await waitReady(getByTestId)
    await fireEvent.press(getByTestId('share-channel-facebook'))
    await waitFor(() => expect(mockOpenExternal).toHaveBeenCalled())
    expect(mockOpenExternal.mock.calls[0][0]).toContain('facebook.com/sharer')
  })

  it('renders nothing without a subject', async () => {
    const { toJSON } = await render(
      <ShareBadgeSheet visible onClose={() => {}} subject={null} />,
    )
    expect(toJSON()).toBeNull()
  })
})

const deferred = () => {
  let resolve!: (value: typeof CARD) => void, reject!: (error: Error) => void
  const promise = new Promise<typeof CARD>((a,b) => { resolve=a; reject=b })
  return {promise,resolve,reject}
}
const cardFor = (id: number) => ({...CARD, publicUrl: `https://metravel.by/achievements/${id}`, imageUrl: `https://cdn/${id}.png`})
const B = subject({achievementId:902,slug:'second'})

it.each(['resolve','reject'])('keeps B when retired A later %s; old callback cannot fetch or share',async terminal=>{
 const a=deferred(), b=deferred()
 mockCreateShareCard.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
 const screen=await render(<ShareBadgeSheet visible onClose={()=>{}} subject={subject()}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
 const guardA=mockCreateShareCard.mock.calls[0][1]
 await screen.rerender(<ShareBadgeSheet visible onClose={()=>{}} subject={B}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
 expect(guardA).toThrow()
 await act(async()=>b.resolve(cardFor(902)))
 await waitReady(screen.getByTestId)
 await fireEvent.press(screen.getByTestId('share-channel-copy'))
 await act(async()=>{if(terminal==='resolve') a.resolve(cardFor(901)); else a.reject(new Error('old error'))})
 await fireEvent.press(screen.getByTestId('share-channel-copy'))
 expect(mockSetString).toHaveBeenCalledTimes(2)
 for(const [link] of mockSetString.mock.calls){expect(link).toContain('/902?'); expect(link).toContain('badge_second')}
})
it('A→B→A never revives old A and suppresses late share feedback', async()=>{
 const a=deferred(),b=deferred(),a2=deferred()
 mockCreateShareCard.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise).mockReturnValueOnce(a2.promise)
 const screen=await render(<ShareBadgeSheet visible onClose={()=>{}} subject={subject()}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
 await screen.rerender(<ShareBadgeSheet visible onClose={()=>{}} subject={B}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
 await act(async()=>b.resolve(cardFor(902)))
 await waitReady(screen.getByTestId)
 const feedback=deferred(); mockSetString.mockReturnValueOnce(feedback.promise)
 const pendingPress = fireEvent.press(screen.getByTestId('share-channel-copy'))
 await waitFor(()=>expect(mockSetString).toHaveBeenCalledTimes(1))
 await screen.rerender(<ShareBadgeSheet visible onClose={()=>{}} subject={subject()}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(3))
 await act(async()=>{a.resolve({...CARD,publicUrl:'https://stale.example'}); feedback.resolve(CARD)}); await pendingPress
 expect(mockTrackShared).not.toHaveBeenCalled(); expect(showToast).not.toHaveBeenCalled()
 expect(screen.getByTestId('share-channel-copy')).toBeDisabled()
 await act(async()=>a2.resolve(cardFor(901))); await waitReady(screen.getByTestId)
 await fireEvent.press(screen.getByTestId('share-channel-copy')); await waitFor(()=>expect(mockTrackShared).toHaveBeenCalledTimes(1))
 expect(mockSetString.mock.calls[1][0]).toContain('/901?')
})
it('credential revision retires visible opening until close and reopen', async()=>{
 const a=deferred(); mockCreateShareCard.mockReturnValueOnce(a.promise)
 const screen=await render(<ShareBadgeSheet visible onClose={()=>{}} subject={subject()}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
 await act(async()=>{mockGeneration++; mockListeners.forEach(fn=>fn())})
 expect(mockCreateShareCard.mock.calls[0][1]).toThrow()
 await act(async()=>a.resolve(cardFor(901)))
 expect(screen.getByTestId('share-channel-copy')).toBeDisabled()
 expect(mockCreateShareCard).toHaveBeenCalledTimes(1)
 await screen.rerender(<ShareBadgeSheet visible={false} onClose={()=>{}} subject={subject()}/>)
 await screen.rerender(<ShareBadgeSheet visible onClose={()=>{}} subject={B}/>)
 await waitReady(screen.getByTestId); expect(mockCreateShareCard).toHaveBeenCalledTimes(2)
})

it('close button retires synchronously before parent visibility changes; reopen starts new request',async()=>{
 const a=deferred(), next=deferred()
 mockCreateShareCard.mockReturnValueOnce(a.promise).mockReturnValueOnce(next.promise)
 const onClose=jest.fn()
 const screen=await render(<ShareBadgeSheet visible onClose={onClose} subject={subject()}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
 const guard=mockCreateShareCard.mock.calls[0][1]
 await fireEvent.press(screen.getByLabelText('Закрыть'))
 expect(onClose).toHaveBeenCalledTimes(1); expect(guard).toThrow()
 await act(async()=>a.resolve(cardFor(901)))
 expect(screen.getByTestId('share-channel-copy')).toBeDisabled()
 await screen.rerender(<ShareBadgeSheet visible={false} onClose={onClose} subject={subject()}/>)
 await screen.rerender(<ShareBadgeSheet visible onClose={onClose} subject={subject()}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
 await act(async()=>next.resolve(cardFor(901))); await waitReady(screen.getByTestId)
 expect(guard).toThrow()
})
it('retry after actual error captures fresh request and preserves channels',async()=>{
 const a=deferred(), next=deferred()
 mockCreateShareCard.mockReturnValueOnce(a.promise).mockReturnValueOnce(next.promise)
 const screen=await render(<ShareBadgeSheet visible onClose={()=>{}} subject={subject()}/>)
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
 await act(async()=>a.reject(new Error('retryable')))
 const oldGuard=mockCreateShareCard.mock.calls[0][1]
 const pendingRetry = fireEvent.press(screen.getByLabelText('Повторить'))
 await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(2)); expect(oldGuard).toThrow()
 await act(async()=>next.resolve(cardFor(901))); await pendingRetry; await waitReady(screen.getByTestId)
 await fireEvent.press(screen.getByTestId('share-channel-copy')); await waitFor(()=>expect(mockTrackShared).toHaveBeenCalledTimes(1))
})

it('download uses current image and slug, not late previous image',async()=>{
 const os=Platform.OS
 Platform.OS='web'
 try {
  const a=deferred(),b=deferred(); mockCreateShareCard.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
  const screen=await render(<ShareBadgeSheet visible onClose={()=>{}} subject={subject()}/>)
  await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
  await screen.rerender(<ShareBadgeSheet visible onClose={()=>{}} subject={B}/>)
  await waitFor(()=>expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
  await act(async()=>{b.resolve(cardFor(902));a.resolve(cardFor(901))}); await waitReady(screen.getByTestId)
  await fireEvent.press(screen.getByTestId('share-channel-download'))
  expect(mockDownload).toHaveBeenCalledWith('https://cdn/902.png',{filename:'metravel-second.png'})
  expect(mockTrackShared).toHaveBeenCalledWith(expect.objectContaining({achievementId:902,channel:'download',slug:'second'}))
 } finally {Platform.OS=os}
})
it('native share captures the current name and URL; account change suppresses pending feedback',async()=>{
 const os=Platform.OS; Platform.OS='android'
 let finish!: (value: {action:string})=>void
 const nativeShare=jest.spyOn(Share,'share').mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
 try {
  mockCreateShareCard.mockResolvedValue(cardFor(902))
  const screen=await render(<ShareBadgeSheet visible onClose={()=>{}} subject={{...B,badge:badge({name:'Other badge'})}}/>)
  await waitReady(screen.getByTestId)
  const pending=fireEvent.press(screen.getByTestId('share-channel-native'))
  await waitFor(()=>expect(nativeShare).toHaveBeenCalledWith(expect.objectContaining({title:'Other badge',message:expect.stringContaining('/902?')})))
  await act(async()=>{mockOwner='8';mockGeneration++;mockListeners.forEach(fn=>fn())})
  await act(async()=>{mockOwner='7';mockGeneration++;mockListeners.forEach(fn=>fn());finish({action:Share.sharedAction})})
  await pending
  expect(mockTrackShared).not.toHaveBeenCalled();expect(mockCreateShareCard).toHaveBeenCalledTimes(1)
  expect(screen.getByTestId('share-channel-copy')).toBeDisabled()
 } finally {nativeShare.mockRestore();Platform.OS=os}
})
