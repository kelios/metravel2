import { huntApproachMapUrl, parseHuntApproaches } from '@/components/games/huntApproaches'
import { approachMapUrl, huntRouteFallback } from '@/components/games/huntApproach'
import { Platform } from 'react-native'

const fixture = {
  schema_version: 1,
  items: [{ detail_id: 'outside-test', latitude: 50.11, longitude: 20.12 }],
}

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
    expect(huntRouteFallback({ bindings: [{
      targetType: 'quest', targetId: 'grodno-kolozha', label: 'Коложская', questCityId: 12, travelSlug: null,
    }] })).toBe('/quests/12/grodno-kolozha')
    expect(huntRouteFallback({ bindings: null })).toBeNull()
    expect(huntRouteFallback({ bindings: [{
      targetType: 'quest', targetId: 'grodno-kolozha', label: null, questCityId: null, travelSlug: null,
    }] })).toBeNull()
  })
})

it('pins the exact same verified point on native Android using the existing HTTPS map helper', () => {
  const prior = Platform.OS
  try {
    (Platform as {OS: string}).OS = 'android'
    expect(approachMapUrl({ latitude: 50.11, longitude: 20.12 })).toBe('https://www.google.com/maps/place/50.11,20.12')
  } finally { (Platform as {OS: string}).OS = prior }
})
