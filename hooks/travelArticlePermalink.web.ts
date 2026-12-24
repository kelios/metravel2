import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'

type FollowRequest = {
  key: string
  href: string
  focus: boolean
  layoutOnly?: boolean
  parked?: () => { scroller: HTMLElement | null; top: number; goal: number } | null
  startedAt: number
  signal: AbortSignal
  readScrollNode: () => HTMLElement | null
  findScrollableContainer: (start: HTMLElement) => HTMLElement | null
  headerOffset: { current: number }
}

/** Position a map/comments target after its deferred section mounts. */
export function followArticlePermalink(request: FollowRequest): () => void {
  const { key, href, focus, layoutOnly, startedAt, signal, readScrollNode, findScrollableContainer, headerOffset } = request
  const timers: ReturnType<typeof setTimeout>[] = []
  const stop = () => timers.forEach(clearTimeout)
  const elapsed = Date.now() - startedAt
  if (signal.aborted || elapsed >= 6100) {
    stop()
    return stop
  }
  signal.addEventListener('abort', stop, { once: true })
  const deadline = startedAt + 6100
  const follow = layoutOnly || (focus && key === 'comments')
  let focusedSection: HTMLElement | null = null
  let baselinePending = layoutOnly
  let previousScroller: HTMLElement | null = null
  let previousGoal: number | null = null
  let previousTop: number | null = null
  const attempt = () => {
    if (signal.aborted || Date.now() >= deadline || window.location.href !== href) return stop()
    // Do not sample or overwrite the eager baseline before the original
    // mounting retries settle; a lazy chunk can resolve after they end.
    if (layoutOnly && Date.now() - startedAt < 1200) return
    if (baselinePending) {
      baselinePending = false
      const baseline = request.parked?.()
      previousScroller = baseline?.scroller ?? null
      previousGoal = baseline?.goal ?? null
      previousTop = baseline?.top ?? null
    }
    const article = readScrollNode()
    const section = layoutOnly ? article?.querySelector<HTMLElement>('[data-section-key="comments"]') : document.getElementById(key)
    if (!article || !section || !article.contains(section) || (!layoutOnly && section.getAttribute('tabindex') !== '-1')) return
    // Once focus has been handed off, a later focus movement means the reader
    // owns the page again even if no pointer/keyboard event was observed.
    if (focusedSection && (section !== focusedSection || document.activeElement !== section)) return stop()
    const bounds = section.getBoundingClientRect()
    if (bounds.width <= 0 || bounds.height <= 0) return
    // The article scroller sits further up on a phone than the short walk in the
    // route chunk. Stepping the start keeps that walk from missing it.
    let scroller = layoutOnly ? findScrollableContainer(article) : null
    let cursor = layoutOnly ? null : section.parentElement
    for (let step = 0; cursor && step < 8 && !scroller; step += 1) {
      scroller = findScrollableContainer(cursor)
      cursor = cursor.parentElement
    }
    const containerTop = scroller?.getBoundingClientRect().top ?? 0
    const offset = layoutOnly ? containerTop + resolveSectionScrollOffset(scroller) : Math.max(headerOffset.current, containerTop)
    const delta = bounds.top - offset
    const currentTop = scroller?.scrollTop ?? window.scrollY
    const unclamped = Math.max(0, currentTop + delta)
    const maxTop = scroller ? scroller.scrollHeight - scroller.clientHeight : 0
    const nextTop = !layoutOnly && maxTop > 0 ? Math.min(maxTop, unclamped) : unclamped
    // An ordinary scroll does not alter the absolute destination. After focus
    // succeeds, only follow genuine late layout/range changes, without refocus.
    const epsilon = layoutOnly ? 2 : 1
    const aligned = Math.abs(nextTop - currentTop) <= epsilon
    const moved = previousGoal === null || previousScroller !== scroller || Math.abs(previousGoal - nextTop) > epsilon
    if ((layoutOnly || focusedSection) && previousScroller === scroller && previousGoal !== null && previousTop !== null &&
      !aligned && Math.abs(previousGoal - previousTop) <= epsilon && Math.abs(currentTop - previousTop) > epsilon) return stop()
    previousScroller = scroller
    previousGoal = nextTop
    if (layoutOnly ? !aligned && moved : Math.abs(delta) > 1 && (!focusedSection || moved)) {
      if (scroller) {
        // RN Web replaces scrollTo and reads y/animated. A `top` option becomes 0
        // and animated scrolling. scrollTop writes the browser scroller directly.
        scroller.scrollTop = nextTop
        if (Math.abs(scroller.scrollTop - nextTop) > 1) {
          scroller.scrollTo({ top: nextTop, y: nextTop, animated: false, behavior: 'instant' } as ScrollToOptions)
        }
      } else {
        window.scrollTo({ top: nextTop, behavior: 'instant' })
      }
    }
    if (focus && !focusedSection) {
      // A deferred section can already have a box while its frame is still inert.
      // Focusing then no-ops, so keep the remaining attempts until it accepts focus.
      if (section.closest('[inert], [aria-hidden="true"]')) return
      section.focus({ preventScroll: true })
      if (document.activeElement !== section) return
      if (follow) focusedSection = section
    }
    previousTop = scroller?.scrollTop ?? window.scrollY
    if (!follow) stop()
  }
  timers.push(setTimeout(attempt, 0))
  for (const delay of [100, 250, 450, 750, 1200, 1800, 2600, 3600, 4800, 6000]) {
    if (delay > elapsed) timers.push(setTimeout(attempt, delay - elapsed))
  }
  return stop
}
