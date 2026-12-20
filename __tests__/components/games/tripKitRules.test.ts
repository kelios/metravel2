import { manifestToGameActivities, type GameActivity, type GameMatchLevel } from '@/components/games/gameActivity'
import { buildTripKit, fitsTripCompany, tripKitKey } from '@/components/games/slot/tripKitRules'

const [quiz] = manifestToGameActivities(
  {
    revision: 't', coloringIndexUrl: '/c.json', quizzes: [{ id: 'belarus', dataUrl: '/b.json', meta: {} }],
    decks: [], routeTasks: [], collections: [],
  },
  [],
)
const game = (id: string, level: GameMatchLevel, patch: Partial<GameActivity> = {}): GameActivity => ({
  ...quiz, id, legacyId: '', origin: 'api', match: { level, targetId: '1' }, audience: [], ageMin: null, ageMax: null,
  players: { min: 1, max: null }, printUrl: null, ...patch,
})
const ids = (items: readonly GameActivity[]) => items.map(activity => activity.id)

describe('the road trip kit of the planner (#4282)', () => {
  it('splits route activities from sets for any road and counts activities and sheets', () => {
    const kit = buildTripKit([
      game('raskraska-mir', 'point', { kind: 'coloring', printUrl: '/mir.pdf' }),
      game('quiz-belarus', 'country'),
      game('deck-road', 'universal', { kind: 'deck', printUrl: '/deck.pdf' }),
    ], { company: null, removed: [] })

    expect(kit.hasRouteMatches).toBe(true)
    expect(ids(kit.route)).toEqual(['raskraska-mir', 'quiz-belarus'])
    expect(ids(kit.universal)).toEqual(['deck-road'])
    expect(kit.totals).toEqual({ activities: 3, sheets: 2 })
  })

  it('says honestly that the route has nothing of its own: a country quiz alone is not a route kit', () => {
    const kit = buildTripKit([game('quiz-belarus', 'country'), game('deck-road', 'universal')], { company: null, removed: [] })

    expect(kit.hasRouteMatches).toBe(false)
    expect(kit.route).toEqual([])
    expect(ids(kit.universal)).toEqual(['deck-road'])
    expect(kit.totals.activities).toBe(1)
  })

  it('gives an empty kit for an empty answer and invents no items', () => {
    expect(buildTripKit([], { company: 'kids', removed: [] })).toEqual({
      route: [], universal: [], hasRouteMatches: false, available: false, totals: { activities: 0, sheets: 0 },
    })
  })

  it('has nothing to offer when the route has no own activity and there are no sets for any road', () => {
    const kit = buildTripKit([game('quiz-belarus', 'country')], { company: null, removed: [] })

    expect(kit).toMatchObject({ route: [], universal: [], hasRouteMatches: false, available: false })
  })

  it('stays available when only the choice of who is going leaves nothing', () => {
    const kit = buildTripKit([game('couple', 'universal', { audience: ['couple'] })], { company: 'kids', removed: [] })

    expect(kit.available).toBe(true)
    expect(kit.universal).toEqual([])
  })

  it('keeps removed items listed but leaves them out of the totals', () => {
    const sheet = game('raskraska-mir', 'travel', { kind: 'coloring', printUrl: '/mir.pdf' })
    const kit = buildTripKit([sheet, game('deck-road', 'universal')], { company: null, removed: [tripKitKey(sheet)] })

    expect(ids(kit.route)).toEqual(['raskraska-mir'])
    expect(kit.totals).toEqual({ activities: 1, sheets: 0 })
    expect(tripKitKey(sheet)).toBe('coloring:raskraska-mir')
  })

  it('filters by who is going and always keeps activities meant for everyone', () => {
    const forAll = game('all', 'universal')
    const kids = game('kids', 'universal', { audience: ['kids'], ageMin: 6, ageMax: 12 })
    const teens = game('teens', 'universal', { audience: ['family'], ageMin: 12, ageMax: null })
    const couple = game('couple', 'universal', { audience: ['couple'], players: { min: 2, max: 2 } })
    const party = game('party', 'universal', { audience: ['friends'], players: { min: 3, max: 8 } })
    const all = [forAll, kids, teens, couple, party]

    expect(ids(all.filter(activity => fitsTripCompany(activity, 'kids')))).toEqual(['all', 'kids'])
    expect(ids(all.filter(activity => fitsTripCompany(activity, 'couple')))).toEqual(['all', 'couple'])
    expect(ids(all.filter(activity => fitsTripCompany(activity, 'friends')))).toEqual(['all', 'teens', 'party'])
    expect(ids(all.filter(activity => fitsTripCompany(activity, null)))).toEqual(ids(all))
  })
})
