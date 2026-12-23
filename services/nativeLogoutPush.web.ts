/** Web has no native device push token or locally scheduled native reminders. */
export async function unregisterNativePushBeforeLogout(): Promise<void> {}
export async function cancelNativeQuestReminders(
  ..._args: [current?: () => boolean, scope?: { retiredOwnerId: string; includeLegacyOwnerless: boolean }]
): Promise<void> {}

export { cancelQuestReturnReminder as cancelNativeQuestReturnReminder } from './questReturnReminder.web'
