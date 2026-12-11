import { selectTravelArticleNextAction } from '@/components/travel/details/sections/selectTravelArticleNextAction'
import { selectTravelArticlePracticalDetails } from '@/components/travel/details/travelArticlePracticalDetails'
import type { TravelLinkGraph } from '@/utils/travelLinkGraph'

const graph: TravelLinkGraph = {
  schema_version: 2,
  state: 'available',
  locale: 'ru',
  view: 'travel',
  travel_id: 384,
  publication_id: 'a'.repeat(64),
  corpus_revision: 'b'.repeat(64),
  source_revision: 'c'.repeat(64),
  content_revision: 'd'.repeat(64),
  quests: [],
  related: [],
}

it('links the lake article to its book stop and lets the beach article use the existing save flow', () => {
  expect(selectTravelArticleNextAction(169)).toMatchObject({
    kind: 'book', href: '/books/belarus?from=travel&stop=point-2633',
  })
  expect(selectTravelArticleNextAction(465)).toEqual({ kind: 'save' })
  expect(selectTravelArticleNextAction(737)).toBeNull()
})

it('only adds the Zakrzówek action when the exact quest is in the public graph', () => {
  expect(selectTravelArticleNextAction(384)).toBeNull()
  expect(selectTravelArticleNextAction(384, graph)).toBeNull()
  const exact: TravelLinkGraph['quests'][number] = {
    quest: { quest_id: 'krakow-zakrzowek', city_id: '1' } as TravelLinkGraph['quests'][number]['quest'],
    score: 75,
    distance_km: 0.4,
  }
  expect(selectTravelArticleNextAction(384, { ...graph, quests: [exact] })).toEqual({
    kind: 'quest', href: '/quests/1/krakow-zakrzowek',
  })
})

it('shows only known transport or the park source still linked by the author', () => {
  const description = '<p>Поездка</p>'
  expect(selectTravelArticlePracticalDetails({ id: 334, transports: ['1'], description })).toEqual({ byCar: true })
  expect(selectTravelArticlePracticalDetails({ id: 335, transports: [16], description })).toBeNull()
  expect(selectTravelArticlePracticalDetails({ id: 201, transports: [1], description })).toBeNull()
  const url = 'https://zzm.krakow.pl/pl/'
  expect(selectTravelArticlePracticalDetails({ id: 737, description: `<a href="${url}">Книжка</a>` }))
    .toEqual({ byCar: false, sourceUrl: url })
  expect(selectTravelArticlePracticalDetails({ id: 737, description: `<p>${url}</p>` })).toBeNull()
})
