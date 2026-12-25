import { apiClient } from '@/api/client'
import { expectedOwnerHeaders } from '@/api/expectedOwnerRequest'
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope'

export const PUSH_CATEGORIES = ['quest', 'news', 'social'] as const
export type PushCategory = typeof PUSH_CATEGORIES[number]
export type PushPreferences = Readonly<Record<PushCategory, boolean>>

function parsePreferences(value: unknown): PushPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== PUSH_CATEGORIES.length) {
    throw new Error('Invalid notification preferences response')
  }
  const { quest, news, social } = value as Record<string, unknown>
  if (typeof quest !== 'boolean' || typeof news !== 'boolean' || typeof social !== 'boolean') {
    throw new Error('Invalid notification preferences response')
  }
  return { quest, news, social }
}

async function requestPreferences(scope: SettingsOwnerScope, signal: AbortSignal, change?: { category: PushCategory; enabled: boolean }) {
  const beforeFetch = () => {
    scope.beforeFetch()
    if (signal.aborted) throw Object.assign(new Error('Notification preferences retired'), { name: 'AbortError' })
  }
  beforeFetch()
  const result = await apiClient.request<unknown>('/user/push-preferences/', {
    method: change ? 'PATCH' : 'GET',
    ...(change ? { body: JSON.stringify({ [change.category]: change.enabled }) } : {}),
    headers: expectedOwnerHeaders(scope.owner), beforeFetch, scopedMutation: true, signal,
  })
  beforeFetch()
  const preferences = parsePreferences(result)
  if (change && preferences[change.category] !== change.enabled) throw new Error('Notification preference was not confirmed')
  return preferences
}

export const getPushPreferences = (scope: SettingsOwnerScope, signal: AbortSignal) => requestPreferences(scope, signal)
export const setPushPreference = (scope: SettingsOwnerScope, signal: AbortSignal, category: PushCategory, enabled: boolean) =>
  requestPreferences(scope, signal, { category, enabled })
