import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'
import { performSectionElementScroll } from '@/utils/webSectionScrollAdapter'
import { hasArticleAtFallbackFocus } from '@/components/travel/details/quickJumpFocus.web'

type ParkedSample = { owner: HTMLElement; section: HTMLElement; scroller: HTMLElement | null; top: number; goal: number; sectionTop: number; maxTop: number | null }

type FollowRequest = {
  key: string
  href: string
  focus: boolean
  layoutOnly?: boolean
  keyboard?: { owner: HTMLElement; origin: HTMLElement; activationKey?: 'Enter' | ' '; atDocumentFallback?: boolean }
  retire?: () => void
  parked?: () => (ParkedSample & { observed?: ParkedSample }) | null
  takeOver?: () => boolean
  startedAt: number
  signal: AbortSignal
  readScrollNode: () => HTMLElement | null
  findScrollableContainer: (start: HTMLElement, keyboardOwner?: HTMLElement) => HTMLElement | null
  headerOffset: { current: number }
}

/** A keyboard activation has one bounded owner for scroll and primary-title
 * focus. Do not let a second permalink region-focus loop or eager retry
 * overwrite that heading. The ordinary pointer/hash follower is unchanged. */
function followKeyboardArticleJump(request: FollowRequest): () => void {
  const { key, href, signal, startedAt, readScrollNode, findScrollableContainer, keyboard } = request
  if (!keyboard || signal.aborted) return () => {}
  const { owner, origin } = keyboard
  const deadline = startedAt + 6100
  const timers: ReturnType<typeof setTimeout>[] = []
  let stopped = false
  let firstPark = true
  let focusedTitle: HTMLElement | null = null
  let focusing: HTMLElement | null = null
  type KeyboardSample = { section: HTMLElement; title: HTMLElement; scroller: HTMLElement; top: number; rect: DOMRect; line: number; max: number }
  let previous: KeyboardSample | null = null
  let firstCandidate: KeyboardSample | null = null
  const stop = () => {
    if (stopped) return
    stopped = true
    timers.forEach(clearTimeout)
    window.removeEventListener('focusin', onFocusIn, true)
    signal.removeEventListener('abort', stop)
    if (!signal.aborted) request.retire?.()
  }
  const onFocusIn = (event: FocusEvent) => {
    const former = focusedTitle ?? origin
    if ((event.target === document.body || event.target === document.documentElement) &&
        (!former.isConnected || (!focusedTitle && keyboard.atDocumentFallback && hasArticleAtFallbackFocus(origin)))) return
    if (event.target !== origin && event.target !== focusedTitle && event.target !== focusing) stop()
  }
  const ownsFocus = () => {
    const active = document.activeElement
    if (active === origin || active === focusedTitle) return true
    if (!focusedTitle && keyboard.atDocumentFallback && hasArticleAtFallbackFocus(origin)) return true
    // React may replace the triggering sticky chrome or focused lazy title.
    // Reacquire only proven disconnected ownership with browser fallback
    // focus, never after focus actually moved to a different live control.
    const former = focusedTitle ?? origin
    return !former.isConnected && (!active || active === document.body || active === document.documentElement)
  }
  const attempt = () => {
    if (stopped || signal.aborted || Date.now() >= deadline || window.location.href !== href ||
        !owner.isConnected || owner.closest('[hidden],[aria-hidden="true"],[inert]') ||
        getComputedStyle(owner).display === 'none' || getComputedStyle(owner).visibility === 'hidden' ||
        readScrollNode() !== owner || !ownsFocus()) return stop()
    const section = owner.querySelector<HTMLElement>(`[data-section-key="${key}"]`)
    const title = section?.querySelector<HTMLElement>('h2,[role="heading"][aria-level="2"]')
    if (!title || !section) { firstCandidate = null; return }
    // A real H2 may already exist inside the inert transition reserve. Its
    // geometry is not the first owned park: exposing the frame can replace
    // hundreds of pixels of reserve, which the strict reader guard must not
    // mistake for a previously settled user destination. Wait for exposure
    // under the original bounded lease; all later park guards remain exact.
    if (firstPark && title.closest('[aria-hidden="true"],[hidden],[inert]')) { firstCandidate = null; return }
    const scroller = findScrollableContainer(title, owner)
    // Keyboard leases own only the exact marked owner or its actual nested
    // scroller, never an ancestor outside that proven boundary.
    if (!scroller || !scroller.contains(title) || !owner.contains(scroller)) { firstCandidate = null; return }
    if (previous && previous.scroller !== scroller) return stop()
    const sample = () => {
      const rect = title.getBoundingClientRect()
      const line = Math.max(owner.getBoundingClientRect().top + resolveSectionScrollOffset(owner),
        scroller.getBoundingClientRect().top + resolveSectionScrollOffset(scroller))
      const top = scroller.scrollTop
      return { section, title, scroller, rect, line, top,
        max: Math.max(0, scroller.scrollHeight - scroller.clientHeight) }
    }
    let next = sample()
    if (next.rect.width <= 1 || next.rect.height <= 1) { firstCandidate = null; return }
    // An exposed title can still be moving with the earlier native smooth
    // navigation or late lazy reserve. Take two consecutive stable samples
    // on the existing bounded schedule before creating the first park
    // receipt. Never use that pre-park sample to relax the reader guard.
    if (firstPark) {
      const candidate = firstCandidate
      firstCandidate = next
      if (!candidate || candidate.section !== section || candidate.title !== title || candidate.scroller !== scroller ||
          Math.abs(next.top - candidate.top) > 1 || Math.abs(next.max - candidate.max) > 1 ||
          Math.abs(next.line - candidate.line) > 1 || Math.abs(next.rect.height - candidate.rect.height) > 1 ||
          Math.abs(next.rect.width - candidate.rect.width) > 1 ||
          Math.abs((next.rect.top + next.top) - (candidate.rect.top + candidate.top)) > 1) return
      firstCandidate = null
    }
    if (previous && Math.abs(next.top - previous.top) > 1) {
      // Only a physical clamp, or a small measured contraction preserving
      // the same section/title/scroller and viewport position, proves layout.
      // An uncorrelated silent reader move before focus is equally terminal.
      const sameSection = previous.section === section && previous.title === title
      const rangeClamped = sameSection && previous.top > next.max + 1 && Math.abs(next.top - next.max) <= 1
      const contraction = previous.max - next.max
      const browserAnchored = sameSection && contraction > 1 && contraction <= 16 &&
        Math.abs((next.top - previous.top) + contraction) <= 1 &&
        Math.abs(next.rect.top - previous.rect.top) <= 1 &&
        Math.abs(next.line - previous.line) <= 1
      if (!rangeClamped && !browserAnchored) return stop()
    }
    // ScrollTop is rounded by Chromium; flooring the reachable reading
    // coordinate prevents a fractional heading from parking under the rail.
    const goal = Math.max(0, Math.min(next.max, Math.floor(next.top + next.rect.top - next.line)))
    if (firstPark || Math.abs(goal - next.top) > 1 || (goal < next.top && next.rect.top < next.line)) {
      const wasFirst = firstPark
      const before = next
      const rail = wasFirst ? owner.querySelector('[data-travel-quick-jumps="true"]') : null
      const railBefore = rail?.getBoundingClientRect()
      const stillOwnsFirstFrame = () => !stopped && !signal.aborted && Date.now() < deadline &&
        window.location.href === href && owner.isConnected && !owner.closest('[hidden],[aria-hidden="true"],[inert]') &&
        getComputedStyle(owner).display !== 'none' && getComputedStyle(owner).visibility !== 'hidden' &&
        readScrollNode() === owner && ownsFocus() &&
        owner.querySelector(`[data-section-key="${key}"]`) === section &&
        section.querySelector('h2,[role="heading"][aria-level="2"]') === title &&
        !title.closest('[aria-hidden="true"],[hidden],[inert]') &&
        owner.contains(scroller) && scroller.contains(title) && findScrollableContainer(title, owner) === scroller
      firstPark = false
      performSectionElementScroll(scroller, goal, Element.prototype.scrollTo, 'instant')
      if (wasFirst && !stillOwnsFirstFrame()) return stop()
      next = sample()
      // The first owned instant scroll can pin the previously unpinned mobile
      // rail. Re-align once synchronously, before publishing any park receipt,
      // only when the same rail and invariant destination prove that change.
      // Later reader movement/contraction still follows the strict guard above.
      if (rail && railBefore && rail === owner.querySelector('[data-travel-quick-jumps="true"]') &&
          goal > before.top + 1 && Math.abs(next.top - goal) <= 1 &&
          Math.abs(next.max - before.max) <= 1 && next.line > before.line + 1 && next.rect.top < next.line &&
          Math.abs(next.rect.top + next.top - (before.rect.top + before.top)) <= 1 &&
          Math.abs(next.rect.height - before.rect.height) <= 1 && Math.abs(next.rect.width - before.rect.width) <= 1 &&
          railBefore.width > 1 && railBefore.height > 1 && railBefore.top > before.line + 2) {
        const railAfter = rail.getBoundingClientRect()
        if (Math.abs(railAfter.top - before.line) <= 2 && Math.abs(railAfter.bottom - next.line) <= 1 &&
            Math.abs(railAfter.width - railBefore.width) <= 1 && Math.abs(railAfter.height - railBefore.height) <= 1) {
          const pinnedGoal = Math.max(0, Math.min(next.max, Math.floor(next.top + next.rect.top - next.line)))
          if (pinnedGoal < next.top) {
            performSectionElementScroll(scroller, pinnedGoal, Element.prototype.scrollTo, 'instant')
            if (!stillOwnsFirstFrame()) return stop()
            next = sample()
          }
        }
      }
    }
    previous = next
    const ownerRect = owner.getBoundingClientRect()
    const scrollRect = scroller.getBoundingClientRect()
    const bottom = Math.min(window.innerHeight || document.documentElement.clientHeight, ownerRect.bottom, scrollRect.bottom)
    const visible = next.rect.top >= next.line && next.rect.bottom <= bottom + 1 &&
      next.rect.width > 1 && next.rect.height > 1 && next.rect.left < window.innerWidth && next.rect.right > 0 &&
      !title.closest('[aria-hidden="true"],[hidden],[inert]')
    if (visible && title !== focusedTitle && ownsFocus()) {
      if (typeof document.elementFromPoint === 'function') {
        const left = Math.max(0, next.rect.left)
        const node = document.elementFromPoint(left + Math.min(next.rect.width, window.innerWidth - left) / 2,
          (next.rect.top + next.rect.bottom) / 2)
        if (!node || !title.contains(node)) return
      }
      if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1')
      focusing = title
      title.focus({ preventScroll: true })
      focusing = null
      if (document.activeElement === title) focusedTitle = title
    }
  }
  signal.addEventListener('abort', stop, { once: true })
  window.addEventListener('focusin', onFocusIn, true)
  const elapsed = Date.now() - startedAt
  timers.push(setTimeout(attempt, 0))
  for (const delay of [100, 250, 450, 750, 1200, 1800, 2600, 3600, 4800, 6000]) {
    if (delay > elapsed) timers.push(setTimeout(attempt, delay - elapsed))
  }
  timers.push(setTimeout(stop, Math.max(0, deadline - Date.now())))
  return stop
}

/** Position a map/comments target after its deferred section mounts. */
export function followArticlePermalink(request: FollowRequest): () => void {
  if (request.keyboard) return followKeyboardArticleJump(request)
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
