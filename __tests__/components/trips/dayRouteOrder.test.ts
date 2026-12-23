import { dayRouteOrderScope } from '@/components/trips/planning/dayRouteOrder'
import type { RoutePoint } from '@/api/plannedTrips'

const point = (index: number, day: number): RoutePoint => ({
  id: String(index), name: 'Point' + index, type: 'custom', description: null, placeId: null,
  dayNumber: day, coordinates: [20 + index, 50],
})
it('uses a contiguous day offset and rejects interleaved days / internal transfers', () => {
  const route = [point(0,1),point(1,2),point(2,2),point(3,2),point(4,2),point(5,3)]
  expect(dayRouteOrderScope(route,2)).toEqual({offset:1,points:route.slice(1,5)})
  expect(dayRouteOrderScope(route.map((p,i) => i===2 ? {...p,dayNumber:3}:p),2)).toBeNull()
  expect(dayRouteOrderScope(route.map((p,i) => i===2 ? {...p,arrivalMode:'train' as const}:p),2)).toBeNull()
  const boundary = route.map((p,i) => i===1 ? {...p,arrivalMode:'train' as const}:p)
  expect(dayRouteOrderScope(boundary,2)?.points).toEqual(boundary.slice(1,5))
})
