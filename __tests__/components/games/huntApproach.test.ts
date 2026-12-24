import { approachMapUrl, fetchHuntApproach, huntRouteFallback, parseHuntApproach } from '@/components/games/huntApproach'
import type { GameActivityBinding } from '@/components/games/gameActivity'
import { Platform } from 'react-native'
import type { HuntDetail } from '@/components/games/huntActivity'

jest.mock('@/api/apiConfig', () => ({ API_BASE_URL: 'https://example.test/api' }))
const originalFetch = global.fetch
const send = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
beforeEach(() => { global.fetch = send; send.mockReset() })
afterEach(() => { global.fetch = originalFetch; jest.useRealTimers() })

const details: HuntDetail[] = [{ id: 'outside', questStepId: 1, prompt: 'Observation', imageUrl: 'https://metravel.by/travel-games-media/test/fixture.webp' }]
const point = { detail_id: 'outside', latitude: 50.11, longitude: 20.12 }
const binding = (patch: Partial<GameActivityBinding>): GameActivityBinding => ({
  targetType: 'quest', targetId: 'fixture-route', label: 'Never use label as answer', questCityId: 3, travelSlug: null, ...patch,
})
it('strict bounded independent exterior proof; malformed or unknown becomes unavailable', () => {
  const valid = { schema_version: 1, items: [point] }
  expect(parseHuntApproach(valid, details, 'outside')).toEqual({ latitude: 50.11, longitude: 20.12 })
  expect(parseHuntApproach({ schema_version: 1, items: [] }, details, 'outside')).toBeNull()
  for (const bad of [{ ...point, latitude: true }, { ...point, longitude: '20' }, { ...point, latitude: 91 },
    { ...point, latitude: Infinity }, { ...point, detail_id: 'else' }, { ...point, answer: 'private' }]) {
    expect(parseHuntApproach({ ...valid, items: [bad] }, details, 'outside')).toBeNull()
  }
  expect(parseHuntApproach({ ...valid, items: [point, point] }, details, 'outside')).toBeNull()
})
it('canonical unique fallback does not use point/label/guessed geometry', () => {
  expect(huntRouteFallback({ bindings: [binding({})] })).toBe('/quests/3/fixture-route')
  expect(huntRouteFallback({ bindings: [binding({}), binding({ targetId: 'other-route' })] })).toBeNull()
  expect(huntRouteFallback({ bindings: [binding({ targetType: 'point' })] })).toBeNull()
  expect(huntRouteFallback({ bindings: [binding({ targetType: 'travel', travelSlug: 'actual-article' })] })).toBe('/travels/actual-article')
  expect(huntRouteFallback({ bindings: [binding({ targetType: 'travel', travelSlug: '../other' })] })).toBeNull()
})
it('fixed approached destination link includes no location origin, no target label or arbitrary URL', () => {
  const prior = Platform.OS
  let url: URL
  try {
    (Platform as {OS: string}).OS = 'web'
    url = new URL(approachMapUrl({ latitude: 50.11, longitude: 20.12 })!)
  } finally { (Platform as {OS: string}).OS = prior }
  expect(url.origin).toBe('https://www.google.com')
  expect(url.pathname).toBe('/maps/search/')
  expect(url.searchParams.get('query')).toBe('50.11,20.12')
  expect(url.searchParams.has('origin')).toBe(false)
  expect(approachMapUrl({ latitude: 100, longitude: 20 })).toBeNull()
})


const apiActivity = {
  slug: 'fixture-hunt', legacy_id: '', kind: 'hunt', engine: '', edition: 1,
  title: 'Fixture hunt', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: true,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: ['PL'],
  payload: { schemaVersion: 1, details },
  bindings: [{ target_type: 'quest', target_id: 'fixture-route', quest_city_id: 3 }],
  hunt_approaches: { schema_version: 1, items: [point] },
}
const requested = { id: 'fixture-hunt', edition: 1, contentLocale: 'ru' }
const response = (body: unknown, cache = 'private, no-store') => ({
  ok: true, headers: { get: () => cache }, json: async () => body,
} as unknown as Response)
it('requests separate current guest projection with no-store and validates edition, language and visible detail', async () => {
  send.mockResolvedValue(response(apiActivity))
  await expect(fetchHuntApproach(requested, details[0])).resolves.toEqual({
    point: { latitude: 50.11, longitude: 20.12 }, fallback: '/quests/3/fixture-route',
  })
  expect(send.mock.calls[0][0]).toBe('https://example.test/api/games/activities/fixture-hunt/?lang=ru&hunt_approaches=1')
  expect(send.mock.calls[0][1]).toMatchObject({ credentials: 'omit', cache: 'no-store', redirect: 'error' })
  expect(send).toHaveBeenCalledTimes(1)
  for (const changed of [{ edition: 2 }, { content_locale: 'pl' }, { slug: 'another-hunt' },
    { payload: { schemaVersion: 1, details: [{ ...details[0], prompt: 'Changed question' }] } },
    { payload: { schemaVersion: 1, details: [{ ...details[0], questStepId: 2 }] } }]) {
    send.mockResolvedValue(response({ ...apiActivity, ...changed }))
    await expect(fetchHuntApproach(requested, details[0])).rejects.toThrow()
  }
  send.mockResolvedValue(response(apiActivity, 'public,max-age=600'))
  await expect(fetchHuntApproach(requested, details[0])).rejects.toThrow()
})
it('missing, unknown and malformed proof elide the destination, preserving only confirmed binding', async () => {
  for (const proof of [undefined, { schema_version: 1, items: [] }, { schema_version: 2, items: [point] }]) {
    send.mockResolvedValue(response({ ...apiActivity, hunt_approaches: proof }))
    await expect(fetchHuntApproach(requested, details[0])).resolves.toEqual({ point: null, fallback: '/quests/3/fixture-route' })
  }
})

it.each(['deadline', 'cancel'] as const)('retires a stalled exterior response body after headers on %s', async mode => {
  jest.useFakeTimers()
  let bodyStarted!: () => void
  const started = new Promise<void>(resolve => { bodyStarted = resolve })
  let late!: (value: unknown) => void
  const json = jest.fn(() => new Promise<unknown>(resolve => { late = resolve; bodyStarted() }))
  send.mockResolvedValue({ ...response(null), json } as Response)
  const external = new AbortController()
  const result = fetchHuntApproach(requested, details[0], external.signal)
  const rejected = expect(result).rejects.toMatchObject({ name: mode === 'deadline' ? 'TimeoutError' : 'AbortError' })
  await started
  expect(send.mock.calls[0][1]?.signal?.aborted).toBe(false)
  if (mode === 'cancel') external.abort()
  else jest.advanceTimersByTime(6000)
  await rejected
  expect(send.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(send).toHaveBeenCalledTimes(1)
  late(apiActivity)
  await rejected
})
