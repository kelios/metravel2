import {
  parseTravelStatusDateParts,
  type TravelStatus,
  type TravelStatusEntry,
} from '@/stores/travelStatusStore'

export type TravelStatusCalendarDisplayEntry = Pick<
  TravelStatusEntry,
  | 'id'
  | 'status'
  | 'plannedDate'
  | 'visitedDate'
  | 'wishlistDate'
  | 'travelYear'
  | 'travelMonth'
  | 'travelMonthName'
> & {
  _fallbackCalendarDate?: string
}

export const getDateFieldForTravelStatus = (status: TravelStatus) => {
  if (status === 'visited') return 'visitedDate'
  if (status === 'wishlist') return 'wishlistDate'
  return 'plannedDate'
}

export const getExplicitTravelStatusDate = (
  entry: Pick<TravelStatusEntry, 'status' | 'plannedDate' | 'visitedDate' | 'wishlistDate'>
): string | undefined => {
  const dateField = getDateFieldForTravelStatus(entry.status)
  const value = entry[dateField]
  return parseTravelStatusDateParts(value) ? value : undefined
}
