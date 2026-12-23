import { useEffect, useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { ActionChip } from './PlaceListCard.types'
import { translate as i18nT } from '@/i18n'

const PROVIDERS = ['google', 'apple', 'organic', 'waze', 'yandex-maps', 'yandex', 'osm'] as const
type Provider = typeof PROVIDERS[number]
const isProvider = (value: unknown): value is Provider => PROVIDERS.some(item => item === value)
const KEY = 'metravel-place-preferred-navigator-v1'

export function createPreferredNavigator(storage: Pick<typeof AsyncStorage, 'getItem' | 'setItem'>) {
  let value: Provider | null = null
  let revision = 0
  let hydration: Promise<void> | null = null
  let writes = Promise.resolve()
  const listeners = new Set<() => void>()
  const publish = (next: Provider | null) => {
    if (next === value) return
    value = next
    listeners.forEach(listener => listener())
  }
  return {
    read: () => value,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    hydrate: () => {
      if (!hydration) {
        const captured = revision
        hydration = Promise.resolve().then(() => storage.getItem(KEY)).then(raw => {
          if (captured === revision && isProvider(raw)) publish(raw)
        }).catch(() => undefined)
      }
      return hydration
    },
    set: (next: Provider | null) => {
      revision++
      publish(next)
      writes = writes.then(() => storage.setItem(KEY, next ?? '')).catch(() => undefined)
      return writes
    },
  }
}

const store = createPreferredNavigator(AsyncStorage)
const noSubscription = () => () => undefined
const serverSnapshot = (): Provider | null => null

export function usePreferredNavigator(enabled: boolean) {
  const preferred = useSyncExternalStore(enabled ? store.subscribe : noSubscription, enabled ? store.read : serverSnapshot, serverSnapshot)
  useEffect(() => { if (enabled) void store.hydrate() }, [enabled])
  return { preferred: enabled ? preferred : null, setPreferred: store.set }
}

/** Preference only stores a provider key, never a point, callback or URL. */
export function buildPreferredNavigationActions(
  actions: ActionChip[], preferred: Provider | null, setPreferred: (next: Provider | null) => void,
) {
  const providers = actions.filter(action => isProvider(action.key))
  const quickAction = providers.find(action => action.key === preferred)
  const controls: ActionChip[] = providers.filter(action => action.key !== preferred).map(action => ({
    key: 'prefer-' + action.key, icon: 'star',
    label: i18nT('map:preferredNavigator.makePrimary', { provider: action.label }),
    onPress: () => { if (isProvider(action.key)) setPreferred(action.key) },
  }))
  if (preferred) controls.push({
    key: 'clear-preferred-navigator', icon: 'x',
    label: i18nT('map:preferredNavigator.clear'), onPress: () => setPreferred(null),
  })
  return { quickAction, controls }
}
