import { createNotificationScheduler, type OneShotNotificationDriver } from '@/services/notificationScheduler';

describe('one-shot notification driver (#5248)', () => {
  const setup = (platform = 'ios') => {
    const cancel = jest.fn().mockResolvedValue(undefined);
    const schedule = jest.fn().mockResolvedValue('scheduled');
    // The driver is deliberately restricted to the native methods this adapter needs.
    const driver = {
      cancelScheduledNotificationAsync: cancel,
      scheduleNotificationAsync: schedule,
      getPermissionsAsync: jest.fn(),
      SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' } as OneShotNotificationDriver['SchedulableTriggerInputTypes'],
    } satisfies OneShotNotificationDriver;
    const getDriver = jest.fn<OneShotNotificationDriver | null, []>(() => driver);
    const hasPermission = jest.fn<Promise<boolean>, [OneShotNotificationDriver]>().mockResolvedValue(true);
    const identifier = jest.fn(() => 'one-shot');
    const content = jest.fn(() => ({ title: 'Synthetic title', body: 'Synthetic body', data: { url: '/quests/example' } }));
    const scheduler = createNotificationScheduler({ platform: () => platform, getDriver, hasPermission, androidChannelId: 'quests' });
    const run = () => scheduler.replaceOneShot(identifier, content, 86400);
    return { getDriver, hasPermission, identifier, content, cancel, schedule, run, driver };
  };

  it('does not load the native driver or build identity/content on web', async () => {
    const { getDriver, hasPermission, identifier, content, run } = setup('web');
    await expect(run()).resolves.toEqual({ status: 'skipped', reason: 'web' });
    expect(getDriver).not.toHaveBeenCalled(); expect(hasPermission).not.toHaveBeenCalled(); expect(identifier).not.toHaveBeenCalled(); expect(content).not.toHaveBeenCalled();
  });
  it('does not read permission for a missing module', async () => {
    const { getDriver, hasPermission, identifier, content, run } = setup(); getDriver.mockReturnValue(null);
    await expect(run()).resolves.toEqual({ status: 'skipped', reason: 'unavailable' });
    expect(hasPermission).not.toHaveBeenCalled(); expect(identifier).not.toHaveBeenCalled(); expect(content).not.toHaveBeenCalled();
  });
  it('returns typed denied and permission-read-failed results without attempting replacement', async () => {
    const { hasPermission, cancel, schedule, identifier, content, run } = setup();
    hasPermission.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('permission read unavailable'));
    await expect(run()).resolves.toEqual({ status: 'skipped', reason: 'permission' });
    await expect(run()).resolves.toEqual({ status: 'failed', stage: 'permission' });
    expect(cancel).not.toHaveBeenCalled(); expect(schedule).not.toHaveBeenCalled(); expect(identifier).not.toHaveBeenCalled(); expect(content).not.toHaveBeenCalled();
  });
  it.each(['ios', 'android'])('replaces exactly once after permission on %s and preserves trigger and channel', async (platform) => {
    const { driver, hasPermission, cancel, schedule, identifier, content, run } = setup(platform);
    await expect(run()).resolves.toEqual({ status: 'scheduled' });
    expect(hasPermission).toHaveBeenCalledWith(driver);
    expect(identifier).toHaveBeenCalledTimes(1); expect(content).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith('one-shot');
    expect(schedule).toHaveBeenCalledWith({ identifier: 'one-shot', content: { title: 'Synthetic title', body: 'Synthetic body', data: { url: '/quests/example' }, ...(platform === 'android' ? { channelId: 'quests' } : {}) }, trigger: { type: 'timeInterval', seconds: 86400, repeats: false } });
    expect(hasPermission.mock.invocationCallOrder[0]).toBeLessThan(cancel.mock.invocationCallOrder[0]);
    expect(cancel.mock.invocationCallOrder[0]).toBeLessThan(content.mock.invocationCallOrder[0]);
    expect(content.mock.invocationCallOrder[0]).toBeLessThan(schedule.mock.invocationCallOrder[0]);
  });
  it('continues after rejected cancellation but reports a scheduling failure without retrying', async () => {
    const { cancel, schedule, run } = setup();
    cancel.mockRejectedValueOnce(new Error('nothing scheduled'));
    await expect(run()).resolves.toEqual({ status: 'scheduled' });
    schedule.mockRejectedValueOnce(new Error('native schedule failed'));
    await expect(run()).resolves.toEqual({ status: 'failed', stage: 'replace' });
    expect(cancel).toHaveBeenCalledTimes(2); expect(schedule).toHaveBeenCalledTimes(2);
  });
  it('keeps identity/content construction failures contained', async () => {
    const { identifier, content, cancel, schedule, run } = setup();
    identifier.mockImplementationOnce(() => { throw new Error('invalid identity'); });
    await expect(run()).resolves.toEqual({ status: 'failed', stage: 'replace' });
    expect(cancel).not.toHaveBeenCalled(); expect(schedule).not.toHaveBeenCalled();
    content.mockImplementationOnce(() => { throw new Error('content failed'); });
    await expect(run()).resolves.toEqual({ status: 'failed', stage: 'replace' });
    expect(cancel).toHaveBeenCalledTimes(1); expect(schedule).not.toHaveBeenCalled();
  });
});
