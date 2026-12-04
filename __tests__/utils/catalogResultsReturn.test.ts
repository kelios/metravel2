import {
  buildCatalogResultsReturnPath,
  catalogResultsHrefFromReturnTo,
  splitInternalReturnTarget,
} from '@/utils/catalogResultsReturn'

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
