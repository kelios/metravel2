import type { TravelAddressItem } from '@/types/types'
import { parseRouteCoordinate } from '@/utils/routeCoordinate'
import { routeTaskProgressKey, type RouteTaskStatus } from '@/utils/games/gameProgressMerge'
import type { RouteTask } from './gamesMedia'

export type RouteTaskStop = RouteTask & { stopName: string; coordinate?: string }

type ArticlePoint = Exclude<TravelAddressItem, string> & { coord?: unknown; address?: unknown }

/** Article coordinate strings are latitude,longitude. Never geocode a name or
 * fill an absent leg with zero. As in article SEO, 0,0 is the no-place marker. */
function matchedCoordinate(point: ArticlePoint): string | undefined {
  const raw = point.coord ?? point.coords
  const pair = raw != null ? (typeof raw === 'string' ? raw.split(',') : []) : [point.lat, point.lng]
  if (pair.length !== 2) return undefined
  const lat = parseRouteCoordinate(pair[0]), lng = parseRouteCoordinate(pair[1])
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return undefined
  // Canonical decimal string for the existing map provider builders.
  return `${lat},${lng}`
}

export function matchRouteTaskStops(tasks: RouteTask[], points: TravelAddressItem[] | undefined): RouteTaskStop[] {
  const stopsByPoint = new Map<number, { stopName: string; coordinate?: string }>()
  const seenPoints = new Set<number>()
  const ambiguous = new Set<number>()
  for (const point of points ?? []) {
    if (!point || typeof point !== 'object' || !Number.isSafeInteger(point.id) || point.id <= 0) continue
    if (seenPoints.has(point.id)) ambiguous.add(point.id)
    seenPoints.add(point.id)
    const address = 'address' in point && typeof point.address === 'string' ? point.address.trim() : ''
    const name = address || (typeof point.name === 'string' ? point.name.trim() : '')
    if (name && !stopsByPoint.has(point.id)) {
      const coordinate = matchedCoordinate(point)
      stopsByPoint.set(point.id, { stopName: name, ...(coordinate ? { coordinate } : {}) })
    }
  }
  const usedTasks = new Set<string>()
  const usedPoints = new Set<number>()
  return tasks.flatMap(task => {
    const stop = stopsByPoint.get(task.pointId)
    if (!stop || usedTasks.has(task.id) || usedPoints.has(task.pointId)) return []
    usedTasks.add(task.id)
    usedPoints.add(task.pointId)
    // Duplicate point identities cannot prove which coordinate is current.
    return [{ ...task, ...(ambiguous.has(task.pointId) ? { stopName: stop.stopName } : stop) }]
  })
}

/** Only currently rendered stops for this article; never unrelated stored marks. */
export function countRouteTaskStops(
  stops: readonly RouteTaskStop[], travelId: number, marks: Readonly<Record<string, RouteTaskStatus>> | undefined,
) {
  const result = { done: 0, skipped: 0, remaining: 0 }
  const usedTasks = new Set<string>(), usedPoints = new Set<number>()
  for (const stop of stops) {
    if (usedTasks.has(stop.id) || usedPoints.has(stop.pointId)) continue
    usedTasks.add(stop.id)
    usedPoints.add(stop.pointId)
    const status = marks?.[routeTaskProgressKey(travelId, stop.id)]
    if (status === 'done') result.done++
    else if (status === 'skipped') result.skipped++
    else result.remaining++
  }
  return result
}
