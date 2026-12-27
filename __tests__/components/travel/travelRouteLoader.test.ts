import type { ImmutableRequest } from 'expo-server'
import { loadTravelRoute, projectTravelLoaderPayload, renderCalendarDate, resolveTravelLoaderSegment } from '@/components/travel/details/travelRouteLoader'
import { travelArticleWhen } from '@/utils/travelArticleWhen'
import { setResponseHeaders } from 'expo-server'
import { getTravelGoogleRouteMode } from '@/utils/travelNavigatorLinks'

import { generateMetadata } from '@/app/(tabs)/travels/[param].web'

jest.mock('@/components/travel/details/TravelDetailsContainer', () => () => null)
jest.mock('@/components/travel/details/TravelLoaderScreen.web', () => () => null)

jest.mock('expo-server', () => ({ setResponseHeaders: jest.fn() }))

const request = (signal = new AbortController().signal) => ({ signal } as ImmutableRequest)
const article = {
  id: 42, slug: 'demo', name: 'Путешествие', publish: 1, moderation: 1,
  description: '<p>Legacy body</p>', gallery: [],
  rich_text: { description: { safe_html: '<p>Canonical body</p>', plain_text: 'Canonical body' } },
}
const graph = { schema_version: 2, state: 'available', locale: 'ru', view: 'travel', travel_id: 42,
  publication_id: 'a'.repeat(64), corpus_revision: 'b'.repeat(64), source_revision: 'c'.repeat(64), content_revision: 'd'.repeat(64),
  quests: [], related: [{ path: '/travels/another', name: 'Another article' }] }

describe('travel route loader', () => {
  const oldEnv = { api: process.env.EXPO_PUBLIC_API_URL, ssr: process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR, internalApi: process.env.SSR_API_ORIGIN }
  const oldFetch = global.fetch
  const fetchMock = jest.fn()

  beforeEach(() => {
    jest.useFakeTimers()
    process.env.EXPO_PUBLIC_API_URL = 'http://localhost:8000'
    process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'true'
    delete process.env.SSR_API_ORIGIN
    global.fetch = fetchMock
    jest.mocked(setResponseHeaders).mockClear()
    fetchMock.mockReset().mockImplementation(async (url: string) => ({ ok: true, status: 200,
      json: async () => url.includes('/quests/web/discovery/') ? graph : article }))
  })

  afterEach(() => {
    global.fetch = oldFetch
    if (oldEnv.api === undefined) delete process.env.EXPO_PUBLIC_API_URL
    else process.env.EXPO_PUBLIC_API_URL = oldEnv.api
    if (oldEnv.ssr === undefined) delete process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR
    else process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = oldEnv.ssr
    if (oldEnv.internalApi === undefined) delete process.env.SSR_API_ORIGIN
    else process.env.SSR_API_ORIGIN = oldEnv.internalApi
    jest.useRealTimers()
  })

  it('keeps static shell generation and the rollout-off path network free', async () => {
    await expect(loadTravelRoute(undefined, { param: '[param]' })).resolves.toBeNull()
    process.env.EXPO_PUBLIC_WEB_RUNTIME_SSR = 'false'
    await expect(loadTravelRoute(request(), { param: 'demo' })).resolves.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fetches one detail and one bounded discovery read for both wrappers, anonymously, and releases timeouts', async () => {
    const signal = new AbortController().signal
    const [first, second] = await Promise.all([
      loadTravelRoute(request(signal), { param: 'demo' }),
      loadTravelRoute(request(signal), { param: 'demo' }),
    ])
    expect(first).toBe(second)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:8000/api/travels/by-slug/demo/', expect.objectContaining({
      credentials: 'omit', headers: { Accept: 'application/json', 'X-Metravel-Render': 'ssr' },
    }))
    expect(fetchMock.mock.calls[1][0]).toBe('http://localhost:8000/api/quests/web/discovery/?lang=ru&view=travel&travel_id=42')
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).not.toMatch(/\/view\//)
      expect(init.method ?? 'GET').toBe('GET')
      expect(init.credentials).toBe('omit')
      expect(init.headers).toMatchObject({ 'X-Metravel-Render': 'ssr' })
    }
    expect(first?.linkGraph).toEqual(graph)
    expect(setResponseHeaders).toHaveBeenCalledWith({ 'X-Metravel-Travel-Graph-State': 'available' })
    expect(jest.getTimerCount()).toBe(0)
  })

  it('supplies author SEO title in the server document projection before any JS (#4226)', async () => {
    const seo_title = 'Озеро Глубокое: «к берегу» & <озеро>'
    const name = 'Озеро Глубокое. Одно из самых прозрачных озёр в Беларуси.'
    const slug = 'ozero-glubokoe-samoe-prozrachnoe-ozero-v-belarusi'
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true, status: 200, json: async () => url.includes('/quests/web/discovery/')
        ? [] : { ...article, id: 169, name, slug, seo_title },
    }))
    const sameRequest = request()
    const beforeJs = await generateMetadata(sameRequest, { param: slug })
    expect(beforeJs).toMatchObject({
      title: seo_title,
      openGraph: { title: seo_title, images: [{ alt: name }] },
      twitter: { title: seo_title },
    })
    const payload = await loadTravelRoute(sameRequest, { param: slug })
    expect(payload?.travel).toMatchObject({ name, seo_title })
    expect(fetchMock.mock.calls.filter(([url]) => url.includes('/api/travels/'))).toHaveLength(1)
  })

  it('keeps marker identity but never includes editorial captions in shared loader JSON', () => {
    const point = {
      id: 15661,
      address: 'Плотина Букувка',
      coord: '50.72423,15.94816',
      place_description: 'Public once; privacy can change.',
      place_description_translations: { pl: 'Opis' },
    }
    const projected = projectTravelLoaderPayload({ ...article, travelAddress: [point] }, 'demo')
    expect(projected.travel.travelAddress).toEqual([
      { id: point.id, address: point.address, coord: point.coord },
    ])
    expect(JSON.stringify(projected)).not.toContain('Public once')
    expect(point).toHaveProperty('place_description')
  })

  it('carries article catalog IDs through the initial server response for #3592', async () => {
    const categorized = {
      ...article,
      categories: [20, 2, 22],
      transports: [16],
      travelAddress: [{ id: 700, coord: '49.6358750,6.1755778', categories: [2] }],
    }
    fetchMock.mockImplementation(async (url: string) => ({ ok: true, status: 200,
      json: async () => url.includes('/quests/web/discovery/') ? graph : categorized }))
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(payload?.travel).toHaveProperty('categories', [20, 2, 22])
    expect(payload?.travel).not.toHaveProperty('transports')
    expect(payload?.travel.travelAddress).toEqual(categorized.travelAddress)

    const serialized = JSON.parse(JSON.stringify(payload)) as { travel: { categories?: number[] } }
    const filters = {
      categories: [{ id: 2, name: 'Поход' }, { id: 20, name: 'Самостоятельное путешествие' },
        { id: 22, name: 'Треккинг' }],
      quick_filters: [{ id: 'walking', where: { categories: [2, 21, 22] } }],
    }
    expect(getTravelGoogleRouteMode(serialized.travel.categories, filters)).toBe('walking')
    expect(getTravelGoogleRouteMode([20], filters)).toBe('driving')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('projects only the supported practical facts into SSR and hydration data', () => {
    const transportIds = [null, 16, '1', { id: 1 }]
    const castle = projectTravelLoaderPayload({ ...article, id: 335, transports: transportIds }, 'castle')
    expect(castle.articlePracticalDetails).toEqual({ byCar: true })
    expect(castle.travel).not.toHaveProperty('transports')
    expect(projectTravelLoaderPayload({ ...article, id: 334, transports: [16] }, 'castle'))
      .not.toHaveProperty('articlePracticalDetails')
    expect(projectTravelLoaderPayload({ ...article, transports: [1] }, 'other'))
      .not.toHaveProperty('articlePracticalDetails')

    const sourceUrl = 'https://zzm.krakow.pl/pl/'
    const description = { safe_html: `<a href="${sourceUrl}">Информация о парках</a>` }
    const parks = projectTravelLoaderPayload({ ...article, id: 737, rich_text: { description } }, 'parks')
    expect(parks.articlePracticalDetails).toEqual({ byCar: false, sourceUrl })
    expect(projectTravelLoaderPayload({ ...article, id: 737, description: description.safe_html }, 'parks'))
      .not.toHaveProperty('articlePracticalDetails')
  })

  it('preserves public country ids for SSR without misaligning a bad pair', () => {
    expect(projectTravelLoaderPayload({ ...article, countries: [160] }, 'demo').travel.countries).toEqual([160])
    expect(projectTravelLoaderPayload({ ...article, countries: [null, 160] }, 'demo').travel.countries).toBeUndefined()
  })

  it('does not project malformed category IDs or infer them from point data', () => {
    expect(projectTravelLoaderPayload({
      ...article, categories: [2, '21', 0, 2, {}, null, 2.5, 22],
    }, 'demo').travel).toHaveProperty('categories', [2, 22])
    expect(projectTravelLoaderPayload({ ...article, categories: [] }, 'demo').travel)
      .toHaveProperty('categories', [])
    for (const raw of [article, { ...article, categories: ['22', 0, null] },
      { ...article, categories: { id: 22 } },
      { ...article, travelAddress: [{ id: 7, name: 'Hiking', categories: [22] }] }]) {
      expect(projectTravelLoaderPayload(raw, 'demo').travel).not.toHaveProperty('categories')
    }
  })

  it('stamps the Minsk calendar day of the render for date-dependent lines (#3563)', async () => {
    fetchMock.mockImplementation(async (url: string) => ({ ok: true, status: 200,
      json: async () => url.includes('/quests/web/discovery/') ? graph : article }))
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(payload?.renderedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    // 21:30 UTC 1 декабря — в Минске уже 2-е; 20:59 UTC — ещё 1-е.
    expect(renderCalendarDate(new Date(Date.UTC(2026, 11, 1, 21, 30)))).toBe('2026-12-02')
    expect(renderCalendarDate(new Date(Date.UTC(2026, 11, 1, 20, 59)))).toBe('2026-12-01')
  })

  it('reads the author sameAs from the public profile and survives its failure (#3237)', async () => {
    const authored = { ...article, user: { id: 1, name: 'Юля' }, userIds: 1 }
    const profile = { user: 1, first_name: 'Юля', last_name: 'Sauran', instagram: 'https://www.instagram.com/metravelby/',
      youtube: '', telegram: '@handle', vk: null }
    fetchMock.mockImplementation(async (url: string) => ({ ok: true, status: 200,
      json: async () => url.includes('/quests/web/discovery/') ? graph : url.includes('/user/1/profile/') ? profile : authored }))
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain('http://localhost:8000/api/user/1/profile/')
    expect(payload?.authorSameAs).toEqual(['https://www.instagram.com/metravelby/'])

    // The process remembers the author's sameAs: the next article render reads no profile.
    fetchMock.mockClear()
    await expect(loadTravelRoute(request(), { param: 'demo' })).resolves.toMatchObject({
      authorSameAs: ['https://www.instagram.com/metravelby/'] })
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain('http://localhost:8000/api/user/1/profile/')

    const otherAuthor = { ...authored, user: { id: 2, name: 'Сергей' }, userIds: 2 }
    fetchMock.mockImplementation(async (url: string) => (url.includes('/user/2/profile/')
      ? { ok: false, status: 500, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => url.includes('/quests/web/discovery/') ? graph : otherAuthor }))
    await expect(loadTravelRoute(request(), { param: 'demo' })).resolves.toMatchObject({ authorSameAs: [] })
    expect(jest.getTimerCount()).toBe(0)
  })

  it('marks the author profile unlinkable when the public profile has no name (#3326)', async () => {
    const authored = { ...article, user: { id: 4, name: 'login4' }, userIds: 4 }
    const nameless = { user: 4, first_name: '', last_name: ' ', instagram: 'https://www.instagram.com/x/' }
    fetchMock.mockImplementation(async (url: string) => ({ ok: true, status: 200,
      json: async () => url.includes('/quests/web/discovery/') ? graph : url.includes('/user/4/profile/') ? nameless : authored }))
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(payload?.travel.authorProfileLinkable).toBe(false)
    expect(payload?.authorSameAs).toEqual([])

    // A failed profile read knows nothing: the link stays.
    const other = { ...article, user: { id: 6, name: 'Автор' }, userIds: 6 }
    fetchMock.mockImplementation(async (url: string) => (url.includes('/user/6/profile/')
      ? { ok: false, status: 500, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => url.includes('/quests/web/discovery/') ? graph : other }))
    const failed = await loadTravelRoute(request(), { param: 'demo' })
    expect(failed?.travel).not.toHaveProperty('authorProfileLinkable')
  })

  it('gives up on a slow author profile without holding the article (#3237)', async () => {
    const authored = { ...article, user: { id: 3, name: 'Автор' }, userIds: 3 }
    fetchMock.mockImplementation((url: string, init: { signal: AbortSignal }) => (url.includes('/user/3/profile/')
      ? new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))))
      : Promise.resolve({ ok: true, status: 200, json: async () => url.includes('/quests/web/discovery/') ? graph : authored })))
    const pending = loadTravelRoute(request(), { param: 'demo' })
    await jest.advanceTimersByTimeAsync(2_000)
    await expect(pending).resolves.toMatchObject({ authorSameAs: [] })
    expect(jest.getTimerCount()).toBe(0)
  })

  it('leaves numeric author previews to the credential-aware client query', async () => {
    await expect(loadTravelRoute(request(), { param: '42' })).resolves.toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('loads a legacy slug through the canonical API without following its HTML redirect', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 301, json: async () => { throw new SyntaxError() } })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({
        status: 'redirect', slug: 'demo', item: { id: article.id, slug: article.slug },
      }) })
    await expect(loadTravelRoute(request(), { param: 'old-demo' })).resolves.toMatchObject({
      routeKey: 'old-demo',
      travel: { id: 42, slug: 'demo', description: '<p>Canonical body</p>' },
    })
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:8000/api/travels/by-slug/old-demo/',
      'http://localhost:8000/api/travels/resolve-slug/old-demo/',
      'http://localhost:8000/api/travels/by-slug/demo/',
      'http://localhost:8000/api/quests/web/discovery/?lang=ru&view=travel&travel_id=42',
    ])
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' })
  })

  it('does not serve a fuzzy match when an alias stops resolving during the request', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 301 })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: 'fuzzy', item: article }) })
    await expect(loadTravelRoute(request(), { param: 'old-demo' })).rejects.toMatchObject({ httpStatus: 404 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('preserves an explicit /api base for canonical public slugs', async () => {
    process.env.EXPO_PUBLIC_API_URL = 'http://localhost:8000/api/'
    await loadTravelRoute(request(), { param: 'demo' })
    expect(fetchMock.mock.calls[0][0]).toBe('http://localhost:8000/api/travels/by-slug/demo/')
  })

  it('uses internal transport with build-owned public Host and protocol for Django', async () => {
    process.env.EXPO_PUBLIC_API_URL = 'https://metravel.by'
    process.env.SSR_API_ORIGIN = 'http://app:8000'
    // Node fetch drops Host; the runner-installed transport carries it.
    const registry = globalThis as unknown as Record<symbol, unknown>
    registry[Symbol.for('metravel.ssr.apiTransport')] = fetchMock
    try {
      await loadTravelRoute(request(), { param: 'demo' })
    } finally {
      delete registry[Symbol.for('metravel.ssr.apiTransport')]
    }
    expect(fetchMock).toHaveBeenCalledWith('http://app:8000/api/travels/by-slug/demo/', expect.objectContaining({
      credentials: 'omit',
      headers: { Accept: 'application/json', 'X-Metravel-Render': 'ssr', Host: 'metravel.by', 'X-Forwarded-Proto': 'https' },
    }))
  })

  it('does not contact the internal API without a valid public host contract', async () => {
    process.env.EXPO_PUBLIC_API_URL = ''
    process.env.SSR_API_ORIGIN = 'http://app:8000'
    await expect(loadTravelRoute(request(), { param: 'demo' })).rejects.toMatchObject({ httpStatus: 503 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['null', 'undefined', '0', '..%2Fsecret', 'bad%ZZ', '[param]', '9007199254740992'])(
    'rejects invalid route segment %s without an API request', async (param) => {
      expect(resolveTravelLoaderSegment(param)).toBeNull()
      await expect(loadTravelRoute(request(), { param })).rejects.toMatchObject({ httpStatus: 404 })
      expect(fetchMock).not.toHaveBeenCalled()
    },
  )

  it('does not turn a missing/private article or an upstream failure into a cached success', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 })
    await expect(loadTravelRoute(request(), { param: 'missing' })).rejects.toMatchObject({ httpStatus: 404 })
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ...article, publish: 0 }) })
    await expect(loadTravelRoute(request(), { param: 'private' })).rejects.toMatchObject({ httpStatus: 404 })
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ...article, publication_status: 'draft' }) })
    await expect(loadTravelRoute(request(), { param: 'unpublished' })).rejects.toMatchObject({ httpStatus: 404 })
    fetchMock.mockResolvedValueOnce({ ok: false, status: 502 })
    await expect(loadTravelRoute(request(), { param: 'down' })).rejects.toMatchObject({ httpStatus: 503 })
    expect(jest.getTimerCount()).toBe(0)
  })

  it('projects one canonical body, only cover media, and no unrelated API fields', () => {
    const cover = { id: 1, src: '/gallery/1?w=720' }
    const raw = { ...article, private_notes: 'do not serialize', media: { cover, gallery: [{ id: 2, src: 'x'.repeat(50000) }] } }
    const result = projectTravelLoaderPayload(raw, 'demo')
    expect(result.travel.description).toBe('<p>Canonical body</p>')
    expect(result.travel.rich_text?.description).toBeUndefined()
    expect(result.travel.media).toEqual({ cover })
    expect(result.travel).not.toHaveProperty('private_notes')
    const dated = projectTravelLoaderPayload({
      ...article,
      published_at: '2026-11-02T21:37:00Z',
      published_at_estimated: false,
      created_at: '2017-02-01T12:00:00Z',
    }, 'demo')
    expect(dated.travel.published_at).toBe('2026-11-02T21:37:00Z')
    expect(dated.travel.published_at_estimated).toBe(false)
    expect(dated.travel.created_at).toBe('2017-02-01T12:00:00Z')
    const withTripDate = projectTravelLoaderPayload({
      ...article,
      trip_date: '2026-03-14',
      monthName: 'Март',
      year: 2026,
      created_at: '2020-01-01T00:00:00Z',
    }, 'demo')
    expect(withTripDate.travel).not.toHaveProperty('trip_date')
    expect(travelArticleWhen(withTripDate.travel, 'ru')).toEqual({ kind: 'month', text: 'Март 2026' })
    const withoutTripDate = projectTravelLoaderPayload({
      ...article,
      monthName: 'Март',
      year: 2026,
      created_at: '2026-03-14T06:00:00Z',
      trip_date: '2026-03-14T06:00:00Z',
    }, 'demo')
    expect(withoutTripDate.travel).not.toHaveProperty('trip_date')
    expect(travelArticleWhen(withoutTripDate.travel, 'ru')).toEqual({ kind: 'month', text: 'Март 2026' })
    expect(result.mediaPartial).toBe(true)
    expect(result.serverDescriptionSanitized).toBe(true)
    expect(JSON.stringify(result).length).toBeLessThan(JSON.stringify(raw).length / 10)
    expect(raw.media.gallery).toHaveLength(1)
  })

  it('keeps the optional article content language and reviewed text-revision timestamp in initial SSR data (#3644)', () => {
    const payload = projectTravelLoaderPayload({
      ...article,
      content_locale: 'be',
      content_updated_at: '2026-12-03T19:41:22.694491Z',
    }, 'demo')
    expect(payload.travel).toMatchObject({ content_locale: 'be', content_updated_at: '2026-12-03T19:41:22.694491Z' })
    expect(projectTravelLoaderPayload(article, 'demo').travel).not.toHaveProperty('content_locale')
  })

  it.each([0, 1, 10])('retains route file count %s in initial SSR data without waiting for a background fetch (#3436)', (count) => {
    const payload = projectTravelLoaderPayload({ ...article, route_track_files_count: count }, 'demo')
    expect(JSON.parse(JSON.stringify(payload)).travel.route_track_files_count).toBe(count)
  })

  it.each([undefined, null, -1, 1.5, '1', Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'omits missing or invalid route file count %s from initial SSR data (#3436)', (count) => {
      const payload = projectTravelLoaderPayload({ ...article, route_track_files_count: count }, 'demo')
      expect(JSON.parse(JSON.stringify(payload)).travel).not.toHaveProperty('route_track_files_count')
    },
  )

  it('keeps body image addresses and the validated dimension pair, but not the full manifest (#3420, #4310)', () => {
    const cover = { id: 1, src: '/gallery/1?w=720' }
    const ladder = [480, 800].map((w) => `https://metravel.by/travel-description-image/a.webp?pv=2&w=${w} ${w}w`).join(', ')
    const frame = { id: 0, alt: null, width: 1617, height: 988, blurhash: 'L368BR', dominant_color: '#2d2d2f',
      variants: { content_480: 'https://metravel.by/travel-description-image/a.webp?pv=2&w=480' },
      src: 'https://metravel.by/travel-description-image/a.webp?pv=2&w=1600',
      srcset: ladder, srcset_cover: null, srcset_contain: ladder, srcset_print: null }
    const raw = { ...article, media: { cover, gallery: [{ id: 2, src: '/gallery/2' }], article_body: { cover: frame, gallery: [frame] } } }
    const result = projectTravelLoaderPayload(raw, 'demo')
    const projectedFrame = { id: 0, src: frame.src, srcset: ladder, width: 1617, height: 988 }
    expect(result.travel.media).toEqual({ cover, article_body: { gallery: [projectedFrame] } })
    // Фоновый запрос по-прежнему добирает галерею, точки и полный манифест тела.
    expect(result.mediaPartial).toBe(true)
    expect(projectTravelLoaderPayload({ ...article, media: { article_body: { gallery: [frame] } } }, 'demo').travel.media)
      .toEqual({ article_body: { gallery: [projectedFrame] } })
    expect(projectTravelLoaderPayload({ ...article, media: { article_body: { gallery: [] } } }, 'demo').travel.media).toBeNull()
    // Пустой элемент манифеста индекс пропускает; loader на нём не падает.
    expect(projectTravelLoaderPayload({ ...article, media: { article_body: { gallery: [null, frame] } } }, 'demo').travel.media)
      .toEqual({ article_body: { gallery: [projectedFrame] } })
  })

  it('preserves source metadata when the canonical sanitized body differs from legacy editorial HTML', () => {
    const raw = { ...article, name: 'Минск', countryName: 'Беларусь',
      description: '<p>Прогулка по набережной.</p>',
      rich_text: { description: { safe_html: '<p>Canonical body differs</p>', plain_text: 'Canonical body differs' } },
    }
    const { buildTravelSeoDescription } = require('@/utils/travelSeoDescription')
    const result = projectTravelLoaderPayload(raw, 'demo')
    expect(result.travel.description).toBe('<p>Canonical body differs</p>')
    expect(result.travel.meta_description).toBe(buildTravelSeoDescription(raw, raw.description, undefined))
  })

  it('builds FAQPage from the source description because safe_html drops the FAQ markers', () => {
    const faqHtml = '<section data-faq="metravel-seo"><details><summary>Где парковка?</summary><p>У входа.</p></details></section>'
    const raw = { ...article, description: `<p>Текст.</p>${faqHtml}`,
      rich_text: { description: { safe_html: '<p>Текст.</p><section><details><summary>Где парковка?</summary><p>У входа.</p></details></section>', plain_text: '' } },
    }
    const { buildTravelFaqJsonLd } = require('@/utils/travelFaq')
    expect(buildTravelFaqJsonLd(raw.rich_text.description.safe_html)).toBeNull()
    expect(projectTravelLoaderPayload(raw, 'demo').faqJsonLd).toEqual(buildTravelFaqJsonLd(raw.description))
    expect(projectTravelLoaderPayload(raw, 'demo').faqJsonLd).toMatchObject({ '@type': 'FAQPage', mainEntity: [{ name: 'Где парковка?' }] })
    expect(projectTravelLoaderPayload(article, 'demo').faqJsonLd).toBeNull()
  })

  it('retains the HD cover needed by metadata when there is no gallery image', () => {
    const hd = 'https://metravel.by/travel-image/42/conversions/cover-detail_hd.jpg'
    const result = projectTravelLoaderPayload({ ...article, travel_image_detail_hd_url: hd }, 'demo')
    expect(result.travel).toHaveProperty('travel_image_detail_hd_url', hd)
  })

  it.each([
    ['refresh_pending', 3, 'pending'], ['selection_pending', 3, 'pending'], ['publication_unavailable', null, 'pending'],
    ['refresh_pending', null, 'error'],
    ['refresh_pending', 31, 'error'], ['refresh_failed', 4, 'error'], ['publication_corrupt', 1, 'error'],
  ])('keeps article body on graph %s, with honest %s-second state %s and no-store', async (errorCode, age, state) => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => article })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ schema_version: 2,
        state: 'temporary_failure', locale: 'ru', view: 'travel', travel_id: 42, error_code: errorCode,
        source_checked_at: 123, source_age_seconds: age, quests: [], related: [] }) })
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(payload?.travel.description).toBe('<p>Canonical body</p>')
    expect(payload?.linkGraph).toMatchObject({ state, sourceAgeSeconds: age })
    expect(payload?.linkGraph).not.toHaveProperty('quests')
    expect(setResponseHeaders).toHaveBeenCalledWith({ 'Cache-Control': 'no-store', 'Retry-After': '5', 'X-Metravel-Travel-Graph-State': state })
    expect(jest.getTimerCount()).toBe(0)
  })

  // #3927: квесты статьи — вторичный блок; общий 503 шлюза и обрыв сети статью не роняют.
  it.each([
    ['a bare gateway 503', () => Promise.resolve({ ok: false, status: 503, json: async () => { throw new Error('not JSON') } }), 'invalid_graph_response'],
    ['an unreachable quest API', () => Promise.reject(new Error('API unavailable')), 'graph_transport_failed'],
  ])('keeps article body on %s, as a no-store error state', async (_name, failure, errorCode) => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => article }).mockImplementationOnce(failure)
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(payload?.travel.description).toBe('<p>Canonical body</p>')
    expect(payload?.linkGraph).toMatchObject({ state: 'error', errorCode })
    expect(payload?.linkGraph).not.toHaveProperty('quests')
    expect(setResponseHeaders).toHaveBeenCalledWith({ 'Cache-Control': 'no-store', 'Retry-After': '5', 'X-Metravel-Travel-Graph-State': 'error' })
  })

  it('marks malformed selected data as error without copying untrusted fields or hiding the article', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => article })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ...graph, travel_id: 7, private_notes: 'secret' }) })
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(payload?.travel.name).toBe(article.name)
    expect(payload?.linkGraph).toMatchObject({ state: 'error', errorCode: 'invalid_graph_response' })
    expect(JSON.stringify(payload)).not.toContain('secret')
  })

  it('keeps a typed concurrent withdrawal distinct from malformed API/schema data', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => article })
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ schema_version: 2, state: 'unavailable',
        locale: 'ru', view: 'travel', travel_id: 42, error_code: 'unavailable', quests: [], related: [] }) })
    expect((await loadTravelRoute(request(), { param: 'demo' }))?.linkGraph)
      .toMatchObject({ state: 'error', errorCode: 'unavailable' })
  })

  it('does not classify a malformed private failure envelope as a harmless refresh', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => article })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ schema_version: 2, state: 'temporary_failure',
        locale: 'ru', view: 'travel', travel_id: 42, error_code: 'refresh_pending', quests: [], related: [],
        source_checked_at: 123, source_age_seconds: 1, answer_pattern: 'PRIVATE' }) })
    const payload = await loadTravelRoute(request(), { param: 'demo' })
    expect(payload?.linkGraph).toMatchObject({ state: 'error', errorCode: 'invalid_graph_response' })
    expect(JSON.stringify(payload)).not.toContain('PRIVATE')
  })
})
