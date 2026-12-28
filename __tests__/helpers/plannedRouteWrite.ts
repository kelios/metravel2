import type { RouteWrite } from '@/api/plannedTripRouteWrite'

export const routeAuth = (id: number, codes?: string[]): Pick<RouteWrite, 'scope' | 'source' | 'session'> => ({
  session: { owner: '7', beforeFetch: jest.fn(), isCurrent: () => true },
  scope: { owner: '7', beforeFetch: jest.fn(), isCurrent: () => true },
  source: { id, organizer: { id: 7, name: 'Owner', avatarUrl: null }, route: [], overnightCurrencyCodes: codes },
})

export const routeTransport = (put: jest.Mock) => ({
  request: async (url: string, options: { method: string; body: string; headers: unknown; scopedMutation: boolean; beforeFetch: () => void }) => {
    if (options.method === 'GET') return { id: 47, owner: { id: 7 }, overnight_currency_codes: ['PLN'], route: { points: [] } }
    expect(options.method).toBe('PUT')
    expect(options.scopedMutation).toBe(true)
    expect(options.headers).toEqual({ 'X-MeTravel-Expected-Owner': '7' })
    options.beforeFetch()
    const body = JSON.parse(options.body)
    const result = await put(url, body)
    return {
      ...result,
      ...(body.overnight_currency_version ? { overnight_currency_codes: ['PLN'] } : {}),
      route: { points: body.points.map((point: object, i: number) => ({ ...point, id: i + 1 })) },
    }
  },
})
