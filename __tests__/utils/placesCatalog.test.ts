import { mapPlacesCatalogResponse, type RawPlacesCatalogResponse } from '@/utils/placesCatalog'
import { LIBRARY_PLACE_UUID } from '@/__tests__/fixtures/mapPlaceFixtures'

const rawItem = (overrides: Record<string, unknown> = {}) => ({
  id: 1039,
  title: 'Hrad Loket',
  address: 'Hrad Loket, Loket, Чехия',
  category: { id: 43, name: 'Замок' },
  country: { code: 'cz', name: 'Чехия' },
  coord: '50.1871828,12.7546903',
  lat: 50.1871828,
  lng: 12.7546903,
  search_text: 'Hrad Loket Чехия Замок',
  travel: { id: 158, slug: 'karlovy-vary', url: '/travels/karlovy-vary', title: 'Карловы Вары' },
  image: {
    thumb_url: 'https://metravel.by/address-image/1039/conversions/x-thumb_400_wp.webp',
    landscape_url: null,
  },
  ...overrides,
})

const rawResponse = (overrides: Partial<RawPlacesCatalogResponse> = {}): RawPlacesCatalogResponse => ({
  results: [rawItem()],
  count: 220,
  facets: {
    categories: [{ id: 43, name: 'Замок', count: 72 }],
    countries: [{ code: 'cz', name: 'Чехия', count: 11 }],
  },
  ...overrides,
})

describe('mapPlacesCatalogResponse', () => {
  it('uses only structured canonical verified locality, never a city from article or raw address', () => {
    const valid = { name: 'Loket', kind: 'settlement' };
    const rows = [valid, { name: 'Sokolov', kind: 'district' }, { name: 'Karlovarský kraj', kind: 'region' }, null, { name: 'Wrong', kind: 'city' }, { name: ' ', kind: 'settlement' }];
    const { places } = mapPlacesCatalogResponse(rawResponse({ results: rows.map((locality, index) => rawItem({ id: 100 + index, place_id: LIBRARY_PLACE_UUID, locality })) }));
    expect(places.map(place => place.locality)).toEqual([...rows.slice(0, 3), null, null, null]);
    expect(places.every(place => place.country === 'Чехия')).toBe(true);
    expect(mapPlacesCatalogResponse(rawResponse()).places[0].locality).toBeNull();
    expect(mapPlacesCatalogResponse(rawResponse({ results: [rawItem({ locality: valid })] })).places[0].locality).toBeNull();
    expect(mapPlacesCatalogResponse(rawResponse({ results: [rawItem({ locality: valid, place_id: 'not-a-uuid' })] })).places[0].locality).toBeNull();
  });

  it('rejects every C0 and DEL control character without rejecting authored Unicode locality', () => {
    const controls = [...Array.from({ length: 32 }, (_, code) => code), 127];
    const rows = [...controls.map(code => ({ name: `A${String.fromCharCode(code)}B`, kind: 'settlement' })),
      { name: '  Łódź – Žilina  ', kind: 'settlement' }];
    const { places } = mapPlacesCatalogResponse(rawResponse({ results: rows.map((locality, index) => rawItem({ id: 200 + index, place_id: LIBRARY_PLACE_UUID, locality })) }));
    expect(places.slice(0, controls.length).every(place => place.locality === null)).toBe(true);
    expect(places[controls.length].locality).toEqual({ name: 'Łódź – Žilina', kind: 'settlement' });
  });

  it.each([[2, 2], [0, 0], [undefined, undefined], [null, undefined], [-1, undefined], [1.5, undefined], ['1', undefined]])(
    'preserves only valid aggregate activity counts (%p)', (raw, expected) => {
      const { places } = mapPlacesCatalogResponse(rawResponse({ results: [rawItem({ activities_count: raw })] }))
      expect(places[0].activitiesCount).toBe(expected)
      expect(Object.hasOwn(places[0], 'activitiesCount')).toBe(expected !== undefined)
    },
  )

  it.each([
    { lat: 91, lng: 27 }, { lat: 53, lng: 181 }, { lat: NaN, lng: 27 },
    { lat: null, lng: null, coord: '91,181' },
  ])('omits catalog points with unusable coordinates %o', (coordinates) => {
    const page = mapPlacesCatalogResponse(rawResponse({ results: [rawItem({ coord: '', ...coordinates })] }))
    expect(page.places).toEqual([])
  })

  it.each([
    { lat: '', lng: '', coord: null },
    { lat: ' \t ', lng: ' \n ', coord: null },
    { lat: '', lng: 27, coord: null },
    { lat: 53, lng: ' ', coord: null },
    { lat: null, lng: null, coord: ', ' },
    { lat: null, lng: null, coord: ',27' },
    { lat: null, lng: null, coord: '53, ' },
  ])('does not turn missing coordinate components into zero %o', (coordinates) => {
    const page = mapPlacesCatalogResponse(rawResponse({ results: [rawItem(coordinates)] }))
    expect(page.places).toEqual([])
  })

  it.each([
    { lat: 0, lng: 0, coord: null },
    { lat: '0', lng: ' 0 ', coord: null },
    { lat: null, lng: null, coord: '0,0' },
  ])('retains explicitly provided zero coordinates %o', (coordinates) => {
    const page = mapPlacesCatalogResponse(rawResponse({ results: [rawItem(coordinates)] }))
    expect(page.places).toHaveLength(1)
    expect(page.places[0]).toMatchObject({ latNumber: 0, lngNumber: 0, coord: '0,0' })
  })

  it('uses valid coord fallback when direct coordinate fields are blank', () => {
    const page = mapPlacesCatalogResponse(rawResponse({ results: [rawItem({
      lat: '', lng: ' \t ', coord: '50.1871828,12.7546903',
    })] }))
    expect(page.places).toHaveLength(1)
    expect(page.places[0]).toMatchObject({ latNumber: 50.1871828, lngNumber: 12.7546903 })
  })

  it('uses the primary article id instead of the catalog point id', () => {
    const page = mapPlacesCatalogResponse(rawResponse({ results: [rawItem({
      id: 701, primary_source: { travel_id: '129' }, travel_id: 98, travel: { id: 97 },
    })] }))
    expect(page.places[0]).toMatchObject({ id: '701', travelId: 129, relatedTravelId: 129 })
  })

  it('keeps the exact source point separate from the grouped place and article ids', () => {
    const page = mapPlacesCatalogResponse(rawResponse({ results: [rawItem({
      id: 701, primary_source: { point_id: 2039, travel_id: 169 },
    }), rawItem({ id: 2039 })] }))
    expect(page.places[0]).toMatchObject({ id: '701', sourcePointId: 2039, relatedTravelId: 169 })
    expect(page.places[1].sourcePointId).toBeNull()
  })

  it('keeps server place identity and enriches the compact primary article without merging legacy rows', () => {
    const { places } = mapPlacesCatalogResponse(rawResponse({ results: [
      rawItem({
        id: 701, place_id: LIBRARY_PLACE_UUID, source_count: 2,
        primary_source: { point_id: 2039, travel_id: 158 },
      }),
      rawItem({ id: 702, place_id: null }),
      rawItem({ id: 703 }),
    ] }))

    expect(places.map((place) => place.id)).toEqual(['701', '702', '703'])
    expect(places[0]).toMatchObject({
      placeId: LIBRARY_PLACE_UUID,
      sourceCount: 2,
      primarySource: {
        sourceId: 'travel-address:2039', pointId: 2039, travelId: 158,
        articleTitle: 'Карловы Вары', articleUrl: '/travels/karlovy-vary',
        thumbnailUrl: expect.stringContaining('thumb_400_wp.webp'),
      },
    })
    expect(places[1].placeId).toBeUndefined()
    expect(places[2].placeId).toBeUndefined()
  })

  it('maps the server catalog payload to CatalogPlace shape', () => {
    const page = mapPlacesCatalogResponse(rawResponse())

    expect(page.count).toBe(220)
    expect(page.places).toHaveLength(1)

    const [place] = page.places
    expect(place.id).toBe('1039')
    expect(place.travelId).toBe(158)
    expect(place.title).toBe('Hrad Loket')
    expect(place.category).toBe('Замок')
    expect(place.categoryId).toBe(43)
    expect(place.country).toBe('Чехия')
    expect(place.countryCode).toBe('cz')
    expect(place.latNumber).toBeCloseTo(50.1871828)
    expect(place.lngNumber).toBeCloseTo(12.7546903)
    expect(place.coord).toBe('50.1871828,12.7546903')
    expect(place.urlTravel).toBe('/travels/karlovy-vary')
    expect(place.relatedTravelId).toBe(158)
    expect(place.travelImageThumbUrl).toContain('thumb_400_wp.webp')
    expect(place.searchText).toBe('hrad loket чехия замок')
  })

  it('prefers top-level travel identity and canonical url from the catalog contract', () => {
    const page = mapPlacesCatalogResponse(
      rawResponse({
        results: [
          rawItem({
            travel_id: 435,
            urlTravel: '/travels/krakow',
            travel: { id: 158, slug: 'legacy-slug', url: '/travels/legacy-slug' },
          }),
        ],
      }),
    )

    expect(page.places[0]).toEqual(
      expect.objectContaining({
        travelId: 435,
        urlTravel: '/travels/krakow',
      }),
    )
  })

  it('falls back to nested travel id and url for legacy payloads', () => {
    const page = mapPlacesCatalogResponse(rawResponse())

    expect(page.places[0]).toEqual(
      expect.objectContaining({
        travelId: 158,
        urlTravel: '/travels/karlovy-vary',
      }),
    )
  })

  it('builds a canonical route from a nested slug when no travel url is available', () => {
    const page = mapPlacesCatalogResponse(
      rawResponse({
        results: [
          rawItem({
            travel_id: null,
            urlTravel: null,
            travel: { slug: 'polish camino' },
          }),
        ],
      }),
    )

    expect(page.places[0]).toEqual(
      expect.objectContaining({
        travelId: null,
        urlTravel: '/travels/polish%20camino',
      }),
    )
  })

  it('ignores malformed top-level ids and reuses a valid nested identity', () => {
    const page = mapPlacesCatalogResponse(
      rawResponse({
        results: [
          rawItem({
            travel_id: '435x',
            urlTravel: '',
            travel: { id: '158', slug: 'karlovy-vary' },
          }),
        ],
      }),
    )

    expect(page.places[0]).toEqual(
      expect.objectContaining({
        travelId: 158,
        urlTravel: '/travels/karlovy-vary',
      }),
    )
  })

  it('reads facets from the response', () => {
    const page = mapPlacesCatalogResponse(rawResponse())

    expect(page.categoryFacets).toEqual([{ id: 43, name: 'Замок', count: 72 }])
    expect(page.countryFacets).toEqual([{ id: null, code: 'cz', name: 'Чехия', count: 11 }])
  })

  it('skips items without resolvable coordinates', () => {
    const page = mapPlacesCatalogResponse(
      rawResponse({ results: [rawItem({ coord: null, lat: null, lng: null })] }),
    )
    expect(page.places).toHaveLength(0)
  })

  it('falls back to results length when count is missing', () => {
    const page = mapPlacesCatalogResponse(rawResponse({ count: undefined }))
    expect(page.count).toBe(1)
  })

  it('prefers top-level catalog travel identity and canonical URL', () => {
    const page = mapPlacesCatalogResponse(
      rawResponse({
        results: [
          rawItem({
            travel_id: 129,
            urlTravel: 'https://metravel.by/travels/ourvietnam',
            travel: { id: 158, slug: 'legacy', url: '/travels/legacy' },
          }),
        ],
      }),
    )

    expect(page.places[0]).toEqual(
      expect.objectContaining({
        relatedTravelId: 129,
        urlTravel: 'https://metravel.by/travels/ourvietnam',
      }),
    )
  })

  it('falls back to nested id and slug while rejecting malformed ids', () => {
    const page = mapPlacesCatalogResponse(
      rawResponse({
        results: [
          rawItem({
            travel_id: 'bad',
            urlTravel: null,
            travel: { id: '77', slug: 'polish-camino', url: null },
          }),
        ],
      }),
    )

    expect(page.places[0]).toEqual(
      expect.objectContaining({
        relatedTravelId: 77,
        urlTravel: '/travels/polish-camino',
      }),
    )
  })

  it('upgrades http image urls to https for remote hosts', () => {
    const page = mapPlacesCatalogResponse(
      rawResponse({
        results: [
          rawItem({
            image: { thumb_url: 'http://metravel.by/address-image/x.webp', landscape_url: null },
          }),
        ],
      }),
    )
    expect(page.places[0].travelImageThumbUrl).toBe('https://metravel.by/address-image/x.webp')
  })

  describe('rating enrichment', () => {
    it('leaves rating null when the payload has no rating field', () => {
      const page = mapPlacesCatalogResponse(rawResponse())
      expect(page.places[0].rating).toBeNull()
    })

    it('maps the structured rating object with per-source attribution', () => {
      const page = mapPlacesCatalogResponse(
        rawResponse({
          results: [
            rawItem({
              rating: {
                value: 4.6,
                count: 128,
                sources: [
                  { provider: '2gis', value: 4.7, count: 90, url: 'https://2gis.by/x' },
                  { provider: 'tripadvisor', value: 4.5, count: 38, url: 'https://tripadvisor.com/x' },
                ],
              },
            }),
          ],
        }),
      )
      const { rating } = page.places[0]
      expect(rating).not.toBeNull()
      expect(rating?.value).toBeCloseTo(4.6)
      expect(rating?.count).toBe(128)
      expect(rating?.sources).toHaveLength(2)
      expect(rating?.sources[0]).toEqual({
        provider: '2gis',
        value: 4.7,
        count: 90,
        url: 'https://2gis.by/x',
      })
    })

    it('derives the aggregate value from sources when top-level value is absent', () => {
      const page = mapPlacesCatalogResponse(
        rawResponse({
          results: [
            rawItem({
              rating: {
                sources: [
                  { provider: '2gis', value: 5, count: 100 },
                  { provider: 'tripadvisor', value: 4, count: 100 },
                ],
              },
            }),
          ],
        }),
      )
      const { rating } = page.places[0]
      // Equal weights => simple average of 5 and 4.
      expect(rating?.value).toBeCloseTo(4.5)
      // Count falls back to the sum of source review counts.
      expect(rating?.count).toBe(200)
    })

    it('accepts flat rating aliases (rating + rating_count + rating_source)', () => {
      const page = mapPlacesCatalogResponse(
        rawResponse({
          results: [rawItem({ rating: 4.2, rating_count: 57, rating_source: 'google' })],
        }),
      )
      const { rating } = page.places[0]
      expect(rating?.value).toBeCloseTo(4.2)
      expect(rating?.count).toBe(57)
      expect(rating?.sources).toEqual([
        { provider: 'google', value: 4.2, count: 57, url: null },
      ])
    })

    it('clamps out-of-range scores and drops non-positive ratings', () => {
      const page = mapPlacesCatalogResponse(
        rawResponse({
          results: [
            rawItem({ id: 1, rating: { value: 9, count: 3, sources: [] } }),
            rawItem({ id: 2, coord: '50.1,12.7', rating: { value: 0, count: 0, sources: [] } }),
          ],
        }),
      )
      expect(page.places[0].rating?.value).toBe(5)
      expect(page.places[1].rating).toBeNull()
    })
  })
})
