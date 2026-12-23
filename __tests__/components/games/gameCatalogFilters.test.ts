import { manifestToGameActivities } from '@/components/games/gameActivity'
import { filterGameCatalog, matchesGameCatalogAudience, visibleGameCatalogOptions, gameCatalogHref, gameCatalogUrlParams, parseGameCatalogUrl } from '@/components/games/gameCatalogFilters'

const games = manifestToGameActivities({
  revision: 'v1',
  coloringIndexUrl: '/index.json',
  quizzes: [{ id: 'poland', dataUrl: '/quiz.json', meta: {} }],
  decks: [{ id: 'kids', dataUrl: '/kids.json', pdfUrl: '/kids.pdf', meta: {} }],
  routeTasks: [],
  collections: [],
})
const [quiz, kids] = games

it('combines situation and audience without treating an untagged quiz as a kids activity', () => {
  expect(filterGameCatalog(games, { situation: 'car' })).toEqual([quiz])
  expect(filterGameCatalog(games, { situation: 'car', audience: 'age-5-7' })).toEqual([])
  expect(filterGameCatalog(games, { situation: 'print', audience: 'age-5-7' })).toEqual([kids])
})

it('honours both age boundaries and groups home and waiting together', () => {
  const home = { ...kids, ageMin: 3, ageMax: 7, situations: ['home'] } satisfies typeof kids
  expect(matchesGameCatalogAudience(home, 'age-5-7')).toBe(true)
  expect(matchesGameCatalogAudience(home, 'age-8-10')).toBe(false)
  expect(filterGameCatalog([home], { situation: 'waiting' })).toEqual([home])
})

it('shows only refinements with two nonempty groups in the current slice', () => {
  expect(visibleGameCatalogOptions(games, {})).toEqual(['offline'])
  expect(visibleGameCatalogOptions(games, { situation: 'car' })).toEqual([])
  expect(visibleGameCatalogOptions(games, { options: ['offline'] })).toEqual(['offline'])
  const short = { ...quiz, minutes: { min: 5, max: 10 }, playsAloud: true }
  expect(visibleGameCatalogOptions([short, kids], {})).toEqual(['offline', 'aloud', 'short'])
  expect(filterGameCatalog([short, kids], { options: ['short', 'aloud'] })).toEqual([short])
})

it('recalculates prospective refinements after selection without trapping selected chips', () => {
  const offline = { ...quiz, worksOffline: true, playsAloud: false }
  const aloud = { ...kids, worksOffline: false, playsAloud: true }
  expect(visibleGameCatalogOptions([offline, aloud], {})).toContain('aloud')
  expect(visibleGameCatalogOptions([offline, aloud], { options: ['offline'] })).toEqual(['offline'])
  expect(visibleGameCatalogOptions([offline, aloud], { options: ['offline', 'aloud'] })).toEqual(['offline', 'aloud'])
})

it('matches published names and known place labels across Cyrillic, Latin and accents alongside other filters (#4545)', () => {
  const mir = { ...kids, kind: 'coloring' as const, title: 'Крепость', bindings: [{ targetType: 'place' as const, targetId: '5',
    label: 'Мирский замок', travelSlug: null, questCityId: null }] }
  const krakow = { ...quiz, title: 'Kraków — Quiz' }
  expect(filterGameCatalog([mir, krakow], { query: 'mir', audience: 'age-5-7' })).toEqual([mir])
  expect(filterGameCatalog([mir, krakow], { query: 'МИР' })).toEqual([mir])
  expect(filterGameCatalog([mir, krakow], { query: 'krakow' })).toEqual([krakow])
  expect(filterGameCatalog([mir, krakow], { query: 'нет такого места' })).toEqual([])
})

it('filters an independent game mechanic including mini-game engines (#4546)', () => {
  const memory = { ...quiz, kind: 'mini-game' as const, engine: 'memory' as const }
  const reveal = { ...quiz, kind: 'mini-game' as const, engine: 'reveal' as const }
  expect(filterGameCatalog([quiz, kids, memory, reveal], { mechanic: 'deck', situation: 'print' })).toEqual([kids])
  expect(filterGameCatalog([quiz, kids, memory, reveal], { mechanic: 'memory' })).toEqual([memory])
  expect(filterGameCatalog([quiz, kids, memory, reveal], { mechanic: 'reveal' })).toEqual([reveal])
})

it('sorts by duration estimate with stable ties, unknown last, without mutation (#4548)', () => {
  const unknown = { ...quiz, minutes: { min: null, max: null } }
  const long = { ...kids, minutes: { min: 25, max: 45 } }
  const short = { ...quiz, minutes: { min: 5, max: 12 } }
  const anotherShort = { ...kids, minutes: { min: 5, max: 9 } }
  const upperOnly = { ...kids, minutes: { min: null, max: 10 } }
  const input = [unknown, long, short, anotherShort, upperOnly]
  expect(filterGameCatalog(input, { sort: 'duration' })).toEqual([short, anotherShort, upperOnly, long, unknown])
  expect(input).toEqual([unknown, long, short, anotherShort, upperOnly])
})


it('serializes only allowlisted public filters in stable order and restores them in a separate guest context (#4547)', () => {
  const state = parseGameCatalogUrl({ q: 'Мир замок', mechanic: 'coloring', situation: 'print',
    audience: 'age-8-10', sort: 'duration', options: 'short,offline,short,bogus',
    replay: 'private-progress', token: 'secret', owner: '123' })
  const href = gameCatalogHref(state)
  expect(href).not.toContain('private')
  expect(href).not.toContain('secret')
  expect(href).not.toContain('owner')
  const copied = Object.fromEntries(new URL(href, 'https://metravel.by').searchParams)
  expect(parseGameCatalogUrl(copied)).toEqual(state)
  expect(gameCatalogHref(parseGameCatalogUrl(copied))).toBe(href)
  expect(gameCatalogUrlParams({})).toEqual({
    q: undefined, mechanic: undefined, situation: undefined, audience: undefined, options: undefined, sort: undefined,
  })
  expect(gameCatalogHref(parseGameCatalogUrl({ q: ['one', 'two'], situation: ['car','walk'], audience: 'bad',
    mechanic: 'unknown', options: 'unknown', sort: 'bad', replay: 'secret' }))).toBe('/games')
})

it('does not make a hidden answer location discoverable through search-result matches (#4545)', () => {
  const hidden = { targetType: 'travel' as const, targetId: '5',
    label: 'Секретоград', travelSlug: 'hidden-city', questCityId: null }
  const base = { ...quiz, title: 'Угадай место', summary: 'Описание игры', countryCodes: ['PL'], bindings: [hidden] }
  const reveal = { ...base, kind: 'mini-game' as const, engine: 'reveal' as const }
  const memory = { ...base, kind: 'mini-game' as const, engine: 'memory' as const, title: 'Мемори' }
  const hunt = { ...base, kind: 'hunt' as const }
  const coloring = { ...base, kind: 'coloring' as const }
  const hiddenPoint = { ...memory, bindings: [{ ...hidden, targetType: 'point' as const }] }
  const route = { ...base, kind: 'route-tasks' as const }
  const routeTarget = { ...route, bindings: [{ ...hidden, targetType: 'place' as const }] }
  for (const query of ['Секретоград', 'hidden city']) {
    expect(filterGameCatalog([reveal, hunt, base, hiddenPoint, routeTarget], { query })).toEqual([])
    expect(filterGameCatalog([memory, coloring, route], { query })).toEqual([memory, coloring, route])
  }
  expect(filterGameCatalog([reveal], { query: 'Угадай место' })).toEqual([reveal])
  expect(filterGameCatalog([reveal], { query: 'Poland' })).toEqual([reveal])
  expect(filterGameCatalog([reveal], { query: 'reveal' })).toEqual([reveal])
})

it('matches API-only public place labels but not hidden-answer labels (#4545/#5312)', () => {
  const memory = { ...quiz, title: 'Мемори', summary: '', kind: 'mini-game' as const,
    engine: 'memory' as const, bindings: null, searchPlaceLabels: ['Величка'] }
  const reveal = { ...memory, engine: 'reveal' as const }
  expect(filterGameCatalog([memory, reveal], { query: 'Величка' })).toEqual([memory])
  expect(filterGameCatalog([{ ...memory, searchPlaceLabels: undefined }], { query: 'Величка' })).toEqual([])
})
