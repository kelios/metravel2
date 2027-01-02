import React from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { Platform, Text } from 'react-native'

import { keyboardGroupOf, keyboardScrollOf } from '@/__tests__/helpers/keyboardForm'
import { createQueryWrapper } from '@/__tests__/helpers/testQueryClient'
import { fetchPlacesCatalog } from '@/api/places'
import AddressSearch from '@/components/MapPage/AddressSearch'
import { CommentForm } from '@/components/travel/CommentForm'
import TripApplyForm from '@/components/trips/TripApplyForm'
import PlannerPageScrollView from '@/components/trips/planning/PlannerPageScrollView'
import RoutePointAddForm from '@/components/trips/planning/RoutePointAddForm'
import RoutePointEditForm from '@/components/trips/planning/RoutePointEditForm'
import TripCreateForm from '@/components/trips/planning/TripCreateForm'
import TripRatingPanel from '@/components/trips/planning/TripRatingPanel'
import TripReportForm from '@/components/trips/planning/TripReportForm'
import { translate as t } from '@/i18n'

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  useRouter: () => ({ push: jest.fn() }),
}))
jest.mock('@/api/places', () => ({ fetchPlacesCatalog: jest.fn() }))
jest.mock('@/api/consent', () => ({ postConsentRecord: jest.fn().mockResolvedValue(undefined) }))
jest.mock('@/hooks/usePublicTripsApi', () => ({
  useSubmitApplication: () => ({ mutate: jest.fn(), isPending: false }),
}))
jest.mock('@/hooks/usePlannedTripsApi', () => ({
  useCreateTrip: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateTripRoute: () => ({ mutate: jest.fn(), isPending: false, lease: { getScope: () => null } }),
  useSubmitTripReport: () => ({ mutate: jest.fn(), isPending: false }),
}))
jest.mock('@/hooks/useParticipantRating', () => ({
  useMyParticipantRating: () => ({ data: null, error: new Error('offline'), isError: true, isFetching: false, refetch: jest.fn() }),
  useRateParticipant: () => ({ error: null, isPending: false, mutate: jest.fn() }),
}))
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((select: (state: { userId: string }) => unknown) => select({ userId: '1' }), {
    getState: () => ({ userId: '1', isAuthenticated: true }),
  }),
  getAuthSessionGeneration: () => 0,
}))

const noop = () => undefined
const styles = new Proxy({}, { get: () => ({}) }) as never
const colors = new Proxy({}, { get: () => '#000000' }) as never
const show = (form: React.ReactElement) =>
  render(<PlannerPageScrollView>{form}</PlannerPageScrollView>, { wrapper: createQueryWrapper().Wrapper })

const trip = {
  id: 10, title: 'trip', status: 'completed', isOwner: true, report: null, route: [], organizer: { id: 1, name: 'me' },
  participants: [
    { id: 1, name: 'me', role: 'organizer', rsvp: 'going' },
    { id: 2, name: 'mate', role: 'participant', rsvp: 'going' },
  ],
} as never

/** #5557: what stands under the field is shown above the keyboard with it, on ordinary screens too. */
describe('fields of ordinary screens above the keyboard', () => {
  const os = Platform.OS
  beforeEach(() => { Platform.OS = 'android' })
  afterEach(() => { Platform.OS = os })

  it.each([
    ['trip-create-start-time', 'trip-create-time-error', '99:99'],
    ['trip-create-seats', 'trip-create-seats-error', '0'],
  ])('new trip: %s and its error', async (field, error, wrong) => {
    const view = await show(<TripCreateForm />)
    await fireEvent.changeText(view.getByTestId(field), wrong)
    await fireEvent(view.getByTestId(field), 'blur')
    const input = view.getByTestId(field)
    expect(within(keyboardGroupOf(input)).getByTestId(error)).toBeTruthy()
    expect(keyboardScrollOf(input)).toBeTruthy()
  })

  it('reply to a trip: the hint under the links', async () => {
    const view = await show(<TripApplyForm trip={{ id: 1, title: 'trip' } as never} />)
    const links = keyboardGroupOf(view.getByTestId('trip-apply-links'))
    expect(within(links).getByText(t('trips:components.trips.TripApplyForm.ssylki_pomogut_organizatoru_poznakomitsya_s__b5b89f75'))).toBeTruthy()
    expect(keyboardGroupOf(view.getByTestId('trip-apply-message'))).not.toBe(links)
  })

  it('route point: the formatting buttons stay with the description', async () => {
    const view = await show(
      <RoutePointEditForm
        {...({
          styles, colors, isMapFirst: true, editingIndex: 0, routeLength: 2, typeOptions: ['custom'], type: 'custom',
          name: 'point', lat: '1', lng: '2', description: 'text', onDescriptionChange: noop,
          booking: {}, dayNumber: '', dayChips: [], arrival: {}, error: null,
        } as unknown as React.ComponentProps<typeof RoutePointEditForm>)}
      />,
    )
    const group = keyboardGroupOf(view.getByTestId('route-builder-edit-description'))
    expect(within(group).getByTestId('route-builder-edit-description-format-toolbar')).toBeTruthy()
  })

  it('route point: the matches found on the site', async () => {
    const option = { key: 'place-1', kind: 'place', id: 1, title: 'castle', subtitle: '', description: null, coordinates: [1, 2], imageUrl: null }
    const view = await show(
      <RoutePointAddForm
        {...({
          styles, colors, pointTypes: ['place', 'custom'], type: 'place', siteQuery: 'cas', siteSearchStatus: 'ready', siteOptions: [option],
          name: '', lat: '', lng: '', description: '', onAddSitePoint: noop,
        } as unknown as React.ComponentProps<typeof RoutePointAddForm>)}
      />,
    )
    const group = keyboardGroupOf(view.getByTestId('route-builder-site-search'))
    expect(within(group).getByTestId('route-builder-site-option-place-1')).toBeTruthy()
  })

  it('address search: the hint under the field', async () => {
    const view = await show(<AddressSearch onAddressSelect={noop} placeholder="address" />)
    const input = view.getByPlaceholderText('address')
    await fireEvent.changeText(input, 'a')
    const group = keyboardGroupOf(view.getByPlaceholderText('address'))
    expect(within(group).getByText(/минимум/i)).toBeTruthy()
    expect(group.props.style).toEqual(expect.objectContaining({ width: '100%' }))
  })

  it('trip report: the found places', async () => {
    jest.mocked(fetchPlacesCatalog).mockResolvedValue({ count: 0, places: [], categoryFacets: [], countryFacets: [] } as never)
    const view = await show(<TripReportForm trip={trip} />)
    await fireEvent.changeText(view.getByTestId('trip-report-place-search'), 'castle')
    await view.findByTestId('trip-report-place-results')
    const group = keyboardGroupOf(view.getByTestId('trip-report-place-search'))
    expect(within(group).getByTestId('trip-report-place-results')).toBeTruthy()
    expect(keyboardGroupOf(view.getByTestId('trip-report-summary'))).not.toBe(group)
  })

  it('companion review: the load error', async () => {
    const view = await show(<TripRatingPanel trip={trip} />)
    const group = keyboardGroupOf(view.getByTestId('participant-review-2'))
    expect(within(group).getByTestId('participant-rating-error-2')).toBeTruthy()
  })

  it('article comment: the send button and the counter', async () => {
    const view = await show(<CommentForm onSubmit={noop} placeholder="comment" maxLength={10} />)
    await act(async () => { fireEvent.changeText(view.getByPlaceholderText('comment'), 'ten chars!') })
    const input = view.getByPlaceholderText('comment')
    const group = within(keyboardGroupOf(input))
    expect(group.getByText(/10.*10/)).toBeTruthy()
    expect(group.getAllByRole('button').length).toBeGreaterThan(0)
  })

  it('a plain scroll view is not taken for the shared one', async () => {
    const { ScrollView } = jest.requireActual('react-native')
    const view = await render(<ScrollView><Text>field</Text></ScrollView>)
    expect(() => keyboardScrollOf(view.getByText('field'))).toThrow('KeyboardFormScrollView')
  })
})
