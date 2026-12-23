type IdleWindow = {
  requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
  cancelIdleCallback?: (handle: number) => void
}

export function scheduleIdleWork(
  callback: () => void,
  { fallbackMs = 250, timeout = fallbackMs, signal }: { fallbackMs?: number; timeout?: number; signal?: AbortSignal } = {},
): () => void {
  if (typeof window === 'undefined' || signal?.aborted) return () => {}
  const idleWindow: IdleWindow = window
  let finished = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let idle: number | undefined
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer)
    if (idle !== undefined) {
      try { idleWindow.cancelIdleCallback?.(idle) } catch { /* optional browser API */ }
    }
    signal?.removeEventListener('abort', cancel)
  }
  const cancel = () => {
    if (finished) return
    finished = true
    clear()
  }
  const run = () => {
    if (finished) return
    cancel()
    if (!signal?.aborted) callback()
  }
  signal?.addEventListener('abort', cancel, { once: true })
  timer = setTimeout(run, fallbackMs)
  try {
    idle = idleWindow.requestIdleCallback?.(run, { timeout })
  } catch {
    // Browser idle registration is optional; the independent timer owns fallback.
  }
  // An implementation can invoke the callback synchronously during registration.
  if (finished) clear()
  return cancel
}
