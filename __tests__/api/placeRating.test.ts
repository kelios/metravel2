jest.mock('@/api/client', () => ({
  apiClient: { request: jest.fn() },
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

import { apiClient } from '@/api/client'
import { ratePlace, getPlaceRating } from '@/api/placeRating'

const request = apiClient.request as jest.Mock
const scope = { owner: '77', beforeFetch: jest.fn() }

const aggregate = { rating: 4.6, rating_count: 128, user_rating: 5 }

describe('placeRating API', () => {
  beforeEach(() => jest.clearAllMocks())

  it('POSTs a rating to /places/{id}/rating/ and returns the aggregate', async () => {
    request.mockResolvedValueOnce(aggregate)
    const res = await ratePlace({ placeId: '1039', rating: 5 }, scope)
    expect(request).toHaveBeenCalledWith('/places/1039/rating/', { method: 'POST', body: JSON.stringify({ rating: 5, value: 5 }), scopedMutation: true, beforeFetch: scope.beforeFetch, headers: { 'X-MeTravel-Expected-Owner': '77' } })
    expect(res).toEqual(aggregate)
  })

  it('rejects out-of-range ratings before any request', async () => {
    await expect(ratePlace({ placeId: 1, rating: 0 }, scope)).rejects.toBeInstanceOf(Error)
    await expect(ratePlace({ placeId: 1, rating: 6 }, scope)).rejects.toBeInstanceOf(Error)
    expect(request).not.toHaveBeenCalled()
  })

  it('fails closed before request on retired scope, and rejects late responses', async () => {
    let live = false
    const captured = { owner: '77', beforeFetch: () => { if (!live) throw Object.assign(new Error('retired'), { name: 'AbortError' }) } }
    await expect(ratePlace({ placeId: 1, rating: 5 }, captured)).rejects.toMatchObject({ name: 'AbortError' })
    expect(request).not.toHaveBeenCalled()
    live = true
    request.mockImplementationOnce(async () => { live = false; return aggregate })
    await expect(getPlaceRating(1, captured)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('URL-encodes the place id in the path', async () => {
    request.mockResolvedValueOnce(aggregate)
    await ratePlace({ placeId: 'a/b 1', rating: 3 }, scope)
    expect(request).toHaveBeenCalledWith('/places/a%2Fb%201/rating/', expect.objectContaining({ body: JSON.stringify({ rating: 3, value: 3 }) }))
  })

  it('normalizes the #986 field names ({value,count,userValue}) to the FE shape', async () => {
    request.mockResolvedValueOnce({ value: 4.2, count: 7, userValue: 4 })
    await expect(getPlaceRating(1039, scope)).resolves.toEqual({
      rating: 4.2,
      rating_count: 7,
      user_rating: 4,
    })
  })

  it('GETs the aggregate + user rating from /places/{id}/rating/', async () => {
    request.mockResolvedValueOnce(aggregate)
    const res = await getPlaceRating(1039, scope)
    expect(request).toHaveBeenCalledWith('/places/1039/rating/', expect.objectContaining({ method: 'GET', scopedMutation: true, beforeFetch: scope.beforeFetch, headers: { 'X-MeTravel-Expected-Owner': '77' } }))
    expect(res).toEqual(aggregate)
  })
})
