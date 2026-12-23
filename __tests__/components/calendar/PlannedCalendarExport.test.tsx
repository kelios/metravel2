import React from 'react'
import { Platform } from 'react-native'
import { fireEvent, render, waitFor } from '@testing-library/react-native'
import PlannedCalendarExport from '@/components/screens/calendar/PlannedCalendarExport'
import { buildPlannedCalendarIcs } from '@/utils/plannedCalendarIcs'
import type { TravelStatusEntry } from '@/stores/travelStatusStore'

let mockCurrent = true
const mockDownload = jest.fn((..._args: unknown[]) => true)
jest.mock('@/utils/settingsOwnerScope', () => ({
  captureSettingsOwnerScope: () => ({ isCurrent: () => mockCurrent }),
}))
jest.mock('@/utils/downloadUrlOnWeb', () => ({ downloadBlobOnWeb: (...args: unknown[]) => mockDownload(...args) }))

const entry = (id: number, plannedDate?: string, extra?: Partial<TravelStatusEntry>): TravelStatusEntry => ({
  id, plannedDate, title: `Trip ${id}`, url: '/travels/test', addedAt: 0, status: 'planned', type: 'travel', ...extra,
})
const entries = [entry(1, '2028-02-29'), entry(2, undefined, { travelYear: '2028', travelMonth: '2' }), entry(3, '2028-03-05')]
const now = new Date('2027-01-01T12:00:00Z')

it('#4646 exports selected confirmed all-day plans only, excludes missing/invalid/fallback dates and escapes ICS injection', () => {
  const ics = buildPlannedCalendarIcs([...entries, entry(4, '2028-02-30'), entry(5, '2028-02-28', { status: 'visited' })],
    new Set(['1', '2', '4', '5']), now)!
  expect(ics).toContain('DTSTART;VALUE=DATE:20280229')
  expect(ics).toContain('DTEND;VALUE=DATE:20280301')
  expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1)
  expect(ics).not.toContain('Trip 2')
  expect(ics).not.toContain('Trip 3')
  expect(buildPlannedCalendarIcs(entries, new Set(['2']), now)).toBeNull()
  const safe = buildPlannedCalendarIcs([entry(1, '2028-12-31', { title: 'test\rBEGIN:VEVENT' })], new Set(['1']), now)!
  expect(safe.match(/\r\nBEGIN:VEVENT/g)).toHaveLength(1)
  expect(safe).toContain('DTEND;VALUE=DATE:20290101')
  expect(safe).toContain('SUMMARY:test\\nBEGIN:VEVENT')
  expect(buildPlannedCalendarIcs(entries, new Set(['1', '3']), now)?.match(/BEGIN:VEVENT/g)).toHaveLength(2)
})

it('#4646 allows explicit selection only, blocks stale owner, and downloads one local file for the current owner', async () => {
  const old = Platform.OS
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' })
  mockCurrent = true
  mockDownload.mockClear()
  const view = await render(<PlannedCalendarExport key="synthetic-a" owner="synthetic-a" entries={entries} />)
  try {
    expect(mockDownload).not.toHaveBeenCalled()
    await fireEvent.press(view.getByTestId('calendar-export-select'))
    expect(view.queryByTestId('calendar-export-2')).toBeNull()
    await fireEvent.press(view.getByTestId('calendar-export-1'))
    expect(view.getByTestId('calendar-export-1').props.accessibilityState.checked).toBe(true)
    mockCurrent = false
    await fireEvent.press(view.getByTestId('calendar-export-download'))
    expect(mockDownload).not.toHaveBeenCalled()
    mockCurrent = true
    await view.rerender(<PlannedCalendarExport key="synthetic-b" owner="synthetic-b" entries={entries} />)
    expect(view.queryByTestId('calendar-export-download')).toBeNull()
    await fireEvent.press(view.getByTestId('calendar-export-select'))
    expect(view.getByTestId('calendar-export-1').props.accessibilityState.checked).toBe(false)
    await fireEvent.press(view.getByTestId('calendar-export-3'))
    await fireEvent.press(view.getByTestId('calendar-export-download'))
    await waitFor(() => expect(mockDownload).toHaveBeenCalledTimes(1))
    expect(mockDownload).toHaveBeenCalledWith(expect.objectContaining({ type: 'text/calendar;charset=utf-8' }), 'metravel-planned-trips.ics')
  } finally { await view.unmount(); Object.defineProperty(Platform, 'OS', { configurable: true, value: old }) }
})
