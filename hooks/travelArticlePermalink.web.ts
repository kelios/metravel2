type FollowRequest = {
  key: string
  href: string
  focus: boolean
  startedAt: number
  signal: AbortSignal
  readScrollNode: () => HTMLElement | null
  findScrollableContainer: (start: HTMLElement) => HTMLElement | null
  headerOffset: { current: number }
}

/** Position a map/comments target after its deferred section mounts. */
export function followArticlePermalink(request: FollowRequest): () => void {
  const { key, href, focus, startedAt, signal, readScrollNode, findScrollableContainer, headerOffset } = request
  const timers: ReturnType<typeof setTimeout>[] = []
  const stop = () => timers.forEach(clearTimeout)
  const elapsed = Date.now() - startedAt
  if (signal.aborted || elapsed >= 6100) {
    stop()
    return stop
  }
  signal.addEventListener('abort', stop, { once: true })
  const deadline = startedAt + 6100
  const attempt = () => {
    if (signal.aborted || Date.now() >= deadline || window.location.href !== href) return stop()
    const article = readScrollNode()
    const section = document.getElementById(key)
    if (!article || !section || !article.contains(section) || section.getAttribute('tabindex') !== '-1') return
    const bounds = section.getBoundingClientRect()
    if (bounds.width <= 0 || bounds.height <= 0) return
    const scroller = section.parentElement ? findScrollableContainer(section.parentElement) : null
    const offset = Math.max(headerOffset.current, scroller?.getBoundingClientRect().top ?? 0)
    const delta = bounds.top - offset
    if (Math.abs(delta) > 1) {
      if (scroller) scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + delta), behavior: 'instant' })
      else window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: 'instant' })
    }
    if (focus) section.focus({ preventScroll: true })
    stop()
  }
  timers.push(setTimeout(attempt, 0))
  for (const delay of [100, 250, 450, 750, 1200, 1800, 2600, 3600, 4800, 6000]) {
    if (delay > elapsed) timers.push(setTimeout(attempt, delay - elapsed))
  }
  return stop
}
