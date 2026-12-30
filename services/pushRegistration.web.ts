import type { NotificationPermissionState } from '@/services/notifications.web';

export type PushRegistrationStatus = NotificationPermissionState | 'syncing' | 'offline';

export interface PushRegistrationResult {
  status: PushRegistrationStatus;
  permission: NotificationPermissionState;
  token: string | null;
  backendSynced: boolean;
}

export async function unregisterPushBeforeLogout(): Promise<boolean> {
  return false;
}

export function __resetPushRegistrationForTests(): void {}
