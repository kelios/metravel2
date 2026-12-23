import { buildMapTripPlanDraft } from '@/utils/mapTripPlanDraft'
import type { RoutePoint } from '@/types/route'

const points: RoutePoint[] = [
  { id: 'a', type: 'start', address: 'Kraków Główny', coordinates: { lat: 50.07, lng: 19.94 }, timestamp: 0 },
  { id: 'b', type: 'end', address: 'Wawel', coordinates: { lat: 50.05, lng: 19.93 }, timestamp: 1 },
]
it('retains the current exact ordered points and transport, rejects invalid/too many without truncating', () => {
  expect(buildMapTripPlanDraft(points, 'foot')).toMatchObject({ transport: 'foot', points: [
    { type: 'map', title: 'Kraków Główny', lat: 50.07, lng: 19.94 },
    { type: 'map', title: 'Wawel', lat: 50.05, lng: 19.93 },
  ] })
  expect(buildMapTripPlanDraft([...points, { ...points[1], coordinates: { lat: 91, lng: 0 } }], 'bike')).toBeNull()
  expect(buildMapTripPlanDraft(Array.from({ length: 41 }, () => points[0]), 'car')).toBeNull()
})
