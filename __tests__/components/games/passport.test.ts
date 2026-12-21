import { coloringSheetActivities, gameProgressKey } from '@/components/games/gameActivity'
import { buildPassport, passportEntry, type PassportEntry } from '@/components/games/passport/passport'
import { isFreshDetail, readEntry, rememberDetail, rememberEntry } from '@/components/games/passport/passportCache'
import { useGameProgressStore } from '@/stores/gameProgressStore'
import { emptyGameOwnerProgress, type GameProgressRecord } from '@/utils/games/gameProgressMerge'
import { toGameProgressSnapshot } from '@/utils/games/gameProgressSnapshot'

jest.mock('@/utils/games/passportStorage', () => jest.requireActual('@/utils/games/passportStorage.web'))

const now = Date.parse('2026-12-22T00:00:00Z')
const completed = (firstCompletedAt: string): GameProgressRecord =>
  ({ edition: '1', status: 'completed', firstCompletedAt, bestScore: null })
const entry = (key: string): PassportEntry => ({ places: [{ key, label: key }], stops: [] })

it('caps distinct targets by first UTC day in chronological order across different activities', () => {
  const progress = emptyGameOwnerProgress()
  const entries = new Map<string, PassportEntry>()
  for (const [index, place] of ['a', 'b', 'c', 'd', 'a', 'e'].entries()) {
    const key = 'coloring:' + index
    entries.set(key, entry('travel:' + place))
    progress.activities[key] = completed('2026-12-20T22:0' + (5 - index) + ':00Z')
  }
  progress.activities['quiz:1'] = completed('2026-12-20T21:30:00-03:00')
  entries.set('quiz:1', entry('place:a'))
  const result = buildPassport(progress, entries, now)
  expect(result.stamps.map(s => s.key)).toEqual(['travel:e', 'travel:a', 'travel:d', 'place:a'])
  expect(result.stamps[3].day).toBe('2026-12-21')
  expect(result).toMatchObject({ activities: 7, formats: 2 })
})

it('requires a completion, a valid timestamp and an article or place binding', () => {
  const progress = emptyGameOwnerProgress()
  const base = completed('2026-12-21T00:00:00Z')
  progress.activities = {
    'deck:a': { ...base, status: 'started' }, 'deck:b': completed('invalid'),
    'deck:c': completed('2026-12-23T00:00:00Z'), 'deck:d': base, 'deck:e': base,
  }
  const entries = new Map(Object.keys(progress.activities).map(key => [key, entry('place:1')]))
  entries.delete('deck:d')
  entries.set('deck:e', passportEntry({
    kind: 'deck', title: 'Deck', payload: null,
    bindings: [{ targetType: 'country', targetId: 'PL', label: null, travelSlug: null, questCityId: null }],
  }))
  expect(buildPassport(progress, entries, now)).toEqual({ activities: 2, formats: 1, stamps: [] })
})

it('counts one unbound game for the first badge but never counts a printable worksheet', () => {
  const progress = emptyGameOwnerProgress()
  progress.activities['worksheet:mir'] = completed('2026-12-20T00:00:00Z')
  const entries = new Map([['worksheet:mir', entry('place:mir')]])
  expect(buildPassport(progress, entries, now)).toEqual({ activities: 0, formats: 0, stamps: [] })
  progress.activities['quiz:world'] = completed('2026-12-20T01:00:00Z')
  expect(buildPassport(progress, entries, now)).toEqual({ activities: 1, formats: 1, stamps: [] })
})

it('labels a coloring sheet with the actual place but counts its bound article once', () => {
  const sheet = passportEntry({
    kind: 'coloring', title: 'Раскраска', payload: { placeTitle: 'Несвиж' },
    bindings: [{ targetType: 'travel', targetId: '201', label: 'Два замка за один день', travelSlug: null, questCityId: null }],
  })
  expect(sheet.places).toEqual([{ key: 'travel:201', label: 'Несвиж' }])
})

it('counts only distinct done stops of the right route, including exactly half', () => {
  const progress = emptyGameOwnerProgress()
  progress.activities['route-tasks:a'] = completed('2026-12-20T00:00:00Z')
  const entries = new Map([['route-tasks:a', passportEntry({
    kind: 'route-tasks', title: 'Мир', payload: { travelId: 7, tasks: [{ id: 'a' }, { id: 'b' }, { id: 'b' }] },
    bindings: [{ targetType: 'travel', targetId: '7', label: null, travelSlug: null, questCityId: null }],
  })]])
  progress.routeTasks = { '7:b': 'skipped', '8:a': 'done', '7:other': 'done' }
  expect(buildPassport(progress, entries, now).stamps).toHaveLength(0)
  progress.routeTasks['7:a'] = 'done'
  expect(buildPassport(progress, entries, now).stamps).toEqual([{ key: 'travel:7', label: 'Мир', day: '2026-12-20' }])
})

it('retains the first stamp offline and across sign-in, with no player data, XP or badge writes in the snapshot', () => {
  useGameProgressStore.setState({ byOwner: {} })
  const store = useGameProgressStore.getState()
  const key = 'quiz:mir'
  const first = '2026-12-20T00:00:00Z'
  rememberEntry(key, entry('place:7'))
  store.saveRound('guest', key, '1', { teamName: 'Private' })
  store.completeGame('guest', key, '1', null, first)
  store.adoptGuest('u1')
  store.completeGame('u1', key, '2', null, '2026-12-21T00:00:00Z')
  const { guest, u1 } = useGameProgressStore.getState().byOwner
  expect(guest).toBeUndefined()
  expect(buildPassport(u1, new Map([[key, readEntry(key)!]]), now).stamps)
    .toEqual([{ key: 'place:7', label: 'place:7', day: '2026-12-20' }])
  expect(toGameProgressSnapshot(u1.activities).activities).toEqual({ [key]: { ...completed(first), edition: '2' } })
})

it('only skips a detail request for the current locale and edition and preserves API bindings offline', () => {
  const [sheet] = coloringSheetActivities([{
    id: 'mir', travelId: 7, placeTitle: 'Мир', previewUrl: '/mir.webp', pdfUrl: '/mir.pdf',
  }])
  const key = gameProgressKey(sheet)
  const detail = { ...sheet, origin: 'api' as const, edition: 2 }
  rememberDetail(detail, 'ru')
  rememberEntry(key, entry('travel:old'))
  const cached = readEntry(key)
  expect(cached?.places[0].key).toBe('travel:7')
  expect(isFreshDetail(cached, detail, 'ru', 300000)).toBe(true)
  expect(isFreshDetail(cached, detail, 'pl', 300000)).toBe(false)
  expect(isFreshDetail(cached, { ...detail, edition: 3 }, 'ru', 300000)).toBe(false)
  expect(isFreshDetail(cached, detail, 'ru', 0)).toBe(false)
})
