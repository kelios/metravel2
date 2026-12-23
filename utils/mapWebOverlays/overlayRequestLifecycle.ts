type Desired<T> = { key: string; value: T }
type Clock = {
  now: () => number
  set: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>
  clear: (timer: ReturnType<typeof setTimeout>) => void
}
const systemClock: Clock = { now: () => Date.now(), set: (cb, delay) => setTimeout(cb, delay), clear: timer => clearTimeout(timer) }

export const isOverlayBusyError = (error: unknown) => {
  const message = String((error as { message?: unknown })?.message || '').toLowerCase()
  return message.includes('429') || message.includes('too many requests') || message.includes('timeout') || message.includes('too busy')
}

/** One physical request at a time; desired viewport supersedes old generations.
 * An aborted transport that does not settle immediately still owns the slot.
 * Only the latest attached request can render; retry policy stays per adapter.
 */
export function createOverlayRequestLifecycle<T>({
  debounceMs, readDesired, load, onFailure, clock = systemClock,
  isBusy = isOverlayBusyError, successCooldownMs = 800, errorCooldownMs = 1500,
  initialBackoffMs = 2000, maxBackoffMs = 30000,
}: {
  debounceMs: number
  readDesired: () => Desired<T> | null
  load: (value: T, signal: AbortSignal) => Promise<() => void>
  onFailure: (error: unknown, busy: boolean) => void
  clock?: Clock
  isBusy?: (error: unknown) => boolean
  successCooldownMs?: number
  errorCooldownMs?: number
  initialBackoffMs?: number
  maxBackoffMs?: number
}) {
  let attached = false
  let desired: Desired<T> | null = null
  let generation = 0
  let attemptedKey: string | null = null
  let active: { generation: number; controller: AbortController } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let debounceUntil = 0
  let nextAllowedAt = 0
  let backoff = 0

  const clearTimer = () => { if (timer !== null) clock.clear(timer); timer = null }
  const plan = () => {
    clearTimer()
    if (!attached || active || !desired || desired.key === attemptedKey) return
    timer = clock.set(() => { timer = null; void run() }, Math.max(0, debounceUntil - clock.now(), nextAllowedAt - clock.now()))
  }
  const run = async () => {
    if (!attached || active || !desired || desired.key === attemptedKey) return
    if (clock.now() < nextAllowedAt || clock.now() < debounceUntil) { plan(); return }
    const request = desired
    const operation = { generation, controller: new AbortController() }
    active = operation
    attemptedKey = request.key
    const current = () => attached && active === operation && generation === operation.generation && !operation.controller.signal.aborted
    try {
      const render = await load(request.value, operation.controller.signal)
      if (current()) { render(); backoff = 0 }
      nextAllowedAt = Math.max(nextAllowedAt, clock.now() + successCooldownMs)
    } catch (error) {
      // Preserve cooldown even for a superseded request; never increase
      // request throughput on rapid viewport changes or attach/detach.
      const aborted = (error as { name?: unknown })?.name === 'AbortError'
      const busy = !aborted && isBusy(error)
      if (busy) backoff = backoff ? Math.min(backoff * 2, maxBackoffMs) : initialBackoffMs
      nextAllowedAt = Math.max(nextAllowedAt, clock.now() + (busy ? backoff : aborted ? successCooldownMs : errorCooldownMs))
      if (current() && !aborted) onFailure(error, busy)
    } finally {
      if (active === operation) active = null
      plan()
    }
  }
  const schedule = (force = false) => {
    if (!attached) return
    const next = readDesired()
    if (force || next?.key !== desired?.key) {
      generation++
      // B→A must not reuse a retired A result even if the key returns.
      if (active) { active.controller.abort(); attemptedKey = null }
      if (force) attemptedKey = null
    }
    desired = next
    debounceUntil = clock.now() + debounceMs
    plan()
  }
  return {
    start: () => { attached = true },
    schedule,
    stop: () => { attached = false; generation++; desired = null; attemptedKey = null; clearTimer(); active?.controller.abort() },
  }
}
