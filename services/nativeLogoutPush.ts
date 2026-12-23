/** Leave native push registration and notifications deferred until session cleanup needs them. */
export async function unregisterNativePushBeforeLogout(): Promise<void> {
  const { unregisterPushBeforeLogout } = await import('@/services/pushRegistration')
  await unregisterPushBeforeLogout()
}

export async function cancelNativeQuestReminders(current = () => true, scope?: { retiredOwnerId: string; includeLegacyOwnerless: boolean }): Promise<void> {
  const { cancelScheduledQuestReminders } = await import('@/services/notifications')
  if (current()) await cancelScheduledQuestReminders(current, scope)
}

export async function cancelNativeQuestReturnReminder(ownerId: string, questId: string, current = () => true): Promise<void> {
  const { cancelQuestReturnReminder } = await import('@/services/notifications')
  if (current()) await cancelQuestReturnReminder(ownerId, questId, current)
}
