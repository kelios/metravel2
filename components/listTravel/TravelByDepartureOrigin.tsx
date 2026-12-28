import DepartureOriginSlot from './DepartureOriginSlot'

/**
 * #4112: /travelsby inherits a departure city from the map and has no control
 * of its own. Show the existing picker only after a city is selected, so
 * Clear all is not the only reset and an empty hub does not grow a blank row.
 */
export function TravelByDepartureOrigin({ visible }: { visible: boolean }) {
  return visible ? <DepartureOriginSlot /> : null
}
