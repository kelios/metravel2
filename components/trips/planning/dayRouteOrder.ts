import type { RoutePoint } from '@/api/plannedTrips'
import { groupRoutePointsByDay } from './routePointDays'

/** Only a contiguous numbered day can be reordered without crossing day or
 * transfer boundaries. The first/last positions stay fixed by server contract. */
export function dayRouteOrderScope(route: readonly RoutePoint[], day: number) {
  const group = groupRoutePointsByDay(route).find(item => item.dayNumber === day)
  if (!group || !group.indices.length) return null
  const indices = group.indices
  const offset = indices[0]
  if (!indices.every((index, i) => index === offset + i)) return null
  const points = indices.map(index => route[index])
  if (points.slice(1).some(point => point.arrivalMode != null)) return null
  return { offset, points }
}
