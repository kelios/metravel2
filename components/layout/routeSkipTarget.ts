const SEARCH_CONTROL = 'input[role="searchbox"], input[type="search"], input#search-input'
const HOME_CTA = '[data-testid="home-hero-cta-row"] button, [data-testid="home-hero-cta-row"] [role="button"], #home-skip-cta'

const canFocus = (node: HTMLElement) => node.isConnected
  && node.tabIndex >= 0
  && !node.matches(':disabled')
  && !node.closest('[inert], [hidden], [aria-hidden="true"]')
  && node.getClientRects().length > 0
  && getComputedStyle(node).visibility === 'visible'

/** Runs only following the user's forward Tab from an explicit route skip. */
export function focusRouteSkipTarget(
  boundary: HTMLElement,
  isHome: boolean,
  ownsFocus: () => boolean,
  controller: AbortController,
) {
  const findAndFocus = () => {
    if (!ownsFocus()) {
      controller.abort()
      return true
    }
    const selector = isHome ? `${SEARCH_CONTROL}, ${HOME_CTA}` : SEARCH_CONTROL
    const ready = Array.from(boundary.querySelectorAll<HTMLElement>(selector)).filter(canFocus)
    const target = ready.find(node => node.id !== 'home-skip-cta') ?? ready[0]
    if (!target) return false
    controller.abort()
    target.focus()
    return true
  }
  if (findAndFocus()) return

  const observer = new MutationObserver(findAndFocus)
  controller.signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  observer.observe(boundary, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['class', 'style', 'hidden', 'inert', 'disabled', 'aria-hidden', 'data-screen-boundary'],
  })
}
