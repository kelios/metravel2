import { useEffect, useSyncExternalStore } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'

export type NearbyListDensity = 'photos' | 'compact'
const KEY = 'metravel-map-nearby-density-v1'
type Storage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> }

/** Non-sensitive device display preference; SSR always starts from photos.
 * A late initial read cannot overwrite an explicit choice.
 */
export function createNearbyDensityPreference(storage: Storage) {
  let value: NearbyListDensity = 'photos'
  let revision = 0
  let loading: Promise<void> | null = null
  let writes = Promise.resolve()
  const listeners = new Set<() => void>()
  const publish = (next: NearbyListDensity) => {
    if (value === next) return
    value = next
    listeners.forEach(callback => callback())
  }
  return {
    read: () => value,
    subscribe: (callback: () => void) => { listeners.add(callback); return () => { listeners.delete(callback) } },
    hydrate: () => {
      if (!loading) {
        const requested = revision
        loading = Promise.resolve().then(() => storage.getItem(KEY)).then(raw => {
          if (requested === revision && (raw === 'photos' || raw === 'compact')) publish(raw)
        }).catch(() => undefined)
      }
      return loading
    },
    set: (next: NearbyListDensity) => {
      revision++
      publish(next)
      writes = writes.then(() => storage.setItem(KEY, next)).catch(() => undefined)
      return writes
    },
  }
}
const preference = createNearbyDensityPreference(AsyncStorage)
const serverSnapshot = (): NearbyListDensity => 'photos'

export function useNearbyDensityPreference() {
  const density = useSyncExternalStore(preference.subscribe, preference.read, serverSnapshot)
  useEffect(() => { void preference.hydrate() }, [])
  return { density, setDensity: preference.set }
}
