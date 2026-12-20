import { manifestToGameActivities } from '@/components/games/gameActivity'
import { filterGameCatalog, matchesGameCatalogAudience, visibleGameCatalogOptions } from '@/components/games/gameCatalogFilters'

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
