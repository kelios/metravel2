import AsyncStorage from '@react-native-async-storage/async-storage'
import { Platform } from 'react-native'
import { createUuidV4 } from '@/utils/uuid'

export type QuestReviewDraft = { rating: number; liked: string; disliked: string }
export type QuestReviewDraftVersion = QuestReviewDraft & { quest: number; revision: string }
type Scope = { owner: string; current: () => boolean }
type Storage = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>
type Exclusive = <T>(key: string, run: () => Promise<T>) => Promise<T>
type Envelope = { version: 1; owner: string; revision: string | null; drafts: QuestReviewDraftVersion[] }
export type QuestReviewDraftStamp = { record: string | null; envelope: string | null }
export const EMPTY_QUEST_REVIEW_DRAFT: QuestReviewDraft = { rating: 0, liked: '', disliked: '' }
export const QUEST_REVIEW_DRAFT_MAX_RECORDS = 20
export const QUEST_REVIEW_DRAFT_MAX_BYTES = 128 * 1024
export const validQuestReviewOwner = (owner: unknown): owner is string =>
  typeof owner === 'string' && /^[1-9]\d*$/.test(owner) && Number.isSafeInteger(Number(owner))
export const validQuestReviewTarget = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0
const validRevision = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
const keyFor = (owner: string) => '@metravel/quest-review-drafts/v1/' + owner
const keysExactly = (obj: object, keys: string[]) =>
  Object.keys(obj).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(obj, key))
function bytesAtMost(value: string) {
  if (value.length > QUEST_REVIEW_DRAFT_MAX_BYTES) return false
  let bytes = 0
  for (const char of value) {
    const code = char.codePointAt(0)!
    bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4
    if (bytes > QUEST_REVIEW_DRAFT_MAX_BYTES) return false
  }
  return true
}
function validateRecord(row: unknown): row is QuestReviewDraftVersion {
  if (!row || typeof row !== 'object' || Array.isArray(row) || !keysExactly(row, ['quest', 'revision', 'rating', 'liked', 'disliked'])) return false
  const x = row as QuestReviewDraftVersion
  return validQuestReviewTarget(x.quest) && validRevision(x.revision) && Number.isInteger(x.rating) && x.rating >= 0 && x.rating <= 5 &&
    typeof x.liked === 'string' && typeof x.disliked === 'string'
}
function parse(raw: string | null, owner: string): Envelope {
  if (!validQuestReviewOwner(owner)) throw Error('Invalid review draft owner')
  if (raw === null) return { version: 1, owner, revision: null, drafts: [] }
  if (!bytesAtMost(raw)) throw Error('Review draft envelope too large')
  const data = JSON.parse(raw)
  if (!data || typeof data !== 'object' || !keysExactly(data, ['version', 'owner', 'revision', 'drafts']) || data.version !== 1 ||
    data.owner !== owner || !validRevision(data.revision) || !Array.isArray(data.drafts) || data.drafts.length > QUEST_REVIEW_DRAFT_MAX_RECORDS ||
    !data.drafts.every(validateRecord) || new Set(data.drafts.map((x: QuestReviewDraftVersion) => x.quest)).size !== data.drafts.length) {
    throw Error('Invalid review draft envelope')
  }
  return data
}
export const newQuestReviewStorageRevision = createUuidV4
export const newQuestReviewDraftVersion = (quest: number, draft: QuestReviewDraft): QuestReviewDraftVersion =>
  ({ quest, revision: createUuidV4(), rating: draft.rating, liked: draft.liked, disliked: draft.disliked })

function browserExclusive<T>(key: string, run: () => Promise<T>): Promise<T> {
  if (Platform.OS !== 'web') return run()
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  // Local storage writes in two tabs cannot be compared safely without a real
  // shared mutex. Unsupported browser: fail closed, keep the current form.
  return locks ? locks.request(key, run) : Promise.reject(Error('Review draft lock unavailable'))
}
export function createQuestReviewDraftStorage(storage: Storage, exclusive: Exclusive = runNoLock) {
  const tails = new Map<string, Promise<unknown>>()
  const serial = <T>(owner: string, run: () => Promise<T>): Promise<T> => {
    const next = (tails.get(owner) ?? Promise.resolve()).catch(() => undefined).then(run)
    tails.set(owner, next)
    void next.finally(() => { if (tails.get(owner) === next) tails.delete(owner) }).catch(() => undefined)
    return next
  }
  const check = (scope: Scope, quest: number) => {
    if (!validQuestReviewOwner(scope.owner) || !validQuestReviewTarget(quest) || !scope.current()) throw Error('Review draft scope retired')
  }
  const readEnvelope = async (scope: Scope, quest: number) => {
    check(scope, quest)
    const raw = await storage.getItem(keyFor(scope.owner))
    check(scope, quest)
    return parse(raw, scope.owner)
  }
  const compare = (scope: Scope, quest: number, expected: QuestReviewDraftStamp, next: QuestReviewDraftVersion | null, envelopeRevision: string) =>
    serial(scope.owner, () => exclusive(keyFor(scope.owner), async () => {
      if ((expected.record !== null && !validRevision(expected.record)) || (expected.envelope !== null && !validRevision(expected.envelope)) || !validRevision(envelopeRevision) ||
        (next !== null && (!validateRecord(next) || next.quest !== quest || next.revision === expected.record))) {
        throw Error('Invalid review draft revision')
      }
      const envelope = await readEnvelope(scope, quest)
      const current = envelope.drafts.find(x => x.quest === quest)
      if ((current?.revision ?? null) !== expected.record) return false
      // An absent record can have been created and cleared in another tab.
      // Keep an empty versioned envelope; a stale 'null' can never revive it.
      if (!current && envelope.revision !== expected.envelope) return false
      if (next === null && !current) return true
      const drafts = envelope.drafts.filter(x => x.quest !== quest)
      if (next) drafts.push(next)
      const raw = JSON.stringify({ ...envelope, revision: envelopeRevision, drafts })
      if (drafts.length > QUEST_REVIEW_DRAFT_MAX_RECORDS || !bytesAtMost(raw)) throw Error('Review draft storage limit')
      check(scope, quest)
      await storage.setItem(keyFor(scope.owner), raw)
      return true
    }))
  return {
    read: (scope: Scope, quest: number) => serial(scope.owner, async () => {
      const envelope = await readEnvelope(scope, quest)
      return { draft: envelope.drafts.find(x => x.quest === quest) ?? null, envelopeRevision: envelope.revision }
    }),
    replace: (scope: Scope, quest: number, expected: QuestReviewDraftStamp, next: QuestReviewDraftVersion, envelopeRevision: string) =>
      compare(scope, quest, expected, next, envelopeRevision),
    clear: (scope: Scope, quest: number, expected: string, envelopeRevision: string) =>
      compare(scope, quest, { record: expected, envelope: null }, null, envelopeRevision),
  }
}
function runNoLock<T>(_key: string, run: () => Promise<T>) { return run() }
export const questReviewDraftStorage = createQuestReviewDraftStorage(AsyncStorage, browserExclusive)
