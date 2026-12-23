import type { PlannedTrip } from '@/api/plannedTrips'
import type { LngLat, RouteExportInput } from '@/utils/routeExport'
import { normalizeLngLat } from '@/utils/routeExport/normalize'
import { groupRoutePointsByDay, hikeDayDate } from './routePointDays'
import { translate as i18nT } from '@/i18n'
import { formatInteger } from '@/i18n/format'

export function selectedDayExport(trip: PlannedTrip, day: number): { input: RouteExportInput; approximate: boolean } | null {
  const group = groupRoutePointsByDay(trip.route).find(row => row.dayNumber === day)
  if (!group || !group.indices.length) return null
  const indices = group.indices
  const coordinates = trip.route.map(point => normalizeLngLat(point.coordinates))
  const waypoints = indices.flatMap(index => {
    const coord = coordinates[index]
    const point = trip.route[index]
    return coord ? [{ name: point.name, description: point.description ?? undefined, coordinates: coord }] : []
  })
  if (!waypoints.length) return null

  // Split on different days, absent coordinates and non-road transfers. Never
  // connect separated groups through unselected stops.
  const runs: number[][] = []
  for (const index of indices) {
    if (!coordinates[index]) continue
    const last = runs[runs.length - 1]
    if (last && last[last.length - 1] + 1 === index && !trip.route[index].arrivalMode) last.push(index)
    else runs.push([index])
  }
  const geo = trip.routeGeometry
  const legs = trip.routeSummary?.legs
  const validLegs = geo && legs?.length && legs.every((leg, index) => {
    const [start, end] = leg.geometrySlice
    return Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end <= geo.length && end - start >= 2 &&
      start === (index === 0 ? 0 : legs[index - 1].geometrySlice[1]) &&
      Number.isInteger(leg.fromIndex) && Number.isInteger(leg.toIndex) && leg.fromIndex >= 0 &&
      leg.toIndex > leg.fromIndex && leg.toIndex < trip.route.length
  }) && legs[legs.length - 1].geometrySlice[1] === geo.length
  let approximate = false
  let hasOmittedConnection = runs.length !== 1 || waypoints.length !== indices.length
  const trackSegments: LngLat[][] = []
  for (const run of runs) {
    if (run.length < 2) { hasOmittedConnection = true; continue }
    const first = run[0]
    const last = run[run.length - 1]
    let next = first
    const selected: LngLat[][] = []
    if (validLegs && geo && legs) {
      for (const leg of legs) {
        if (leg.fromIndex !== next || leg.toIndex > last || leg.mode !== 'route' ||
            !['ors', 'preview'].includes(leg.provider)) continue
        const slice = geo.slice(...leg.geometrySlice).map(normalizeLngLat)
        if (!slice.every((point): point is LngLat => point !== null)) break
        selected.push(slice)
        next = leg.toIndex
      }
    }
    if (next === last && selected.length) trackSegments.push(...selected)
    else {
      approximate = true
      trackSegments.push(run.map(index => coordinates[index]!))
    }
  }
  const date = hikeDayDate(trip.startDate, day)
  const dayLabel = i18nT('trips:dayExport.day', { day: formatInteger(day) })
  return {
    approximate: approximate || hasOmittedConnection,
    input: {
      // Numeric prefix and ISO date survive legacy filename transliteration and truncation.
      name: `${day}-${date ? date + '-' : ''}${trip.title}`,
      description: [dayLabel, date, approximate ? i18nT('trips:dayExport.approximate') : '',
        hasOmittedConnection ? i18nT('trips:dayExport.disjoint') : ''].filter(Boolean).join('\n'),
      waypoints,
      trackSegments,
      skippedInvalidPoints: indices.length - waypoints.length,
    },
  }
}
