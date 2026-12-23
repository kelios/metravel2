import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { cleanTripPlanDraft, TRIP_PLAN_DRAFT_MAX_AGE_MS, type TripPlanDraft, type TripPlanDraftInput } from './tripPlanDraft'

const PREFIX = 'metravel:mapTripPlanDraft:v2:'
const HANDOFF_KEY = 'metravel:mapTripPlanHandoff:v2'
const HANDOFF_AGE = 30 * 60 * 1000
const validId = (id: string) => /^[a-z0-9]{6,24}$/.test(id)
type Scope = { owner: string | null; current: () => boolean }
type Handoff = { id: string; createdAt: number; armed: boolean; intendedOwner: string | null }
type Storage = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>
type TabStorage = { read: () => string | null; write: (raw: string | null) => void }
type Exclusive = <T>(run: () => Promise<T>) => Promise<T>

let nativeHandoff: string | null = null
const handoffStorage: TabStorage = {
  read: () => Platform.OS === 'web' && typeof window !== 'undefined' ? window.sessionStorage.getItem(HANDOFF_KEY) : nativeHandoff,
  write: value => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (value === null) window.sessionStorage.removeItem(HANDOFF_KEY)
      else window.sessionStorage.setItem(HANDOFF_KEY, value)
    } else nativeHandoff = value
  },
}

const validDraft = (raw: unknown): TripPlanDraft | null => {
  const draft = cleanTripPlanDraft(raw)
  if (!draft || !draft.transport || draft.points.length < 2 || !draft.points.every(point => point.type === 'map') ||
      !Number.isFinite(draft.createdAt) || draft.createdAt > Date.now() ||
      Date.now() - draft.createdAt > TRIP_PLAN_DRAFT_MAX_AGE_MS) return null
  const points = (raw as Partial<TripPlanDraft>).points
  return Array.isArray(points) && points.length === draft.points.length ? draft : null
}

type ReadResult = { status: 'loaded'; draft: TripPlanDraft } | { status: 'claim' | 'unavailable' }
const unavailable: ReadResult = { status: 'unavailable' }

function withBrowserLock<T>(run: () => Promise<T>): Promise<T> {
  if (Platform.OS !== 'web') return run()
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  // Without a cross-tab mutex, concurrent guest claim could overwrite the
  // owner selected by another tab. Fail closed rather than inventing a lock.
  return locks ? locks.request('metravel-map-plan-draft-v2', run) : Promise.reject(new Error('Map draft lock unavailable'))
}
export function createMapDraftStorage(storage: Storage, tab: TabStorage, makeId = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`, exclusive: Exclusive = run => run()) {
  // One serialized compare-and-write lane for this process. Each distinct
  // draft has a separate durable key; another owner's key is never removed.
  let tail = Promise.resolve()
  const serial = <T>(run: () => Promise<T>): Promise<T> => {
    const next = tail.then(() => exclusive(run))
    tail = next.then(() => undefined, () => undefined)
    return next
  }
  const key = (id: string) => PREFIX + id
  const readHandoff = (id: string): Handoff | null => {
    try {
      const raw = tab.read()
      const h: Handoff | null = raw ? JSON.parse(raw) : null
      return h && h.id === id && Number.isFinite(h.createdAt) && Date.now() >= h.createdAt &&
        Date.now() - h.createdAt <= HANDOFF_AGE && typeof h.armed === 'boolean' &&
        (h.intendedOwner === null || typeof h.intendedOwner === 'string') ? h : null
    } catch { return null }
  }
  const writeHandoff = (h: Handoff | null) => {
    try { tab.write(h ? JSON.stringify(h) : null); return true } catch { return false }
  }
  const read = async (id: string) => {
    if (!validId(id)) return null
    const raw = await storage.getItem(key(id))
    const result = raw ? validDraft(JSON.parse(raw)) : null
    return result?.id === id ? result : null
  }
  return {
    save: (input: TripPlanDraftInput, scope: Scope) => serial(async () => {
      if (!scope.current()) return null
      const id = makeId()
      const draft = validDraft({ ...input, owner: scope.owner, id, createdAt: Date.now() })
      if (!draft || !validId(id) || await storage.getItem(key(id)) !== null || !scope.current()) return null
      await storage.setItem(key(id), JSON.stringify(draft))
      if (!scope.current()) return null
      if (scope.owner === null && !writeHandoff({ id, createdAt: Date.now(), armed: false, intendedOwner: null })) return null
      return id
    }),
    arm: (id: string, scope: Scope) => {
      const grant = readHandoff(id)
      return scope.owner === null && scope.current() && !!grant && !grant.intendedOwner &&
        writeHandoff({ ...grant, armed: true })
    },
    intake: (id: string, scope: Scope): Promise<ReadResult> => serial<ReadResult>(async () => {
      if (!scope.current() || scope.owner === null) return unavailable
      const draft = await read(id)
      if (!scope.current() || !draft) return unavailable
      if (draft.owner === scope.owner) return { status: 'loaded', draft }
      if (draft.owner !== null) return unavailable
      const grant = readHandoff(id)
      if (!grant?.armed || (grant.intendedOwner && grant.intendedOwner !== scope.owner)) return unavailable
      // Bind the handoff to the first verified account returning to this same
      // tab. Do not expose coordinates before its explicit claim.
      if (!grant.intendedOwner && !writeHandoff({ ...grant, intendedOwner: scope.owner })) return unavailable
      return { status: 'claim' }
    }),
    claim: (id: string, scope: Scope): Promise<ReadResult> => serial<ReadResult>(async () => {
      if (!scope.current() || !scope.owner) return unavailable
      const draft = await read(id)
      const grant = readHandoff(id)
      if (!scope.current() || !draft || draft.owner !== null || !grant?.armed || grant.intendedOwner !== scope.owner) return unavailable
      const owned = { ...draft, owner: scope.owner }
      await storage.setItem(key(id), JSON.stringify(owned))
      // Single-use guest grant. A late claim can bind only to captured owner,
      // never expose the record or handoff to a replacement session.
      if (readHandoff(id)?.intendedOwner === scope.owner) writeHandoff(null)
      return scope.current() ? { status: 'loaded', draft: owned } : unavailable
    }),
    clear: (id: string, scope: Scope) => serial(async () => {
      if (!scope.current() || !scope.owner) return
      const draft = await read(id)
      if (scope.current() && draft?.owner === scope.owner) await storage.removeItem(key(id))
    }),
  }
}
export const mapDraftStorage = createMapDraftStorage(AsyncStorage, handoffStorage, undefined, withBrowserLock)
