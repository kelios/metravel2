import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'

import { ApiError } from '@/api/client'

const mockUseMyParticipantRating = jest.fn()
const mockUseRateParticipant = jest.fn()

jest.mock('@/hooks/useParticipantRating', () => ({
  useMyParticipantRating: (...args: unknown[]) => mockUseMyParticipantRating(...args),
  useRateParticipant: (...args: unknown[]) => mockUseRateParticipant(...args),
}))

jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((selector: (state: { userId: string }) => unknown) => selector({ userId: '1' }), {
    getState: () => ({ userId: '1', isAuthenticated: true }),
  }),
  getAuthSessionGeneration: () => 0,
}))

jest.mock('@/components/ui/StarRating', () => {
  const { View } = require('react-native')
  return function MockStarRating({ testID, disabled }: { testID: string; disabled?: boolean }) {
    return <View testID={testID} accessibilityState={{ disabled: Boolean(disabled) }} />
  }
})

import TripRatingPanel from '@/components/trips/planning/TripRatingPanel'
import type { PlannedTrip } from '@/api/plannedTrips'

const trip = {
  id: 10,
  status: 'completed',
  isOwner: true,
  myRsvp: null,
  participants: [
    { id: 1, name: 'Я', role: 'organizer', rsvp: 'going' },
    { id: 2, name: 'Попутчик', role: 'participant', rsvp: 'going' },
  ],
} as unknown as PlannedTrip

const makeQueryState = (overrides: Record<string, unknown> = {}) => ({
  data: null,
  error: null,
  isError: false,
  isFetching: false,
  refetch: jest.fn().mockResolvedValue(undefined),
  ...overrides,
})

beforeEach(() => {
  jest.clearAllMocks()
  mockUseMyParticipantRating.mockReturnValue(makeQueryState())
  mockUseRateParticipant.mockReturnValue({
    error: null,
    isPending: false,
    mutate: jest.fn(),
  })
})

describe('TripRatingPanel error states', () => {
  it('shows a retryable load error and retries the query', async () => {
    const refetch = jest.fn().mockResolvedValue(undefined)
    mockUseMyParticipantRating.mockReturnValue(
      makeQueryState({
        error: new ApiError(0, 'offline'),
        isError: true,
        refetch,
      }),
    )

    await render(<TripRatingPanel trip={trip} />)

    expect(screen.getByText('Не удалось загрузить сохранённую оценку.')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('participant-rating-retry-2'))
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('participant-stars-2').props.accessibilityState.disabled).toBe(true)
  })

  it('distinguishes an expired session without offering a futile retry', async () => {
    mockUseMyParticipantRating.mockReturnValue(
      makeQueryState({
        error: new ApiError(401, 'unauthorized'),
        isError: true,
      }),
    )

    await render(<TripRatingPanel trip={trip} />)

    expect(screen.getByText('Сессия истекла. Войдите в аккаунт снова.')).toBeTruthy()
    expect(screen.queryByTestId('participant-rating-retry-2')).toBeNull()
  })

  it('preserves the dirty review on failed save without false success, then confirms only on success (#4697)', async () => {
    const mutate = jest.fn()
    mockUseMyParticipantRating.mockReturnValue(makeQueryState({ data: { rating: 4, review: 'old review' } }))
    mockUseRateParticipant.mockReturnValue({ error: null, isPending: false, mutate })
    const ui = await render(<TripRatingPanel trip={trip} />)
    await fireEvent.changeText(screen.getByTestId('participant-review-2'), 'new review')
    await fireEvent.press(screen.getByText('Сохранить отзыв'))
    expect(mutate).toHaveBeenCalledTimes(1)
    mockUseRateParticipant.mockReturnValue({ error: new ApiError(503, 'synthetic failure'), isPending: false, mutate })
    await ui.rerender(<TripRatingPanel trip={{ ...trip }} />)
    expect(screen.getByTestId('participant-review-2').props.value).toBe('new review')
    expect(screen.getByText('Не удалось сохранить оценку. Повторите действие.')).toBeTruthy()
    expect(screen.queryByText('Оценка сохранена')).toBeNull()
    await fireEvent.press(screen.getByText('Сохранить отзыв'))
    expect(mutate).toHaveBeenCalledTimes(2)
    mockUseMyParticipantRating.mockReturnValue(makeQueryState({ data: { rating: 4, review: 'new review' } }))
    mockUseRateParticipant.mockReturnValue({ error: null, isPending: false, mutate })
    await act(async () => { mutate.mock.calls[1][1].onSuccess() })
    await ui.rerender(<TripRatingPanel trip={{ ...trip }} />)
    expect(screen.getByTestId('participant-review-2').props.value).toBe('new review')
    expect(screen.getByText('Оценка сохранена')).toBeTruthy()
    expect(screen.queryByText('Сохранить отзыв')).toBeNull()
  })

  it('403 actual nonparticipant cannot submit; unknown pending data is also disabled', async () => {
    const mutate = jest.fn()
    mockUseRateParticipant.mockReturnValue({ error: null, isPending: false, mutate })
    mockUseMyParticipantRating.mockReturnValue(makeQueryState({ data: undefined, isFetching: true }))
    const possibleAttendee = { ...trip, isOwner: false, myRsvp: 'declined' as const }
    const ui = await render(<TripRatingPanel trip={possibleAttendee} />)
    expect(screen.getByTestId('participant-stars-2').props.accessibilityState.disabled).toBe(true)
    mockUseMyParticipantRating.mockReturnValue(makeQueryState({ data: undefined, error: new ApiError(403, 'not a participant'), isError: true }))
    await ui.rerender(<TripRatingPanel trip={{ ...possibleAttendee }} />)
    expect(screen.getByTestId('participant-stars-2').props.accessibilityState.disabled).toBe(true)
    expect(screen.getByTestId('participant-review-2').props.editable).toBe(false)
    expect(screen.queryByText('Сохранить отзыв')).toBeNull()
    expect(mutate).not.toHaveBeenCalled()
  })

  it('allows actual report attendee that has mismatched RSVP when rating GET succeeds', async () => {
    const mutate = jest.fn()
    mockUseRateParticipant.mockReturnValue({ error: null, isPending: false, mutate })
    mockUseMyParticipantRating.mockReturnValue(makeQueryState({ data: { rating: 4, review: 'old' } }))
    await render(<TripRatingPanel trip={{ ...trip, isOwner: false, myRsvp: 'declined', participants: [{ ...trip.participants[0], role: 'participant', rsvp: 'declined' }, { ...trip.participants[1], rsvp: 'maybe' }] }} />)
    expect(screen.getByTestId('participant-stars-2').props.accessibilityState.disabled).toBe(false)
    await fireEvent.changeText(screen.getByTestId('participant-review-2'),'actual attendee')
    await fireEvent.press(screen.getByText('Сохранить отзыв'))
    expect(mutate).toHaveBeenCalledTimes(1)
    expect(mutate.mock.calls[0][0]).toMatchObject({ tripId:10,userId:2,rating:4,review:'actual attendee' })
  })

  it('keeps a failed save visible so the user can repeat the action', async () => {
    mockUseRateParticipant.mockReturnValue({
      error: new ApiError(500, 'server error'),
      isPending: false,
      mutate: jest.fn(),
    })

    await render(<TripRatingPanel trip={trip} />)

    expect(screen.getByText('Не удалось сохранить оценку. Повторите действие.')).toBeTruthy()
  })
})
