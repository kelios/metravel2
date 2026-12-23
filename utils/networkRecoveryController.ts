import type { QueryNetworkState } from '@/utils/queryOnlineManager'

export type NativeNetworkRefreshResult = 'online' | 'offline' | 'unavailable'
type RefreshReason = 'foreground' | 'retry' | 'manual'
type Cancel = () => void

// Existing native recovery pacing: at most ten retries per offline episode,
// immediate foreground read, manual reads do not replenish the retry budget.
const BASE_DELAY = 2_000
const MAX_DELAY = 60_000
const MAX_ATTEMPTS = 10

export function describeNetworkState(state: QueryNetworkState): Record<string, unknown> {
  return {
    type: state.type ?? null,
    isConnected: state.isConnected ?? null,
    isInternetReachable: state.isInternetReachable ?? null,
  }
}

export interface NetworkRecoveryDeps {
  setOnline: (online: boolean) => void
  isOnline: (state: QueryNetworkState) => boolean
  refresh?: () => Promise<QueryNetworkState>
  schedule: (delayMs: number, callback: () => void) => Cancel
  diagnostic: (event: string, payload?: Record<string, unknown>) => void
}

/** Native-independent state machine. Listener events supersede older async
 * snapshots; a refresh result cannot undo connectivity already observed later. */
export class NetworkRecoveryController {
  private disposed = false
  private online = false
  private hasObservation = false
  private revision = 0
  private attempts = 0
  private cancelTimer: Cancel | null = null
  private timerRevision = 0
  private inFlight: Promise<NativeNetworkRefreshResult> | null = null
  private lastEventSnapshot = ''

  constructor(private deps: NetworkRecoveryDeps, private appState: string | null) {}

  private stopRecheck(reason: string) {
    if (!this.cancelTimer) return
    ++this.timerRevision
    this.cancelTimer()
    this.cancelTimer = null
    this.deps.diagnostic('recheck-stop', { reason, attempts: this.attempts })
  }

  private apply(state: QueryNetworkState) {
    if (this.disposed) return
    this.hasObservation = true
    ++this.revision
    const next = this.deps.isOnline(state)
    if (next !== this.online) {
      this.online = next
      this.deps.diagnostic('online-manager', { online: next })
      this.deps.setOnline(next)
    }
    if (next) {
      this.attempts = 0
      this.stopRecheck('online')
    } else this.scheduleRecheck()
  }

  observe(state: QueryNetworkState): void {
    if (this.disposed) return
    const snapshot = describeNetworkState(state)
    const serialized = JSON.stringify(snapshot)
    if (serialized !== this.lastEventSnapshot) {
      this.lastEventSnapshot = serialized
      this.deps.diagnostic('netinfo', snapshot)
    }
    this.apply(state)
  }

  initialResult(state: QueryNetworkState): void {
    if (this.disposed || this.hasObservation) return
    this.deps.diagnostic('netinfo-initial', { ...describeNetworkState(state), appState: this.appState })
    this.apply(state)
  }

  initialFailure(): void {
    if (this.disposed) return
    if (this.hasObservation) {
      this.scheduleRecheck()
      return
    }
    // Preserve the established unavailable-NetInfo provisional fallback; it
    // must not replace a real offline observation.
    if (!this.online) {
      this.online = true
      this.deps.setOnline(true)
    }
    this.stopRecheck('fetch-error')
  }

  refresh(reason: RefreshReason): Promise<NativeNetworkRefreshResult> {
    if (this.disposed || !this.deps.refresh) return Promise.resolve('unavailable')
    if (this.inFlight) return this.inFlight
    this.stopRecheck(reason)
    this.deps.diagnostic('refresh', { reason, attempt: this.attempts })
    const revision = this.revision
    this.inFlight = Promise.resolve().then(async (): Promise<NativeNetworkRefreshResult> => {
      if (this.disposed) return 'unavailable'
      try {
        const state = await this.deps.refresh!()
        if (this.disposed) return 'unavailable'
        this.deps.diagnostic('refresh-result', { reason, ...describeNetworkState(state) })
        if (revision === this.revision) this.apply(state)
        // NetInfo can synchronously fan out this result, or a newer event may
        // arrive during the refresh. In either case report the current state.
        return this.online ? 'online' : 'offline'
      } catch {
        if (this.disposed) return 'unavailable'
        this.deps.diagnostic('refresh-error', { reason })
        if (revision !== this.revision && this.hasObservation) return this.online ? 'online' : 'offline'
        return 'unavailable'
      }
    }).finally(() => {
      this.inFlight = null
      this.scheduleRecheck()
    })
    return this.inFlight
  }

  private scheduleRecheck(): void {
    if (this.disposed || this.online || this.cancelTimer || this.inFlight ||
        this.appState !== 'active' || !this.deps.refresh || this.attempts >= MAX_ATTEMPTS) return
    const delayMs = Math.min(BASE_DELAY * 2 ** this.attempts, MAX_DELAY)
    this.deps.diagnostic('recheck-scheduled', { attempt: this.attempts + 1, delayMs })
    const timerRevision = ++this.timerRevision
    this.cancelTimer = this.deps.schedule(delayMs, () => {
      if (timerRevision !== this.timerRevision) return
      this.cancelTimer = null
      if (this.disposed || this.online || this.appState !== 'active') return
      ++this.attempts
      if (this.attempts >= MAX_ATTEMPTS) this.deps.diagnostic('recheck-exhausted', { attempts: this.attempts })
      void this.refresh('retry')
    })
  }

  appStateChanged(next: string): void {
    if (this.disposed || next === this.appState) return
    this.deps.diagnostic('appstate', { from: this.appState, to: next, online: this.online })
    this.appState = next
    if (next === 'active') {
      this.attempts = 0
      void this.refresh('foreground')
    } else this.stopRecheck(next)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    ++this.timerRevision
    this.cancelTimer?.()
    this.cancelTimer = null
  }
}
