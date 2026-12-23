import { parseTravelStatusDateParts, type TravelStatusEntry, type TravelStatus } from '@/stores/travelStatusStore'
import type { GuestPlanIntent } from '@/utils/guestPlanIntent'

export type TravelStatusTarget = Pick<TravelStatusEntry,
  'id' | 'title' | 'url' | 'imageUrl' | 'country' | 'city' | 'travelYear' | 'travelMonth' | 'travelMonthName'>

export type TravelStatusDialog =
  | { kind: 'closed' }
  | { kind: 'status' }
  | { kind: 'date'; date: string; error: 'required' | 'invalid' | null }

export function buildGuestPlanCommand(target: TravelStatusTarget): Omit<GuestPlanIntent, 'createdAt'> {
  return { ...target, id: String(target.id), title: target.title ?? '' }
}

export function buildTravelStatusCommand(
  target: TravelStatusTarget,
  status: TravelStatus,
  plannedDate?: string,
): Omit<TravelStatusEntry, 'addedAt'> | null {
  if (status === 'planned') {
    if (!plannedDate || !parseTravelStatusDateParts(plannedDate)) return null
    return { ...target, type: 'travel', status, plannedDate }
  }
  return { ...target, type: 'travel', status }
}

export function selectTravelStatusDialog(status: TravelStatus, plannedDate?: string): TravelStatusDialog {
  return status === 'planned'
    ? { kind: 'date', date: plannedDate ?? '', error: null }
    : { kind: 'closed' }
}

export function validateTravelStatusDialog(dialog: Extract<TravelStatusDialog, { kind: 'date' }>): TravelStatusDialog {
  if (!dialog.date) return { ...dialog, error: 'required' }
  if (!parseTravelStatusDateParts(dialog.date)) return { ...dialog, error: 'invalid' }
  return { kind: 'closed' }
}
