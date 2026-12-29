import type { ApiQuestStep } from '@/api/questTypes'
import { serverRoute } from '@/api/external/serverRouting'
import { adaptBundle } from '@/utils/questAdapters'
import { buildQuestRouteGeometry, closeQuestRouteLoop } from '@/components/quests/questRouteGeometry'
import { normalizeQuestStepPoints } from '@/components/quests/questMapPoints'
import { resolveQuestExportDocument } from '@/components/quests/questExportTrackResolver'

jest.mock('@/api/external/serverRouting', () => ({ serverRoute: jest.fn() }))

const stop = (order: number): ApiQuestStep => ({
  id: 100 + order, order, step_id: 'stop-' + order, lat: 53 + order / 100, lng: 25,
  title: 'Stop', story: '', task: '', location: '', maps_url: '',
})
const turns = [{ lat: 53.062, lng: 25.002 }, { lat: 53.064, lng: 25.004 }]
const via = { from_step_id: 'stop-6', from_order: 6, to_step_id: 'stop-7', to_order: 7, points: turns }
const adapt = (steps: ApiQuestStep[]) => adaptBundle({
  id: 1, title: 'Walk', quest_id: 'walk', storage_key: 'walk', intro: null,
  city: { id: 1, lat: 53, lng: 25, name: 'Test' }, steps, finale: { text: '', poster_url: null, video_url: null },
}).steps
const coords = ({ lat, lng }: { lat: number; lng: number }) => ({ lat, lng })
const track = (points: { lat: number; lng: number }[]) => points.map(p => [p.lng, p.lat])
const route = jest.mocked(serverRoute)
const respond = (geometry?: number[][]) => route.mockImplementation(async points => ({
  ok: true, json: async () => ({ geometry: geometry ?? track(points), is_optimal: true, distance_m: 1843 }),
}) as Response)
const pair = (patch: Record<string, unknown> = {}) => [
  { ...stop(6), via_to_next: { ...via, ...patch } }, stop(7),
]

beforeEach(() => {
  route.mockReset()
  respond()
})

it('routes both map inputs through the ordered turns without changing steps or export waypoints', async () => {
  const raw = Array.from({ length: 9 }, (_, i) => stop(i + 1))
  const steps = adapt([{ ...stop(0), is_intro: true }, ...raw.slice(0, 5), ...pair().reverse(), ...raw.slice(7)])
  expect(steps.map(s => s.id)).toEqual(raw.map(s => s.step_id))
  const expected = [...steps.slice(0, 6), ...turns, ...steps.slice(6)].map(coords)
  for (const input of [steps, normalizeQuestStepPoints(steps)]) {
    const result = await buildQuestRouteGeometry(input)
    expect(route).toHaveBeenLastCalledWith(expected, 'foot', { signal: undefined })
    expect(result).toMatchObject({ source: 'routed', distanceM: 1843, track: track(expected) })
    const doc = resolveQuestExportDocument({ steps: input, routeTrack: result.track, routeSource: result.source })
    expect(doc.points).toHaveLength(9)
    expect(doc.track).toEqual(track(expected))
  }
})

it.each([
  { from_step_id: 'wrong' }, { to_step_id: 'wrong' }, { from_order: 2 }, { to_order: 9 },
  { points: [turns[0], { lat: '53', lng: 25 }] }, { points: [{ lat: false, lng: 25 }] },
  { points: [{ lat: 91, lng: 0 }] }, { points: [{ lat: 51, lng: 181 }] },
  { points: [{ lat: 0, lng: 0 }] }, { points: [null] }, { points: [] }, { points: 'bad' },
])('ignores the entire malformed or stale transition %j', async patch => {
  const steps = adapt(pair(patch))
  await buildQuestRouteGeometry(steps)
  expect(route.mock.calls[0][0]).toEqual(steps.map(coords))
})

it('does not retarget after deletion, duplicate id, filtering, or replacement of a stop', async () => {
  const [a, b] = pair()
  for (const steps of [adapt([a, stop(8)]), adapt([a, b, { ...stop(8), order: 7 }]), adapt([a, b, { ...stop(8), step_id: b.step_id }]),
    adapt([a, b, stop(8)]).filter(s => s.id !== 'stop-7'), adapt([a, { ...b, order: 12 }])]) {
    await buildQuestRouteGeometry(steps)
    expect(route).toHaveBeenLastCalledWith(steps.map(coords), 'foot', { signal: undefined })
  }
})

it('keeps old bundles and bicycle requests unchanged and counts loop closure in the 50 point budget', async () => {
  const old = adapt([stop(6), stop(7)])
  await buildQuestRouteGeometry(old)
  expect(route.mock.calls[0][0]).toEqual(old.map(coords))
  await buildQuestRouteGeometry(adapt(pair()), { routeMode: 'bike' })
  expect(route.mock.calls[1][0]).toEqual(old.map(coords))
  const many = adapt([...pair(), ...Array.from({ length: 46 }, (_, i) => stop(i + 8))])
  await buildQuestRouteGeometry(many)
  expect(route.mock.calls[2][0]).toHaveLength(50)
  const loop = closeQuestRouteLoop(many)
  await buildQuestRouteGeometry(loop)
  expect(route.mock.calls[3][0]).toEqual(loop.map(coords))
})

it('never promotes a missing or reversed turn to routed, even when both ends match', async () => {
  const steps = adapt(pair())
  for (const bad of [steps, [steps[0], ...turns.slice().reverse(), steps[1]]]) {
    respond(track(bad))
    const result = await buildQuestRouteGeometry(steps)
    expect(result).toMatchObject({ source: 'direct', track: track(steps) })
  }
})

it('keeps a valid next leg when the previous pair is stale', async () => {
  const turn = { lat: 53.075, lng: 25.002 }
  const [a, b] = pair({ from_order: 5 })
  const steps = adapt([a, { ...b, via_to_next: {
    from_step_id: 'stop-7', from_order: 7, to_step_id: 'stop-8', to_order: 8, points: [turn],
  } }, stop(8)])
  const result = await buildQuestRouteGeometry(steps)
  expect(result.track).toEqual(track([steps[0], steps[1], turn, steps[2]]))
})

it('distinguishes nearby turns even when consecutive game stops share a street entrance', async () => {
  const close = [turns[0], { ...turns[0], lat: 53.06215 }]
  const [a, b] = pair({ points: close })
  const steps = adapt([{ ...stop(5), lat: 53.05996 }, a, b])
  const entrance = { lat: 53.06016, lng: 25 }
  for (const body of [[close[0]], close.slice().reverse()]) {
    respond(track([entrance, ...body, steps[2]]))
    expect((await buildQuestRouteGeometry(steps)).source).toBe('direct')
  }
  respond(track([entrance, ...close, steps[2]]))
  expect((await buildQuestRouteGeometry(steps)).source).toBe('routed')
})

it('does not count a single vertex as repeated authored turns', async () => {
  const steps = adapt(pair({ points: [turns[0], turns[0]] }))
  respond(track([steps[0], turns[0], steps[1]]))
  expect((await buildQuestRouteGeometry(steps)).source).toBe('direct')
})
