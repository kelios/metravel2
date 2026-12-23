import { fireEvent, render } from '@testing-library/react-native'

import type { PlannedTrip } from '@/api/plannedTrips'
import type { TripGearItem } from '@/api/plannedTripsGear'

/**
 * #1839: чеклист снаряжения принадлежит вкладке «Ещё». Тест держит две вещи
 * сразу: блок появляется там, где обещает макет, и НЕ прорастает во вкладку
 * «Маршрут» — она и без него самая тяжёлая на экране.
 *
 * Хуки чеклиста замоканы, а сам компонент — нет: проверяется размещение
 * реального блока, а не заглушки.
 */
const mockUsePlannedTrip = jest.fn()
const mockUseTripGear = jest.fn()

// The real gear access hook now validates the committed numeric organizer and
// settled credential lifetime, not a stale isOwner flag from the trip DTO.
let mockOwner: string | null = '1'
const mockAuthState = () => ({ userId: mockOwner, authReady: true, isAuthenticated: mockOwner !== null })
jest.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign((select: (state: ReturnType<typeof mockAuthState>) => unknown) => select(mockAuthState()), {
    getState: () => mockAuthState(), subscribe: () => () => {},
  }),
  getAuthSessionGeneration: () => 1,
}))
jest.mock('@/utils/authTokenStore', () => ({ getSessionWriteMark: () => 1, subscribeSessionWriteMark: () => () => {} }))

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(cb, [cb]),
  useLocalSearchParams: () => ({ id: '8001' }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}))

jest.mock('@/hooks/usePlannedTripsApi', () => ({
  usePlannedTrip: (...args: unknown[]) => mockUsePlannedTrip(...args),
  useDeletePlannedTrip: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdatePlannedTrip: () => ({ mutate: jest.fn(), isPending: false }),
  useTripRouteElevation: () => ({ data: null, isFetching: false }),
}))

jest.mock('@/hooks/useResponsive', () => ({ useResponsive: () => ({ isMobile: false }) }))

jest.mock('@/hooks/useTripGearApi', () => ({
  useTripGear: (...args: unknown[]) => mockUseTripGear(...args),
  useAddTripGearItem: () => ({ mutate: jest.fn(), error: null, isPending: false }),
  useApplyTripGearTemplate: () => ({ mutate: jest.fn(), error: null, isPending: false, isSuccess: false, data: undefined }),
  useUpdateTripGearItem: () => ({ mutate: jest.fn(), error: null, isPending: false }),
  useEditTripGearItem: () => ({ mutate: jest.fn(), error: null, isPending: false }),
  useDeleteTripGearItem: () => ({ mutate: jest.fn(), error: null, isPending: false }),
}))

jest.mock('@/components/trips/TripsPageSeo', () => ({ __esModule: true, default: () => null }))

const mockStub = (testID: string) => () => {
  const { View } = require('react-native')
  return <View testID={testID} />
}

jest.mock('@/components/trips/planning/RouteBuilder', () => mockStub('route-builder'))
jest.mock('@/components/trips/planning/TripReportForm', () => mockStub('trip-report-form'))
jest.mock('@/components/trips/planning/TripRatingPanel', () => mockStub('trip-rating-panel'))

const gearItem: TripGearItem = {
  id: 1,
  title: 'Треккинговые ботинки',
  category: 'footwear',
  status: 'owned',
  sortOrder: 0,
}

const trip: PlannedTrip = {
  id: 8001,
  slug: '8001',
  title: 'Mullerthal Trail',
  description: '',
  startDate: '2026-09-26',
  endDate: null,
  startTime: null,
  transport: 'foot',
  bikeType: null,
  visibility: 'private',
  seatsTotal: 2,
  startPoint: null,
  status: 'planning',
  organizer: { id: 1, name: 'Организатор', avatarUrl: null },
  route: [],
  routeGeometry: null,
  routeSummary: null,
  routingState: null,
  participants: [],
  coverUrl: null,
  region: '',
  publishedToCommunity: false,
  report: null,
  isOwner: true,
  myRsvp: 'going',
  createdAt: '2026-09-06T10:00:00.000Z',
}

const renderScreen = async () => {
  const PlannedTripScreen = require('@/app/(tabs)/trips/plan/[id]').default
  return await render(<PlannedTripScreen />)
}

beforeEach(() => {
  jest.clearAllMocks()
  mockOwner = '1'
  mockUsePlannedTrip.mockReturnValue({ data: trip, isLoading: false, isError: false })
  mockUseTripGear.mockReturnValue({
    data: [gearItem],
    error: null,
    isError: false,
    isLoading: false,
    isFetching: false,
    refetch: jest.fn(),
  })
})

describe('PlannedTripScreen — чеклист снаряжения (#1839)', () => {
  it('не показывает чеклист на вкладке «Маршрут»', async () => {
    const { queryByTestId, getByTestId } = await renderScreen()

    expect(getByTestId('trip-plan-panel-route')).toBeTruthy()
    expect(queryByTestId('trip-gear-checklist')).toBeNull()
  })

  it('показывает чеклист во вкладке «Ещё»', async () => {
    const { getByTestId, findByTestId } = await renderScreen()

    await fireEvent.press(getByTestId('trip-plan-tab-more'))

    expect(getByTestId('trip-plan-panel-more')).toBeTruthy()
    expect(await findByTestId('trip-gear-checklist')).toBeTruthy()
    expect(getByTestId('trip-gear-item-1')).toBeTruthy()
    expect(mockUseTripGear).toHaveBeenCalledWith(8001, true, expect.objectContaining({ owner: '1', cacheKey: expect.any(String) }))
  })

  it.each([null, '2'])('keeps stale organizer gear hidden for guest or another owner (%s)', async (owner) => {
    mockOwner = owner
    const { getByTestId, queryByTestId } = await renderScreen()
    await fireEvent.press(getByTestId('trip-plan-tab-more'))
    expect(getByTestId('trip-plan-panel-more')).toBeTruthy()
    expect(queryByTestId('trip-gear-checklist')).toBeNull()
    expect(queryByTestId('trip-gear-item-1')).toBeNull()
    expect(mockUseTripGear).not.toHaveBeenCalledWith(8001, true, expect.anything())
  })
})
