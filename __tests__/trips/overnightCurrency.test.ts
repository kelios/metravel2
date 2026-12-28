import { updateTripRoute } from '@/api/plannedTrips'
import { mapTrip } from '@/api/plannedTripsNormalizers'
import type { RoutePoint } from '@/api/plannedTripsTypes'
import { overnightSummaryLines } from '@/components/trips/planning/routeOvernightBooking'
import { i18n } from '@/i18n'
import { overnightCosts, overnightCurrencyCodes, parseOvernightPrice } from '@/utils/overnightBooking'
import { routeAuth } from '../helpers/plannedRouteWrite'

const mockRequest = jest.fn()
const mockGet = jest.fn()
jest.mock('@/api/client', () => ({
  ...jest.requireActual('@/api/client'),
  apiClient: { request: (url: string, options: { method: string }) => options.method === 'GET'
    ? mockGet(url, options)
    : mockRequest(url, options) },
}))

const night = (price: number | null, currency?: string | null): RoutePoint => ({
  id: 'old', type: 'overnight', name: 'Night', coordinates: [22, 52], placeId: null, description: null,
  booking: { price, currency, address: null, checkinTime: null, url: null },
})
const receipt = {
  id: 47, owner: { id: 7 }, overnight_currency_codes: ['PLN', 'EUR'],
  route: { points: [{ id: 508, point_type: 'overnight', order: 1, currency: 'PLN', price: '80.00' }] },
}
const write = () => ({ ...routeAuth(47, ['PLN', 'EUR']), tripId: 47, route: [night(80, 'PLN')] })

beforeEach(() => {
  mockRequest.mockReset()
  mockGet.mockReset().mockResolvedValue({ ...receipt, route: { points: [] } })
})

test('price has two fractional digits at most, exact subtotals and distinct unknowns', () => {
  expect(parseOvernightPrice('99999999,99')).toBe(99999999.99)
  for (const invalid of [-1, 0.001, '0.023', 100000000, '1e4', Infinity]) expect(parseOvernightPrice(invalid)).toBeNull()
  expect(overnightCosts([night(0.1, 'EUR'), night(0.2, 'EUR'), night(0, 'USD'), night(0), night(null)])).toEqual({
    cents: new Map([['EUR', 30], ['USD', 0]]), missingPrice: 1, missingCurrency: 1,
  })
  expect(overnightCosts([night(80, 'ZZZ')]).missingCurrency).toBe(1)
  for (const bad of [null, ['ZZZ'], ['XXX'], [], ['eur'], ['PLN', null], ['PLN', 'PLN'], ['<b>']]) {
    expect(overnightCurrencyCodes(bad)).toBeUndefined()
  }
})

test.each(['ru', 'be', 'uk', 'pl', 'en'])('localized partial totals in %s', async locale => {
  const previous = i18n.language
  try {
    await i18n.changeLanguage(locale)
    const result = overnightSummaryLines([night(80, 'PLN'), night(120, 'PLN'), night(50, 'EUR'), night(null), night(0)])
    expect(result).toHaveLength(5)
    expect(result.slice(1, 3)).toEqual(['200 PLN', '50 EUR'])
    expect(result.join(' ')).not.toMatch(/overnight\.|{{/)
  } finally { await i18n.changeLanguage(previous) }
})

test('enabled write gets an explicit receipt and accepts renumbered ids', async () => {
  mockRequest.mockResolvedValueOnce(receipt)
  const saved = await updateTripRoute(write())
  expect(saved.overnightCurrencyCodes).toEqual(['PLN', 'EUR'])
  expect(saved.route[0]).toMatchObject({ id: '508', booking: { price: 80, currency: 'PLN' } })
  expect(JSON.parse(mockRequest.mock.calls[0][1].body)).toMatchObject({
    overnight_currency_version: 1, points: [{ currency: 'PLN', price: 80 }],
  })
})

test('disabled server preserves legacy body and blocks erasing a saved currency', async () => {
  const legacy = { ...routeAuth(47), tripId: 47, route: [night(0)] }
  mockRequest.mockResolvedValueOnce({ id: 47, owner: { id: 7 }, route: {
    points: [{ order: 1, point_type: 'overnight', price: '0.00' }],
  } })
  await updateTripRoute(legacy)
  const payload = JSON.parse(mockRequest.mock.calls[0][1].body)
  expect(Object.keys(payload)).toEqual(['points'])
  expect(payload.points[0]).not.toHaveProperty('currency')
  const saved = mapTrip({ ...receipt, overnight_currency_codes: undefined })
  expect(saved.route[0].booking?.currency).toBe('PLN')
  for (const source of [saved, { ...saved, overnightCurrencyCodes: ['EUR'] }]) {
    await expect(updateTripRoute({ ...legacy, source, route: [] })).rejects.toThrow('currency')
  }
  await expect(updateTripRoute({ ...legacy, route: [night(0, 'PLN')] })).rejects.toThrow('currency')
  expect(mockRequest).toHaveBeenCalledTimes(1)
})

test.each([400, 409])('never downgrades on refusal %s', async status => {
  mockRequest.mockRejectedValueOnce({ status })
  await expect(updateTripRoute(write())).rejects.toEqual({ status })
  expect(mockRequest).toHaveBeenCalledTimes(1)
})

test('rejects mismatched owner before dispatch and missing or incorrect wire fields after dispatch', async () => {
  const input = write()
  input.scope.owner = '8'
  await expect(updateTripRoute(input)).rejects.toThrow('owner')
  expect(mockRequest).not.toHaveBeenCalled()
  for (const invalid of [
    { ...receipt, id: 52 }, { ...receipt, owner: { id: 8 } }, { ...receipt, route: { points: [] } },
    ...[{ order: 2 }, { point_type: 'rest' }, { price: '79.99' }, { currency: 'EUR' }, { currency: undefined }]
      .map(change => ({ ...receipt, route: { points: [{ ...receipt.route.points[0], ...change }] } })),
  ]) {
    mockRequest.mockResolvedValueOnce(invalid)
    await expect(updateTripRoute(write())).rejects.toThrow()
  }
  const emptyCode = { ...write(), route: [night(80)] }
  mockRequest.mockResolvedValueOnce({ ...receipt, route: { points: [{ ...receipt.route.points[0], currency: undefined }] } })
  await expect(updateTripRoute(emptyCode)).rejects.toThrow()
  expect(JSON.parse(mockRequest.mock.calls.at(-1)?.[1].body).points[0].currency).toBeNull()
})

test('ambiguous receipt, remount and stale draft cannot erase the recorded currency', async () => {
  mockRequest.mockResolvedValueOnce({})
  await expect(updateTripRoute(write())).rejects.toThrow()
  mockGet.mockResolvedValueOnce(receipt)
  await expect(updateTripRoute({ ...write(), route: [] })).rejects.toThrow()
  expect(mockGet).toHaveBeenLastCalledWith('/trips/planned/47/', expect.objectContaining({
    method: 'GET', cache: 'no-store', scopedMutation: true,
  }))
  expect(mockRequest).toHaveBeenCalledTimes(1)
})

test('same owner and trip cannot submit overlapping replacements', async () => {
  mockRequest.mockResolvedValueOnce(receipt)
  const pending = updateTripRoute(write())
  await expect(updateTripRoute(write())).rejects.toThrow('already in progress')
  await pending
  expect(mockRequest).toHaveBeenCalledTimes(1)
})

test('existing ordered points can have gaps, replacements use consecutive orders', async () => {
  const snapshot = (first: number, second: number) => ({
    ...receipt, route: { points: [
      { ...receipt.route.points[0], id: 8, order: first },
      { ...receipt.route.points[0], id: 13, order: second },
    ] },
  })
  const source = mapTrip(snapshot(1, 4))
  const input = { ...write(), source, route: source.route }
  for (const invalid of [snapshot(4, 1), snapshot(1, 1)]) {
    mockGet.mockResolvedValueOnce(invalid)
    await expect(updateTripRoute(input)).rejects.toThrow()
  }
  expect(mockRequest).not.toHaveBeenCalled()
  mockGet.mockResolvedValueOnce(snapshot(1, 4))
  mockRequest.mockResolvedValueOnce(snapshot(1, 2))
  await updateTripRoute(input)
  expect(JSON.parse(mockRequest.mock.calls[0][1].body).points).toMatchObject([{ order: 1 }, { order: 2 }])
})
