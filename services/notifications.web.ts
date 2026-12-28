import { translate as i18nT } from '@/i18n'

export interface NotificationChannel {
  id: string
  name: string
  description: string
  importance: number
  sound?: string
  vibrationPattern?: number[]
}

export interface NotificationPayload {
  title?: string
  body?: string
  data?: Record<string, unknown>
}

export type NotificationHandler = (notification: NotificationPayload) => void
export interface NotificationResponsePayload {
  id: string
  data: Record<string, unknown>
}
export type NotificationResponseHandler = (response: NotificationResponsePayload) => void
export type NotificationPermissionState =
  | 'notDetermined'
  | 'enabled'
  | 'provisional'
  | 'denied'
  | 'unavailable'

type CleanupFn = () => void
type NotificationsModule = typeof import('expo-notifications')

export const NOTIFICATION_CHANNELS: NotificationChannel[] = [
  {
    id: 'messages',
    get name() { return i18nT('sharedStatic:notifications.messages.name') },
    get description() { return i18nT('sharedStatic:services.notifications.novye_soobscheniya_v_chatah_i_otvety_na_komm_4fe15b34') },
    importance: 4,
    vibrationPattern: [0, 250, 250, 250],
  },
  {
    id: 'updates',
    get name() { return i18nT('sharedStatic:notifications.updates.name') },
    get description() { return i18nT('sharedStatic:services.notifications.novye_marshruty_obnovleniya_izbrannogo_moder_601c7f00') },
    importance: 3,
  },
  {
    id: 'recommendations',
    get name() { return i18nT('sharedStatic:notifications.recommendations.name') },
    get description() { return i18nT('sharedStatic:services.notifications.ezhenedelnyy_daydzhest_i_rekomendatsii_marsh_a39d7cec') },
    importance: 2,
  },
  {
    id: 'quests',
    get name() { return i18nT('sharedStatic:notifications.quests.name') },
    get description() { return i18nT('sharedStatic:notifications.quests.description') },
    importance: 3,
  },
]

export async function setupNotificationChannels(): Promise<void> {}
export type LocalNotificationCheck = 'accepted' | 'denied' | 'unavailable' | 'limited' | 'expired'
export async function checkLocalNotification(_isCurrent: () => boolean): Promise<LocalNotificationCheck> {
  return 'unavailable'
}
export function normalizeNotificationPermission(_permission?: unknown): NotificationPermissionState { return 'unavailable' }
export function isNotificationPermissionAllowed(
  state: NotificationPermissionState,
): state is 'enabled' | 'provisional' {
  return state === 'enabled' || state === 'provisional'
}
export async function inspectNotificationPermission(): Promise<NotificationPermissionState> {
  return 'unavailable'
}
export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  return 'unavailable'
}
export async function getPushNotificationToken(): Promise<string | null> { return null }
export function setForegroundNotificationHandler(): void {}
export function addNotificationReceivedListener(_handler: NotificationHandler): CleanupFn {
  return () => {}
}
export function addNotificationResponseListener(_handler: NotificationResponseHandler): CleanupFn {
  return () => {}
}
export async function getInitialNotificationData(): Promise<Record<string, unknown> | null> {
  return null
}
export async function getInitialNotificationResponse(): Promise<NotificationResponsePayload | null> {
  return null
}
export async function clearLastNotificationResponse(): Promise<void> {}
export function addPushTokenRotationListener(
  _handler: (token: string) => void | Promise<void>,
): CleanupFn {
  return () => {}
}
export async function clearBadge(): Promise<void> {}
export async function ensureLocalNotificationPermission(
  _Notifications: NotificationsModule,
): Promise<boolean> {
  return false
}
export function isQuestReminderIdentifier(_identifier: string): boolean {
  return false
}
export async function cancelScheduledQuestReminders(
  ..._args: [current?: () => boolean, scope?: { retiredOwnerId: string; includeLegacyOwnerless: boolean }]
): Promise<void> {}
export async function scheduleQuestReminder(
  _questId: string,
  _title: string,
  _step: number,
  _total: number,
  _deepLinkUrl: string,
): Promise<void> {}
export async function scheduleQuestReturnReminder(
  _ownerId: string,
  _questId: string,
  _questTitle: string,
  _cityDeepLink: string,
  _remainingCount: number,
): Promise<boolean> {
  return false
}
// One web no-op for the quest catalog and logout alike (#2741).
export { cancelQuestReturnReminder } from './questReturnReminder.web'
export async function cancelQuestReminder(_questId: string): Promise<void> {}
