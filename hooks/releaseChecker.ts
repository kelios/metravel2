type ReleaseCheckerDependencies = {
  now: () => number
  readHash: () => string | null
  fetchHash: (signal: AbortSignal) => Promise<string | null>
  intervalMs: number
  afterIdle: (start: () => void) => () => void
  subscribeVisibility: (check: () => void) => () => void
}

/** One checker per loaded browser document. Last observer detaches resources,
 * but the checked timestamp, detected build and dismissal survive remount. */
export function createReleaseChecker(deps: ReleaseCheckerDependencies) {
  const listeners = new Set<(available: boolean) => void>()
  let currentHash: string | null = null
  let latestHash: string | null = null
  let dismissedHash: string | null = null
  let lastCheckedAt: number | null = null
  let request: AbortController | null = null
  let interval: ReturnType<typeof setInterval> | null = null
  let stopIdle: (() => void) | null = null
  let stopVisibility: (() => void) | null = null
  const getAvailable = () => latestHash !== null && latestHash !== currentHash && latestHash !== dismissedHash
  const notify = () => { const available = getAvailable(); listeners.forEach(listener => listener(available)) }
  const check = async () => {
    if (!listeners.size || request || !currentHash || lastCheckedAt === null) return
    const now = deps.now()
    if (now - lastCheckedAt < deps.intervalMs) return
    lastCheckedAt = now
    const controller = new AbortController()
    request = controller
    // A stalled response must not own the lifetime of the checker indefinitely.
    const timeout = setTimeout(() => controller.abort(), deps.intervalMs)
    try {
      const hash = await deps.fetchHash(controller.signal)
      if (!controller.signal.aborted && hash && listeners.size) {
        latestHash = hash
        notify()
      }
    } catch {
      // Offline/abort: retry on the next throttled trigger.
    } finally {
      clearTimeout(timeout)
      if (request === controller) request = null
    }
  }
  const start = () => {
    if (!listeners.size) return
    currentHash = currentHash ?? deps.readHash()
    if (!currentHash) return
    stopIdle = deps.afterIdle(() => {
      if (!listeners.size) return
      if (lastCheckedAt === null) lastCheckedAt = deps.now()
      interval = setInterval(() => { void check() }, deps.intervalMs)
      void check()
    })
    stopVisibility = deps.subscribeVisibility(() => { void check() })
  }
  const stop = () => {
    stopIdle?.()
    stopIdle = null
    stopVisibility?.()
    stopVisibility = null
    if (interval !== null) clearInterval(interval)
    interval = null
    request?.abort()
  }
  return {
    subscribe(listener: (available: boolean) => void) {
      // Per-subscription identity (same callback can subscribe independently).
      const subscription = (value: boolean) => listener(value)
      listeners.add(subscription)
      listener(getAvailable())
      if (listeners.size === 1) start()
      return () => {
        if (listeners.delete(subscription) && listeners.size === 0) stop()
      }
    },
    dismiss() {
      if (!getAvailable()) return
      dismissedHash = latestHash
      notify()
    },
  }
}
