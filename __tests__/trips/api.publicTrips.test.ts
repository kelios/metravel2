// __tests__/trips/api.publicTrips.test.ts
// Unit-тесты слоя публичных поездок. Контракт сверен с задеплоенным бэком
// (openapi /api/schema/): пагинация DRF, реальные поля PublicTripCatalog/
// TripApplication, PATCH для смены статуса заявки.

delete process.env.EXPO_PUBLIC_TRIPS_MOCK

jest.mock('@/api/client', () => ({
  apiClient: { get: jest.fn(), getPublicCatalog: jest.fn(), post: jest.fn(), patch: jest.fn() },
  ApiError: class ApiError extends Error {
    status: number
    constructor(status: number, message?: string) {
      super(message ?? String(status))
      this.status = status
      this.name = 'ApiError'
    }
  },
}))

jest.mock('@/utils/logger', () => ({
  devWarn: jest.fn(),
  devLog: jest.fn(),
  devError: jest.fn(),
}))

import { apiClient, ApiError } from '@/api/client'
import {
  cancelApplication,
  decideApplication,
  fetchPublicTrip,
  fetchPublicTrips,
  fetchTripNotifications,
  isDuplicateTripApplicationError,
  submitApplication,
} from '@/api/publicTrips'
import { MOCK_PUBLIC_TRIPS } from '@/api/publicTripsMock'

const mockGet = apiClient.get as jest.MockedFunction<typeof apiClient.get>
const mockGetPublic = apiClient.getPublicCatalog as jest.MockedFunction<typeof apiClient.getPublicCatalog>
const mockPost = apiClient.post as jest.MockedFunction<typeof apiClient.post>
const mockPatch = apiClient.patch as jest.MockedFunction<typeof apiClient.patch>

// PublicTripCatalog DTO (реальные поля BE).
const tripDto = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  owner: 5,
  // BE отдаёт профиль вложенным объектом (в openapi помечен как string).
  owner_profile: { id: 5, name: 'Аня', avatar: 'http://cdn/ann.jpg' },
  title: 'Тестовая поездка',
  description: 'desc',
  start_at: '2026-07-01T08:00:00Z',
  transport_mode: 'car',
  is_public: true,
  seats_count: 6,
  start_point_name: 'Минск',
  status: 'planned',
  catalog_status: 'open',
  going_participants_count: 2,
  available_seats: 4,
  ...overrides,
})

// DRF-пагинированный ответ.
const paged = (results: unknown[]) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
})

beforeEach(() => {
  jest.clearAllMocks()
})

describe('fetchPublicTrips — mapper', () => {
  it('maps PublicTripCatalog DTO → domain', async () => {
    mockGetPublic.mockResolvedValueOnce(paged([tripDto()]) as never)
    const trips = await fetchPublicTrips()
    expect(trips).toHaveLength(1)
    expect(trips[0]).toMatchObject({
      id: 1,
      title: 'Тестовая поездка',
      region: 'Минск',
      tripType: 'car',
      seatsTotal: 6,
      seatsTaken: 2,
      status: 'open',
      organizer: { id: 5, name: 'Аня', avatarUrl: 'http://cdn/ann.jpg' },
    })
    // #1313: каталог получает локальный календарный день, а не сырой ISO.
    const instant = new Date('2026-07-01T08:00:00Z')
    const pad = (value: number) => String(value).padStart(2, '0')
    expect(trips[0].startDate).toBe(
      `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`,
    )
    expect(trips[0].startDate).not.toContain('T')
  })

  it('keeps a legacy date-only value on its calendar day', async () => {
    mockGetPublic.mockResolvedValueOnce(paged([tripDto({ start_at: '2026-07-01' })]) as never)
    const trips = await fetchPublicTrips()
    expect(trips[0].startDate).toBe('2026-07-01')
  })

  it('leaves the start empty for an unreadable value instead of passing it through', async () => {
    mockGetPublic.mockResolvedValueOnce(paged([tripDto({ start_at: 'not-a-date' })]) as never)
    const trips = await fetchPublicTrips()
    expect(trips[0].startDate).toBe('')
  })

  it('tolerates owner_profile returned as a bare string', async () => {
    mockGetPublic.mockResolvedValueOnce(paged([tripDto({ owner_profile: 'Боря' })]) as never)
    const trips = await fetchPublicTrips()
    expect(trips[0].organizer).toMatchObject({ id: 5, name: 'Боря', avatarUrl: null })
  })

  it('derives full status when no seats available', async () => {
    mockGetPublic.mockResolvedValueOnce(
      paged([tripDto({ available_seats: 0, going_participants_count: 6 })]) as never,
    )
    const trips = await fetchPublicTrips()
    expect(trips[0].status).toBe('full')
  })

  it('hits the real /public-trips/ endpoint with pagination', async () => {
    mockGetPublic.mockResolvedValueOnce(paged([]) as never)
    await fetchPublicTrips()
    const url = mockGetPublic.mock.calls[0][0] as string
    expect(url).toContain('/public-trips/')
    expect(url).toContain('perPage=')
  })

  it('sends domain filters as server-side query params (#407)', async () => {
    mockGetPublic.mockResolvedValueOnce(paged([]) as never)
    await fetchPublicTrips({ region: 'Минск', tripType: 'car', status: 'open' })
    const url = mockGetPublic.mock.calls[0][0] as string
    expect(url).toContain('region=')
    expect(url).toContain('type=car')
    expect(url).toContain('status=open')
  })

  it('applies domain filters client-side', async () => {
    mockGetPublic.mockResolvedValueOnce(
      paged([
        tripDto({ id: 1, status: 'completed', catalog_status: 'completed' }),
        tripDto({ id: 2 }),
      ]) as never,
    )
    const trips = await fetchPublicTrips({ status: 'open' })
    expect(trips.map((t) => t.id)).toEqual([2])
  })

  it('falls back to mock on 404 in DEV', async () => {
    const prev = (globalThis as Record<string, unknown>).__DEV__
    ;(globalThis as Record<string, unknown>).__DEV__ = true
    mockGetPublic.mockRejectedValueOnce(new ApiError(404, 'not found'))
    const trips = await fetchPublicTrips()
    expect(trips.length).toBe(MOCK_PUBLIC_TRIPS.length)
    ;(globalThis as Record<string, unknown>).__DEV__ = prev
  })

  it('re-throws non-fallback errors', async () => {
    mockGetPublic.mockRejectedValueOnce(new ApiError(500, 'server error'))
    await expect(fetchPublicTrips()).rejects.toThrow()
  })
})

describe('fetchPublicTrip — post-approval reveal (#410)', () => {
  it('одобренному раскрывает место встречи (координаты пришли)', async () => {
    mockGet.mockResolvedValueOnce(
      tripDto({
        meeting_point_hidden: false,
        start_point_name: 'Минск, вокзал',
        start_lat: 53.89,
        start_lng: 27.55,
      }),
    )
    const trip = await fetchPublicTrip(6)
    expect(trip.meetingPoint).toBe('Минск, вокзал · 53.89, 27.55')
  })

  it('детальный GET идёт С токеном (skipAuth не передаётся)', async () => {
    mockGet.mockResolvedValueOnce(tripDto())
    await fetchPublicTrip(6)
    const opts = mockGet.mock.calls[0]?.[2] as { skipAuth?: boolean } | undefined
    expect(opts?.skipAuth).toBeFalsy()
  })

  it('анониму место встречи скрыто (координат нет, hidden=true)', async () => {
    mockGet.mockResolvedValueOnce(
      tripDto({
        meeting_point_hidden: true,
        start_point_name: 'Минск, вокзал',
        start_lat: null,
        start_lng: null,
      }),
    )
    const trip = await fetchPublicTrip(6)
    expect(trip.meetingPoint).toBeNull()
  })
})

describe('fetchTripNotifications — localization', () => {
  it('builds Russian status text from structured fields, not English backend body', async () => {
    mockGet.mockResolvedValueOnce(
      paged([
        {
          id: 7,
          notification_type: 'application_status_changed',
          title: 'Application approved',
          body: 'Your application to join "QA: Поездка на Браславские озёра" was approved.',
          trip: 1,
          trip_title: 'QA: Поездка на Браславские озёра',
          application: 23,
          application_status: 'approved',
          is_read: false,
          created_at: '2026-07-10T10:00:00Z',
        },
      ]) as never,
    )

    const notifications = await fetchTripNotifications()

    expect(notifications[0]).toMatchObject({
      kind: 'status_change',
      status: 'approved',
      message: 'Ваша заявка на поездку «QA: Поездка на Браславские озёра» одобрена.',
    })
    expect(notifications[0].message).not.toContain('Your application')
  })
})

describe('application status transitions', () => {
  it('detects duplicate application validation from DRF field errors', () => {
    const error = new ApiError(400, 'trip: application already exists for this trip', {
      trip: ['application already exists for this trip'],
    })

    expect(isDuplicateTripApplicationError(error)).toBe(true)
    expect(isDuplicateTripApplicationError(new ApiError(400, 'other', { trip: ['other'] }))).toBe(false)
  })

  it('submitApplication posts trip + message + platform links to /trip-applications/', async () => {
    mockPost.mockResolvedValueOnce({
      id: 10,
      trip: 1,
      trip_title: 'T',
      applicant: 0,
      applicant_profile: 'Вы',
      message: 'hi',
      telegram: 'https://t.me/me',
      status: 'new',
      created_at: '2026-06-20T00:00:00Z',
    } as never)
    const app = await submitApplication({
      tripId: 1,
      message: 'hi',
      socialLinks: ['https://t.me/me'],
    })
    expect(mockPost).toHaveBeenCalledWith('/trip-applications/', {
      trip: 1,
      message: 'hi',
      telegram: 'https://t.me/me',
    })
    expect(app.status).toBe('new')
    expect(app.tripId).toBe(1)
  })

  it('cancelApplication PATCHes status=canceled and resolves to cancelled', async () => {
    mockPatch.mockResolvedValueOnce({} as never)
    const res = await cancelApplication(10)
    expect(mockPatch).toHaveBeenCalledWith('/trip-applications/10/', { status: 'canceled' })
    expect(res.status).toBe('cancelled')
  })

  it('decideApplication PATCHes approved/rejected', async () => {
    mockPatch.mockResolvedValue({} as never)
    const approved = await decideApplication({ applicationId: 1, tripId: 1, decision: 'approve' })
    expect(mockPatch).toHaveBeenCalledWith('/trip-applications/1/', { status: 'approved' })
    expect(approved.status).toBe('approved')
    const rejected = await decideApplication({ applicationId: 2, tripId: 1, decision: 'reject' })
    expect(mockPatch).toHaveBeenCalledWith('/trip-applications/2/', { status: 'rejected' })
    expect(rejected.status).toBe('rejected')
  })
})
