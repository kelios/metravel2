import { isCatalogUrlSyncPath, SEARCH_CATALOG_PATH } from './catalogPaths'

export type CatalogDeparture = {
  article: string
  articleKey: string
  catalog: string
  catalogKey: string
}

// Navigation API state is erased by classic replaceState even if it keeps the
// exact entry key and URL. Own proof only for specifically observed entries in
// this document; a navigation to a new document receives a fresh registry.
const departures = new WeakMap<Navigation, Map<string, CatalogDeparture>>()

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
export function rememberCatalogArticleDeparture(destination: string, from: string) {
  if (typeof window === 'undefined') return
  const { navigation, location } = window
  const sourceEntry = navigation?.currentEntry
  const target = asSameOriginUrl(window, destination)
  const source = asSameOriginUrl(window, from)
  if (!sourceEntry || !target || !source || !target.pathname.startsWith('/travels/')
    || source.href !== location.href || !isCatalogHistoryPath(from)) return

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
        catalog: source.href, catalogKey: sourceEntry.key,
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
