import AsyncStorage from '@react-native-async-storage/async-storage'
import { GUEST_QUEST_STORAGE_PREFIX, QUEST_PROGRESS_USER_SUFFIX, QUEST_PROGRESS_PENDING_USER } from '@/utils/questProgressStorage'

export function isQuestUpgradeDraftScope(scope: string): boolean {
  if (scope.startsWith(GUEST_QUEST_STORAGE_PREFIX)) {
    return scope.length > GUEST_QUEST_STORAGE_PREFIX.length && !scope.includes(QUEST_PROGRESS_USER_SUFFIX)
  }
  const split = scope.lastIndexOf(QUEST_PROGRESS_USER_SUFFIX)
  if (split <= 0) return false
  const owner = scope.slice(split + QUEST_PROGRESS_USER_SUFFIX.length)
  return owner !== `:${QUEST_PROGRESS_PENDING_USER}` && /^[1-9]\d*$/.test(owner)
}

const keyFor = (scope: string) => `quest-upgrade-draft-v1:${scope}`
const writes = new Map<string, Promise<void>>()
type PendingDrafts = { clear: boolean; changes: Map<string, string | null> }
const pending = new Map<string, PendingDrafts>()

// Coalesce raw input changes per owner/quest/step. A failure keeps only the
// latest desired state in memory, not a growing queue of old keystrokes.
function stage(scope: string, change: (state: PendingDrafts) => void): Promise<void> {
  const previous = pending.get(scope)
  const state = { clear: previous?.clear ?? false, changes: new Map(previous?.changes) }
  change(state)
  pending.set(scope, state)
  return flushQuestUpgradeDrafts(scope)
}

/** A reload must wait for the pending exact scope and must fail if saving fails. */
export function flushQuestUpgradeDrafts(scope: string): Promise<void> {
  if (!isQuestUpgradeDraftScope(scope)) return Promise.reject(new Error('Quest draft owner unavailable'))
  const next = (writes.get(scope) ?? Promise.resolve()).catch(() => undefined).then(async () => {
    for (;;) {
      const state = pending.get(scope)
      if (!state) return
      const drafts = state.clear ? new Map<string, string>() : await readDrafts(scope)
      state.changes.forEach((value, key) => value === null ? drafts.delete(key) : drafts.set(key, value))
      if (drafts.size) await AsyncStorage.setItem(keyFor(scope), JSON.stringify([...drafts]))
      else await AsyncStorage.removeItem(keyFor(scope))
      if (pending.get(scope) === state) pending.delete(scope)
    }
  })
  writes.set(scope, next)
  void next.finally(() => { if (writes.get(scope) === next) writes.delete(scope) }).catch(() => undefined)
  return next
}

async function readDrafts(scope: string): Promise<Map<string, string>> {
  const raw = await AsyncStorage.getItem(keyFor(scope))
  const parsed: unknown = raw ? JSON.parse(raw) : []
  if (!Array.isArray(parsed)) throw new Error('Invalid quest upgrade drafts')
  return new Map(parsed.filter((entry): entry is [string, string] =>
    Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string' && typeof entry[1] === 'string'))
}

/** Merge a snapshot before upgrading, preserving drafts for other steps after a reload. */
export function mergeQuestUpgradeDrafts(
  scope: string, drafts: ReadonlyMap<string, string>, currentKey: string, currentValue: string,
): Promise<void> {
  if (!isQuestUpgradeDraftScope(scope)) return Promise.reject(new Error('Quest draft owner unavailable'))
  return stage(scope, state => {
    drafts.forEach((value, key) => state.changes.set(key, value))
    state.changes.set(currentKey, currentValue || null)
  })
}

export async function readQuestUpgradeDrafts(scope: string): Promise<Map<string, string>> {
  if (!isQuestUpgradeDraftScope(scope)) return new Map()
  try {
    await flushQuestUpgradeDrafts(scope)
    return await readDrafts(scope)
  } catch {
    // A failed prior write may still hold this exact owner's latest input.
    const state = pending.get(scope)
    const saved = state?.clear ? new Map<string, string>() : await readDrafts(scope).catch(() => new Map<string, string>())
    state?.changes.forEach((value, key) => value === null ? saved.delete(key) : saved.set(key, value))
    return saved
  }
}

export function clearQuestUpgradeDrafts(scope: string): Promise<void> {
  if (!isQuestUpgradeDraftScope(scope)) return Promise.resolve()
  return stage(scope, state => { state.clear = true; state.changes.clear() })
}

/** Remove a submitted/cleared draft without touching accepted progress. */
export function removeQuestUpgradeDraft(scope: string, stepKey: string): Promise<void> {
  if (!isQuestUpgradeDraftScope(scope)) return Promise.resolve()
  return stage(scope, state => state.changes.set(stepKey, null))
}
