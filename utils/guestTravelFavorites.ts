import type { FavoriteItem } from '@/utils/normalizeServerTravelItem'
import { buildTravelPath } from '@/utils/routePaths'
import { createUuidV4 } from '@/utils/uuid'

const KEY = 'metravel:guest-travel-favorites:v1'
const LIMIT = 500
const text = (value: unknown) => typeof value === 'string' ? value.slice(0, 512) : undefined

// Browser storage is untrusted. Never forward a stored path to the API, or
// turn a forged link, credential or arbitrary third-party image into a card.
function card(value: FavoriteItem): FavoriteItem {
  const id = Number(value?.id)
  if (value?.type !== 'travel' || !Number.isSafeInteger(id) || id < 1 ||
      !['string', 'number'].includes(typeof value.id) || String(id) !== String(value.id) ||
      !text(value.title) || !Number.isFinite(value.addedAt)) throw new Error('Invalid guest favorite')
  const path = text(value.url)?.split(/[?#]/)[0]
  const slug = path?.match(/^\/(?:[a-z]{2}\/)?travels\/([\w-]+)\/?$/)?.[1]
  const url = path && buildTravelPath(slug) ? path : buildTravelPath(id)!
  const image = text(value.imageUrl)?.split(/[?#]/)[0]
  const imageUrl = image && /^(?:https:\/\/(?:[\w-]+\.)*metravel\.by)?\/(?![\\/])/.test(image) ? image : undefined
  return { id, type: 'travel', title: text(value.title)!, url, imageUrl,
    addedAt: value.addedAt, city: text(value.city), country: text(value.country) }
}

const CLAIM = KEY + ':claim'
const GRANT = KEY + ':sync'
const TTL = 30 * 60_000
let armed: string | undefined
let quarantined: string | undefined

function snapshot() {
  const raw = window.localStorage.getItem(KEY)
  if (raw === null) return
  if (raw.length > 2_500_000) throw new Error('Guest favorites too large')
  const { revision, items } = JSON.parse(raw)
  if (typeof revision !== 'string' || !/^[a-f0-9-]{36}$/.test(revision) ||
      !Array.isArray(items) || items.length > LIMIT) throw new Error('Invalid guest favorites')
  if (quarantined === revision || window.localStorage.getItem(CLAIM)?.startsWith(revision + ':')) return
  const unique = new Map<number | string, FavoriteItem>()
  for (const item of items) {
    const clean = card(item)
    unique.set(clean.id, clean)
  }
  return { revision, items: [...unique.values()], raw }
}

export const readGuestTravels = () => snapshot()?.items ?? []

export function hasGuestTravelRevision(revision: string) {
  try { return snapshot()?.revision === revision }
  catch { return false }
}

export function watchTravelList(restore: () => void) {
  const changed = (event: StorageEvent) => {
    if (!event.key || event.key === KEY || event.key === CLAIM) restore()
  }
  window.addEventListener('storage', changed)
  return () => window.removeEventListener('storage', changed)
}

// An explicit sync link can survive a full document navigation.
// Restoring public cards never authorizes a transfer, even in a duplicated tab.
export function armGuestTravelSync() {
  try {
    armed = snapshot()?.revision
    if (armed) window.sessionStorage.setItem(GRANT, JSON.stringify({ revision: armed, at: Date.now() }))
  } catch { /* The same runtime can still use its in-memory grant. */ }
}

export function takeGuestTravelGrant(signedIn = false): { revision: string; confirm: boolean } | undefined {
  const current = armed
  armed = undefined
  try {
    const raw = window.sessionStorage.getItem(GRANT)
    if (raw) {
      window.sessionStorage.removeItem(GRANT)
      if (!current && window.sessionStorage.getItem(GRANT) === null) {
        const { revision, at } = JSON.parse(raw)
        const age = Date.now() - at
        if (typeof revision === 'string' && Number.isFinite(at) && age >= 0 && age < TTL && revision === snapshot()?.revision) return { revision, confirm: true }
      }
    }
  } catch { /* An unreadable or non-retirable grant cannot authorize a cold transfer. */ }
  // A local edit can precede a storage:userId event from another tab.
  // Only successful sign-in here can consume it for automatic transfer.
  if (!signedIn) return undefined
  if (current) return { revision: current, confirm: false }
  // An ordinary login or registration after reload may offer confirmation.
  // Never send the restored list on the strength of the sign-in hint alone.
  try {
    const revision = snapshot()?.revision
    if (revision) return { revision, confirm: true }
  } catch { /* No readable local selection to offer. */ }
  return undefined
}

export async function editTravelList(id: FavoriteItem['id'], add: FavoriteItem | undefined, current: () => boolean) {
  const edit = () => {
    if (!current()) throw new Error('Guest session ended')
    const items = readGuestTravels().filter(item => String(item.id) !== String(id))
    if (add) items.push(card(add))
    const revision = createUuidV4()
    const raw = JSON.stringify({ revision, items })
    if (items.length > LIMIT || raw.length > 2_500_000) throw new Error('Guest favorites full')
    if (items.length) window.localStorage.setItem(KEY, raw)
    else window.localStorage.removeItem(KEY)
    armed = items.length ? revision : undefined
    return items
  }
  return navigator.locks ? navigator.locks.request(KEY, edit) : edit()
}

export function reserveGuestTravels(revision: string) {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (!locks) throw new Error('Guest favorite lock unavailable')
  const list = snapshot()
  if (!list || revision !== list.revision) return
  quarantined = list.revision
  const marker = list.revision + ':' + createUuidV4()
  const storage = window.localStorage
  try {
    storage.setItem(CLAIM, marker)
  } catch (error) {
    // When both writes fail we still mask this revision in memory. A new
    // session cannot automatically import any revision without a fresh action.
    if (storage.getItem(KEY) === list.raw) storage.removeItem(KEY)
    throw error
  }
  return {
    items: list.items,
    retire: async () => {
      await locks.request(KEY, () => {
        if (storage.getItem(CLAIM) !== marker || storage.getItem(KEY) !== list.raw) {
          throw new Error('Guest favorites changed during transfer')
        }
        storage.removeItem(KEY)
        if (storage.getItem(KEY) !== null) throw new Error('Guest favorites not retired')
      })
    },
  }
}
