import { MAX_ARTICLE_PLACES, buildTravelArticlePlaces } from '@/utils/travelArticlePlaces'
import { buildTravelArticleStructuredData } from '@/utils/travelArticleJsonLd'
import { createTravelArticleJsonLd } from '@/utils/travelSeo'

// #4366: места статьи в JSON-LD — точка маршрута с координатами и названием.
const KRASNY_BEREG = {
  id: 14200,
  address: 'Усадьба Козел-Поклевских в Красном Береге / Сядзіба Козел-Паклеўскіх у Чырвоным Беразе',
  coord: '52.9652394,29.7840738',
}

describe('travel article places (#4366)', () => {
  it('turns a point with coordinates into a Place with GeoCoordinates in the article language', () => {
    expect(buildTravelArticlePlaces({ travelAddress: [KRASNY_BEREG] })).toEqual([{
      '@type': 'Place',
      name: 'Усадьба Козел-Поклевских в Красном Береге',
      geo: { '@type': 'GeoCoordinates', latitude: 52.9652394, longitude: 29.7840738 },
    }])
  })

  it.each([
    ['no coordinates', { address: 'Место', coord: '' }],
    ['zero island', { address: 'Место', coord: '0,0' }],
    ['out of range', { address: 'Место', coord: '95,10' }],
    ['garbage', { address: 'Место', coord: 'abc,def' }],
    ['three parts', { address: 'Место', coord: '1,2,3' }],
    ['no name', { address: '  ', coord: '53.9,27.5' }],
  ])('skips a point with %s', (_label, point) => {
    expect(buildTravelArticlePlaces({ travelAddress: [point] })).toEqual([])
  })

  it('drops repeated coordinates and caps the list', () => {
    const points = Array.from({ length: MAX_ARTICLE_PLACES + 5 }, (_, index) => ({ address: `Точка ${index}`, coord: `53.${index + 10}, 27.5` }))
    const places = buildTravelArticlePlaces({ travelAddress: [KRASNY_BEREG, KRASNY_BEREG, ...points] })
    expect(places).toHaveLength(MAX_ARTICLE_PLACES)
    expect(places.filter((place) => place.geo.latitude === 52.9652394)).toHaveLength(1)
  })

  it('tolerates a travel without points', () => {
    expect(buildTravelArticlePlaces(null)).toEqual([])
    expect(buildTravelArticlePlaces({ travelAddress: 'x' })).toEqual([])
  })

  it('puts the same contentLocation into the server and the client Article markup', () => {
    const travel = { id: 432, slug: 'krasnyy-bereg', name: 'Красный Берег', travelAddress: [KRASNY_BEREG] }
    const server = buildTravelArticleStructuredData({ headline: 'Красный Берег', canonical: 'https://metravel.by/travels/krasnyy-bereg', travel })
    const client = createTravelArticleJsonLd(travel as never)
    expect(server!.contentLocation).toEqual(buildTravelArticlePlaces(travel))
    expect(client!.contentLocation).toEqual(server!.contentLocation)
    const bare = buildTravelArticleStructuredData({ headline: 'X', canonical: 'https://metravel.by/travels/x', travel: { travelAddress: [] } })
    expect(bare).not.toHaveProperty('contentLocation')
  })
})
