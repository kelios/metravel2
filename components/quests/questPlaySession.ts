import {
  GUEST_QUEST_STORAGE_PREFIX,
  questKeyFromProgressStorageKey,
  QUEST_PROGRESS_PENDING_USER,
  QUEST_PROGRESS_USER_SUFFIX,
} from '@/utils/questProgressStorage'

/** Ephemeral wizard state. Step navigation and translation do not change its
 * identity. Owner/quest/reset changes retire the entire previous session. */
export type QuestPlayIdentity = readonly [
  storageKey: string,
  questId: string,
  resetEpoch: number,
  authGeneration?: string,
]

export class QuestPlaySession {
  readonly instanceId: string
  readonly answerDrafts = new Map<string, string>()
  private claims = new Set<string>()
  private postponed: ReadonlySet<string> = new Set()
  private retired = false

  constructor(
    readonly identity: QuestPlayIdentity,
    revision = 0,
  ) {
    this.instanceId = JSON.stringify([...identity, revision])
  }

  get active() {
    return !this.retired
  }
  get postponedIds() {
    return this.postponed
  }

  matches(identity: QuestPlayIdentity): boolean {
    return (
      this.identity.length === identity.length && this.identity.every((value, index) => value === identity[index])
    )
  }

  /** Only the progress owner decides whether guest play continues at login.
   * A new snapshot changes its epoch. Even on handoff, drafts and claims stay private. */
  inheritGuestPostponements(previous: QuestPlaySession): boolean {
    const [oldKey, oldQuest, oldEpoch] = previous.identity
    const [key, quest, epoch] = this.identity
    const anonymous =
      oldKey.startsWith(GUEST_QUEST_STORAGE_PREFIX) ||
      oldKey.endsWith(QUEST_PROGRESS_USER_SUFFIX + ':' + QUEST_PROGRESS_PENDING_USER)
    if (
      !anonymous ||
      !previous.active ||
      !previous.postponed.size ||
      oldQuest !== quest ||
      oldEpoch !== epoch ||
      questKeyFromProgressStorageKey(oldKey) !== questKeyFromProgressStorageKey(key)
    )
      return false
    this.postponed = previous.postponed
    return true
  }

  claimServerAnswer(stepId: string): boolean {
    if (!this.active || this.claims.has(stepId)) return false
    this.claims.add(stepId)
    return true
  }

  postpone(stepId: string): boolean {
    if (!this.active || stepId === 'intro' || this.postponed.has(stepId)) return false
    this.postponed = new Set([...this.postponed, stepId])
    return true
  }

  retire(): void {
    this.retired = true
    this.answerDrafts.clear()
    this.claims.clear()
    this.postponed = new Set()
  }
}
