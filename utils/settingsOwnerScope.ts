import { getAuthSessionGeneration, useAuthStore } from '@/stores/authStore'
import { getSessionWriteMark } from '@/utils/authTokenStore'

/** One authenticated settings operation, tied to the session that initiated it. */
export function captureSettingsOwnerScope(owner: string | null | undefined, active = () => true) {
  const generation = getAuthSessionGeneration()
  const mark = getSessionWriteMark()
  const isCurrent = () => {
    const current = useAuthStore.getState()
    return active() && Boolean(owner) && current.isAuthenticated && current.userId === owner
      && generation === getAuthSessionGeneration() && mark === getSessionWriteMark()
  }
  if (!owner || !isCurrent()) return null
  return {
    owner,
    isCurrent,
    beforeFetch: () => {
      if (!isCurrent()) throw Object.assign(new Error('Settings owner changed'), { name: 'AbortError' })
    },
  }
}

export type SettingsOwnerScope = NonNullable<ReturnType<typeof captureSettingsOwnerScope>>
