const {
  CLI_SPEC,
  KEY_URLS,
  diffReports,
  evaluateKeyUrl,
  evaluateMissing,
  isoWeek,
  localeLinkShare,
  sampleBySeed,
  sitemapChecks,
  verdictOf,
} = require('../../scripts/site-watch')
const { parseCliTokens } = require('../../scripts/lib/cli-contract')

const page = ({ lang = 'ru', h1 = 1, hrefs = [] as string[], extra = '' } = {}) =>
  `<!DOCTYPE html><html lang="${lang}" dir="ltr"><head><title data-rh="true">T</title></head><body>${'<h1>x</h1>'.repeat(h1)}${hrefs
    .map((h) => `<a href="${h}">l</a>`)
    .join('')}${extra}</body></html>`

describe('site watch (#3249)', () => {
  it('pins exactly 20 distinct key URLs and refuses a run without a mode', () => {
    expect(KEY_URLS).toHaveLength(20)
    expect(new Set(KEY_URLS.map((u: any) => u.path)).size).toBe(20)
    expect(() => parseCliTokens([], CLI_SPEC)).toThrow(/mode/i)
    expect(() => parseCliTokens(['--weekly', '--post-deploy'], CLI_SPEC)).toThrow()
    expect(parseCliTokens(['--post-deploy', '--sha', 'abc'], CLI_SPEC)).toMatchObject({ mode: 'post-deploy', sha: 'abc' })
  })

  it('fails a hub that lost its server-side links, its lang or its single h1', () => {
    const spec = { path: '/en/quests', lang: 'en', h1: true, links: [{ prefix: '/en/quests/', min: 2 }] }
    const good = page({ lang: 'en', hrefs: ['/en/quests/1/a', '/en/quests/2/b'] })
    expect(evaluateKeyUrl(spec, { status: 200, body: good, ms: 5 }).ok).toBe(true)

    const noLinks = evaluateKeyUrl(spec, { status: 200, body: page({ lang: 'en' }), ms: 5 })
    expect(noLinks.ok).toBe(false)
    expect(noLinks.detail).toContain('0 < 2')
    expect(evaluateKeyUrl(spec, { status: 200, body: page({ lang: 'ru', hrefs: ['/en/quests/1/a', '/en/quests/2/b'] }), ms: 5 }).detail).toContain('lang=ru')
    expect(evaluateKeyUrl(spec, { status: 200, body: page({ lang: 'en', h1: 2, hrefs: ['/en/quests/1/a', '/en/quests/2/b'] }), ms: 5 }).detail).toContain('<h1>: 2')
    expect(evaluateKeyUrl(spec, { status: 301, location: '/quests', body: '', ms: 5 }).detail).toContain('HTTP 301 → /quests')
  })

  it('counts quest links that leave the locale — the #3217 dead end', () => {
    const html = page({ hrefs: ['/pl/quests/1/a', '/pl/quests/2/b', '/quests/3/c', '/about'] })
    expect(localeLinkShare(html, 'pl')).toEqual({ total: 3, inLocale: 2, share: 2 / 3 })
    expect(localeLinkShare(page(), 'pl')).toEqual({ total: 0, inLocale: 0, share: 0 })
  })

  it('accepts a missing page only as a titled 404 without raw error text', () => {
    expect(evaluateMissing({ status: 404, body: page() }).ok).toBe(true)
    expect(evaluateMissing({ status: 200, body: page() }).detail).toContain('вместо 404')
    expect(evaluateMissing({ status: 404, body: page({ extra: 'TypeError: x is undefined' }) }).detail).toContain('TypeError')
  })

  it('counts a finding only when the clean repeat fails too', () => {
    expect(verdictOf({ ok: true }, null)).toBe('pass')
    expect(verdictOf({ ok: false }, { ok: true })).toBe('transient')
    expect(verdictOf({ ok: false }, { ok: false })).toBe('confirmed')
  })

  it('repeats a failed sitemap fetch in a clean context before calling it a finding', async () => {
    // Off-origin <loc> keep the URL sample empty, so only the size check runs.
    const xml = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + Array.from({ length: 1000 }, (_, i) => `<url><loc>https://metravel.by/u${i}</loc></url>`).join('') + '</urlset>'
    const calls: Array<{ clean?: boolean }> = []
    const flaky = async (_url: string, opts: { clean?: boolean } = {}) => {
      calls.push(opts)
      return calls.length === 1 ? { status: 0, error: 'ECONNRESET', body: '' } : { status: 200, body: xml }
    }
    const [size] = await sitemapChecks('https://metravel.test', '2026-W48', 0, flaky)
    expect(calls).toEqual([{}, { clean: true }])
    expect(size).toMatchObject({ id: 'sitemap:size', verdict: 'transient', locCount: 1000 })

    const down = async () => ({ status: 502, body: '' })
    const [confirmed] = await sitemapChecks('https://metravel.test', '2026-W48', 0, down)
    expect(confirmed).toMatchObject({ verdict: 'confirmed', repeatDetail: 'HTTP 502, <loc>: 0 (порог 1000)' })
  })

  it('keeps the weekly sitemap sample stable within a week and different across weeks', () => {
    const items = Array.from({ length: 50 }, (_, i) => `/u${i}`)
    expect(sampleBySeed(items, 10, '2026-W48')).toEqual(sampleBySeed(items, 10, '2026-W48'))
    expect(new Set(sampleBySeed(items, 10, '2026-W48')).size).toBe(10)
    expect(sampleBySeed(items, 10, '2026-W49')).not.toEqual(sampleBySeed(items, 10, '2026-W48'))
    expect(isoWeek(new Date('2026-11-28T12:00:00Z'))).toBe('2026-W48')
    expect(isoWeek(new Date('2027-01-01T12:00:00Z'))).toBe('2026-W53')
  })

  it('reports new and fixed checks and the Lighthouse delta against the previous run', () => {
    const previous = {
      startedAt: '2026-11-21T08:00:00Z',
      checks: [{ id: 'key:/', verdict: 'pass' }, { id: 'key:/books', verdict: 'confirmed' }, { id: 'gone', verdict: 'pass' }],
      lighthouse: [{ path: '/', perf: 80, lcp: 3000, cls: 0.01 }],
    }
    const current = {
      checks: [{ id: 'key:/', verdict: 'confirmed' }, { id: 'key:/books', verdict: 'pass' }, { id: 'new', verdict: 'pass' }],
      lighthouse: [{ path: '/', perf: 72, lcp: 3400, cls: 0.02 }],
    }
    const diff = diffReports(current, previous)
    expect(diff.previousAt).toBe('2026-11-21T08:00:00Z')
    expect(diff.rows).toEqual([
      { id: 'key:/', was: 'pass', now: 'confirmed' },
      { id: 'key:/books', was: 'confirmed', now: 'pass' },
      { id: 'new', was: 'absent', now: 'pass' },
      { id: 'gone', was: 'pass', now: 'absent' },
    ])
    expect(diff.lighthouse[0]).toMatchObject({ perfDelta: -8, lcpDelta: 400 })
    expect(diffReports(current, null)).toMatchObject({ previousAt: null })
  })
})
