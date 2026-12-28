import React from 'react'
import { Platform, Share } from 'react-native'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import ShareBadgeSheet, { type ShareBadgeSubject } from '@/components/achievements/ShareBadgeSheet'
import { trackBadgeShareOpened, trackBadgeShared } from '@/utils/gamificationAnalytics'

// The same visible, authenticated session owns the card and the OS response.
jest.mock('@/hooks/useQueryOwner', () => ({ useQueryOwner: () => '7' }))
jest.mock('@/stores/authStore', () => ({
  useAuthStore: {
    getState: () => ({ authReady: true, isAuthenticated: true, userId: '7' }),
    subscribe: () => () => {},
  },
  getAuthSessionGeneration: () => 1,
}))
jest.mock('@/utils/authTokenStore', () => ({
  getSessionWriteMark: () => 1, subscribeSessionWriteMark: () => () => {},
}))
jest.mock('@/utils/authTransition', () => ({
  getAuthTransitionRevision: () => 1, subscribeAuthTransition: () => () => {},
  isAuthTransitionBlocked: () => false,
}))
jest.mock('@/components/achievements/ShareCardPreview', () => () => null)
jest.mock('@/api/achievementsShare', () => ({
  createShareCard: async () => ({
    publicUrl: 'https://metravel.by/achievements/901',
    imageUrl: 'https://metravel.by/achievements/901.png',
  }),
}))
jest.mock('@/utils/gamificationAnalytics', () => ({
  trackBadgeShareOpened: jest.fn(), trackBadgeShared: jest.fn(),
}))

const subject: ShareBadgeSubject = {
  achievementId: 901,
  slug: 'first-wave',
  badge: {
    id: 8, slug: 'first-wave', name: 'Первая волна', description: '',
    categoryId: null, categorySlug: 'social', categoryName: '', categoryIcon: null,
    tier: 'legendary', imageUrl: null, imageStatus: null, awardType: null,
    target: null, points: 0, isSecret: false, order: 1,
  },
}

const pressNative = async () => {
  const view = await render(<ShareBadgeSheet visible subject={subject} onClose={() => {}} />)
  const button = () => view.getByTestId('share-channel-native')
  await waitFor(() => expect(button()).toBeEnabled())
  await fireEvent.press(button())
  expect(trackBadgeShareOpened).toHaveBeenCalledTimes(1)
}

const initialOS = Platform.OS
afterEach(() => {
  Platform.OS = initialOS
  jest.restoreAllMocks()
  jest.clearAllMocks()
})

it.each([
  ['ios', 'dismiss', 0],
  ['ios', 'success', 1],
  ['ios', 'error', 0],
  ['ios', 'malformed', 0],
  ['android', 'success', 1],
] as const)('counts %s share outcome %s only on OS success', async (os, outcome, count) => {
  Platform.OS = os
  const native = jest.spyOn(Share, 'share')
  if (outcome === 'error') native.mockRejectedValueOnce(new Error('OS failed'))
  else if (outcome === 'malformed') native.mockImplementationOnce(jest.fn().mockResolvedValue({ action: 'unknown' }))
  else native.mockResolvedValueOnce({ action: outcome === 'dismiss' ? Share.dismissedAction : Share.sharedAction })

  await pressNative()
  expect(native).toHaveBeenCalledTimes(1)
  expect(native).toHaveBeenCalledWith({
    title: subject.badge.name,
    message: expect.stringMatching(/\/901\?utm_source=native&.*utm_campaign=badge_first-wave/),
  })
  expect(trackBadgeShared).toHaveBeenCalledTimes(count)
  if (count) expect(trackBadgeShared).toHaveBeenCalledWith(expect.objectContaining({
    channel: 'native', achievementId: 901, slug: 'first-wave',
  }))
})

it('leaves web cancellation to navigator.share', async () => {
  Platform.OS = 'web'
  const native = jest.spyOn(Share, 'share')
  const previous = Object.getOwnPropertyDescriptor(navigator, 'share')
  const share = jest.fn().mockRejectedValue(Object.assign(new Error('Cancelled'), { name: 'AbortError' }))
  Object.defineProperty(navigator, 'share', { configurable: true, value: share })
  try {
    await pressNative()
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringContaining('utm_source=native') }))
    expect(native).not.toHaveBeenCalled()
    expect(trackBadgeShared).not.toHaveBeenCalled()
  } finally {
    if (previous) Object.defineProperty(navigator, 'share', previous)
    else Reflect.deleteProperty(navigator, 'share')
  }
})
