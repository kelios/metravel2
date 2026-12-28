// __tests__/achievements/ShareBadgeSheet.test.tsx
// Sprint 12 #386: share-flow медали — выбор канала, копирование, открытие внешних
// каналов ТОЛЬКО через openExternalUrlInNewTab (не window.open/Linking), события
// аналитики (#458), премиум-вариант редких наград (#385).

import React from 'react'
import { Platform, Share } from 'react-native'
import { act, render, fireEvent, waitFor } from '@testing-library/react-native'
import type { Badge } from '@/api/achievements'
import { useAuthStore, resetAuthStoreForTests } from '@/stores/authStore'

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

const mockSheetOnClose = jest.fn()
const mockSheetProps = jest.fn()
jest.mock('@/components/ui/BottomSheet', () => {
  const React = require('react')
  const Actual = jest.requireActual('@/components/ui/BottomSheet').default
  return { __esModule: true, default: (props: React.ComponentProps<typeof import('@/components/ui/BottomSheet').default>) => {
    mockSheetOnClose(props.onClose)
    mockSheetProps(props)
    return React.createElement(Actual, props)
  } }
})

const mockCreateShareCard = jest.fn()
jest.mock('@/api/achievementsShare', () => ({
  createShareCard: (...args: any[]) => mockCreateShareCard(...args),
}))

const mockOpenExternal = jest.fn()
jest.mock('@/utils/externalLinks', () => ({
  openExternalUrlInNewTab: (...args: any[]) => mockOpenExternal(...args),
}))

const mockDownload = jest.fn().mockReturnValue(true)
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
import ModalToastHost from '@/components/ui/ModalToastHost'


const badge = (overrides: Partial<Badge> = {}): Badge => ({
  id: 901,
  slug: 'first-wave',
  name: 'Первая волна',
  description: 'Один из первых авторов',
  categoryId: null,
  categoryIcon: null,
  categorySlug: 'social',
  categoryName: 'Сообщество',
  tier: 'legendary',
  imageUrl: null,
  imageStatus: null,
  awardType: null,
  target: null,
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
  resetAuthStoreForTests()
  useAuthStore.setState({ authReady: true, isAuthenticated: true, userId: 'fixture-a' })
  jest.clearAllMocks()
  mockCreateShareCard.mockResolvedValue(CARD)
  mockOpenExternal.mockResolvedValue(true)
})

const waitReady = async (getByTestId: any) =>
  waitFor(() =>
    expect(getByTestId('share-channel-copy').props.accessibilityState?.disabled).not.toBe(true),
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

  it('retains the native feedback host in the visible selection only, retiring it across close and account change', async () => {
    const onClose = jest.fn()
    const original = subject()
    const view = await render(<ShareBadgeSheet visible={false} onClose={onClose} subject={original} />)
    expect(mockSheetProps).not.toHaveBeenCalled()

    await view.rerender(<ShareBadgeSheet visible onClose={onClose} subject={original} />)
    await waitReady(view.getByTestId)
    const sheet = mockSheetProps.mock.calls.at(-1)?.[0]
    expect(sheet.visible).toBe(true)
    expect(sheet.modalContent.type).toBe(ModalToastHost)
    expect(sheet.modalContent.props.visible).toBe(sheet.visible)
    expect(view.queryByTestId('share-channel-copy')).not.toBeNull()

    await view.rerender(<ShareBadgeSheet visible={false} onClose={onClose} subject={original} />)
    expect(view.toJSON()).toBeNull()

    await view.rerender(<ShareBadgeSheet visible onClose={onClose} subject={original} />)
    await waitReady(view.getByTestId)
    await act(async () => useAuthStore.getState().applyConfirmedAccountSession({ userId: 'fixture-b' }))
    expect(view.toJSON()).toBeNull()
    expect(view.queryByTestId('share-channel-copy')).toBeNull()
    expect(onClose).toHaveBeenCalled()
  })

  it('renders nothing without a subject', async () => {
    const { toJSON } = await render(
      <ShareBadgeSheet visible onClose={() => {}} subject={null} />,
    )
    expect(toJSON()).toBeNull()
  })
})

const secondSubject = subject({ achievementId: 902, slug: 'fixture-second', badge: badge({ id: 902, slug: 'fixture-second', name: 'Second fixture' }) })
const secondCard = { ...CARD, imageUrl: 'https://cdn/second.png', publicUrl: 'https://metravel.by/achievements/902' }
const deferred = () => {
  let resolve!: (value: typeof CARD) => void
  let reject!: (error: Error) => void
  const promise = new Promise<typeof CARD>((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

it('keeps new selection pending until its own result, ignores old completion, and preserves correct link and analytics', async () => {
  const a = deferred(), b = deferred()
  mockCreateShareCard.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
  const view = await render(<ShareBadgeSheet visible onClose={() => {}} subject={subject()} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
  const oldGuard = mockCreateShareCard.mock.calls[0][1]
  expect(() => oldGuard()).not.toThrow()
  await view.rerender(<ShareBadgeSheet visible onClose={() => {}} subject={secondSubject} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
  expect(() => oldGuard()).toThrow('Share card selection changed')
  await act(async () => a.resolve(CARD))
  expect(view.getByTestId('share-channel-copy').props.accessibilityState?.disabled).toBe(true)
  await fireEvent.press(view.getByTestId('share-channel-telegram'))
  expect(mockOpenExternal).not.toHaveBeenCalled()
  expect(mockSetString).not.toHaveBeenCalled()
  await act(async () => b.resolve(secondCard))
  await waitReady(view.getByTestId)
  await fireEvent.press(view.getByTestId('share-channel-copy'))
  expect(mockSetString.mock.calls[0][0]).toContain('/achievements/902')
  expect(mockTrackShared).toHaveBeenCalledWith(expect.objectContaining({ achievementId: 902, slug: 'fixture-second' }))
})

it('rejects a late A result even after switching A → B → A, and ignores stale errors', async () => {
  const first = deferred(), second = deferred(), replacement = deferred()
  mockCreateShareCard.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(replacement.promise)
  const view = await render(<ShareBadgeSheet visible onClose={() => {}} subject={subject()} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
  await view.rerender(<ShareBadgeSheet visible onClose={() => {}} subject={secondSubject} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
  await view.rerender(<ShareBadgeSheet visible onClose={() => {}} subject={subject()} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(3))
  await act(async () => { first.resolve(CARD); second.reject(new Error('stale fixture')) })
  expect(view.getByTestId('share-channel-copy').props.accessibilityState?.disabled).toBe(true)
  const replacementCard = { ...CARD, publicUrl: 'https://metravel.by/achievements/current-a' }
  await act(async () => replacement.resolve(replacementCard))
  await waitReady(view.getByTestId)
  await fireEvent.press(view.getByTestId('share-channel-copy'))
  expect(mockSetString.mock.calls[0][0]).toContain('/current-a')
})

it('never regenerates an old open selection on an owner transition or same-owner ABA; explicit reopening starts new lifetime', async () => {
  const a = deferred()
  mockCreateShareCard.mockReturnValueOnce(a.promise)
  const onClose = jest.fn()
  const view = await render(<ShareBadgeSheet visible onClose={onClose} subject={subject()} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
  const oldGuard = mockCreateShareCard.mock.calls[0][1]
  await act(async () => {
    useAuthStore.getState().applyConfirmedAccountSession({ userId: 'fixture-b' })
    useAuthStore.getState().applyConfirmedAccountSession({ userId: 'fixture-a' })
  })
  expect(() => oldGuard()).toThrow()
  await act(async () => a.resolve(CARD))
  expect(view.queryByTestId('share-channel-copy')).toBeNull()
  expect(mockCreateShareCard).toHaveBeenCalledTimes(1)
  expect(onClose).toHaveBeenCalled()
  await view.rerender(<ShareBadgeSheet visible={false} onClose={onClose} subject={subject()} />)
  await view.rerender(<ShareBadgeSheet visible onClose={onClose} subject={secondSubject} />)
  await waitReady(view.getByTestId)
  expect(mockCreateShareCard).toHaveBeenCalledTimes(2)
})

it('retires ready card immediately on close and guards queued transport after unmount; genuine current failure remains retryable', async () => {
  const a = deferred()
  mockCreateShareCard.mockRejectedValueOnce(new Error('current failure')).mockReturnValueOnce(a.promise)
  const view = await render(<ShareBadgeSheet visible onClose={() => {}} subject={subject()} />)
  await waitFor(() => expect(view.getByLabelText('Повторить')).toBeTruthy())
  await fireEvent.press(view.getByLabelText('Повторить'))
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
  const oldGuard = mockCreateShareCard.mock.calls[1][1]
  await view.rerender(<ShareBadgeSheet visible={false} onClose={() => {}} subject={subject()} />)
  expect(() => oldGuard()).toThrow()
  await act(async () => a.resolve(CARD))
  expect(view.queryByTestId('share-channel-copy')).toBeNull()
  await view.rerender(<ShareBadgeSheet visible onClose={() => {}} subject={secondSubject} />)
  await waitReady(view.getByTestId)
  const guard = mockCreateShareCard.mock.calls[2][1]
  await view.unmount()
  expect(() => guard()).toThrow()
  expect(mockSetString).not.toHaveBeenCalled()
  expect(mockTrackShared).not.toHaveBeenCalled()
})

it('does not regenerate an unchanged current selection when the parent object rerenders', async () => {
  const a = deferred()
  mockCreateShareCard.mockReturnValueOnce(a.promise)
  const view = await render(<ShareBadgeSheet visible onClose={() => {}} subject={subject()} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
  await view.rerender(<ShareBadgeSheet visible onClose={() => {}} subject={subject()} />)
  expect(mockCreateShareCard).toHaveBeenCalledTimes(1)
  await act(async () => a.resolve(CARD))
  await waitReady(view.getByTestId)
})

it('retained ready callbacks cannot copy, navigate, or share once selection is retired', async () => {
  const view = await render(<ShareBadgeSheet visible onClose={() => {}} subject={subject()} />)
  await waitReady(view.getByTestId)
  const handler = (channel: string) => {
    const node = view.queryByTestId(`share-channel-${channel}`)
    return node?.props.onPress ?? node?.props.onClick
  }
  const copy = handler('copy'), telegram = handler('telegram'), facebook = handler('facebook'), native = handler('native')
  expect(copy).toEqual(expect.any(Function))
  expect(telegram).toEqual(expect.any(Function))
  expect(facebook).toEqual(expect.any(Function))
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined })
  try {
    await view.rerender(<ShareBadgeSheet visible onClose={() => {}} subject={secondSubject} />)
    await waitReady(view.getByTestId)
    await act(async () => { await copy(); await telegram(); await facebook(); await native?.() })
    expect(mockSetString).not.toHaveBeenCalled()
    expect(mockOpenExternal).not.toHaveBeenCalled()
    expect(share).not.toHaveBeenCalled()
    expect(mockTrackShared).not.toHaveBeenCalled()
  } finally { share.mockRestore() }
})


it('ignores a retained native close from an earlier selection and accepts the current close exactly once', async () => {
  const onClose = jest.fn()
  const view = await render(<ShareBadgeSheet visible onClose={onClose} subject={subject()} />)
  await waitReady(view.getByTestId)
  const oldClose = mockSheetOnClose.mock.calls.at(-1)?.[0]
  expect(oldClose).toEqual(expect.any(Function))
  await view.rerender(<ShareBadgeSheet visible onClose={onClose} subject={secondSubject} />)
  await waitReady(view.getByTestId)
  const newClose = mockSheetOnClose.mock.calls.at(-1)?.[0]
  await act(async () => oldClose())
  expect(onClose).not.toHaveBeenCalled()
  await waitReady(view.getByTestId)
  await act(async () => { newClose(); newClose() })
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('keeps the second link, campaign and download after the first response arrives last', async () => {
  const os = Platform.OS
  Platform.OS = 'web'
  try {
    const first = deferred(), second = deferred()
    mockCreateShareCard.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const view = await render(<ShareBadgeSheet visible onClose={jest.fn()} subject={subject()} />)
    await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
    await view.rerender(<ShareBadgeSheet visible onClose={jest.fn()} subject={secondSubject} />)
    await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
    await act(async () => second.resolve(secondCard))
    await waitReady(view.getByTestId)
    await fireEvent.press(view.getByTestId('share-channel-copy'))
    await act(async () => first.resolve(CARD))
    await fireEvent.press(view.getByTestId('share-channel-copy'))
    expect(mockSetString).toHaveBeenCalledTimes(2)
    for (const [url] of mockSetString.mock.calls) {
      expect(url).toContain('/achievements/902?')
      expect(url).toContain('utm_campaign=badge_fixture-second')
    }
    await fireEvent.press(view.getByTestId('share-channel-download'))
    expect(mockDownload).toHaveBeenCalledWith(secondCard.imageUrl, { filename: 'metravel-fixture-second.png' })
  } finally { Platform.OS = os }
})

it('rejects the first result when the same award closes and reopens', async () => {
  const first = deferred()
  const current = { ...CARD, publicUrl: 'https://metravel.by/achievements/reopened' }
  mockCreateShareCard.mockReturnValueOnce(first.promise).mockResolvedValueOnce(current)
  const props = { onClose: jest.fn(), subject: subject() }
  const view = await render(<ShareBadgeSheet visible {...props} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(1))
  await view.rerender(<ShareBadgeSheet visible={false} {...props} />)
  await view.rerender(<ShareBadgeSheet visible {...props} />)
  await waitFor(() => expect(mockCreateShareCard).toHaveBeenCalledTimes(2))
  await waitReady(view.getByTestId)
  await act(async () => first.resolve(CARD))
  await fireEvent.press(view.getByTestId('share-channel-copy'))
  expect(mockSetString).toHaveBeenCalledWith(expect.stringContaining('/reopened?'))
})

it('retries a card without either URL and hides download for a link-only response', async () => {
  const os = Platform.OS
  Platform.OS = 'web'
  try {
    mockCreateShareCard.mockResolvedValueOnce({ ...CARD, publicUrl: null, imageUrl: ' ' })
      .mockResolvedValueOnce({ ...CARD, imageUrl: '' })
    const view = await render(<ShareBadgeSheet visible onClose={jest.fn()} subject={subject()} />)
    await waitFor(() => expect(view.getByLabelText('Повторить')).toBeTruthy())
    expect(view.getByTestId('share-channel-copy')).toBeDisabled()
    await fireEvent.press(view.getByLabelText('Повторить'))
    await waitReady(view.getByTestId)
    expect(view.queryByTestId('share-channel-download')).toBeNull()
    await fireEvent.press(view.getByTestId('share-channel-copy'))
    expect(mockSetString).toHaveBeenCalledWith(expect.stringContaining('/achievements/901?'))
  } finally { Platform.OS = os }
})
