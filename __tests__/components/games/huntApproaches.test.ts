import { fetchHuntApproaches } from '@/components/games/gameActivityApi'
import { huntApproachMapUrl, huntQuestRoute, parseHuntApproaches } from '@/components/games/huntApproaches'

const mockGet = jest.fn()

jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }))

const fixture = {
  schema_version: 1,
  items: [{ detail_id: 'outside-test', latitude: 50.11, longitude: 20.12 }],
}

beforeEach(() => {
  mockGet.mockReset()
})

describe('parseHuntApproaches', () => {
  it('keeps the synthetic exterior fixture and an explicit empty list', () => {
    expect(parseHuntApproaches(fixture)).toEqual([{ detailId: 'outside-test', latitude: 50.11, longitude: 20.12 }])
    expect(parseHuntApproaches({ schema_version: 1, items: [] })).toEqual([])
  })

  it('fails closed on a missing field, a spoiler key, or a point that is not a coordinate', () => {
    expect(parseHuntApproaches(undefined)).toBeNull()
    expect(parseHuntApproaches({ schema_version: 1, items: [], note: 'private' })).toBeNull()
    expect(parseHuntApproaches({
      schema_version: 1,
      items: [{ detail_id: 'outside-test', latitude: 50.11, longitude: 20.12, answer: 'wall' }],
    })).toBeNull()
    expect(parseHuntApproaches({
      schema_version: 1,
      items: [{ detail_id: 'outside-test', latitude: 50.1, longitude: 20.1 }],
    })?.[0]).toEqual({ detailId: 'outside-test', latitude: 50.1, longitude: 20.1 })
    expect(parseHuntApproaches({
      schema_version: 1,
      items: [{ detail_id: 'outside-test', latitude: Number.NaN, longitude: 20.12 }],
    })).toBeNull()
    expect(parseHuntApproaches({
      schema_version: 2,
      items: fixture.items,
    })).toBeNull()
  })
})

describe('hunt approach link', () => {
  it('pins the verified point over HTTPS and does not build a route from the device', () => {
    const url = huntApproachMapUrl(50.11, 20.12)
    expect(url).toMatch(/^https:\/\//)
    expect(url).toContain('50.11')
    expect(url).toContain('20.12')
    expect(url).not.toMatch(/yandexnavi:|geo:/)
  })

  it('uses the bound quest and does not invent a route', () => {
    expect(huntQuestRoute([{
      targetType: 'quest', targetId: 'grodno-kolozha', label: 'Коложская', questCityId: 12, travelSlug: null,
    }])).toEqual({ href: '/quests/12/grodno-kolozha', title: 'Коложская' })
    expect(huntQuestRoute(null)).toBeNull()
    expect(huntQuestRoute([{
      targetType: 'quest', targetId: 'grodno-kolozha', label: null, questCityId: null, travelSlug: null,
    }])).toBeNull()
  })
})

describe('fetchHuntApproaches', () => {
  it('asks for the opt-in field and does not require a session', async () => {
    mockGet.mockResolvedValue({ hunt_approaches: { schema_version: 1, items: [] } })
    await expect(fetchHuntApproaches('hunt-grodno-kolozha', 'ru')).resolves.toEqual({
      hunt_approaches: { schema_version: 1, items: [] },
    })
    expect(mockGet).toHaveBeenCalledWith(
      '/games/activities/hunt-grodno-kolozha/?lang=ru&hunt_approaches=1',
      expect.any(Number),
      expect.objectContaining({ skipAuth: true }),
    )
  })
})
