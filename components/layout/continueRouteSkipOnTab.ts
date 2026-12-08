const SEARCH_CONTROL = 'input[role="searchbox"], input[type="search"], input#search-input'
const HOME_CTA = '[data-testid="home-hero-cta-row"] button, [data-testid="home-hero-cta-row"] [role="button"], #home-skip-cta'
const MAX_PENDING_MS = 1200

const canFocus = (node: HTMLElement) => node.isConnected
  && node.tabIndex >= 0
  && !node.matches(':disabled')
  && !node.closest('[inert], [hidden], [aria-hidden="true"]')
  && node.getClientRects().length > 0
  && getComputedStyle(node).visibility === 'visible'

/**
 * An explicitly requested skip can beat a lazy Home/Search screen to first
 * paint. Honor just the first forward Tab from its anchor; no later key or
 * route's automatic focus gets special handling. Never create a copy of the
 * Search input or move focus merely because a route finished loading.
 */
export function continueRouteSkipOnTab(anchor: HTMLElement): (() => void) | null {
  if (anchor.id !== 'route-main-content' || document.activeElement !== anchor) return null
  const path = location.pathname
  if (path !== '/' && path !== '/search') return null
  const boundary = anchor.closest<HTMLElement>('[data-screen-boundary="active"]')
  if (!boundary) return null

  let pending = false
  let observer: MutationObserver | undefined
  let deadline: number | undefined
  const ownsFocus = () => document.activeElement === anchor && location.pathname === path
    && anchor.isConnected && boundary.dataset.screenBoundary === 'active'
  const firstControl = () => {
    const selector = path === '/' ? `${SEARCH_CONTROL}, ${HOME_CTA}` : SEARCH_CONTROL
    const ready = Array.from(boundary.querySelectorAll<HTMLElement>(selector)).filter(canFocus)
    return ready.find(node => node.id !== 'home-skip-cta') ?? ready[0]
  }
  const stop = () => {
    observer?.disconnect()
    if (deadline !== undefined) window.clearTimeout(deadline)
    anchor.removeEventListener('blur', stop)
    window.removeEventListener('blur', stop)
    window.removeEventListener('pointerdown', stop, true)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('popstate', stop)
    window.removeEventListener('hashchange', stop)
  }
  const focusControl = (target: HTMLElement) => {
    stop()
    target.focus()
    return document.activeElement === target
  }
  const onKey = (event: KeyboardEvent) => {
    if (!ownsFocus() || pending || event.defaultPrevented || event.key !== 'Tab'
      || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      stop()
      return
    }

    const ready = firstControl()
    if (ready) {
      if (focusControl(ready)) event.preventDefault()
      return
    }
    // On a slow render, a second key, pointer action, blur, or route change
    // may always proceed normally and cancel this single pending handoff.
    pending = true
    event.preventDefault()
    observer = new MutationObserver(() => {
      if (!ownsFocus()) { stop(); return }
      const target = firstControl()
      if (target) focusControl(target)
    })
    observer.observe(boundary, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'inert', 'disabled', 'aria-hidden', 'data-screen-boundary'],
    })
    deadline = window.setTimeout(stop, MAX_PENDING_MS)
  }
  anchor.addEventListener('blur', stop)
  window.addEventListener('blur', stop)
  window.addEventListener('pointerdown', stop, true)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('popstate', stop)
  window.addEventListener('hashchange', stop)
  return stop
}
