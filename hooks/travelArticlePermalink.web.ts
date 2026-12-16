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
    // The article scroller sits further up on a phone than the short walk in the
    // route chunk. Stepping the start keeps that walk from missing it.
    let scroller: HTMLElement | null = null
    let cursor = section.parentElement
    for (let step = 0; cursor && step < 8 && !scroller; step += 1) {
      scroller = findScrollableContainer(cursor)
      cursor = cursor.parentElement
    }
    const offset = Math.max(headerOffset.current, scroller?.getBoundingClientRect().top ?? 0)
    const delta = bounds.top - offset
    if (Math.abs(delta) > 1) {
      if (scroller) {
        const unclamped = Math.max(0, scroller.scrollTop + delta)
        const maxTop = scroller.scrollHeight - scroller.clientHeight
        const nextTop = maxTop > 0 ? Math.min(maxTop, unclamped) : unclamped
        // RN Web replaces scrollTo and reads y/animated. A `top` option becomes 0
        // and animated scrolling. scrollTop writes the browser scroller directly.
        scroller.scrollTop = nextTop
        if (Math.abs(scroller.scrollTop - nextTop) > 1) {
          scroller.scrollTo({ top: nextTop, y: nextTop, animated: false, behavior: 'instant' } as ScrollToOptions)
        }
      } else {
        window.scrollTo({ top: Math.max(0, window.scrollY + delta), behavior: 'instant' })
      }
    }
    if (focus) {
      // A deferred section can already have a box while its frame is still inert.
      // Focusing then no-ops, so keep the remaining attempts until it accepts focus.
      if (section.closest('[inert], [aria-hidden="true"]')) return
      section.focus({ preventScroll: true })
      if (document.activeElement !== section) return
    }
    stop()
  }
  timers.push(setTimeout(attempt, 0))
  for (const delay of [100, 250, 450, 750, 1200, 1800, 2600, 3600, 4800, 6000]) {
    if (delay > elapsed) timers.push(setTimeout(attempt, delay - elapsed))
  }
  return stop
}
