import { selectedDayExport } from '@/components/trips/planning/tripDayExportModel'
import { buildGpx, buildKml } from '@/utils/routeExport'
import type { PlannedTrip, RoutePoint } from '@/api/plannedTrips'

const point = (index: number, day: number): RoutePoint => ({
  id: String(index), name: 'Point' + index, type: 'custom', description: null, placeId: null,
  dayNumber: day, coordinates: [20 + index, 50],
})
const trip = { title: 'Fixture', startDate: '2026-07-11', route: [point(0, 1), point(1, 1), point(2, 2), point(3, 1), point(4, 1)],
  routeGeometry: null, routeSummary: null } as PlannedTrip

it('does not bridge geographically separate groups of the selected day or include other days', () => {
  const day = selectedDayExport(trip, 1)!
  expect(day.approximate).toBe(true)
  expect(day.input.trackSegments).toEqual([[[20, 50], [21, 50]], [[23, 50], [24, 50]]])
  const gpx = buildGpx(day.input)
  expect((gpx.content.match(/<trkseg>/g) ?? [])).toHaveLength(2)
  expect(gpx.content).not.toContain('Point2')
  expect(gpx.content).not.toContain('lon="22"')
  const kml = buildKml(day.input)
  expect((kml.content.match(/<LineString>/g) ?? [])).toHaveLength(2)
  expect(kml.content).not.toContain('22,50')
})

it('uses only wholly contained verified geometry legs, never divides a longer unknown leg at a guessed point', () => {
  const contiguous = {...trip, route: [point(0, 1), point(1, 1), point(2, 2), point(3, 2)],
    routeGeometry: [[20,50],[20.5,50.1],[21,50],[21,50],[22,50],[23,50]],
    routeSummary: { legs: [
      { fromIndex: 0, toIndex: 1, mode: 'route', provider: 'ors', geometrySlice: [0,3] },
      { fromIndex: 1, toIndex: 3, mode: 'route', provider: 'ors', geometrySlice: [3,6] },
    ] } } as PlannedTrip
  expect(selectedDayExport(contiguous,1)?.input.trackSegments).toEqual([[[20,50],[20.5,50.1],[21,50]]])
  expect(selectedDayExport(contiguous,1)?.approximate).toBe(false)
  expect(selectedDayExport(contiguous,2)?.input.trackSegments).toEqual([[[22,50],[23,50]]])
  expect(selectedDayExport(contiguous,2)?.approximate).toBe(true)
})
