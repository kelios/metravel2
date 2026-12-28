// __tests__/services/notifications.test.ts
// AND-05: Tests for push notification service

import { Platform } from 'react-native';
import { i18n, translate, translatePlural } from '@/i18n';

// Must mock before importing the module
const mockSetNotificationChannelAsync = jest.fn().mockResolvedValue(null);
const mockGetPermissionsAsync = jest.fn().mockResolvedValue({ status: 'granted' });
const mockRequestPermissionsAsync = jest.fn().mockResolvedValue({ status: 'granted' });
const mockGetExpoPushTokenAsync = jest.fn().mockResolvedValue({ data: 'ExponentPushToken[test-token]' });
const mockSetNotificationHandler = jest.fn();
const mockAddNotificationReceivedListener = jest.fn(() => ({ remove: jest.fn() }));
const mockAddNotificationResponseReceivedListener = jest.fn(() => ({ remove: jest.fn() }));
const mockAddPushTokenListener = jest.fn((_handler: (token: { type: string, data: string }) => void) => ({ remove: jest.fn() }));
const mockGetLastNotificationResponseAsync = jest.fn().mockResolvedValue(null);
const mockClearLastNotificationResponseAsync = jest.fn().mockResolvedValue(undefined);
const mockSetBadgeCountAsync = jest.fn().mockResolvedValue(true);
const mockScheduleNotificationAsync = jest.fn().mockResolvedValue('scheduled');
const mockCancelScheduledNotificationAsync = jest.fn().mockResolvedValue(undefined);

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { easConfig: { projectId: 'test-project' } },
}));

jest.mock('expo-notifications', () => ({
  setNotificationChannelAsync: mockSetNotificationChannelAsync,
  getPermissionsAsync: mockGetPermissionsAsync,
  requestPermissionsAsync: mockRequestPermissionsAsync,
  getExpoPushTokenAsync: mockGetExpoPushTokenAsync,
  setNotificationHandler: mockSetNotificationHandler,
  addNotificationReceivedListener: mockAddNotificationReceivedListener,
  addNotificationResponseReceivedListener: mockAddNotificationResponseReceivedListener,
  addPushTokenListener: mockAddPushTokenListener,
  getLastNotificationResponseAsync: mockGetLastNotificationResponseAsync,
  clearLastNotificationResponseAsync: mockClearLastNotificationResponseAsync,
  setBadgeCountAsync: mockSetBadgeCountAsync,
  scheduleNotificationAsync: mockScheduleNotificationAsync,
  cancelScheduledNotificationAsync: mockCancelScheduledNotificationAsync,
  SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
}), { virtual: true });

describe('notifications service', () => {
  const originalPlatformOS = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
    mockGetPermissionsAsync.mockResolvedValue({
      granted: true,
      status: 'granted',
      ios: { status: 2 },
    });
    mockRequestPermissionsAsync.mockResolvedValue({
      granted: true,
      status: 'granted',
      ios: { status: 2 },
    });
    mockGetExpoPushTokenAsync.mockResolvedValue({ data: 'ExponentPushToken[test-token]' });
    mockGetLastNotificationResponseAsync.mockResolvedValue(null);
    mockCancelScheduledNotificationAsync.mockReset().mockResolvedValue(undefined);
    mockScheduleNotificationAsync.mockReset().mockResolvedValue('scheduled');
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalPlatformOS });
  });

  it('refuses denied or obsolete checks without prompting or scheduling', async () => {
    const { checkLocalNotification } = require('@/services/notifications') as typeof import('@/services/notifications');
    mockGetPermissionsAsync.mockResolvedValueOnce({ status: 'denied', granted: false, ios: { status: 1 } });
    expect(await checkLocalNotification(() => true)).toBe('denied');
    let live = true;
    const attempt = checkLocalNotification(() => live);
    live = false;
    expect(await attempt).toBe('expired');
    expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it.each(['ios', 'android'])('submits a single local check to %s without data or a remote token', async os => {
    const { checkLocalNotification } = require('@/services/notifications') as typeof import('@/services/notifications');
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
    const clock = jest.spyOn(Date, 'now').mockReturnValue(os === 'ios' ? 1000 : 40000);
    try {
      const first = checkLocalNotification(() => true);
      expect(await checkLocalNotification(() => true)).toBe('limited');
      expect(await first).toBe('accepted');
      expect(await checkLocalNotification(() => true)).toBe('limited');
      expect(mockScheduleNotificationAsync).toHaveBeenCalledTimes(1);
      expect(mockScheduleNotificationAsync).toHaveBeenCalledWith({
        content: { title: expect.any(String), body: expect.any(String) },
        trigger: os === 'ios' ? null : { channelId: 'updates' },
      });
      expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
      expect(mockGetExpoPushTokenAsync).not.toHaveBeenCalled();
    } finally { clock.mockRestore(); }
  });

  it('inspects permission passively and requests it only from the explicit entry point', async () => {
    const {
      inspectNotificationPermission,
      requestNotificationPermission,
    } = require('@/services/notifications') as typeof import('@/services/notifications');
    mockGetPermissionsAsync.mockResolvedValue({
      granted: false,
      status: 'undetermined',
      ios: { status: 0 },
    });
    mockRequestPermissionsAsync.mockResolvedValue({
      granted: true,
      status: 'granted',
      ios: { status: 3 },
    });

    await expect(inspectNotificationPermission()).resolves.toBe('notDetermined');
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();

    await expect(requestNotificationPermission()).resolves.toBe('provisional');
    expect(mockRequestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0, 'notDetermined'],
    [1, 'denied'],
    [2, 'enabled'],
    [3, 'provisional'],
    [4, 'provisional'],
  ])('normalizes iOS authorization status %s as %s', (status, expected) => {
    const { normalizeNotificationPermission } =
      require('@/services/notifications') as typeof import('@/services/notifications');

    expect(normalizeNotificationPermission({
      granted: status >= 2,
      status: status >= 2 ? 'granted' : status === 1 ? 'denied' : 'undetermined',
      ios: { status },
    } as never)).toBe(expected);
  });

  it('keeps local reminders passive when permission is not already allowed', async () => {
    const { ensureLocalNotificationPermission } =
      require('@/services/notifications') as typeof import('@/services/notifications');
    mockGetPermissionsAsync.mockResolvedValue({
      granted: false,
      status: 'denied',
      ios: { status: 1 },
    });

    await expect(ensureLocalNotificationPermission({
      getPermissionsAsync: mockGetPermissionsAsync,
    } as never)).resolves.toBe(false);
    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('preserves local quest scheduling when permission is already allowed', async () => {
    const { scheduleQuestReminder } =
      require('@/services/notifications') as typeof import('@/services/notifications');

    await scheduleQuestReminder('dragon', 'Dragon quest', 2, 5, 'krakow/dragon');

    expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledWith('quest-reminder-dragon');
    expect(mockScheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
      identifier: 'quest-reminder-dragon',
      content: expect.objectContaining({ data: { url: '/quests/krakow/dragon' } }),
      trigger: expect.objectContaining({
        type: 'timeInterval',
        repeats: false,
      }),
    }));
  });

  describe('#5248 one-shot reminder characterization', () => {
    const calls = () => require('@/services/notifications') as typeof import('@/services/notifications');
    const unfinished = () => calls().scheduleQuestReminder('dragon', 'Dragon quest', 2, 5, 'krakow/dragon');
    const finished = () => calls().scheduleQuestReturnReminder('u:1', 'dragon', 'Dragon quest', 'krakow', 3);
    const expectedContent = (platform: string, isFinished: boolean) => ({
      title: isFinished ? translate('shared:services.notifications.returnReminderTitle') : translate('shared:services.notifications.prodolzhite_priklyuchenie_85f79e46'),
      body: isFinished ? translatePlural('shared:services.notifications.returnReminderBody', 3, { value1: 'Dragon quest', count: 3 }) : translate('shared:services.notifications.vy_ostanovilis_na_shage_value1_value2_v_kves_8393cf7d', { value1: 2, value2: 5, value3: 'Dragon quest' }),
      data: { url: isFinished ? '/quests/krakow' : '/quests/krakow/dragon' },
      ...(platform === 'android' ? { channelId: 'quests' } : {}),
    });
    it.each(['ios', 'android'])('preserves both %s IDs, channel, one-shot delay, replacement order and public success results', async (platform) => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
      await expect(unfinished()).resolves.toBeUndefined();
      await expect(finished()).resolves.toBe(true);
      await expect(unfinished()).resolves.toBeUndefined();
      expect(mockCancelScheduledNotificationAsync.mock.calls).toEqual([['quest-reminder-dragon'], ['quest-return-u%3A1-dragon'], ['quest-reminder-dragon']]);
      expect(mockScheduleNotificationAsync.mock.calls.map(([request]) => request)).toEqual([
        { identifier: 'quest-reminder-dragon', content: expectedContent(platform, false), trigger: { type: 'timeInterval', seconds: 86400, repeats: false } },
        { identifier: 'quest-return-u%3A1-dragon', content: expectedContent(platform, true), trigger: { type: 'timeInterval', seconds: 604800, repeats: false } },
        { identifier: 'quest-reminder-dragon', content: expectedContent(platform, false), trigger: { type: 'timeInterval', seconds: 86400, repeats: false } },
      ]);
      mockCancelScheduledNotificationAsync.mock.invocationCallOrder.forEach((order, index) => expect(order).toBeLessThan(mockScheduleNotificationAsync.mock.invocationCallOrder[index]));
      expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    });
    it.each(['ios','android','web'])('never schedules or requests permission on %s when denied or unsupported', async (platform) => {
      Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
      mockGetPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied', ios: { status: 1 } });
      await expect(unfinished()).resolves.toBeUndefined();
      await expect(finished()).resolves.toBe(false);
      expect(mockGetPermissionsAsync).toHaveBeenCalledTimes(platform === 'web' ? 0 : 2);
      expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
      expect(mockCancelScheduledNotificationAsync).not.toHaveBeenCalled();
      expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
    });
    it('does not request permission for invalid return reminder identity or exhausted city', async () => {
      await expect(calls().scheduleQuestReturnReminder('', 'dragon', 'Dragon', 'krakow', 3)).resolves.toBe(false);
      await expect(calls().scheduleQuestReturnReminder('u1', '', 'Dragon', 'krakow', 3)).resolves.toBe(false);
      await expect(calls().scheduleQuestReturnReminder('u1', 'dragon', 'Dragon', 'krakow', 0)).resolves.toBe(false);
      expect(mockGetPermissionsAsync).not.toHaveBeenCalled();
    });
    it('contains an invalid encoded identity without work when permission is denied or web', async () => {
      const invalid = () => calls().scheduleQuestReturnReminder('\ud800', 'dragon', 'Dragon', 'krakow', 3);
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
      await expect(invalid()).resolves.toBe(false);
      expect(mockGetPermissionsAsync).not.toHaveBeenCalled();
      Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
      mockGetPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'denied', ios: { status: 1 } });
      await expect(invalid()).resolves.toBe(false);
      await expect(invalid()).resolves.toBe(false);
      expect(mockCancelScheduledNotificationAsync).not.toHaveBeenCalled(); expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
    });
    it('keeps cancellation best effort and preserves schedule failure results', async () => {
      mockCancelScheduledNotificationAsync.mockRejectedValueOnce(new Error('no matching reminder')).mockRejectedValueOnce(new Error('no matching reminder'));
      await expect(unfinished()).resolves.toBeUndefined();
      await expect(finished()).resolves.toBe(true);
      expect(mockScheduleNotificationAsync).toHaveBeenCalledTimes(2);
      mockScheduleNotificationAsync.mockRejectedValueOnce(new Error('native failure')).mockRejectedValueOnce(new Error('native failure'));
      await expect(unfinished()).resolves.toBeUndefined();
      await expect(finished()).resolves.toBe(false);
      expect(mockScheduleNotificationAsync).toHaveBeenCalledTimes(4);
      expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    });
    it('handles a passive permission read error without scheduling or a prompt', async () => {
      mockGetPermissionsAsync.mockRejectedValueOnce(new Error('unavailable')).mockRejectedValueOnce(new Error('unavailable'));
      await expect(unfinished()).resolves.toBeUndefined();
      await expect(finished()).resolves.toBe(false);
      expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
      expect(mockCancelScheduledNotificationAsync).not.toHaveBeenCalled();
      expect(mockRequestPermissionsAsync).not.toHaveBeenCalled();
    });
    it('builds title/body in the current locale for all five languages, without changing identifiers or links', async () => {
      const titles = new Set<string>(); const bodies = new Set<string>();
      try {
        for (const locale of ['ru', 'be', 'uk', 'pl', 'en'] as const) {
          await i18n.changeLanguage(locale);
          await unfinished(); await finished();
          expect(mockScheduleNotificationAsync).toHaveBeenNthCalledWith(mockScheduleNotificationAsync.mock.calls.length - 1, expect.objectContaining({ identifier: 'quest-reminder-dragon', content: expectedContent('ios', false) }));
          expect(mockScheduleNotificationAsync).toHaveBeenLastCalledWith(expect.objectContaining({ identifier: 'quest-return-u%3A1-dragon', content: expectedContent('ios', true) }));
          titles.add(expectedContent('ios', false).title); bodies.add(expectedContent('ios', true).body);
        }
        expect(titles.size).toBe(5); expect(bodies.size).toBe(5);
      } finally { await i18n.changeLanguage('ru'); }
    });
  });

  it('normalizes cold-start responses and clears the consumed native response', async () => {
    const {
      clearLastNotificationResponse,
      getInitialNotificationResponse,
    } = require('@/services/notifications') as typeof import('@/services/notifications');
    mockGetLastNotificationResponseAsync.mockResolvedValue({
      notification: {
        request: {
          identifier: 'notification-1',
          content: { data: { screen: 'quest', city: 'krakow', questId: 'dragon' } },
        },
      },
    });

    await expect(getInitialNotificationResponse()).resolves.toEqual({
      id: 'notification-1',
      data: { screen: 'quest', city: 'krakow', questId: 'dragon' },
    });
    await clearLastNotificationResponse();
    expect(mockClearLastNotificationResponseAsync).toHaveBeenCalledTimes(1);
  });

  it('converts a native token rotation to the Expo token without exposing it to logs', async () => {
    const { addPushTokenRotationListener } =
      require('@/services/notifications') as typeof import('@/services/notifications');
    const handler = jest.fn();
    addPushTokenRotationListener(handler);
    const rotationHandler = mockAddPushTokenListener.mock.calls[0][0];

    await rotationHandler({ type: 'ios', data: 'native-secret-token' });

    expect(mockGetExpoPushTokenAsync).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'test-project',
      devicePushToken: { type: 'ios', data: 'native-secret-token' },
    }));
    expect(handler).toHaveBeenCalledWith('ExponentPushToken[test-token]');
  });

  describe('extractDeepLinkFromNotification', () => {
    it('should extract url from data', () => {
      const { extractDeepLinkFromNotification } = require('@/services/notifications');
      expect(extractDeepLinkFromNotification({ url: '/travels/test-slug' })).toBe('/travels/test-slug');
    });

    it('should extract screen from data', () => {
      const { extractDeepLinkFromNotification } = require('@/services/notifications');
      expect(extractDeepLinkFromNotification({ screen: '/map' })).toBe('/map');
    });

    it('should return null if no deep link data', () => {
      const { extractDeepLinkFromNotification } = require('@/services/notifications');
      expect(extractDeepLinkFromNotification({ other: 'value' })).toBeNull();
    });

    it('should prefer url over screen', () => {
      const { extractDeepLinkFromNotification } = require('@/services/notifications');
      expect(extractDeepLinkFromNotification({ url: '/travels/a', screen: '/map' })).toBe('/travels/a');
    });
  });

  describe('NOTIFICATION_CHANNELS', () => {
    it('should have 4 channels defined', () => {
      const { NOTIFICATION_CHANNELS } = require('@/services/notifications');
      expect(NOTIFICATION_CHANNELS).toHaveLength(4);
      expect(NOTIFICATION_CHANNELS.map((c: any) => c.id)).toEqual(['messages', 'updates', 'recommendations', 'quests']);
    });
  });

  describe('extractDeepLinkFromNotification edge cases', () => {
    it('should return null for empty string url', () => {
      const { extractDeepLinkFromNotification } = require('@/services/notifications');
      expect(extractDeepLinkFromNotification({ url: '' })).toBeNull();
    });

    it('should return null for empty string screen', () => {
      const { extractDeepLinkFromNotification } = require('@/services/notifications');
      expect(extractDeepLinkFromNotification({ screen: '' })).toBeNull();
    });
  });
});
