/** @jest-environment jsdom */
import { canTraverseToCatalog, matchesCatalogDeparture, rememberCatalogArticleDeparture } from '@/utils/catalogReturnHistory.web'

const origin = 'https://metravel.by'
const results = '/search?search=Wieliczka'
const article = '/travels/wieliczka?returnTo=%2Fsearch%3Fsearch%3DWieliczka'
const catalogKey = 'catalog-entry'
const articleKey = 'article-entry'
const proof = { article: origin + article, articleKey, catalog: origin + results, catalogKey }

function environment(
  previousUrl = origin + results, previousIndex = 1,
  currentUrl = origin + article, currentKey = articleKey,
) {
  return {
    location: { origin, href: currentUrl },
    navigation: {
      currentEntry: { index: 2, key: currentKey, url: currentUrl },
      entries: () => [{ index: previousIndex, key: catalogKey, url: previousUrl }],
    },
  } as unknown as Window
}

describe('explicit return to catalog history (#4161)', () => {
  it('only traverses to the preceding exact catalog entry recorded by this specific card entry', () => {
    expect(matchesCatalogDeparture(results, environment(), proof)).toBe(true)
  })

  it('restores a proven search entry even when Expo decodes the query (#4185)', () => {
    const saved = origin + '/search?categoryTravelAddress=33%2C43&search=%D0%9D%D0%B5%D1%81%D0%B2%D0%B8%D0%B6'
    const href = '/search?categoryTravelAddress=33,43&search=Несвиж'
    const departure = { ...proof, catalog: saved }
    expect(matchesCatalogDeparture(href, environment(saved), departure)).toBe(true)
    expect(matchesCatalogDeparture(href, environment(saved))).toBe(false)
    expect(matchesCatalogDeparture(href, environment(saved, 1, undefined, 'new-entry-same-url'), departure)).toBe(false)
    expect(matchesCatalogDeparture(href, environment(saved), { ...departure, catalog: origin + href })).toBe(false)
    expect(matchesCatalogDeparture(href.replace('33,43', '33,44'), environment(saved), departure)).toBe(false)
    expect(matchesCatalogDeparture(href + '&search=Несвиж', environment(saved), departure)).toBe(false)
    expect(matchesCatalogDeparture('/search?search=Несвиж&categoryTravelAddress=33,43', environment(saved), departure)).toBe(false)
  })

  it('does not trust an unowned destination, a pasted exact href/clone, or a changed query', () => {
    expect(matchesCatalogDeparture(results, environment())).toBe(false)
    expect(matchesCatalogDeparture(results, environment(undefined, undefined, undefined, 'new-entry-same-url'), proof)).toBe(false)
    expect(matchesCatalogDeparture(results, environment(undefined, undefined, origin + article + '&sort=rating'), proof)).toBe(false)
  })

  it.each([
    '/search?query=https://outside.example',
    '/search?query=a\\b',
    '/search?query=a\tb',
    '/search/../search?query=a',
    '//metravel.by/search?query=a',
  ])('does not traverse invalid raw catalog targets even with an otherwise matching entry: %s', (href) => {
    const previous = new URL(href, origin).href
    expect(matchesCatalogDeparture(href, environment(previous), { ...proof, catalog: previous })).toBe(false)
  })

  it('retains href navigation for deep links, other history entries and unsupported browsers', () => {
    expect(matchesCatalogDeparture(results, environment(origin + '/map'), proof)).toBe(false)
    expect(matchesCatalogDeparture(results, environment(origin + results, 0), proof)).toBe(false)
    expect(matchesCatalogDeparture(results, environment(), { ...proof, catalogKey: 'same-url-other-entry' })).toBe(false)
    const unsupported = environment() as unknown as { navigation?: unknown }
    delete unsupported.navigation
    expect(matchesCatalogDeparture(results, unsupported as Window, proof)).toBe(false)
  })
})


describe('owned catalog card departure', () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'navigation')
  const home = { key: 'home', url: location.origin + '/', index: 0 }
  const source = { key: 'catalog', url: location.origin + results, index: 1 }
  const destination = { key: 'article', url: location.origin + article, index: 2 }

  beforeEach(() => {
    jest.useFakeTimers()
    history.replaceState(null, '', source.url)
  })
  afterEach(() => {
    jest.runOnlyPendingTimers()
    jest.useRealTimers()
    if (descriptor) Object.defineProperty(window, 'navigation', descriptor)
    else Reflect.deleteProperty(window, 'navigation')
    history.replaceState(null, '', '/')
  })

  it.each([
    ['owned', true, true, true],
    ['copied/direct', false, true, false],
    ['new document', true, false, false],
  ])('allows traversal only after the actual %s card commit', (_label, activation, sameDocument, allowed) => {
    const navigation = Object.assign(new EventTarget(), {
      currentEntry: source,
      entries: () => [home, source, destination],
    })
    Object.defineProperty(window, 'navigation', { value: navigation, configurable: true })
    if (activation) rememberCatalogArticleDeparture(article, results)
    navigation.dispatchEvent(Object.assign(new Event('navigate'), {
      navigationType: 'push', destination: { ...destination, sameDocument },
    }))
    navigation.currentEntry = destination
    history.replaceState(null, '', article)
    navigation.dispatchEvent(Object.assign(new Event('currententrychange'), {
      navigationType: 'push', from: source,
    }))
    expect(canTraverseToCatalog(results)).toBe(allowed)
  })
})
