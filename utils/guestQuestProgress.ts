import AsyncStorage from '@react-native-async-storage/async-storage'

// Гостевой прогресс квеста — device-local, без токена. Аналог серверного
// ApiQuestProgress, но хранится в AsyncStorage под ключом на quest_id.
// Токен API требуется на /quest-progress/, поэтому до логина всё локально;
// после логина — миграция replay'ем через штатный авторизованный эндпоинт.

export const GUEST_QUEST_PROGRESS_PREFIX = 'guestQuestProgress:v1:'

// Preserve the public progress API; copy/SSG can import the storage-free leaf.
export { GUEST_QUEST_FREE_STEPS } from './guestQuestLimits'

export type GuestQuestProgress = {
  currentIndex: number
  unlockedIndex: number
  answers: Record<string, string>
  attempts: Record<string, number>
  hints: Record<string, boolean>
  showMap: boolean
  completed?: boolean
  skipped?: Record<string, boolean>
  earlyFinish?: boolean
  /** Времена для слияния с аккаунтом при логине (см. utils/questProgressMerge) */
  updatedAt?: number
  answeredAt?: Record<string, number>
}

const guestQuestKey = (questId: string): string => `${GUEST_QUEST_PROGRESS_PREFIX}${questId}`

type GuestClaim = { id: string; progress: GuestQuestProgress }
type GuestRecord = { version: 2; unclaimed: GuestQuestProgress | null; claims: Record<string, GuestClaim> }
const emptyRecord = (): GuestRecord => ({ version: 2, unclaimed: null, claims: {} })
let claimSequence = 0
const mutations = new Map<string, Promise<unknown>>()

function normalizeGuestProgress(parsed: any): GuestQuestProgress | null {
  if (!parsed || typeof parsed !== 'object') return null
  return {
      currentIndex: Number(parsed.currentIndex) || 0,
      unlockedIndex: Number(parsed.unlockedIndex) || 0,
      answers: parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {},
      attempts: parsed.attempts && typeof parsed.attempts === 'object' ? parsed.attempts : {},
      hints: parsed.hints && typeof parsed.hints === 'object' ? parsed.hints : {},
      showMap: parsed.showMap !== false,
      completed: Boolean(parsed.completed),
      skipped: parsed.skipped && typeof parsed.skipped === 'object' ? parsed.skipped : {},
      earlyFinish: Boolean(parsed.earlyFinish),
      updatedAt: Number(parsed.updatedAt) || 0,
      answeredAt: parsed.answeredAt && typeof parsed.answeredAt === 'object' ? parsed.answeredAt : {},
    }
}

async function readRecord(id: string): Promise<GuestRecord> {
  const raw = await AsyncStorage.getItem(guestQuestKey(id))
  if (!raw) return emptyRecord()
  let parsed: any
  try { parsed = JSON.parse(raw) } catch { return emptyRecord() }
  if (parsed?.version !== 2) return { ...emptyRecord(), unclaimed: normalizeGuestProgress(parsed) }
  const claims: Record<string, GuestClaim> = Object.create(null)
  for (const [owner, candidate] of Object.entries(parsed.claims ?? {})) {
    const claim = candidate as GuestClaim
    const progress = normalizeGuestProgress(claim?.progress)
    if (typeof claim?.id === 'string' && progress) claims[owner] = { id: claim.id, progress }
  }
  return { version: 2, unclaimed: normalizeGuestProgress(parsed.unclaimed), claims }
}

// A single stored record is the atomic ownership boundary. A crash during
// claim cannot leave the same guest snapshot offered to the next account.
async function writeRecord(id: string, record: GuestRecord): Promise<void> {
  if (!record.unclaimed && !Object.keys(record.claims).length) await AsyncStorage.removeItem(guestQuestKey(id))
  else await AsyncStorage.setItem(guestQuestKey(id), JSON.stringify(record))
}
function serialized<T>(id: string, task: () => Promise<T>): Promise<T> {
  const previous = mutations.get(id) ?? Promise.resolve()
  const result = previous.then(task, task)
  const tail = result.then(() => undefined, () => undefined)
  mutations.set(id, tail)
  void tail.then(() => { if (mutations.get(id) === tail) mutations.delete(id) })
  return result
}

export async function loadGuestQuestProgress(questId: string): Promise<GuestQuestProgress | null> {
  const id = String(questId || '').trim()
  if (!id) return null
  try { return await serialized(id, async () => (await readRecord(id)).unclaimed) } catch { return null }
}

export async function saveGuestQuestProgress(questId: string, progress: GuestQuestProgress): Promise<void> {
  const id = String(questId || '').trim()
  if (!id) return
  try { await serialized(id, async () => writeRecord(id, { ...await readRecord(id), unclaimed: progress })) } catch { /* best effort */ }
}

export async function clearGuestQuestProgress(questId: string): Promise<void> {
  const id = String(questId || '').trim()
  if (!id) return
  try { await serialized(id, async () => writeRecord(id, { ...await readRecord(id), unclaimed: null })) } catch { /* best effort */ }
}

/** Move the offered guest snapshot to one owner before any server await.
 * Retrying a failed/retired lifetime may recover only that owner's claim. */
export async function claimGuestQuestProgress(questId: string, owner: string, active: () => boolean): Promise<GuestClaim | null> {
  const id = String(questId || '').trim()
  if (!id || !owner) return null
  return serialized(id, async () => {
    const record = await readRecord(id)
    if (!active()) return null
    if (record.claims[owner]) return record.claims[owner]
    if (!record.unclaimed) return null
    const claim = { id: `${Date.now()}-${++claimSequence}-${Math.random().toString(36).slice(2)}`, progress: record.unclaimed }
    await writeRecord(id, { ...record, unclaimed: null, claims: { ...record.claims, [owner]: claim } })
    return claim
  })
}

/** Once delivery or exact queue transfer commits, remove only that claim. */
export async function clearGuestQuestClaim(questId: string, owner: string, claimId: string, active: () => boolean): Promise<void> {
  if (!questId || !owner) return
  await serialized(questId, async () => {
    const record = await readRecord(questId)
    if (!active() || record.claims[owner]?.id !== claimId) return
    const claims = { ...record.claims }
    delete claims[owner]
    await writeRecord(questId, { ...record, claims })
  })
}

/** Owner reset must retire an in-flight or persisted guest migration too. */
export async function resetGuestQuestClaim(questId: string, owner: string): Promise<void> {
  if (!questId || !owner) return
  await serialized(questId, async () => {
    const record = await readRecord(questId)
    if (!record.claims[owner]) return
    const claims = { ...record.claims }
    delete claims[owner]
    await writeRecord(questId, { ...record, claims })
  })
}

// Сколько «настоящих» точек (answers по questSteps) гость уже прошёл.
export function countGuestAnsweredSteps(
  answers: Record<string, string>,
  questStepIds: string[],
): number {
  let count = 0
  for (const stepId of questStepIds) {
    if (answers[stepId]) count += 1
  }
  return count
}
