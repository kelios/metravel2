const LADDER_MS = [3000, 5000, 8000, 12000, 15000] as const
const IDLE_TTL_MS = 30 * 60 * 1000
const MAX_STEPS = 128
const MAX_QUESTS = 64

type Clock = () => number
type Entry = { until: number; wrongAttempts: number; touched: number }

/** In-memory only. Adjacent cards and remounted wizard routes use the same
 * owner/quest controller. Preserve ladder until reset or long expired idle. */
export class QuestCooldownController {
  private entries = new Map<string, Entry>()
  private overflowUntil = 0
  private touched: number
  private leases = 0
  constructor(private readonly now: Clock = () => Date.now()) {
    this.touched = now()
  }

  touch() {
    this.touched = this.now()
  }
  retain(): () => void {
    this.leases += 1
    this.touch()
    let released = false
    return () => {
      if (released) return
      released = true
      this.leases -= 1
      this.touch()
    }
  }

  private prune() {
    const now = this.now()
    for (const [step, entry] of this.entries) {
      if (entry.until <= now && now - entry.touched >= IDLE_TTL_MS) this.entries.delete(step)
    }
  }
  get size() {
    this.prune()
    return this.entries.size
  }
  get canEvict() {
    this.prune()
    return (
      this.leases === 0 &&
      this.overflowUntil <= this.now() &&
      this.entries.size === 0 &&
      this.now() - this.touched >= IDLE_TTL_MS
    )
  }
  until(stepId: string): number {
    this.prune()
    this.touched = this.now()
    return Math.max(this.overflowUntil, this.entries.get(stepId)?.until ?? 0)
  }
  reject(stepId: string): number {
    this.prune()
    const now = this.now()
    this.touched = now
    const prior = this.entries.get(stepId)
    if (!prior && this.entries.size >= MAX_STEPS) {
      // Do not discard an active deadline when an unusual quest reaches the
      // bound. Prefer the oldest expired record; otherwise fail safe briefly.
      let oldest: [string, Entry] | undefined
      for (const item of this.entries) {
        if (item[1].until <= now && (!oldest || item[1].touched < oldest[1].touched)) oldest = item
      }
      if (oldest) this.entries.delete(oldest[0])
      else return (this.overflowUntil = Math.max(this.overflowUntil, now + LADDER_MS[LADDER_MS.length - 1]))
    }
    const wrongAttempts = Math.min((prior?.wrongAttempts ?? 0) + 1, LADDER_MS.length)
    const until = now + LADDER_MS[wrongAttempts - 1]
    this.entries.set(stepId, { until, wrongAttempts, touched: now })
    return until
  }
  clear() {
    this.entries.clear()
    this.overflowUntil = 0
  }
}

/** Current auth runtime identity fences guest/account/ABA. No persisted data
 * and no numeric-or-generic quest fallback. Owner storage identity stays part
 * of the key, even within an auth runtime. */
export class QuestCooldownRegistry {
  private generation: string | undefined
  private scopes = new Map<string, QuestCooldownController>()
  constructor(private readonly now: Clock = () => Date.now()) {}
  /** Render may inspect the existing scope without touching/clearing registry state.
   * Do not publish a candidate until its wizard commits. */
  candidate(generation: string, owner: string, quest: string): QuestCooldownController {
    return (
      (this.generation === generation ? this.scopes.get(JSON.stringify([owner, quest])) : undefined) ??
      new QuestCooldownController(this.now)
    )
  }
  get(
    generation: string,
    owner: string,
    quest: string,
    candidate?: QuestCooldownController,
  ): QuestCooldownController {
    if (this.generation !== generation) {
      for (const controller of this.scopes.values()) controller.clear()
      this.scopes.clear()
      this.generation = generation
    }
    const key = JSON.stringify([owner, quest])
    for (const [scope, controller] of this.scopes) {
      if (scope !== key && controller.canEvict) this.scopes.delete(scope)
    }
    const existing = this.scopes.get(key)
    if (existing) {
      existing.touch()
      return existing
    }
    const controller = candidate ?? new QuestCooldownController(this.now)
    // Never evict active scopes. A 65th live wizard still owns its local
    // controller, but is not retained globally after route unmount.
    if (this.scopes.size < MAX_QUESTS) this.scopes.set(key, controller)
    return controller
  }
}

export const questCooldownRegistry = new QuestCooldownRegistry()
