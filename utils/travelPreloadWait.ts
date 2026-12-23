export type TravelPreloadFlags = {
  scriptLoaded: boolean
  pending: boolean
  promise?: Promise<unknown>
}

export type TravelPreloadResult<T> =
  | { state: 'ready'; data: T }
  | { state: 'not-target' }
  | { state: 'failed'; reason: 'inactive' | 'deadline' | 'settled-without-data' | 'aborted' }

type TravelPreloadSnapshot<T> = TravelPreloadResult<T> | { state: 'pending'; flags: TravelPreloadFlags }

type Clock = {
  now: () => number
  setTimer: (fn: () => void, delay: number) => ReturnType<typeof setTimeout>
  clearTimer: (timer: ReturnType<typeof setTimeout>) => void
}

const browserClock: Clock = { now: () => Date.now(), setTimer: (fn, delay) => setTimeout(fn, delay), clearTimer: timer => clearTimeout(timer) }

/** The inline bootstrap targets the initial document only. All phases
 * (script arrival, pending, promise, payload) share one bounded deadline. */
export function waitForTravelBootstrap<T>({
  read,
  isTarget,
  getFlags,
  skipPolling = false,
  signal,
  timeoutMs = 500,
  clock = browserClock,
}: {
  read: () => T | undefined
  isTarget: () => boolean
  getFlags: () => TravelPreloadFlags
  skipPolling?: boolean
  signal?: AbortSignal
  timeoutMs?: number
  clock?: Clock
}): Promise<TravelPreloadResult<T>> {
  if (signal?.aborted) return Promise.resolve({ state:'failed', reason:'aborted' })
  const immediate = read()
  if (immediate !== undefined) return Promise.resolve({ state:'ready', data:immediate })
  if (skipPolling || !isTarget()) return Promise.resolve({ state:'not-target' })
  const initial = getFlags()
  if (!initial.scriptLoaded && !initial.pending && !initial.promise) return Promise.resolve({ state:'failed', reason:'inactive' })
  const deadline = clock.now() + timeoutMs
  return new Promise(resolve => {
    let finished = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let observedPromise: Promise<unknown> | undefined
    let sawPending = initial.pending
    const finish = (result: TravelPreloadResult<T>) => {
      if (finished) return
      finished = true
      if (timer !== undefined) clock.clearTimer(timer)
      signal?.removeEventListener('abort', onAbort)
      resolve(result)
    }
    const onAbort = () => finish({state:'failed',reason:'aborted'})
    const check = (settled = false) => {
      if (finished) return
      if (signal?.aborted) return onAbort()
      const remaining = deadline - clock.now()
      const snapshot = (): TravelPreloadSnapshot<T> => {
        if (!isTarget()) return {state:'not-target'}
        if (remaining < 0) return {state:'failed',reason:'deadline'}
        const data = read()
        if (data !== undefined) return {state:'ready',data}
        const flags = getFlags()
        if (settled || (sawPending && !flags.pending && !flags.promise)) {
          return {state:'failed',reason:'settled-without-data'}
        }
        if (remaining <= 0) return {state:'failed',reason:'deadline'}
        return {state:'pending',flags}
      }
      const current = snapshot()
      if (current.state !== 'pending') return finish(current)
      const { flags } = current
      sawPending ||= flags.pending
      if (flags.promise && flags.promise !== observedPromise) {
        const promise = observedPromise = flags.promise
        const settledCheck = () => {
          if (finished) return
          const next = getFlags().promise
          if (next === promise || !next) check(true)
        }
        void Promise.resolve(promise).then(settledCheck, settledCheck)
      }
      if (timer !== undefined) clock.clearTimer(timer)
      timer = clock.setTimer(check, Math.min(25, remaining))
    }
    signal?.addEventListener('abort', onAbort, { once:true })
    check()
  })
}
