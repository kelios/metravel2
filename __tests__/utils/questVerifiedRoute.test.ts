import { parseVerifiedQuestRoute } from '@/utils/parseVerifiedQuestRoute'
import { adaptMeta } from '@/utils/questAdapters'
import { reconcilePublishedQuestRows } from '@/components/quests/runtime/questPublishedCatalogRows'
import {
  hasQuestRouteFilters, matchesVerifiedQuestRoute, EMPTY_QUEST_ROUTE_FILTERS,
  type VerifiedQuestRoute, type QuestRouteFilters,
} from '@/utils/verifiedQuestRoute'
import { verifiedRouteFacts } from '@/utils/questVerifiedRoute'

const walkRow = {
  distance_m: 1400,
  mode: 'walk',
  source_kind: 'survey',
  checked_on: '2026-12-23',
  scope: 'full_numbered_route',
  route_revision: '7',
  stairs: true,
  steep_slope: null,
  step_free: null,
}

const bikeRow = {
  ...walkRow,
  distance_m: 39000,
  mode: 'bike',
  source_kind: 'verified_trace',
  route_revision: '8',
  stairs: null,
  steep_slope: false,
  step_free: true,
}

function route(row: unknown): VerifiedQuestRoute {
  const parsed = parseVerifiedQuestRoute(row)
  if (!parsed) throw new Error('fixture was rejected')
  return parsed
}

function filter(patch: Partial<QuestRouteFilters>): QuestRouteFilters {
  return { ...EMPTY_QUEST_ROUTE_FILTERS, ...patch }
}

const catalog = [
  { id: 'walk', verifiedRoute: route(walkRow) },
  { id: 'bike', verifiedRoute: route(bikeRow) },
  { id: 'unknown', verifiedRoute: null },
]

function applyVerifiedRouteFilter<T extends { verifiedRoute?: VerifiedQuestRoute | null }>(rows: T[], filters: QuestRouteFilters): T[] {
  return hasQuestRouteFilters(filters) ? rows.filter(row => matchesVerifiedQuestRoute(row.verifiedRoute, filters)) : rows
}

describe('verified quest route', () => {
  it('parses the synthetic walk and bike proofs and rejects private or empty facts', () => {
    expect(route(walkRow)).toMatchObject({ distance_m: 1400, mode: 'walk', stairs: true, steep_slope: null, step_free: null })
    expect(route(bikeRow)).toMatchObject({ distance_m: 39000, mode: 'bike', steep_slope: false, step_free: true, stairs: null })
    expect(parseVerifiedQuestRoute(null)).toBeNull()
    expect(parseVerifiedQuestRoute(undefined)).toBeUndefined()
    expect(parseVerifiedQuestRoute({ ...walkRow, evidence_note: 'Synthetic private proof' })).toBeUndefined()
    expect(parseVerifiedQuestRoute({ ...walkRow, distance_m: null, stairs: null })).toBeUndefined()
  })

  it('shows only confirmed facts and does not turn a null obstacle into accessibility', () => {
    const walk = verifiedRouteFacts(route(walkRow)).join(' · ')
    const bike = verifiedRouteFacts(route(bikeRow)).join(' · ')
    expect(walk).toContain('1')
    expect(walk).not.toContain('1400')
    expect(walk).toMatch(/Пешком|On foot|Пешшу|Пішки|Pieszo/)
    expect(walk).toMatch(/лестниц|stairs|лесвіц|сход|schod/i)
    expect(walk).not.toMatch(/уклон|slope|ўхіл|схил|nachylen|ступен|step|прыступ|східц|stopn/i)
    expect(bike).toContain('39')
    expect(bike).toMatch(/велосипед|bicycle|веласіпед|rower/i)
    expect(bike).toMatch(/уклон|slope|ўхіл|схил|nachylen/i)
    expect(bike).toMatch(/ступен|step|прыступ|східц|stopn/i)
    expect(bike).not.toMatch(/лестниц|stairs|лесвіц|сход(?!ц)|schod/i)
    const distanceOnly = verifiedRouteFacts(route({ ...walkRow, stairs: null }))
    expect(distanceOnly).toHaveLength(1)
    expect(distanceOnly[0]).not.toMatch(/лестниц|stairs|уклон|slope|ступен|step|доступ|access/i)
  })

  it('excludes unknown length and obstacles from a strict filter', () => {
    expect(applyVerifiedRouteFilter(catalog, filter({ length: 5000 })).map(item => item.id)).toEqual(['walk'])
    expect(applyVerifiedRouteFilter(catalog, filter({ length: 'long' })).map(item => item.id)).toEqual(['bike'])
    expect(applyVerifiedRouteFilter(catalog, filter({ mode: 'bike' })).map(item => item.id)).toEqual(['bike'])
    expect(applyVerifiedRouteFilter(catalog, filter({ stairs: 'yes' })).map(item => item.id)).toEqual(['walk'])
    expect(applyVerifiedRouteFilter(catalog, filter({ stairs: 'no' })).map(item => item.id)).toEqual([])
    expect(applyVerifiedRouteFilter(catalog, filter({ steepSlope: 'no', stepFree: 'yes' })).map(item => item.id)).toEqual(['bike'])
    expect(applyVerifiedRouteFilter(catalog, filter({ length: 'long', mode: 'walk' }))).toEqual([])
    expect(applyVerifiedRouteFilter(catalog, EMPTY_QUEST_ROUTE_FILTERS)).toBe(catalog)
  })

  it('never promotes stale proof in ordinary published rows or metadata, and retains counters', () => {
    const published = [{ quest_id: 'walk', title: 'Walk' }] as never
    const live = [{ quest_id: 'walk', title: 'Fresh', verified_route: walkRow, completions_count: 3 }] as never
    expect(reconcilePublishedQuestRows(published, live)[0]).toMatchObject({ title: 'Walk', completions_count: 3 })
    expect(reconcilePublishedQuestRows(published, live)[0]).not.toHaveProperty('verified_route')
    const legacy = [{ quest_id: 'walk', title: 'Fresh', completions_count: 1 }] as never
    expect(reconcilePublishedQuestRows(published, legacy)[0]).not.toHaveProperty('verified_route')
    expect(adaptMeta({
      id: 1, quest_id: 'walk', title: 'Walk', points: 4, city_id: '12', city_name: 'Гродно',
      lat: 53.6, lng: 23.8, duration_min: 40, difficulty: 'easy', tags: [], pet_friendly: false, cover_url: null,
      verified_route: bikeRow,
    } as never).verifiedRoute).toBeUndefined()
  })
})
