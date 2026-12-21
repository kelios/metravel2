import { passportStorage } from '@/utils/games/passportStorage'
import { gameProgressKey, type GameActivity } from '../gameActivity'
import { passportEntry, type PassportEntry } from './passport'

// Only public metadata. The owner and completion date belong to the progress store.
type CachedEntry = PassportEntry & { detail?: string; savedAt?: number }
const storageKey = (key: string) => 'metravel:game-bindings:v1:' + key
const version = (activity: Pick<GameActivity, 'id' | 'edition'>, lang: string) =>
  [activity.id, activity.edition, lang].join(':')

export function rememberEntry(key: string, entry: CachedEntry) {
  try {
    // A card supplemented by the manifest must never replace a resolved API binding.
    if (!entry.detail && readEntry(key)?.detail) return
    passportStorage()?.setItem(storageKey(key), JSON.stringify(entry))
  } catch {
    // The catalog still works if browser storage is full.
  }
}

export function rememberDetail(activity: GameActivity, lang: string) {
  rememberEntry(gameProgressKey(activity), {
    ...passportEntry(activity), detail: version(activity, lang), savedAt: Date.now(),
  })
}

export function readEntry(key: string): CachedEntry | undefined {
  try {
    const raw = passportStorage()?.getItem(storageKey(key))
    if (!raw) return undefined
    const entry: CachedEntry = JSON.parse(raw)
    if (Array.isArray(entry.places) && entry.places.every(place =>
      typeof place?.key === 'string' && /^(travel|place):.+/.test(place.key) && typeof place.label === 'string') &&
      Array.isArray(entry.stops) && entry.stops.every(stop => typeof stop === 'string')) return entry
  } catch {
    // Invalid or unavailable browser cache.
  }
  return undefined
}

export function isFreshDetail(entry: CachedEntry | undefined, activity: Pick<GameActivity, 'id' | 'edition'>,
  lang: string, staleTime: number): boolean {
  if (entry?.detail !== version(activity, lang) || typeof entry.savedAt !== 'number') return false
  const age = Date.now() - entry.savedAt
  return age >= 0 && age < staleTime
}
