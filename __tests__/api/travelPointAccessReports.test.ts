/**
 * #4357: клиент сообщений о доступе к точке статьи и редакционной очереди
 * против контракта бэкенда #4415 (travels/views_travel_point_access_reports.py).
 */

import { ApiError } from '@/api/client'
import {
  fetchTravelPointAccessCapability,
  submitTravelPointAccessReport,
  TravelPointAccessReportError,
} from '@/api/travelPointAccessReports'
import {
  fetchTravelPointAccessContext,
  fetchTravelPointAccessQueue,
  resolveTravelPointAccessReport,
} from '@/api/travelPointAccessReportQueue'

const mockRequest = jest.fn()

jest.mock('@/api/client', () => {
  const actual = jest.requireActual<typeof import('@/api/clientErrors')>('@/api/clientErrors')
  return {
    ApiError: actual.ApiError,
    apiClient: { request: (...args: unknown[]) => mockRequest(...args) },
  }
})

const apiError = (status: number) => new ApiError(status, `HTTP ${status}`)

describe('travel point access capability', () => {
  beforeEach(() => mockRequest.mockReset())

  it('reads eligible point ids for the article anonymously', async () => {
    mockRequest.mockResolvedValue({ schema_version: 1, enabled: true, travel_id: 41, point_ids: [7, 9] })

    const ids = await fetchTravelPointAccessCapability(41)

    expect([...ids]).toEqual([7, 9])
    expect(mockRequest).toHaveBeenCalledWith(
      '/travel-point-access-reports/capability/?travel_id=41',
      expect.objectContaining({ method: 'GET', skipAuth: true }),
    )
  })

  it('treats 404 (flag off, private or unknown article) as no reportable points', async () => {
    mockRequest.mockRejectedValue(apiError(404))
    await expect(fetchTravelPointAccessCapability(41)).resolves.toEqual(new Set())
  })

  it.each([
    ['another article', { schema_version: 1, enabled: true, travel_id: 42, point_ids: [7] }],
    ['disabled switch', { schema_version: 1, enabled: false, travel_id: 41, point_ids: [7] }],
    ['unknown schema', { schema_version: 2, enabled: true, travel_id: 41, point_ids: [7] }],
    ['non-numeric ids', { schema_version: 1, enabled: true, travel_id: 41, point_ids: ['7'] }],
  ])('fails closed on %s', async (_label, body) => {
    mockRequest.mockResolvedValue(body)
    await expect(fetchTravelPointAccessCapability(41)).resolves.toEqual(new Set())
  })

  it('surfaces 5xx so the action stays hidden without caching a false "off"', async () => {
    mockRequest.mockRejectedValue(apiError(503))
    await expect(fetchTravelPointAccessCapability(41)).rejects.toBeInstanceOf(ApiError)
  })
})

describe('submitTravelPointAccessReport', () => {
  beforeEach(() => mockRequest.mockReset())

  it('posts exactly the server fields: no reporter, url, text or coordinates', async () => {
    mockRequest.mockResolvedValue({ report_id: 15, status: 'pending_review' })

    await expect(submitTravelPointAccessReport({
      travelId: 41,
      pointId: 7,
      issue: 'access_unclear',
      observation: { precision: 'month', value: '2026-11' },
    })).resolves.toEqual({ reportId: 15 })

    const [endpoint, options] = mockRequest.mock.calls[0]
    expect(endpoint).toBe('/travel-point-access-reports/')
    expect(options).toEqual(expect.objectContaining({ method: 'POST', expectedStatus: 200 }))
    expect(JSON.parse(options.body)).toEqual({
      schema_version: 1,
      travel_id: 41,
      point_id: 7,
      issue: 'access_unclear',
      observed_month: '2026-11',
    })
  })

  it('sends a day as observed_on', async () => {
    mockRequest.mockResolvedValue({ report_id: 16, status: 'pending_review' })
    await submitTravelPointAccessReport({
      travelId: 41, pointId: 7, issue: 'closed', observation: { precision: 'day', value: '2026-12-20' },
    })
    expect(JSON.parse(mockRequest.mock.calls[0][1].body)).toEqual(expect.objectContaining({ observed_on: '2026-12-20' }))
    expect(JSON.parse(mockRequest.mock.calls[0][1].body)).not.toHaveProperty('observed_month')
  })

  it.each([
    [401, 'auth'],
    [404, 'not_found'],
    [429, 'rate_limited'],
    [400, 'invalid'],
    [403, 'server'],
    [500, 'server'],
    [502, 'server'],
  ])('maps HTTP %s to %s', async (status, kind) => {
    mockRequest.mockRejectedValue(apiError(status))
    const error = await submitTravelPointAccessReport({
      travelId: 41, pointId: 7, issue: 'closed', observation: { precision: 'day', value: '2026-12-20' },
    }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(TravelPointAccessReportError)
    expect((error as TravelPointAccessReportError).kind).toBe(kind)
  })

  it('maps a transport failure to network', async () => {
    mockRequest.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(submitTravelPointAccessReport({
      travelId: 41, pointId: 7, issue: 'closed', observation: { precision: 'day', value: '2026-12-20' },
    })).rejects.toMatchObject({ kind: 'network' })
  })

  it('rejects an unexpected receipt instead of claiming success', async () => {
    mockRequest.mockResolvedValue({ report_id: 15, status: 'reviewed' })
    await expect(submitTravelPointAccessReport({
      travelId: 41, pointId: 7, issue: 'closed', observation: { precision: 'day', value: '2026-12-20' },
    })).rejects.toMatchObject({ kind: 'server' })
  })
})

describe('editor queue', () => {
  beforeEach(() => mockRequest.mockReset())

  it('maps rows of the pending page', async () => {
    mockRequest.mockResolvedValue({
      count: 1,
      next_page: null,
      previous_page: null,
      results: [{
        id: 3, address_id: 7, address__travel_id: 41, issue: 'closed',
        observation_date: '2026-11-01', observation_precision: 'month', created_at: '2026-12-21T10:00:00Z',
      }],
    })

    await expect(fetchTravelPointAccessQueue(1)).resolves.toEqual({
      access: 'granted',
      count: 1,
      nextPage: null,
      previousPage: null,
      rows: [{
        id: 3, pointId: 7, travelId: 41, issue: 'closed',
        observationDate: '2026-11-01', observationPrecision: 'month', createdAt: '2026-12-21T10:00:00Z',
      }],
    })
    expect(mockRequest.mock.calls[0][0]).toBe('/editor/travel-point-access-reports/?page=1')
  })

  it.each([401, 403])('turns %s into a denied queue (role is decided by the server)', async (status) => {
    mockRequest.mockRejectedValue(apiError(status))
    await expect(fetchTravelPointAccessQueue(1)).resolves.toEqual({ access: 'denied' })
  })

  it('turns 404 into a disabled queue', async () => {
    mockRequest.mockRejectedValue(apiError(404))
    await expect(fetchTravelPointAccessQueue(1)).resolves.toEqual({ access: 'disabled' })
  })

  it('resolves with only the decision and reports an already handled row', async () => {
    mockRequest.mockResolvedValueOnce(null).mockRejectedValueOnce(apiError(404))

    await expect(resolveTravelPointAccessReport(3, 'dismissed')).resolves.toBe(true)
    await expect(resolveTravelPointAccessReport(3, 'reviewed')).resolves.toBe(false)

    expect(mockRequest.mock.calls[0][0]).toBe('/editor/travel-point-access-reports/3/resolve/')
    expect(JSON.parse(mockRequest.mock.calls[0][1].body)).toEqual({ decision: 'dismissed' })
    expect(mockRequest.mock.calls[0][1]).toEqual(expect.objectContaining({ method: 'POST', expectedStatus: 204 }))
  })

  it('reads only the title, slug and point addresses of the article for a queue row', async () => {
    mockRequest.mockResolvedValue({
      name: 'Гольшаны за один день',
      slug: 'golshany',
      travelAddress: [
        { id: 7, address: 'Замок Гольшаны', coord: '54.25,26.01' },
        { id: 'x', address: 'bad' },
        { id: 9, address: '  ' },
      ],
    })

    const context = await fetchTravelPointAccessContext(41)

    expect(mockRequest.mock.calls[0][0]).toBe('/travels/41/')
    expect(context.title).toBe('Гольшаны за один день')
    expect(context.slug).toBe('golshany')
    expect([...context.addresses]).toEqual([[7, 'Замок Гольшаны']])
  })
})
