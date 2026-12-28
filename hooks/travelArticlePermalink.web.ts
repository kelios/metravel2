import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'
import { performSectionElementScroll } from '@/utils/webSectionScrollAdapter'

type ParkedSample = { owner: HTMLElement; section: HTMLElement; scroller: HTMLElement | null; top: number; goal: number; sectionTop: number; maxTop: number | null }

type FollowRequest = {
  key: string
  href: string
  focus: boolean
  layoutOnly?: boolean
  parked?: () => (ParkedSample & { observed?: ParkedSample }) | null
  takeOver?: () => boolean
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
  // A direct comments link can land before the quick-jump rail pins.
  const follow = layoutOnly || key === 'comments'
  let focusedSection: HTMLElement | null = null
  let baselinePending = layoutOnly
  let handoffPending = layoutOnly
  let previousScroller: HTMLElement | null = null
  let previousGoal: number | null = null
  let previousTop: number | null = null
  let observedBeforeHandoff: ParkedSample | undefined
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
      observedBeforeHandoff = baseline?.observed
    }
    const article = readScrollNode()
    if (layoutOnly && typeof article?.querySelector !== 'function') return
    const section = layoutOnly ? article?.querySelector<HTMLElement>(`[data-section-key="${key}"]`) : document.getElementById(key)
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
    // Direct hash/permalink navigation shares the same actual unobscured
    // reading line as the hero jump, while retaining the caller's possibly
    // larger desktop/header offset. A document scroller has top zero.
    const measuredReadingLine = containerTop + resolveSectionScrollOffset(scroller)
    const offset = layoutOnly ? measuredReadingLine : Math.max(headerOffset.current, measuredReadingLine)
    const delta = bounds.top - offset
    const currentTop = scroller?.scrollTop ?? window.scrollY
    const unclamped = Math.max(0, currentTop + delta)
    const maxTop = scroller ? Math.max(0, scroller.scrollHeight - scroller.clientHeight) : null
    // A target near the current end can be clamped while deferred content is
    // still growing. Store the reachable goal so the next sample can tell a
    // real reader movement from an uncompleted programmatic park.
    const nextTop = maxTop !== null ? Math.min(maxTop, unclamped) : unclamped
    // An ordinary scroll does not alter the absolute destination. After focus
    // succeeds, only follow genuine late layout/range changes, without refocus.
    const epsilon = layoutOnly ? 2 : 1
    const aligned = Math.abs(nextTop - currentTop) <= epsilon
    const moved = previousGoal === null || previousScroller !== scroller || Math.abs(previousGoal - nextTop) > epsilon
    const previouslyParked = previousScroller === scroller && previousGoal !== null && previousTop !== null &&
      Math.abs(previousGoal - previousTop) <= epsilon
    const handingOff = handoffPending
    if (handingOff) {
      // Cancel the eager navigation's pending retries before sampling a stable
      // destination. A superseding route/section keeps its own writer.
      if (request.takeOver?.() === false) return stop()
      handoffPending = false
    }
    // If the physical range shrank beneath an already parked position, the
    // browser necessarily clamped it. That is layout, not silent reader input.
    const rangeClamped = layoutOnly && previousScroller === scroller && previousTop !== null && maxTop !== null &&
      previousTop > maxTop + epsilon && Math.abs(currentTop - maxTop) <= epsilon
    // The browser may shift the owner by a small, precisely measured range
    // contraction while preserving the target's viewport coordinate. That is
    // scroll anchoring, not a silent reader scroll. Require the unchanged
    // post-eager observation plus all three correlated measurements; an
    // explicit reader input or a different geometry still yields immediately.
    const observed = observedBeforeHandoff
    const anchoredAtHandoff = handingOff && layoutOnly && scroller !== null && observed?.scroller === scroller &&
      observed.owner === article && observed.section === section && previousTop !== null &&
      Math.abs(observed.top - previousTop) <= epsilon && observed.maxTop !== null && maxTop !== null &&
      // The reproduced contraction is 14px; keep this exception strictly small.
      // A perfectly coincident small silent scroll is observationally ambiguous.
      observed.maxTop - maxTop > epsilon && observed.maxTop - maxTop <= 16 &&
      Math.abs((currentTop - observed.top) - (maxTop - observed.maxTop)) <= epsilon &&
      Math.abs(bounds.top - observed.sectionTop) <= epsilon
    observedBeforeHandoff = undefined
    if ((!focus || focusedSection) && previouslyParked && previousTop !== null && !aligned &&
      Math.abs(currentTop - previousTop) > epsilon && !rangeClamped && !anchoredAtHandoff) return stop()
    previousScroller = scroller
    previousGoal = nextTop
    // A prior smooth/anchored park may not have landed. The same goal is still
    // ours until actually reached; after it lands the silent-reader guard above
    // wins even if upstream growth changes the goal. No indefinite re-scroll.
    const shouldScroll = !focus && follow
      ? handingOff || (!aligned && (moved || !previouslyParked))
      : Math.abs(delta) > 1 && (!focusedSection || moved)
    if (shouldScroll) {
      if (scroller) {
        if (layoutOnly) {
          // The eager smooth phase can still be crossing an aligned frame.
          performSectionElementScroll(scroller, nextTop, Element.prototype.scrollTo, 'instant')
        } else {
          // Direct permalink requests have no eager smooth writer. Preserve
          // the native/assignment/legacy order, without redundant wrapper
          // calls when an ordinary clamped scrollTop assignment succeeds.
          try { (Element.prototype.scrollTo as ((this: Element, options: ScrollToOptions) => void) | undefined)?.call(scroller, { top: nextTop, behavior: 'instant' }) } catch { /* legacy browser */ }
          if (Math.abs(scroller.scrollTop - nextTop) > 1) scroller.scrollTop = nextTop
          if (Math.abs(scroller.scrollTop - nextTop) > 1) {
            scroller.scrollTo({ top: nextTop, y: nextTop, animated: false, behavior: 'instant' } as ScrollToOptions)
          }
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
