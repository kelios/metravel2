const lib = require('../../scripts/lib/site-behavior-report')
const { build, fetchWeek } = require('../../scripts/site-behavior-report')

const page = (path: string, clicks: number, impressions: number, position: number) => ({
  keys: ['https://metravel.by' + path],
  clicks,
  impressions,
  ctr: impressions ? clicks / impressions : 0,
  position,
})

const landing = (landingPage: string, sessionSource: string, sessions: number, engagedSessions: number, userEngagementDuration: number) =>
  ({ landingPage, sessionSource, sessions, engagedSessions, userEngagementDuration, screenPageViews: sessions })

const answer = (landingPage: string, sessionSource: string, pagePath: string, sessions: number) =>
  ({ landingPage, sessionSource, pagePath, sessions })

describe('site behavior weekly report', () => {
  it('pins the last complete Minsk Monday–Sunday week and rejects bad week ends', () => {
    const now = new Date('2026-12-14T08:00:00Z') // понедельник
    expect(lib.lastFullWeeks(undefined, now)).toEqual({
      previous: { startDate: '2026-11-30', endDate: '2026-12-06' },
      current: { startDate: '2026-12-07', endDate: '2026-12-13' },
    })
    expect(lib.lastFullWeeks('2026-12-06', now).current).toEqual({ startDate: '2026-11-30', endDate: '2026-12-06' })
    for (const bad of ['2026-12-12', '2026-12-20', '2026-02-30', 'n/a']) {
      expect(() => lib.lastFullWeeks(bad, now)).toThrow()
    }
  })

  it('joins GSC URLs with GA4 paths regardless of origin, query and trailing slash', () => {
    expect(lib.pagePath('https://metravel.by/travels/a/?x=1')).toBe('/travels/a')
    expect(lib.pagePath('/travels/a')).toBe('/travels/a')
    expect(lib.pagePath('https://metravel.by/')).toBe('/')
    expect(lib.pagePath('http://www.metravel.by/travels/a/')).toBe('/travels/a')
    expect(lib.pagePath('https://metravel.by/travels/%D0%B0')).toBe('/travels/а')
    expect(lib.pagePath('https://example.com/travels/a')).toBe('https://example.com/travels/a')
  })

  it('merges GSC variants of one path before thresholds instead of listing or overwriting them', () => {
    const variants = [page('/travels/a', 3, 100, 4), page('/travels/a/', 3, 300, 8)]
    expect(lib.pagesByPath(variants)).toEqual([{ path: '/travels/a', clicks: 6, impressions: 400, ctr: 6 / 400, position: 7 }])
    const ga = [landing('/travels/a', 'google', 4, 1, 8), landing('/travels/a', 'yandex', 2, 0, 0)]
    const out = lib.disappointingLandings(variants, ga, new Map(), new Map())
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ gscClicks: 6, gaSearchSessions: 6, coverage: 4 / 6 })
    const queries = lib.queriesByPage([
      { keys: ['замки', 'https://metravel.by/travels/a'], clicks: 1, impressions: 10, position: 2 },
      { keys: ['замки', 'https://metravel.by/travels/a/'], clicks: 0, impressions: 30, position: 6 },
    ])
    expect(queries.get('/travels/a')).toEqual([{ query: 'замки', clicks: 1, impressions: 40, position: 5 }])
    expect(lib.clickDrops([page('/travels/a/', 1, 50, 9)], variants)).toEqual([
      { path: '/travels/a', previousClicks: 6, clicks: 1, previousPosition: 7, position: 9 },
    ])
  })

  it('flags search landings that did not hold visitors and ignores small or engaged ones', () => {
    const pages = [page('/travels/fairs', 31, 1781, 6.2), page('/travels/good', 12, 300, 5), page('/travels/tiny', 2, 40, 4)]
    const ga = [
      landing('/travels/fairs', 'google', 8, 2, 96),
      landing('/travels/fairs', 'yandex.by', 2, 1, 20),
      landing('/travels/fairs', 'l.facebook.com', 5, 5, 500), // не поиск — в расчёт не идёт
      landing('/travels/good', 'google', 4, 4, 40), // 100% вовлечены, 10 с — не разочарование
      landing('/travels/tiny', 'google', 3, 0, 0), // мало кликов в GSC
    ]
    const queries = lib.queriesByPage([{ keys: ['ярмарка вроцлав', 'https://metravel.by/travels/fairs'], clicks: 1, impressions: 47, position: 8 }])
    const out = lib.disappointingLandings(pages, ga, queries, new Map())
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ path: '/travels/fairs', gscClicks: 31, gaSearchSessions: 10, engagedRate: 0.3 })
    expect(out[0].secPerSession).toBeCloseTo(11.6)
    expect(out[0].queries[0].query).toBe('ярмарка вроцлав')
  })

  it('lists high-position snippets with near-zero CTR and pages that lost half their clicks', () => {
    const current = [page('/travels/mountains', 2, 381, 5.7), page('/travels/deep', 40, 300, 3), page('/travels/far', 0, 500, 15)]
    expect(lib.unclickedSnippets(current, new Map()).map((s: any) => s.path)).toEqual(['/travels/mountains'])
    const previous = [page('/travels/castles', 9, 200, 8.1), page('/travels/deep', 41, 300, 3), page('/travels/gone', 6, 90, 5)]
    expect(lib.clickDrops(current, previous)).toEqual([
      { path: '/travels/castles', previousClicks: 9, clicks: 0, previousPosition: 8.1, position: null },
      { path: '/travels/gone', previousClicks: 6, clicks: 0, previousPosition: 5, position: null },
    ])
  })

  it('reports browser outliers against the site bounce and keeps funnel steps that never fired as zero', () => {
    const browsers = lib.browserOutliers([
      { browser: 'Chrome', operatingSystem: 'Android', sessions: 35, engagedSessions: 27 },
      { browser: 'Safari', operatingSystem: 'iOS', sessions: 22, engagedSessions: 9 },
      { browser: 'Opera', operatingSystem: 'Windows', sessions: 5, engagedSessions: 1 }, // мало сессий
      { browser: 'Safari', operatingSystem: 'Macintosh', sessions: 9, engagedSessions: 7 },
    ])
    expect(browsers.siteBounce).toBeCloseTo(1 - 44 / 71)
    expect(browsers.rows.map((r: any) => r.browser)).toEqual(['Safari'])
    const f = lib.funnels([{ eventName: 'registration_view', eventCount: 21, totalUsers: 13 }])
    expect(f.registration[0]).toEqual({ event: 'registration_view', count: 21, users: 13 })
    expect(f.registration[3]).toEqual({ event: 'registration_error', count: 0, users: 0 })
  })

  it('renders a report with coverage, every section and the instrumentation gaps', () => {
    const week = (startDate: string, endDate: string, clicks: number) => ({
      period: { startDate, endDate },
      ga: { activeUsers: 86, sessions: 143, screenPageViews: 426, engagementRate: 0.65, googleSessions: 58 },
      gsc: { clicks, impressions: 14382, ctr: 0.017, position: 7.7 },
      landing: [landing('/travels/fairs', 'google', 10, 3, 120)],
      answers: [answer('/travels/fairs?utm_source=x', 'google', '/travels/fairs', 4)],
      browsers: [],
      events: [],
      pages: [page('/travels/fairs', 31, 1781, 6.2)],
      queryPage: [],
    })
    const report = build(week('2026-11-30', '2026-12-06', 260), week('2026-12-07', '2026-12-13', 245))
    const text = lib.formatReport(report)
    expect(text).toContain('58 сессий из google на 245 кликов GSC = 24%')
    expect(text).toContain('| /travels/fairs | 31 | 6.2 | 10 | 30% | 12 | 40% |')
    expect(text).toContain('| /travels/fairs | 10 | 30% | 12 | 1.0 | 40% |')
    expect(text).toContain('| Клики из Google (GSC) | 260 | 245 | -6% |')
    for (const gap of lib.GAPS) expect(text).toContain(gap)
  })

  it('keeps Markdown rows intact for pipes in queries and zero-session landing rows', () => {
    const report = build(...['2026-11-30', '2026-12-07'].map((startDate) => ({
      period: { startDate, endDate: startDate },
      ga: { activeUsers: 0, sessions: 0, screenPageViews: 0, engagementRate: null, googleSessions: 0 },
      gsc: { clicks: 0, impressions: 0, ctr: 0, position: null },
      landing: [{ ...landing('(not set)', '(direct)', 0, 0, 30), screenPageViews: 0 }],
      answers: [],
      browsers: [],
      events: [],
      pages: [page('/travels/x', 1, 400, 3)],
      queryPage: [{ keys: ['замки | беларусь', 'https://metravel.by/travels/x'], clicks: 1, impressions: 400, position: 3 }],
    })))
    const text = lib.formatReport(report)
    expect(text).toContain('«замки \\| беларусь» 400/1')
    expect(text).toContain('| (not set) | 0 | — | — | — | — |')
    expect(text).not.toMatch(/NaN|Infinity/)
  })

  it('refuses GA4 rows folded into (other) and GSC answers cut at the row limit', async () => {
    const period = { startDate: '2026-12-07', endDate: '2026-12-13' }
    const gsc = async () => ({ rows: [] })
    const lossyGa = async () => ({ rows: [], rowCount: 0, metadata: { dataLossFromOtherRow: true } })
    await expect(fetchWeek(period, gsc, lossyGa)).rejects.toThrow('GA4: неполный ответ')
    const ga = async () => ({ rows: [], rowCount: 0 })
    const fullGsc = async (body: any) => ({ rows: body.dimensions ? new Array(body.rowLimit).fill(page('/a', 0, 1, 1)) : [] })
    await expect(fetchWeek(period, fullGsc, ga)).rejects.toThrow('GSC: ответ обрезан')
    await expect(fetchWeek(period, gsc, ga)).resolves.toMatchObject({ period, pages: [], ga: { sessions: 0, engagementRate: null } })
  })

  it('fetches only totals and GSC pages for the comparison week', async () => {
    const period = { startDate: '2026-11-30', endDate: '2026-12-06' }
    const gaBodies: any[] = []
    const gscBodies: any[] = []
    const ga = async (body: any) => { gaBodies.push(body); return { rows: [], rowCount: 0 } }
    const gsc = async (body: any) => { gscBodies.push(body); return { rows: [] } }
    const week = await fetchWeek(period, gsc, ga, { full: false })
    expect(gaBodies.map((b) => b.dimensions.map((d: any) => d.name).join(','))).toEqual(['', 'sessionSource'])
    expect(gscBodies.map((b) => (b.dimensions || []).join(','))).toEqual(['', 'page'])
    expect(week).toMatchObject({ landing: [], answers: [], browsers: [], events: [], queryPage: [] })
  })

  it('asks GA4 for answer impressions by landing and page through built-in dimensions (#4223)', async () => {
    const gaBodies: any[] = []
    const ga = async (body: any) => { gaBodies.push(body); return { rows: [], rowCount: 0 } }
    await fetchWeek({ startDate: '2026-12-07', endDate: '2026-12-13' }, async () => ({ rows: [] }), ga)
    const answers = gaBodies.filter((b) => b.dimensionFilter?.filter?.fieldName === 'eventName')
    expect(answers).toHaveLength(1)
    expect(answers[0].dimensions.map((d: any) => d.name)).toEqual(['landingPage', 'sessionSource', 'pagePath'])
    expect(answers[0].metrics.map((m: any) => m.name)).toEqual(['sessions'])
    expect(answers[0].dimensionFilter.filter.stringFilter).toEqual({ matchType: 'EXACT', value: 'article_answer_impression' })
  })

  it('shares answered landings per entry page, all sources and search apart (#4223)', () => {
    const answered = lib.answeredLandings([
      answer('/travels/fairs?utm_source=x', 'google', '/travels/fairs', 3),
      answer('/travels/fairs/', 'l.facebook.com', '/travels/fairs', 2),
      // Дошёл до ответа на другой статье визита — входу не засчитывается.
      answer('/travels/fairs', 'google', '/travels/other', 5),
      answer('/', 'google', '/travels/fairs', 7),
    ])
    expect(answered.get('/travels/fairs')).toEqual({ sessions: 5, searchSessions: 3 })
    expect(answered.get('/')).toBeUndefined()

    const rows = [
      landing('/travels/fairs', 'google', 6, 2, 60),
      landing('/travels/fairs', 'l.facebook.com', 4, 4, 80),
      landing('/travels/quiet', 'google', 3, 3, 30),
      landing('/', 'direct', 20, 10, 100),
    ]
    const table = lib.landingTable(rows, answered)
    expect(table.find((r: any) => r.path === '/travels/fairs').answeredRate).toBe(0.5)
    // Статья без показов — 0%, страница не статья — «—» (блока там нет).
    expect(table.find((r: any) => r.path === '/travels/quiet').answeredRate).toBe(0)
    expect(table.find((r: any) => r.path === '/').answeredRate).toBeNull()

    const out = lib.disappointingLandings([page('/travels/fairs', 31, 1781, 6.2)], rows, new Map(), answered)
    expect(out[0]).toMatchObject({ gaSearchSessions: 6, answeredRate: 0.5 })
  })
})

describe('GSC preliminary window', () => {
  it('marks a week as preliminary until three California days have passed', () => {
    expect(lib.gscPreliminary('2026-12-13', new Date('2026-12-14T08:00:00Z'))).toBe(true)
    expect(lib.gscPreliminary('2026-12-13', new Date('2026-12-17T12:00:00Z'))).toBe(false)
  })
})

describe('web errors block (#4222)', () => {
  it('queries only production web records of the report week and refuses unsafe dates', () => {
    const sql = lib.buildWebErrorsSql({ startDate: '2026-12-07', endDate: '2026-12-13' })
    expect(sql).toContain("platform = 'web' AND NOT test_source AND ts >= DATE '2026-12-07' AND ts < DATE '2026-12-13' + 1")
    expect(sql).toContain("name = 'web_api_error'")
    expect(() => lib.buildWebErrorsSql({ startDate: "2026-12-07'; DROP", endDate: '2026-12-13' })).toThrow('небезопасная дата')
  })

  it('lists top crashes and API failures, names network failures, and explains an unavailable source', () => {
    const text = lib.webErrorsSection({
      crashTotal: 3, crashSessions: 2, apiTotal: 4,
      crashes: [{ kind: 'unhandled_rejection', message: 'ChunkLoadError', frame: '', component: 'path /travels/:slug', reports: 3, sessions: 2, browsers: 'Safari 18' }],
      api: [{ status: '0', method: 'GET', api_path: '/api/travels/:id/', events: 4, sessions: 3, pages: '/travels/a' }],
    }).join('\n')
    expect(text).toContain('Падений: 3 в 2 сессиях; сбоев API: 4.')
    expect(text).toContain('| unhandled_rejection | ChunkLoadError | — | path /travels/:slug | 3 | 2 | Safari 18 |')
    expect(text).toContain('| сеть | GET | /api/travels/:id/ | 4 | 3 | /travels/a |')
    expect(lib.webErrorsSection({ error: 'прод-база недоступна' }).join('\n')).toContain('Недоступно: прод-база недоступна')
  })
})
