import { Platform } from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn().mockResolvedValue('1'), setItem: jest.fn().mockResolvedValue(undefined) }));

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'Light', Medium: 'Medium', Heavy: 'Heavy' },
  NotificationFeedbackType: { Success: 'Success', Warning: 'Warning', Error: 'Error' },
  impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(),
}));

describe('optional native haptics (#4473)', () => {
  const originalPlatform = Platform.OS;
  beforeEach(() => {
    jest.resetModules();
    Object.defineProperty(require('react-native').Platform, 'OS', { value: 'ios', configurable: true });
  });
  afterEach(() => {
    Object.defineProperty(require('react-native').Platform, 'OS', { value: originalPlatform, configurable: true });
  });

  it.each(['impact', 'notification', 'selection'] as const)('handles rejection and synchronous failure for %s', async method => {
    const native = require('expo-haptics');
    const api = require('@/utils/haptics');
    const nativeCall = native[`${method}Async`];
    const callback = { impact: api.hapticImpact, notification: api.hapticNotification, selection: api.hapticSelection }[method];
    const { deviceHapticPreference } = require('@/utils/hapticPreference') as typeof import('@/utils/hapticPreference');
    // The device choice is private and unknown until storage hydration finishes.
    expect(() => callback()).not.toThrow();
    expect(nativeCall).not.toHaveBeenCalled();
    await deviceHapticPreference.load();
    expect(deviceHapticPreference.getSnapshot()).toMatchObject({ ready: true, enabled: true });
    const failed = Promise.reject(new Error('synthetic device failure'));
    // Observe the rejected Promise safely in the test itself, then verify the
    // utility installs its own rejection handler rather than leaving it floating.
    const captured = jest.spyOn(failed, 'catch');
    void failed.catch(() => undefined);
    nativeCall.mockReturnValueOnce(failed);
    expect(() => callback()).not.toThrow();
    expect(captured).toHaveBeenCalledTimes(2);
    nativeCall.mockImplementationOnce(() => { throw new Error('device failure'); });
    expect(() => callback()).not.toThrow();
    nativeCall.mockResolvedValueOnce(undefined);
    expect(() => callback()).not.toThrow();
    expect(nativeCall).toHaveBeenCalledTimes(3);
    await Promise.resolve();
  });
});
