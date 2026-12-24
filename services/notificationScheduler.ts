import type { NotificationContentInput } from 'expo-notifications';

// Type-only dependency: this adapter must not pull the native module into web.
export type OneShotNotificationDriver = Pick<typeof import('expo-notifications'),
  'getPermissionsAsync' | 'cancelScheduledNotificationAsync' | 'scheduleNotificationAsync' | 'SchedulableTriggerInputTypes'>;

export type OneShotScheduleResult =
  | { status: 'skipped'; reason: 'web' | 'unavailable' | 'permission' }
  | { status: 'scheduled' }
  | { status: 'failed'; stage: 'permission' | 'replace' };

export interface NotificationScheduler {
  replaceOneShot(identifier: () => string, content: () => NotificationContentInput, delaySeconds: number): Promise<OneShotScheduleResult>;
}

type SchedulerDependencies = {
  platform: () => string;
  getDriver: () => OneShotNotificationDriver | null;
  hasPermission: (driver: OneShotNotificationDriver) => Promise<boolean>;
  androidChannelId?: string;
};

/** Passive, single native replacement; no permission prompts or retries.
 * Identity and content are lazy: no work before permission, localization at scheduling time. */
export function createNotificationScheduler({ platform, getDriver, hasPermission, androidChannelId }: SchedulerDependencies): NotificationScheduler {
  return {
    async replaceOneShot(identifier, content, delaySeconds) {
      if (platform() === 'web') return { status: 'skipped', reason: 'web' };
      const driver = getDriver();
      if (!driver) return { status: 'skipped', reason: 'unavailable' };
      try {
        if (!await hasPermission(driver)) return { status: 'skipped', reason: 'permission' };
      } catch {
        return { status: 'failed', stage: 'permission' };
      }
      try {
        const id = identifier();
        // A rejected previous cancellation must not prevent replacement.
        await driver.cancelScheduledNotificationAsync(id).catch(() => undefined);
        await driver.scheduleNotificationAsync({
          identifier: id,
          content: {
            ...content(),
            ...(platform() === 'android' && androidChannelId ? { channelId: androidChannelId } : {}),
          },
          trigger: {
            type: driver.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: delaySeconds,
            repeats: false,
          },
        });
        return { status: 'scheduled' };
      } catch {
        return { status: 'failed', stage: 'replace' };
      }
    },
  };
}
