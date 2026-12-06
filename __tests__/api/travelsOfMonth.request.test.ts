import { fetchTravelsOfMonth } from '@/api/map'
import { fetchPublicWithSession } from '@/api/publicFetchWithSession'

jest.mock('@/api/publicFetchWithSession', () => ({ fetchPublicWithSession: jest.fn() }))

it('puts the country in the showcase request and leaves the global request unscoped', async () => {
  const request = jest.mocked(fetchPublicWithSession)
  request.mockResolvedValue({ ok: true, json: async () => [], text: async () => '[]' } as Response)
  const signal = new AbortController().signal

  await fetchTravelsOfMonth({ countryId: 3, limit: 6, signal, throwOnError: true })
  await fetchTravelsOfMonth({ limit: 6, signal, throwOnError: true })

  const [regional, global] = request.mock.calls.map(([url]) => new URL(url))
  expect(regional.pathname).toBe(global.pathname)
  expect(regional.pathname).toMatch(/\/travels\/of-month\/$/)
  expect(JSON.parse(regional.searchParams.get('where')!)).toEqual({ countries: [3] })
  expect(regional.searchParams.get('perPage')).toBe('6')
  expect(global.searchParams.has('where')).toBe(false)
  expect(global.searchParams.get('perPage')).toBe('6')
  expect(request.mock.calls.every(([, options]) => options?.signal === signal)).toBe(true)
})
