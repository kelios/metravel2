const HIDDEN = '[hidden],[aria-hidden="true"],[inert]'
const STICKY_CONTROLS = '[data-travel-quick-jumps="true"],[data-testid="article-reading-tools"],.skip-to-content'
const FOCUS_OUTLINE_GAP = 2
const RAIL = '[data-travel-quick-jumps="true"]:not([data-travel-quick-jumps-placeholder])'

const visible = (node: HTMLElement) => {
  if (!node.isConnected || node.closest(HIDDEN)) return false
  for (let cursor: HTMLElement | null = node; cursor; cursor = cursor.parentElement) {
    const style = window.getComputedStyle(cursor)
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse'
      || (style.opacity !== '' && Number(style.opacity) === 0)) return false
  }
  return true
}

/** Browser Tab scroll uses the raw scrollport, not the overlaid sticky rail.
 * Keep its native focus order and correct only the current article's measured
 * top occlusion, once, after the browser has finished moving focus.
 */
export function bindArticleTabFocusVisibility(
  readOwner: () => HTMLElement | null,
) {
  let pending: { owner: HTMLElement; origin: HTMLElement; href: string; keyEvent: KeyboardEvent } | null = null
  let frame = 0
  const clear = () => {
    if (frame) window.cancelAnimationFrame(frame)
    frame = 0
    pending = null
  }
  const eligible = (owner: HTMLElement) => owner.isConnected && !owner.closest(HIDDEN)
  const onKey = (event: KeyboardEvent) => {
    clear()
    if (event.defaultPrevented || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
    const owner = readOwner()
    const origin = document.activeElement
    if (!owner || !eligible(owner) || !(origin instanceof HTMLElement) || !owner.contains(origin)) return
    pending = { owner, origin, href: window.location.href, keyEvent: event }
    // A Tab that did not move focus must not authorize later programmatic focus.
    frame = window.requestAnimationFrame(clear)
  }
  const onFocus = (event: FocusEvent) => {
    const intent = pending
    if (!intent) { clear(); return }
    clear()
    const target = event.target
    if (!(target instanceof HTMLElement) || target === intent.origin || !intent.owner.contains(target)) return
    frame = window.requestAnimationFrame(() => {
      frame = 0
      const { owner, href, keyEvent } = intent
      if (keyEvent.defaultPrevented || readOwner() !== owner || window.location.href !== href || !eligible(owner)
        || document.activeElement !== target || !target.isConnected || !owner.contains(target)
        || target.closest(HIDDEN) || target.closest(STICKY_CONTROLS)) return
      if (!visible(target)) return
      // The exact bound Animated.ScrollView is the article's scrollport.
      // Never pick a textarea or other independently scrolling descendant.
      const bounds = owner.getBoundingClientRect()
      const rect = target.getBoundingClientRect()
      if (bounds.height <= 1 || rect.width <= 1 || rect.height <= 1) return
      const visibleTop = Math.max(0, bounds.top)
      const visibleBottom = Math.min(window.innerHeight || document.documentElement.clientHeight, bounds.bottom)
      const header = document.querySelector<HTMLElement>('[data-testid="main-header"]')
      const headerRect = header && visible(header) ? header.getBoundingClientRect() : null
      const headerLine = headerRect && headerRect.width > 1 && headerRect.height > 1
        && headerRect.top <= visibleTop + 2 && headerRect.bottom > visibleTop ? headerRect.bottom : visibleTop
      // Require actual pinned, visible, horizontally overlapping mobile chrome.
      // Its ordinary in-flow placeholder or an unpinned/hidden rail is not a guard.
      const rails = [...owner.querySelectorAll<HTMLElement>(RAIL)].filter(rail => {
        if (!visible(rail) || window.getComputedStyle(rail).position !== 'sticky') return false
        const box = rail.getBoundingClientRect()
        return box.width > 1 && box.height > 1 && box.top <= headerLine + 2 && box.bottom > headerLine
          && box.left < rect.right && box.right > rect.left
      })
      if (rails.length !== 1) return
      const clearTop = rails[0].getBoundingClientRect().bottom
      // Only reveal an already browser-visible control, not a fully hidden
      // or offscreen focus target, a pointer action or another scrollport.
      if (rect.bottom <= visibleTop || rect.top >= visibleBottom
        || rect.top >= clearTop + FOCUS_OUTLINE_GAP || clearTop + FOCUS_OUTLINE_GAP >= visibleBottom) return
      const next = Math.max(0, owner.scrollTop - Math.ceil(clearTop + FOCUS_OUTLINE_GAP - rect.top))
      if (Number.isFinite(next) && next < owner.scrollTop) owner.scrollTop = next
    })
  }
  window.addEventListener('keydown', onKey, true)
  document.addEventListener('focusin', onFocus, true)
  const cancelEvents = ['pointerdown', 'touchstart', 'wheel'] as const
  cancelEvents.forEach(event => window.addEventListener(event, clear, { capture: true, passive: true }))
  return () => {
    clear()
    window.removeEventListener('keydown', onKey, true)
    document.removeEventListener('focusin', onFocus, true)
    cancelEvents.forEach(event => window.removeEventListener(event, clear, true))
  }
}
