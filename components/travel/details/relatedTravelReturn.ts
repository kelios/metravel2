import { resolveSectionScrollOffset } from '@/utils/sectionScrollOffset'

const SCROLL_OWNER = '[data-testid="travel-details-scroll"]'
const RELATED_LINKS = '[data-travel-related-links]'
const RETURN_KEY = 'metravelRelatedTravelReturn'
type Departure = {
  from: string
  to: string
  top: number
  restoreFocus: boolean
}
type ReturnIntent = { departure: Departure; consumed: boolean; focused: boolean }
let currentReturn: ReturnIntent | null = null
let observedHref: string | null = null
let watchedWindow: Window | null = null

/**
 * #4448: the entry was marked by an authored `#id` link of the article body
 * (`stableContent/fragmentReturn`) and the reader came back from that link's
 * address. The body restores the clicked link, so section and quick-answer
 * hash handlers leave this traversal alone. The key is read here, not imported:
 * the body is a lazy chunk and these handlers are on the critical path.
 */
export const isArticleFragmentReturn = (oldURL: string | undefined): boolean =>
  Boolean(oldURL) && window.history.state?.articleReturn?.to === oldURL

const readDeparture = (state: unknown): Departure | undefined =>
  state && typeof state === 'object' && RETURN_KEY in state
    ? (state as { [RETURN_KEY]: Departure })[RETURN_KEY]
    : undefined

/** Older browsers cannot tell a popstate observer its departure URL. The
 * committed app route supplies it; an unknown previous route never restores.
 */
export function observeRelatedTravelRoute(pathname: string | undefined) {
  if (typeof window === 'undefined' || window.navigation) return
  observedHref = pathname === window.location.pathname ? window.location.href : null
}

/** Committed route observer shared with public-profile back focus fallback. */
export const getObservedTravelRouteHref = () => observedHref;

function watchHistory() {
  if (watchedWindow === window) return
  watchedWindow = window
  const navigation = window.navigation
  let previousUrl: string | null = null
  navigation?.addEventListener('navigate', (event) => {
    // This event fires before the URL changes. History shim state is read
    // later from popstate, not from the separate Navigation API state.
    currentReturn = null
    const currentIndex = navigation.currentEntry?.index
    previousUrl = event.navigationType === 'traverse' && currentIndex !== undefined
      && event.destination.index >= 0 && event.destination.index < currentIndex
      ? window.location.href : null
  })
  window.addEventListener('popstate', (event) => {
    const departure = readDeparture(event.state)
    const previous = navigation ? previousUrl : observedHref
    currentReturn = departure?.from === window.location.href && departure.to === previous
      ? { departure, consumed: false, focused: false } : null
    previousUrl = null
    if (!navigation) observedHref = window.location.href
  })
}

export function rememberRelatedTravelDeparture(event: Pick<MouseEvent,
  'button' | 'detail' | 'defaultPrevented' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'target'>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null
  const owner = link?.closest<HTMLElement>(SCROLL_OWNER)
  if (!link || !owner || !link.closest(RELATED_LINKS) || link.download || (link.target && link.target !== '_self')) return
  const destination = new URL(link.href)
  if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname) return
  const departure: Departure = {
    from: window.location.href,
    to: destination.href,
    top: link.getBoundingClientRect().top - owner.getBoundingClientRect().top,
    restoreFocus: event.detail === 0,
  }
  try {
    watchHistory()
    currentReturn = null
    window.history.replaceState({ ...window.history.state, [RETURN_KEY]: departure }, '')
  } catch {
    // Browsers can reject History API writes; normal link navigation still works.
  }
}

export function hasRelatedTravelReturn() {
  return typeof window !== 'undefined' && currentReturn?.departure.from === window.location.href
}

export function restoreRelatedTravelReturn(nav: HTMLElement) {
  const intent = currentReturn
  if (!intent || intent.consumed || !hasRelatedTravelReturn()) return undefined
  const { departure } = intent
  const readerEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  let frame: number | undefined
  let timer: number | undefined
  let cancelled = false
  const deadline = Date.now() + 900
  const cancel = () => {
    cancelled = true
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    if (timer !== undefined) window.clearTimeout(timer)
    for (const type of readerEvents) window.removeEventListener(type, finish, true)
  }
  const finish = () => {
    intent.consumed = true
    cancel()
  }
  const attempt = () => {
    if (cancelled) return
    if (!nav.isConnected || currentReturn !== intent) {
      cancel()
      return
    }
    const owner = nav.closest<HTMLElement>(SCROLL_OWNER)
    const link = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href]')).find((item) => item.href === departure.to)
    if (owner && link) {
      const viewport = owner.getBoundingClientRect()
      const { top, bottom } = link.getBoundingClientRect()
      const header = resolveSectionScrollOffset(owner)
      if (top < viewport.top + header || bottom > viewport.bottom) {
        const lastVisibleTop = Math.max(header, owner.clientHeight - (bottom - top))
        const inset = Math.max(header, Math.min(lastVisibleTop, departure.top))
        // RN Web overrides scrollTo on the inner ScrollView, but scrollTop
        // writes directly to the actual browser scroller.
        owner.scrollTop += top - viewport.top - inset
      }
      if (departure.restoreFocus && !intent.focused) {
        link.focus({ preventScroll: true })
        intent.focused = document.activeElement === link
      }
    }
    if (Date.now() >= deadline) {
      finish()
    } else {
      // The related graph and article's scroll owner may both defer layout.
      timer = window.setTimeout(() => { frame = window.requestAnimationFrame(attempt) }, 70)
    }
  }
  for (const type of readerEvents) window.addEventListener(type, finish, { capture: true, passive: true })
  frame = window.requestAnimationFrame(attempt)
  return cancel
}
