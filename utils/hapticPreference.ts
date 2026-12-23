import AsyncStorage from '@react-native-async-storage/async-storage'

export const HAPTIC_PREFERENCE_KEY = 'metravel.haptics.enabled.v1'
export type HapticPreferenceState = Readonly<{ enabled: boolean; ready: boolean; saving: boolean; error: 'read' | 'write' | null }>
type PreferenceStorage = Pick<typeof AsyncStorage, 'getItem' | 'setItem'>

/** Device-local, independent from account and OS notification settings. Unknown
 * startup state is quiet until the persisted choice is known. */
export function createHapticPreference(storage: PreferenceStorage) {
  let snapshot: HapticPreferenceState = { enabled: false, ready: false, saving: false, error: null }
  let hydration: Promise<void> | null = null
  const listeners = new Set<() => void>()
  const publish = (next: HapticPreferenceState) => { snapshot = next; listeners.forEach(listener => listener()) }
  const load = (): Promise<void> => {
    if (snapshot.ready) return Promise.resolve()
    if (!hydration) hydration = (async () => {
      try {
        const value = await storage.getItem(HAPTIC_PREFERENCE_KEY)
        publish({ enabled: value == null || value === '1', ready: true, saving: false, error: null })
      } catch { publish({ enabled: false, ready: true, saving: false, error: 'read' }) }
    })()
    return hydration
  }
  return {
    load,
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    isEnabled: () => { if (!snapshot.ready) void load(); return snapshot.ready && snapshot.enabled },
    async setEnabled(enabled: boolean): Promise<boolean> {
      if (!snapshot.ready) await load()
      if (snapshot.saving) return false
      // Apply immediately, including opt-out if persistence fails. A visible
      // error in settings distinguishes temporary state from saved preference.
      publish({ enabled, ready: true, saving: true, error: null })
      try {
        await storage.setItem(HAPTIC_PREFERENCE_KEY, enabled ? '1' : '0')
        publish({ enabled, ready: true, saving: false, error: null })
        return true
      } catch {
        publish({ enabled, ready: true, saving: false, error: 'write' })
        return false
      }
    },
  }
}

export const deviceHapticPreference = createHapticPreference(AsyncStorage)
