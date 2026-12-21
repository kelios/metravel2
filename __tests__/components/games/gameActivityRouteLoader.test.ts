import type { ImmutableRequest } from 'expo-server'

import { gameActivityRouteMetadata, loadGameActivityRoute } from '@/components/games/gameActivityRouteLoader'
import { fetchPublicRouteJsonResponse } from '@/utils/ssr/fetchPublicRouteJson'

jest.mock('@/utils/ssr/fetchPublicRouteJson', () => ({
  ...jest.requireActual('@/utils/ssr/fetchPublicRouteJson'),
  fetchPublicRouteJsonResponse: jest.fn(),
}))
const apiMock = fetchPublicRouteJsonResponse as jest.Mock

const revision = 'games-01-ac2549851e0c'
const root = `/travel-games-media/${revision}`
const manifest = {
  schemaVersion: 1, revision, coloringIndexUrl: `${root}/coloring-index.json`, collections: [], routeTasks: [],
  quizzes: [{ id: 'poland', dataUrl: `${root}/poland.json` }],
  decks: [{ id: 'kids', dataUrl: `${root}/kids.json`, pdfUrl: `${root}/kids.pdf` }],
}
const sheets = {
  schemaVersion: 1,
  sheets: [{ id: 'nesvizh', travelId: 201, placeTitle: 'Несвижский замок', previewUrl: `${root}/nesvizh.webp`, pdfUrl: `${root}/nesvizh.pdf` }],
}
const detail = {
  slug: 'viktorina-litva', legacy_id: '', kind: 'quiz', engine: '', edition: 2, title: 'Литва', summary: '',
  content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'], language_neutral: false, audience: [],
  age_min: null, age_max: null, players_min: 1, players_max: null, situations: ['car'], minutes_min: null, minutes_max: null,
  works_offline: true, plays_aloud: false, quiet_mode: false, cover_url: null, cover_origin: '', print_url: null,
  print_locale: null, country_codes: ['LT'], published_at: null, updated_at: null,
  payload: { schemaVersion: 1, title: 'Литва', questions: [] }, bindings: [],
}

const media: Record<string, unknown> = {
  'https://metravel.by/travel-games-media/manifest.json': manifest,
  [`https://metravel.by${root}/coloring-index.json`]: sheets,
}
const mediaFetch = jest.fn(async (url: string) => {
  const body = media[url]
  return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body }
})
const document = () => ({ signal: new AbortController().signal, headers: new Headers({ accept: 'text/html' }) } as unknown as ImmutableRequest)
const loaderData = () => ({ signal: new AbortController().signal, headers: new Headers({ accept: 'application/json' }) } as unknown as ImmutableRequest)
const notInCatalog = { status: 404, ok: false, data: { detail: 'Not found.' } }

describe('activity page loader (#4272)', () => {
  const original = process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR
  const originalFetch = global.fetch
  beforeEach(() => {
    process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'true'
    apiMock.mockReset()
    mediaFetch.mockClear()
    global.fetch = mediaFetch as unknown as typeof fetch
  })
  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR
    else process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = original
    global.fetch = originalFetch
  })

  it('stays network-free in a static build and for the route template', async () => {
    await expect(loadGameActivityRoute(undefined, { slug: 'quiz-poland' })).resolves.toBeNull()
    process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'false'
    await expect(loadGameActivityRoute(document(), { slug: 'quiz-poland' })).resolves.toBeNull()
    expect(apiMock).not.toHaveBeenCalled()
    expect(mediaFetch).not.toHaveBeenCalled()
  })

  it('serves a catalog activity from the API detail without reading the manifest', async () => {
    apiMock.mockResolvedValue({ status: 200, ok: true, data: detail })
    const payload = await loadGameActivityRoute(document(), { slug: 'viktorina-litva' })
    expect(payload).toMatchObject({ kind: 'activity', activity: { id: 'viktorina-litva', origin: 'api', title: 'Литва' } })
    expect(apiMock.mock.calls[0][1]).toBe('games/activities/viktorina-litva/?lang=ru')
    expect(mediaFetch).not.toHaveBeenCalled()
  })

  it('resolves a worksheet QR document and rejects it if the public source binding disappears', async () => {
    const a4 = { url: `https://metravel.by${root}/navigator-a4.pdf`, pageCount: 2 }
    const a5 = { url: `https://metravel.by${root}/navigator-a5.pdf`, pageCount: 4 }
    const worksheet = { ...detail, slug: 'worksheet-navigator', kind: 'worksheet', title: 'Штурманский лист',
      print_url: a4.url, print_locale: 'ru', payload: { schemaVersion: 1, worksheetType: 'navigator', contentLocale: 'ru', printVariants: { a4, a5 } },
      bindings: [{ target_type: 'travel', target_id: '201', travel_slug: 'nesvizh-i-mir' }],
    }
    apiMock.mockResolvedValue({ status: 200, ok: true, data: worksheet })
    const request = document()
    await expect(loadGameActivityRoute(request, { slug: worksheet.slug })).resolves.toMatchObject({
      kind: 'activity', activity: { id: worksheet.slug, kind: 'worksheet', payload: worksheet.payload, worksOffline: false },
    })
    await expect(gameActivityRouteMetadata(request, { slug: worksheet.slug })).resolves.toMatchObject({
      alternates: { canonical: 'https://metravel.by/games/worksheet-navigator' },
    })
    expect(mediaFetch).not.toHaveBeenCalled()
    apiMock.mockResolvedValue({ status: 200, ok: true, data: { ...worksheet, bindings: [] } })
    await expect(loadGameActivityRoute(document(), { slug: worksheet.slug })).rejects.toMatchObject({ httpStatus: 404 })
  })

  it('serves a manifest-only activity when the catalog does not know the address', async () => {
    apiMock.mockResolvedValue(notInCatalog)
    await expect(loadGameActivityRoute(document(), { slug: 'quiz-poland' }))
      .resolves.toMatchObject({ kind: 'activity', activity: { id: 'quiz-poland', legacyId: 'poland', origin: 'manifest' } })
    // Лист раскраски манифеста — по индексу листов.
    await expect(loadGameActivityRoute(document(), { slug: 'raskraska-nesvizh' }))
      .resolves.toMatchObject({ kind: 'activity', activity: { id: 'raskraska-nesvizh', kind: 'coloring' } })
  })

  it('treats a reserved word as not an activity and asks no source', async () => {
    await expect(loadGameActivityRoute(loaderData(), { slug: 'museum' })).resolves.toEqual({ kind: 'not_found', slug: 'museum' })
    await expect(loadGameActivityRoute(document(), { slug: 'waiting' })).rejects.toMatchObject({ httpStatus: 404 })
    expect(apiMock).not.toHaveBeenCalled()
    expect(mediaFetch).not.toHaveBeenCalled()
  })

  it('gives category documents unique crawlable head tags and public matches', async () => {
    apiMock.mockResolvedValue({ status: 200, ok: true, data: { count: 1, results: [detail] } })
    const request = document()
    const result = await loadGameActivityRoute(request, { slug: 'car' })
    expect(result).toMatchObject({ kind: 'category', activities: [{ id: 'viktorina-litva' }, { id: 'quiz-poland' }] })
    const metadata = await gameActivityRouteMetadata(request, { slug: 'car' })
    expect(metadata).toMatchObject({
      title: 'Игры в машине для пассажиров',
      description: expect.stringContaining('Дорожные викторины'),
      alternates: { canonical: 'https://metravel.by/games/car' },
    })
    expect(metadata.robots).toBeUndefined()
    expect(apiMock).toHaveBeenCalledTimes(1)
  })

  it('includes the second catalog page in category SSR instead of dropping published games', async () => {
    apiMock.mockResolvedValueOnce({ status: 200, ok: true, data: {
      count: 101, results: Array.from({ length: 100 }, (_, index) => ({ ...detail, slug: `game-${index}` })),
    } }).mockResolvedValueOnce({ status: 200, ok: true, data: {
      count: 101, results: [{ ...detail, slug: 'road-bingo', kind: 'bingo' }],
    } })
    const payload = await loadGameActivityRoute(document(), { slug: 'car' })
    expect(payload).toMatchObject({ kind: 'category', activities: expect.arrayContaining([expect.objectContaining({ id: 'road-bingo', kind: 'bingo' })]) })
    expect(apiMock.mock.calls[1][1]).toBe('games/activities/?lang=ru&perPage=100&page=2')
  })

  it('does not index empty rubrics and links each printable sheet at its canonical address', async () => {
    apiMock.mockResolvedValue(notInCatalog)
    const metadata = await gameActivityRouteMetadata(document(), { slug: 'friends' })
    expect(metadata).toMatchObject({ robots: 'noindex, follow', alternates: { canonical: 'https://metravel.by/games/friends' } })
    const print = await loadGameActivityRoute(document(), { slug: 'print' })
    expect(print).toMatchObject({ kind: 'category', activities: [{ id: 'gorodskie-sledopyty' }, { id: 'raskraska-nesvizh' }] })
    const sheet = await gameActivityRouteMetadata(document(), { slug: 'raskraska-nesvizh' })
    expect(sheet).toMatchObject({
      alternates: { canonical: 'https://metravel.by/games/raskraska-nesvizh' },
      description: expect.stringContaining('PDF'),
    })
  })

  it('returns an explicit not-found marker to client data requests and a 404 to documents', async () => {
    apiMock.mockResolvedValue(notInCatalog)
    await expect(loadGameActivityRoute(loaderData(), { slug: 'no-such-game' })).resolves.toEqual({ kind: 'not_found', slug: 'no-such-game' })
    await expect(loadGameActivityRoute(document(), { slug: 'no-such-game' })).rejects.toMatchObject({ httpStatus: 404 })
  })

  it('does not take the manifest id for an address: /games/poland is not the quiz-poland page', async () => {
    apiMock.mockResolvedValue(notInCatalog)
    await expect(loadGameActivityRoute(loaderData(), { slug: 'poland' })).resolves.toEqual({ kind: 'not_found', slug: 'poland' })
  })

  it('does not claim «not found» when a source failed: the screen reads the data itself', async () => {
    apiMock.mockRejectedValue(Object.assign(new Error('Service Unavailable'), { httpStatus: 503 }))
    await expect(loadGameActivityRoute(document(), { slug: 'no-such-game' })).resolves.toBeNull()

    apiMock.mockResolvedValue(notInCatalog)
    global.fetch = jest.fn(async () => { throw new Error('offline') }) as unknown as typeof fetch
    await expect(loadGameActivityRoute(document(), { slug: 'quiz-poland' })).resolves.toBeNull()
  })
})
