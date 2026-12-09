const MAX_PENDING_MS = 1200

/**
 * Claim only the next unmodified forward Tab after explicit adoption of a
 * Home/Search skip anchor. Target discovery stays off the eager route path.
 */
export function continueRouteSkipOnTab(anchor: HTMLElement): (() => void) | null {
  const path = location.pathname
  if (anchor.id !== 'route-main-content' || document.activeElement !== anchor
    || (path !== '/' && path !== '/search')) return null
  const boundary = anchor.closest<HTMLElement>('[data-screen-boundary="active"]')
  if (!boundary) return null

  const controller = new AbortController()
  const { signal } = controller
  const capture = { signal, capture: true }
  const stop = () => controller.abort()
  const ownsFocus = () => document.activeElement === anchor && location.pathname === path
    && boundary.dataset.screenBoundary === 'active'
  let requested = false
  // Metro may return a bare thenable or the module itself (docs/NATIVE_COMPAT_RULES.md §3).
  const load = Promise.resolve(import('./routeSkipTarget')).catch(() => { stop() })

  window.addEventListener('keydown', (event) => {
    if (!ownsFocus() || requested || event.defaultPrevented || event.key !== 'Tab'
      || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {
      stop()
      return
    }

    requested = true
    event.preventDefault()
    const deadline = window.setTimeout(stop, MAX_PENDING_MS)
    signal.addEventListener('abort', () => window.clearTimeout(deadline), { once: true })
    void load.then(module => {
      if (!signal.aborted) module?.focusRouteSkipTarget(boundary, path === '/', ownsFocus, controller)
    })
  }, capture)
  anchor.addEventListener('blur', stop, { signal })
  window.addEventListener('pointerdown', stop, capture)
  for (const event of ['blur', 'popstate', 'hashchange']) window.addEventListener(event, stop, { signal })
  return stop
}
