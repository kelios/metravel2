/** Leave native push registration and notifications deferred until session cleanup needs them. */
export async function unregisterNativePushBeforeLogout(): Promise<void> {
  const { unregisterPushBeforeLogout } = await import('@/services/pushRegistration')
  await unregisterPushBeforeLogout()
}

export async function cancelNativeQuestReminders(): Promise<void> {
  const { cancelScheduledQuestReminders } = await import('@/services/notifications')
  await cancelScheduledQuestReminders()
}

export async function cancelNativeQuestReturnReminder(ownerId: string, questId: string): Promise<void> {
  const { cancelQuestReturnReminder } = await import('@/services/notifications')
  await cancelQuestReturnReminder(ownerId, questId)
}
