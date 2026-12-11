import { questPrivateSnapshot } from '../fixtures/questPublicProjection'
const { buildTravelLinkGraphs } = require('@/utils/travelLinkGraph')
const { validateTravelLinkGraph } = require('@/utils/travelLinkGraphContract')

const travels = [
  { id: 9, slug: 'nine', name: 'Nine', countryName: 'Беларусь' },
  { id: 2, slug: 'two', name: 'Two', countryName: 'Беларусь' },
  { id: 6, slug: 'six', name: 'Six', countryName: 'Литва' },
  { id: 4, slug: 'four', name: 'Four', countryName: 'Беларусь' },
  { id: 5, slug: 'five', name: 'Five', countryName: 'Польша' },
  { id: 3, slug: 'three', name: 'Three', countryName: 'Беларусь' },
  { id: 8, slug: 'eight', name: 'Eight', countryName: 'Литва' },
  { id: 1, slug: 'one', name: 'One', countryName: 'Беларусь', countryCode: 'by', cityName: 'Город' },
]
const source = questPrivateSnapshot()
const result = buildTravelLinkGraphs(travels, source.catalog, source.bundles.ru)
const response = { ...result['1'], schema_version: 2, state: 'available', locale: 'ru', view: 'travel', travel_id: 1,
  publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64) }

it('preserves the old country/id rotation and global fallback href order under the same source revision', () => {
  // Control captured from the old SSG selector: source ordering is API
  // -created_at,-id, not numeric identity or a new relevance sort.
  expect(result['1'].related.map((link: { path: string }) => link.path)).toEqual([
    '/travels/two', '/travels/four', '/travels/three', '/travels/nine', '/travels/six', '/travels/five',
  ])
  expect(result['1'].quests.map((match: { quest: { quest_id: string } }) => `/quests/7/${match.quest.quest_id}`))
    .toEqual(['/quests/7/fixture-city-walk'])
  expect(result['1'].quests[0]).toMatchObject({ score: 115, distance_km: null })
  expect(JSON.stringify(result)).not.toContain('answer_pattern')
  expect(JSON.stringify(result)).not.toContain(source.bundles.ru['7/fixture-city-walk'].steps[0].task)
})

it('whitelists bounded anonymous metadata and rejects foreign identities, bad links and excessive selections', () => {
  expect(validateTravelLinkGraph(response, 1)).toEqual(response)
  expect(validateTravelLinkGraph({ ...response, secret: 'private', related: response.related.map((row: object) => ({ ...row, private: 'x' })) }, 1)).toEqual(response)
  expect(validateTravelLinkGraph(response, 7)).toBeNull()
  expect(validateTravelLinkGraph({ ...response, publication_id: [response.publication_id] }, 1)).toBeNull()
  expect(validateTravelLinkGraph({ ...response, quests: Array(7).fill(response.quests[0]) }, 1)).toBeNull()
  expect(validateTravelLinkGraph({ ...response, quests: [{ ...response.quests[0], score: Infinity }] }, 1)).toBeNull()
  for (const path of ['https://evil.test', '//evil.test', '/travels/..', '/travels/%2e%2e', '/travels/a%2Fb', '/travels/a?next=x']) {
    expect(validateTravelLinkGraph({ ...response, related: [{ path, name: 'x' }] }, 1)).toBeNull()
  }
})

it('groups a multi-country travel by its set of countries, whatever order the source joined them in (#2820)', () => {
  const joined = [
    { id: 3, slug: 'pl-sk', name: 'PL SK', countryName: 'Польша, Словакия' },
    { id: 2, slug: 'sk-pl', name: 'SK PL', countryName: 'Словакия, Польша' },
    { id: 1, slug: 'by', name: 'BY', countryName: 'Беларусь' },
  ]
  const reversed = joined.map((travel) => ({ ...travel, countryName: travel.countryName.split(', ').reverse().join(', ') }))
  const related = (rows: typeof joined) => buildTravelLinkGraphs(rows, [], {})['3'].related.map((link: { path: string }) => link.path)
  expect(related(joined)).toEqual(['/travels/sk-pl', '/travels/by'])
  expect(related(reversed)).toEqual(related(joined))
})

it('ranks nearby routes by theme and distance without using distant or duplicate links as filler', () => {
  const localTravels = [
    { id: 384, slug: 'quarry', name: 'Карьер Закшувек', travelAddress: [{ coord: '50.0364,19.9098' }] },
    { id: 7, slug: 'castle', name: 'Замок', travelAddress: [{ coord: '50.038,19.91' }] },
    { id: 465, slug: 'beaches', name: 'Пляжи недалеко от Кракова', travelAddress: [
      { coord: '50.06,19.80' }, { coord: '50.0333,19.912' },
    ] },
    { id: 9, slug: 'distant-lake', name: 'Озеро', travelAddress: [{ coord: '51.55,19.90' }] },
    { id: 17, slug: 'beaches', name: 'Пляжи недалеко от Кракова', travelAddress: [{ coord: '50.0333,19.912' }] },
    { id: 19, slug: 'unknown', name: 'Озеро', travelAddress: [{ coord: '0,0' }] },
  ]
  const selection = (rows: typeof localTravels) => buildTravelLinkGraphs(rows, [], {})['384'].related
  const expected = [
    { path: '/travels/beaches', name: 'Пляжи недалеко от Кракова' },
    { path: '/travels/castle', name: 'Замок' },
  ]
  expect(selection(localTravels)).toEqual(expected)
  expect(selection([...localTravels].reverse())).toEqual(expected)
})

it('keeps the exact published Zakrzówek quest when other city quests would fill the graph', () => {
  const [base] = source.catalog
  const city = { ...base, city_id: '1', city_name: 'Kraków', lat: 50.0364, lng: 19.9098, country_code: 'PL', country_name: 'Polska' }
  const ordinaryQuests = Array.from({ length: 7 }, (_, index) => ({ ...city, id: index + 10, quest_id: `krakow-walk-${index}` }))
  const exactQuest = { ...city, id: 92, quest_id: 'krakow-zakrzowek' }
  const travel = { id: 384, name: 'Карьер Закшувек', travelAddress: [{ coord: '50.0364,19.9098' }], countryCode: 'pl' }
  const getQuests = (catalog: typeof ordinaryQuests) => buildTravelLinkGraphs([travel], catalog, {})['384'].quests
    .map(({ quest }: { quest: { quest_id: string } }) => quest.quest_id)
  expect(getQuests([...ordinaryQuests, exactQuest])).toHaveLength(6)
  expect(getQuests([...ordinaryQuests, exactQuest])[0]).toBe('krakow-zakrzowek')
  expect(getQuests(ordinaryQuests)).not.toContain('krakow-zakrzowek')
})
