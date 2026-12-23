import { AccessibilityInfo, Platform } from 'react-native'
import { act, renderHook } from '@testing-library/react-native'

const mockImpact = jest.fn().mockResolvedValue(undefined)
const mockNotification = jest.fn().mockResolvedValue(undefined)
const mockSelection = jest.fn().mockResolvedValue(undefined)
jest.mock('expo-haptics', () => ({ ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  impactAsync: mockImpact, notificationAsync: mockNotification, selectionAsync: mockSelection,
}))
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn().mockResolvedValue('0'), setItem: jest.fn().mockResolvedValue(undefined) }))
jest.mock('@/utils/toast', () => ({ showToast: jest.fn() }))

it('native preference gates every haptic path, without changing normal action completion', async () => {
  const previous = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' })
  try {
    const { deviceHapticPreference } = require('@/utils/hapticPreference') as typeof import('@/utils/hapticPreference')
    const { hapticImpact, hapticNotification, hapticSelection } = require('@/utils/haptics') as typeof import('@/utils/haptics')
    await deviceHapticPreference.load()
    const { useActionFeedback } = require('@/hooks/useActionFeedback') as typeof import('@/hooks/useActionFeedback')
    const { showToast } = require('@/utils/toast') as typeof import('@/utils/toast')
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined)
    const { result, unmount } = await renderHook(() => useActionFeedback())
    const optimistic = jest.fn()
    const commit = jest.fn().mockResolvedValue(42)
    try {
      let outcome: unknown
      await act(async () => { outcome = await result.current.run({ haptic: 'medium', optimistic, commit, success: { message: 'Fixture saved' } }) })
      expect(outcome).toEqual({ status: 'success', value: 42 })
      expect(optimistic).toHaveBeenCalledTimes(1)
      expect(commit).toHaveBeenCalledTimes(1)
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success', text1: 'Fixture saved' }))
      expect(announce).toHaveBeenCalledWith('Fixture saved')
      const rollback = jest.fn()
      await act(async () => { await result.current.run({ commit: async () => { throw Error('fixture failure') }, rollback, error: { message: 'Fixture failed' } }) })
      expect(rollback).toHaveBeenCalledTimes(1)
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', text1: 'Fixture failed' }))
      expect(announce).toHaveBeenCalledWith('Fixture failed')
    } finally { announce.mockRestore(); await unmount() }
    hapticImpact(); hapticNotification(); hapticSelection()
    expect(mockImpact).not.toHaveBeenCalled(); expect(mockNotification).not.toHaveBeenCalled(); expect(mockSelection).not.toHaveBeenCalled()
    await deviceHapticPreference.setEnabled(true)
    hapticImpact(); hapticNotification(); hapticSelection()
    expect(mockImpact).toHaveBeenCalledWith('light'); expect(mockNotification).toHaveBeenCalledWith('success'); expect(mockSelection).toHaveBeenCalledTimes(1)
    await deviceHapticPreference.setEnabled(false)
    hapticImpact(); hapticNotification(); hapticSelection()
    expect(mockImpact).toHaveBeenCalledTimes(1); expect(mockNotification).toHaveBeenCalledTimes(1); expect(mockSelection).toHaveBeenCalledTimes(1)
  } finally { Object.defineProperty(Platform, 'OS', { configurable: true, value: previous }) }
})
