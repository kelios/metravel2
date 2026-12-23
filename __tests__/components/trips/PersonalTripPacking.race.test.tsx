import React from 'react'
import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import PersonalTripPacking from '@/components/trips/planning/PersonalTripPacking'
import type { TripGearItem } from '@/api/plannedTripsGear'

const mockRead = jest.fn()
const mockWrite = jest.fn()
jest.mock('@/utils/localTripPacking', () => ({
  readPersonalPacking: (...args: unknown[]) => mockRead(...args),
  writePersonalPacking: (...args: unknown[]) => mockWrite(...args),
}))
let mockCurrent = true
const scope = { owner: 'synthetic', cacheKey: 'session-A', isCurrent: () => mockCurrent, beforeFetch: () => { if (!mockCurrent) throw new Error('obsolete parent') } }
const gear: TripGearItem = { id: 1, title: 'Helmet', category: 'other', status: 'buy', sortOrder: 0 }

it('#4703 same-ID shared refetch cannot hydrate old local marks after accepted write', async () => {
  mockCurrent = true
  mockRead.mockReset()
  mockWrite.mockReset()
  let completeOldRead: (value: Set<number>) => void = () => undefined
  let completeWrite: () => void = () => undefined
  mockRead.mockResolvedValueOnce(new Set<number>())
    .mockReturnValueOnce(new Promise<Set<number>>(resolve => { completeOldRead = resolve }))
    .mockResolvedValue(new Set([1]))
  mockWrite.mockReturnValueOnce(new Promise<void>(resolve => { completeWrite = resolve }))
  const view = await render(<PersonalTripPacking owner="synthetic" parentScope={scope} tripId={99} items={[gear]} />)
  await fireEvent.press(view.getByTestId('trip-personal-packing-toggle'))
  await waitFor(() => expect(view.getByTestId('trip-personal-packing-item-1')).toBeTruthy())
  // A read already in flight from a same-ID data refresh precedes the write.
  await view.rerender(<PersonalTripPacking owner="synthetic" parentScope={scope} tripId={99} items={[{ ...gear }]} />)
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(2))
  await fireEvent.press(view.getByTestId('trip-personal-packing-item-1'))
  expect(mockWrite).toHaveBeenCalledTimes(1)
  // Another same-ID refresh during the write defers a fresh durable read.
  await view.rerender(<PersonalTripPacking owner="synthetic" parentScope={scope} tripId={99} items={[{ ...gear }]} />)
  expect(mockRead).toHaveBeenCalledTimes(2)
  await act(async () => { completeWrite() })
  await waitFor(() => expect(view.getByTestId('trip-personal-packing-item-1').props.accessibilityState.checked).toBe(true))
  await waitFor(() => expect(mockRead).toHaveBeenCalledTimes(3))
  await act(async () => { completeOldRead(new Set()) })
  expect(view.getByTestId('trip-personal-packing-item-1').props.accessibilityState.checked).toBe(true)
})


it('does not rebind a retained packing callback after the parent session is retired before rerender', async () => {
  mockCurrent = true
  mockRead.mockReset().mockResolvedValue(new Set<number>())
  mockWrite.mockReset()
  const view = await render(<PersonalTripPacking owner="synthetic" parentScope={scope} tripId={99} items={[gear]} />)
  await fireEvent.press(view.getByTestId('trip-personal-packing-toggle'))
  await waitFor(() => expect(view.getByTestId('trip-personal-packing-item-1')).toBeTruthy())
  const oldItem = view.getByTestId('trip-personal-packing-item-1')
  mockCurrent = false // verified same-owner replacement; old parent's lease is retired
  await fireEvent.press(oldItem)
  expect(mockWrite).not.toHaveBeenCalled()
})
