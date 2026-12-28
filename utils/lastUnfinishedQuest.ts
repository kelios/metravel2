import AsyncStorage from '@react-native-async-storage/async-storage'
import { buildActiveQuestHref, ACTIVE_QUEST_RESUME_TTL_MS } from '@/utils/activeQuestResume'
import { isUsableRouteSegment } from '@/utils/routePaths'
import { buildQuestProgressStorageKey } from '@/utils/questProgressStorage'
import {
  hasQuestProgressStarted,
  normalizeQuestProgressSnapshot,
  type QuestProgressSnapshot,
} from '@/utils/questProgressMerge'
import { loadGuestQuestProgress } from '@/utils/guestQuestProgress'

export const LAST_QUEST_CHOICE_TTL_MS = 7 * 24 * 60 * 60 * 1000
export type ResumeOwner = 'guest' | `user:${string}`
export type ResumeQuestIdentity = {
  cityId: string
  questId: string
  storageBase: string
  edition: string
}
type Candidate = ResumeQuestIdentity & { owner: ResumeOwner; savedAt: number }
export type VerifiedLocalResume = Candidate & { serverId: number }

export function resolveResumeOwner(
  authReady: boolean,
  authenticated: boolean,
  userId: unknown,
): ResumeOwner | null {
  if (!authReady) return null
  if (!authenticated) return 'guest'
  const id = String(userId ?? '').trim()
  return /^[1-9]\d*$/.test(id) ? `user:${id}` : null
}

export function resumeOwnerId(owner: ResumeOwner): string | null {
  return owner === 'guest' ? null : owner.slice('user:'.length)
}

type ResumeEditionStep = {
  id: string
  title?: string
  story?: string
  task?: string
  hint?: string
  location?: string
  lat?: number
  lng?: number
  pointRole?: string
  transportMode?: string
}

export function questResumeEdition(bundle: {
  id: number
  storageKey?: string
  questId: string
  contentLocale: string
  intro?: ResumeEditionStep | null
  steps: readonly ResumeEditionStep[]
}): string {
  // Route edition is the storage identity plus ordered step identity and
  // stable prompt/location text including the separately adapted intro.
  // Never retain prompts or answer keys themselves in metadata.
  let contentHash = 2166136261
  const fingerprint = (step: ResumeEditionStep) => [
    step.id,
    step.title,
    step.story,
    step.task,
    step.hint,
    step.location,
    step.lat,
    step.lng,
    step.pointRole,
    step.transportMode,
  ]
  const content = JSON.stringify([bundle.intro ? fingerprint(bundle.intro) : null, bundle.steps.map(fingerprint)])
  for (let i = 0; i < content.length; i++) contentHash = Math.imul(contentHash ^ content.charCodeAt(i), 16777619)
  return JSON.stringify([bundle.id, bundle.storageKey ?? bundle.questId, bundle.contentLocale, contentHash >>> 0])
}

const keyFor = (owner: ResumeOwner) => `lastUnfinishedQuest:v1:${owner}`
const isSegment = (value: unknown): value is string =>
  typeof value === 'string' &&
  isUsableRouteSegment(value) &&
  value === value.trim() &&
  value.length <= 180 &&
  !value.includes('%') &&
  !/[/?#\\]/.test(value) &&
  value !== '.' &&
  value !== '..'
const validIdentity = (record: Partial<ResumeQuestIdentity>) =>
  isSegment(record.cityId) &&
  isSegment(record.questId) &&
  typeof record.storageBase === 'string' &&
  record.storageBase.length > 0 &&
  record.storageBase.length <= 180 &&
  typeof record.edition === 'string' &&
  record.edition.length > 0 &&
  record.edition.length <= 20000

const parse = (raw: string | null, owner: ResumeOwner): Candidate | null => {
  try {
    const value = JSON.parse(raw ?? 'null') as Candidate | null
    return value &&
      value.owner === owner &&
      validIdentity(value) &&
      Number.isFinite(value.savedAt) &&
      value.savedAt > 0
      ? value
      : null
  } catch {
    return null
  }
}

// Same queue for progress and reset events; older completion/reset cannot delete a
// different quest which was started in the meantime. Never touch the actual progress.
let queue: Promise<unknown> = Promise.resolve()
const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
  const next = queue.then(task, task)
  queue = next.catch(() => undefined)
  return next
}

export function forgetUnfinishedQuest(
  owner: ResumeOwner,
  identity: ResumeQuestIdentity,
  current: () => boolean,
): Promise<void> {
  return enqueue(async () => {
    if (!current()) return
    const key = keyFor(owner)
    const existing = parse(await AsyncStorage.getItem(key).catch(() => null), owner)
    if (
      !current() ||
      !existing ||
      existing.cityId !== identity.cityId ||
      existing.questId !== identity.questId ||
      existing.edition !== identity.edition
    )
      return
    await AsyncStorage.removeItem(key).catch(() => undefined)
  })
}

export function recordUnfinishedQuest(
  owner: ResumeOwner,
  identity: ResumeQuestIdentity,
  progress: Partial<QuestProgressSnapshot>,
  current: () => boolean,
  now = Date.now(),
): Promise<void> {
  if (!validIdentity(identity) || !current()) return Promise.resolve()
  if (progress.completed || progress.earlyFinish || !hasQuestProgressStarted(progress)) {
    return forgetUnfinishedQuest(owner, identity, current)
  }
  return enqueue(async () => {
    if (!current()) return
    await AsyncStorage.setItem(
      keyFor(owner),
      JSON.stringify({
        cityId: identity.cityId,
        questId: identity.questId,
        storageBase: identity.storageBase,
        edition: identity.edition,
        owner,
        savedAt: now,
      }),
    ).catch(() => undefined)
  })
}

async function persistedProgress(candidate: Candidate): Promise<QuestProgressSnapshot | null> {
  if (candidate.owner === 'guest') {
    // Canonical guest progress is cleared after account migration/reset.
    const guest = await loadGuestQuestProgress(candidate.questId)
    return guest ? normalizeQuestProgressSnapshot(guest) : null
  }
  try {
    const key = buildQuestProgressStorageKey(candidate.storageBase, {
      isAuthenticated: true,
      userId: resumeOwnerId(candidate.owner),
    })
    const raw = await AsyncStorage.getItem(key)
    if (!raw) return null
    const record = JSON.parse(raw)
    if (!record || typeof record !== 'object' || Array.isArray(record)) return null
    return normalizeQuestProgressSnapshot({ ...record, currentIndex: record.index, unlockedIndex: record.unlocked })
  } catch {
    return null
  }
}

export function readUnfinishedQuest(owner: ResumeOwner, now = Date.now()): Promise<VerifiedLocalResume | null> {
  return enqueue(async () => {
    const candidate = parse(await AsyncStorage.getItem(keyFor(owner)).catch(() => null), owner)
    if (!candidate) return null
    const age = now - candidate.savedAt
    if (age <= ACTIVE_QUEST_RESUME_TTL_MS || age > LAST_QUEST_CHOICE_TTL_MS) return null
    const local = await persistedProgress(candidate)
    if (!local || local.completed || local.earlyFinish || !hasQuestProgressStarted(local)) return null
    if (!buildActiveQuestHref(candidate.cityId, candidate.questId)) return null
    return { ...candidate, serverId: local.serverId }
  })
}
