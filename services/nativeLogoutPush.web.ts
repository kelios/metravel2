/** Web has no native device push token or locally scheduled native reminders. */
export async function unregisterNativePushBeforeLogout(): Promise<void> {}
export async function cancelNativeQuestReminders(): Promise<void> {}

export { cancelQuestReturnReminder as cancelNativeQuestReturnReminder } from './questReturnReminder.web'
