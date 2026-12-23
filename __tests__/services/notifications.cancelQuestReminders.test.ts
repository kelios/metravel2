// PUSH-2: локальные квестовые напоминания не привязаны к аккаунту, поэтому
// на выходе / смене владельца сессии их нужно снять явно — иначе названия
// квестов прошлого пользователя всплывают у следующего на общем устройстве.

import { Platform } from 'react-native';

const mockGetAllScheduledNotificationsAsync = jest.fn();
const mockCancelScheduledNotificationAsync = jest.fn().mockResolvedValue(undefined);

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { easConfig: { projectId: 'test-project' } },
}));

jest.mock('expo-notifications', () => ({
  getAllScheduledNotificationsAsync: mockGetAllScheduledNotificationsAsync,
  cancelScheduledNotificationAsync: mockCancelScheduledNotificationAsync,
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}), { virtual: true });

import { cancelScheduledQuestReminders, isQuestReminderIdentifier } from '@/services/notifications';

describe('cancelScheduledQuestReminders (PUSH-2)', () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatformOS });
  });

  it('recognises both quest reminder families and nothing else', () => {
    expect(isQuestReminderIdentifier('quest-reminder-42')).toBe(true);
    expect(isQuestReminderIdentifier('quest-return-user%401-42')).toBe(true);
    expect(isQuestReminderIdentifier('daily-digest')).toBe(false);
  });

  it('cancels only quest reminders and keeps other schedules', async () => {
    mockGetAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'quest-reminder-7' },
      { identifier: 'quest-return-u1-7' },
      { identifier: 'something-else' },
    ]);

    await cancelScheduledQuestReminders();

    expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledTimes(2);
    expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledWith('quest-reminder-7');
    expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledWith('quest-return-u1-7');
    expect(mockCancelScheduledNotificationAsync).not.toHaveBeenCalledWith('something-else');
  });

  it('is best-effort: a failing module never throws', async () => {
    mockGetAllScheduledNotificationsAsync.mockRejectedValue(new Error('boom'));

    await expect(cancelScheduledQuestReminders()).resolves.toBeUndefined();
  });

  it('is a no-op on web', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });

    await cancelScheduledQuestReminders();

    expect(mockGetAllScheduledNotificationsAsync).not.toHaveBeenCalled();
  });
  it('#5357 cancels only retiring A return reminders, not newly scheduled B or ownerless IDs on an account switch', async () => {
    mockGetAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'quest-return-user%3A1-route' },
      { identifier: 'quest-return-user%3A2-route' },
      { identifier: 'quest-return-user%3A10-route' },
      { identifier: 'quest-reminder-legacy' },
    ]);
    await cancelScheduledQuestReminders(() => true, { retiredOwnerId: 'user:1', includeLegacyOwnerless: false });
    expect(mockCancelScheduledNotificationAsync.mock.calls).toEqual([['quest-return-user%3A1-route']]);
  });
  it('does not cancel any IDs when settlement changes while awaiting enumeration', async () => {
    let finish!: (value: { identifier: string }[]) => void;
    let current = true;
    mockGetAllScheduledNotificationsAsync.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const pending = cancelScheduledQuestReminders(() => current, { retiredOwnerId: 'user:1', includeLegacyOwnerless: true });
    current = false;
    finish([{ identifier: 'quest-return-user%3A1-route' }, { identifier: 'quest-reminder-legacy' }]);
    await pending;
    expect(mockCancelScheduledNotificationAsync).not.toHaveBeenCalled();
  });

});

describe('web reminder stubs retain one canonical no-op', () => {
  it('accepts native scope arguments without invoking the predicate or changing original arity', async () => {
    const logout = require('@/services/nativeLogoutPush.web') as typeof import('@/services/nativeLogoutPush.web');
    const notifications = require('@/services/notifications.web') as typeof import('@/services/notifications.web');
    const reminder = require('@/services/questReturnReminder.web') as typeof import('@/services/questReturnReminder.web');
    const current = jest.fn(() => false);
    const scope = { retiredOwnerId: 'user:1', includeLegacyOwnerless: false };
    expect(logout.cancelNativeQuestReminders.length).toBe(0);
    expect(notifications.cancelScheduledQuestReminders.length).toBe(0);
    expect(reminder.cancelQuestReturnReminder.length).toBe(2);
    expect(logout.cancelNativeQuestReturnReminder).toBe(reminder.cancelQuestReturnReminder);
    expect(notifications.cancelQuestReturnReminder).toBe(reminder.cancelQuestReturnReminder);
    await expect(logout.cancelNativeQuestReminders(current, scope)).resolves.toBeUndefined();
    await expect(notifications.cancelScheduledQuestReminders(current, scope)).resolves.toBeUndefined();
    await expect(reminder.cancelQuestReturnReminder('user:1', 'quest', current)).resolves.toBeUndefined();
    expect(current).not.toHaveBeenCalled();
  });
});
