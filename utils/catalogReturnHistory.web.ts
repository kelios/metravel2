import { isCatalogUrlSyncPath, SEARCH_CATALOG_PATH } from './catalogPaths'

export type CatalogDeparture = {
  article: string
  articleKey: string
  catalog: string
  catalogKey: string
  position?: CatalogCardPosition
}

type CatalogCardPosition = { cardKey: string; top: number; offset: number }

const OWNER_SELECTOR = '[data-testid="right-column-scrollview"]'
export const CATALOG_POP_EVENT = 'metravel-catalog-article-pop'

// Navigation API state is erased by classic replaceState even if it keeps the
// exact entry key and URL. Own proof only for specifically observed entries in
// this document; a navigation to a new document receives a fresh registry.
const departures = new WeakMap<Navigation, Map<string, CatalogDeparture>>()
type RestorePermit = {
  departure: CatalogDeparture
  expiresAt: number
  cancel: () => void
}

const RESTORE_TIMEOUT_MS = 2500
const RESTORE_INPUTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
const pending = new WeakMap<Navigation, RestorePermit>()
const watching = new WeakSet<Navigation>()

function armCatalogRestore(win: Window, navigation: Navigation, departure: CatalogDeparture) {
  pending.get(navigation)?.cancel()
  const expiresAt = Date.now() + RESTORE_TIMEOUT_MS
  const stop = () => {
    if (pending.get(navigation) !== permit) return
    pending.delete(navigation)
    win.clearTimeout(expiryTimer)
    for (const event of RESTORE_INPUTS) win.removeEventListener(event, stop, true)
  }
  const permit = { departure, expiresAt, cancel: stop }
  const expiryTimer = win.setTimeout(stop, RESTORE_TIMEOUT_MS)
  pending.set(navigation, permit)
  for (const event of RESTORE_INPUTS) win.addEventListener(event, stop, true)
  win.dispatchEvent(new Event(CATALOG_POP_EVENT))
}

function watchCatalogPop(win: Window, navigation: Navigation) {
  if (watching.has(navigation)) return
  watching.add(navigation)
  let proposed: CatalogDeparture | undefined
  navigation.addEventListener('navigate', (event) => {
    proposed = undefined
    const active = pending.get(navigation)
    const current = navigation.currentEntry
    // Expo may synchronize the same URL with replaceState. A different path
    // or entry cancels; replacing the same URL never renews the permit.
    if (active && !(event.navigationType === 'replace' && event.destination.sameDocument
      && current?.key === active.departure.catalogKey && event.destination.url === active.departure.catalog)) {
      active.cancel()
    }
    const departure = current && departures.get(navigation)?.get(current.key)
    if (event.navigationType !== 'traverse' || !event.destination.sameDocument || !departure?.position
      || current?.url !== departure.article || win.location.href !== departure.article
      || event.destination.key !== departure.catalogKey || event.destination.url !== departure.catalog
      || event.destination.index !== current.index - 1) return
    proposed = departure
  })
  navigation.addEventListener('currententrychange', (event) => {
    const departure = proposed
    proposed = undefined
    const active = pending.get(navigation)
    if (active && (navigation.currentEntry?.key !== active.departure.catalogKey
      || win.location.href !== active.departure.catalog)) active.cancel()
    if (departure && event.navigationType === 'traverse'
      && navigation.currentEntry?.key === departure.catalogKey && win.location.href === departure.catalog) {
      // Install cancellation synchronously on the confirmed entry, including
      // the interval before the lazily mounted FlashList subscribes.
      armCatalogRestore(win, navigation, departure)
    }
  })
}

function recordDeparture(navigation: Navigation, departure: CatalogDeparture) {
  const owned = departures.get(navigation) ?? new Map<string, CatalogDeparture>()
  const keys = new Set(navigation.entries().map((entry) => entry.key))
  for (const key of owned.keys()) {
    if (!keys.has(key)) owned.delete(key)
  }
  owned.set(departure.articleKey, departure)
  departures.set(navigation, owned)
}

/** Match a raw public-catalog path before URL normalization. Both callers
 * already sanitize their link; this is also a boundary for direct use. */
function isCatalogHistoryPath(href: string) {
  const internal = href.trim()
  if (!isCatalogUrlSyncPath(internal.split(/[?#]/, 1)[0])
    || internal.includes('://') || internal.includes('\\')) return false
  for (let index = 0; index < internal.length; index += 1) {
    const code = internal.charCodeAt(index)
    if (code <= 31 || code === 127) return false
  }
  return true
}

function asSameOriginUrl(win: Window, href: string): URL | null {
  try {
    const url = new URL(href, win.location.href)
    return url.origin === win.location.origin ? url : null
  } catch {
    return null
  }
}

/**
 * Record the destination only after a real same-document push to the exact
 * card href. A saved source entry alone cannot distinguish a later paste.
 */
export function rememberCatalogArticleDeparture(destination: string, from: string, anchor?: HTMLAnchorElement) {
  if (typeof window === 'undefined') return
  const { navigation, location } = window
  const sourceEntry = navigation?.currentEntry
  const target = asSameOriginUrl(window, destination)
  const source = asSameOriginUrl(window, from)
  if (!sourceEntry || !target || !source || !target.pathname.startsWith('/travels/')
    || source.href !== location.href || !isCatalogHistoryPath(from)) return

  const owner = anchor?.closest<HTMLElement>(OWNER_SELECTOR)
  const cardKey = anchor?.dataset.catalogCardKey
  const position = owner && anchor && cardKey ? {
    cardKey, top: anchor.getBoundingClientRect().top - owner.getBoundingClientRect().top, offset: owner.scrollTop,
  } : undefined
  if (position) watchCatalogPop(window, navigation)

  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 1500)
  const dispose = () => {
    window.clearTimeout(timeout)
    controller.abort()
  }

  navigation.addEventListener('navigate', (event) => {
    if (event.navigationType !== 'push' || !event.destination.sameDocument
      || event.destination.url !== target.href || navigation.currentEntry?.key !== sourceEntry.key) {
      dispose()
      return
    }
    navigation.addEventListener('currententrychange', (change) => {
      dispose()
      const current = navigation.currentEntry
      if (change.navigationType !== 'push' || change.from.key !== sourceEntry.key
        || !current || current.url !== target.href || current.key === sourceEntry.key) return

      recordDeparture(navigation, {
        article: target.href, articleKey: current.key,
        catalog: source.href, catalogKey: sourceEntry.key, position,
      })
    }, { once: true, signal: controller.signal })
  }, { once: true, signal: controller.signal })
}

/** Traversal is permitted only to the actual preceding, app-marked entry. */
export function matchesCatalogDeparture(href: string, win: Window, departure?: CatalogDeparture): boolean {
  const { navigation, location } = win
  const current = navigation?.currentEntry
  const target = asSameOriginUrl(win, href)
  if (!departure || !current || !target || !isCatalogHistoryPath(href)) return false
  try {
    const previous = navigation.entries().find((entry) => entry.index === current.index - 1)
    if (!previous || departure.catalog !== previous.url) return false
    const previousUrl = asSameOriginUrl(win, previous.url)
    // Expo's returnTo param can decode commas while the browser history keeps
    // them escaped. Accept only the same search path and ordered query values.
    const sameTarget = previous.url === target.href || (
      target.pathname === SEARCH_CATALOG_PATH && previousUrl?.pathname === target.pathname
      && previousUrl.hash === target.hash
      && previousUrl.searchParams.toString() === target.searchParams.toString()
    )
    return sameTarget
      && departure.catalogKey === previous.key
      && departure.articleKey === current.key
      && departure.article === location.href
      && current.url === location.href
  } catch {
    return false
  }
}

export function canTraverseToCatalog(href: string): boolean {
  if (typeof window === 'undefined') return false
  const { navigation } = window
  const currentKey = navigation?.currentEntry?.key
  if (!navigation || !currentKey) return false
  return matchesCatalogDeparture(href, window, departures.get(navigation)?.get(currentKey))
}

/** A matching POP may occur while the virtualized list is still mounting. */
export function restoreCatalogCardAfterPop(root: () => HTMLElement | null): () => void {
  if (typeof window === 'undefined' || !window.navigation) return () => undefined
  const navigation = window.navigation
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: RestorePermit | undefined

  const clearRetry = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    active = undefined
  }
  const consume = () => {
    active?.cancel()
    clearRetry()
  }
  const attempt = () => {
    const departure = active?.departure
    const position = departure?.position
    if (!active || !departure || !position || pending.get(navigation) !== active) return clearRetry()
    if (Date.now() >= active.expiresAt || navigation.currentEntry?.key !== departure.catalogKey
      || window.location.href !== departure.catalog) return consume()

    const owner = root()?.querySelector<HTMLElement>(OWNER_SELECTOR)
    if (owner?.isConnected && owner.getBoundingClientRect().height > 0) {
      const card = Array.from(owner.querySelectorAll<HTMLAnchorElement>('a[data-catalog-card-key]'))
        .find((anchor) => anchor.dataset.catalogCardKey === position.cardKey && anchor.getClientRects().length > 0)
      if (card && card.getBoundingClientRect().height > 0) {
        const cardTop = card.getBoundingClientRect().top - owner.getBoundingClientRect().top
        const delta = cardTop - position.top
        if (Math.abs(delta) <= 3) {
          card.focus({ preventScroll: true })
          return consume()
        }
        owner.scrollTop += delta
        const finalTop = card.getBoundingClientRect().top - owner.getBoundingClientRect().top
        if (Math.abs(finalTop - position.top) <= 3) {
          card.focus({ preventScroll: true })
          return consume()
        }
      } else if (position.offset > owner.scrollTop + 1) {
        // Bring the prior FlashList window into range before looking for the
        // actual identity/position; never focus whichever card replaced it.
        owner.scrollTop = position.offset
      }
    }
    timer = setTimeout(attempt, 100)
  }
  const start = () => {
    const permit = pending.get(navigation)
    if (!permit || active === permit || navigation.currentEntry?.key !== permit.departure.catalogKey
      || window.location.href !== permit.departure.catalog) return
    clearRetry()
    active = permit
    timer = setTimeout(attempt, 0)
  }
  window.addEventListener(CATALOG_POP_EVENT, start)
  start()
  return () => {
    // A replacement View may subscribe, but it never renews the timed permit.
    clearRetry()
    window.removeEventListener(CATALOG_POP_EVENT, start)
  }
}
