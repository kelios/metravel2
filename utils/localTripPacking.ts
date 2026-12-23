import AsyncStorage from '@react-native-async-storage/async-storage'
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope'

const MAX_ITEMS = 1000
const validItem = (id: number) => Number.isSafeInteger(id) && id > 0
const validTrip = (id: string | number) => /^[1-9]\d{0,15}$/.test(String(id)) && Number.isSafeInteger(Number(id))
export function packingMarkKey(owner: string, tripId: string | number, itemId: number): string {
  if (!owner || !validTrip(tripId) || !validItem(itemId)) throw new Error('Invalid packing mark identity')
  return `@metravel/personal-packing/v1/${encodeURIComponent(owner)}/${String(tripId)}/${itemId}`
}

export async function readPersonalPacking(scope: SettingsOwnerScope, tripId: string | number, ids: readonly number[]) {
  if (ids.length > MAX_ITEMS || new Set(ids).size !== ids.length) throw new Error('Invalid packing items')
  scope.beforeFetch()
  const keys = ids.map(id => packingMarkKey(scope.owner, tripId, id))
  const rows = new Map(await AsyncStorage.multiGet(keys))
  scope.beforeFetch()
  return new Set(ids.filter((_, index) => rows.get(keys[index]) === '1'))
}

/** One key per item: other participants/trips/items are never overwritten.
 * No server request or user-visible success until the local write completes.
 */
export async function writePersonalPacking(scope: SettingsOwnerScope, tripId: string | number, itemId: number, packed: boolean) {
  scope.beforeFetch()
  const key = packingMarkKey(scope.owner, tripId, itemId)
  if (packed) await AsyncStorage.setItem(key, '1')
  else await AsyncStorage.removeItem(key)
  scope.beforeFetch()
}
