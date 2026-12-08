import { buildCatalogResultsReturnPath } from '@/utils/catalogResultsReturn'
import {
  catalogResultsHrefFromReturnTo,
  isSearchCatalogDocumentReturn,
  splitInternalReturnTarget,
} from '@/utils/catalogResultsHref'

describe('catalog results return (#3625)', () => {
  it('keeps country, companion, city, text and sort in the article return path', () => {
    const path = buildCatalogResultsReturnPath({
      pathname: '/search',
      state: {
        filter: {
          countries: [2],
          companions: [4],
          sort: 'distance',
        },
        search: 'краков',
      },
      origin: { name: 'Kraków', lat: 50.06465, lng: 19.94498 },
    })

    expect(path).not.toBeNull()
    const url = new URL(path!, 'https://metravel.by')
    expect(url.pathname).toBe('/search')
    expect(url.searchParams.get('countries')).toBe('2')
    expect(url.searchParams.get('companions')).toBe('4')
    expect(url.searchParams.get('search')).toBe('краков')
    expect(url.searchParams.get('sort')).toBe('distance')
    expect(url.searchParams.get('from')).toBe('Kraków')
    expect(url.searchParams.get('from_lat')).toBe('50.06465')
    expect(url.searchParams.get('from_lng')).toBe('19.94498')
  })

  it('returns to the same validated numbered catalogue window (#3790)', () => {
    expect(buildCatalogResultsReturnPath({
      pathname: '/search',
      state: { filter: {}, search: '' },
      origin: { name: 'Kraków', lat: 50.06465, lng: 19.94498 },
      numberedCatalogPage: 2,
    })).toBe('/search?page=2')
  })

  it('requires a document return only for clean web catalogue targets (#3790)', () => {
    expect(isSearchCatalogDocumentReturn('/search')).toBe(true)
    expect(isSearchCatalogDocumentReturn('/search?page=2')).toBe(true)
    expect(isSearchCatalogDocumentReturn('/search?pa%67e=%32&&#top')).toBe(true)
    for (const target of ['/search?page=02', '/search?page=2&page=3', '/search?page=2&countries=3', '/travelsby']) {
      expect(isSearchCatalogDocumentReturn(target)).toBe(false)
    }
  })

  it('returns the bare catalog when no conditions are selected', () => {
    expect(buildCatalogResultsReturnPath({
      pathname: '/search',
      state: { filter: {}, search: '' },
      origin: null,
    })).toBe('/search')
  })

  it('does not build a return path outside the public catalog', () => {
    expect(buildCatalogResultsReturnPath({
      pathname: '/map',
      state: { filter: { countries: [2] }, search: '' },
      origin: null,
    })).toBeNull()
  })

  it('shows the results link only for a catalog returnTo', () => {
    expect(catalogResultsHrefFromReturnTo('/search?countries=2&companions=4')).toBe(
      '/search?countries=2&companions=4',
    )
    expect(catalogResultsHrefFromReturnTo('/travelsby')).toBe('/travelsby')
    expect(catalogResultsHrefFromReturnTo(null)).toBeNull()
    expect(catalogResultsHrefFromReturnTo('/metravel')).toBeNull()
    expect(catalogResultsHrefFromReturnTo('https://evil.example/search')).toBeNull()
    expect(catalogResultsHrefFromReturnTo('//evil.example/search')).toBeNull()
  })

  it('splits the section path from the listing query', () => {
    expect(splitInternalReturnTarget('/search?countries=2#top')).toEqual({
      pathname: '/search',
      href: '/search?countries=2',
    })
  })
})
