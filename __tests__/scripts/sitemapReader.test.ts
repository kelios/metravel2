const { readSitemap, sitemapBudget } = require('@/scripts/lib/sitemapReader')
const { parseSitemap, evaluatePages } = require('@/scripts/test-seo-prod')
const { parseSitemapEntries } = require('@/scripts/indexnow-submit')
const { sitemapQuestAliases } = require('@/scripts/quest-gates')
const { sitemapChecks } = require('@/scripts/site-watch')
const { selectTargets } = require('@/scripts/index-status')

const site = 'https://metravel.by'
const root = site + '/sitemap.xml'
const first = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${site}/</loc><lastmod>2026-12-29</lastmod><changefreq>weekly</changefreq><priority>0.8</priority><xhtml:link rel="alternate" hreflang="pl" href="${site}/quests/minsk"/></url></urlset>`
const last = `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${site}/quests/minsk</loc></url></urlset>`

function snapshot(parts: string[]) {
  const version = require('node:crypto').createHash('sha256').update(parts.join('')).digest('hex')
  const urls = parts.map((_, n) => root + '?part=' + (n + 1) + '&v=' + version)
  const xml = urls.map((url) => '<sitemap><loc>' + url.replace('&', '&amp;') + '</loc></sitemap>').join('')
  return { urls, index: '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + xml + '</sitemapindex>' }
}

const { urls: [one, two], index } = snapshot([first, last])
const response = (body: string) => ({ status: 200, body })
const load = async (xml: string, read: (url: string) => Promise<string>, select: unknown, budget = sitemapBudget()) =>
  (await readSitemap(root, select, { budget, read: async (url: string) => response(url === root ? xml : await read(url)) })).rows

describe('complete sitemap snapshots', () => {
  it('trims whitespace inside loc before validation and selection', async () => {
    const xml = last.replace('<loc>', '<loc>\n  ').replace('</loc>', ' \n</loc>')
    expect(await load(xml, jest.fn(), sitemapQuestAliases)).toEqual(['minsk'])
  })

  it('rejects duplicate locations across parts before spending the inspection quota', async () => {
    const second = last.replace('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' + site + '/</loc></url>')
    const alternate = snapshot([first, second])
    const read = async (url: string) => response(url === root ? alternate.index : url === alternate.urls[0] ? first : second)
    await expect(selectTargets({ origin: site }, 'all', null, read)).rejects.toThrow('Duplicate')
  })

  it('shares the producer grammar with standalone IndexNow before filtering', async () => {
    const cases = require('./fixtures/sitemap-wire.json')
    const long = cases.valid.replace('/a?', '/' + '🌆'.repeat(1016) + '?')
    expect(await load(long, jest.fn(), parseSitemapEntries)).toHaveLength(1)
    await expect(load(long.replace('🌆', '🌆'.repeat(2048)), jest.fn(), () => [])).rejects.toThrow()
    for (const xml of cases.bad) await expect(load(xml, jest.fn(), () => [])).rejects.toThrow()
    expect(await load(cases.valid, jest.fn(), parseSitemapEntries)).toEqual([{ loc: cases.url, lastmod: '2024-02-29' }])
  })

  it('verifies TLS and requests identity on the default HTTPS path', async () => {
    const https = require('node:https')
    const get = jest.spyOn(https, 'get').mockImplementation(() => { throw new Error('test transport') })
    try {
      await expect(readSitemap(root, parseSitemap)).rejects.toThrow('test transport')
      expect(get).toHaveBeenCalledWith(root, expect.objectContaining({
        rejectUnauthorized: true, headers: expect.objectContaining({ 'Accept-Encoding': 'identity' }),
      }), expect.any(Function))
    } finally { get.mockRestore() }
  })

  it('uses the flat page list directly', async () => {
    const read = jest.fn()
    expect(await load(first, read, parseSitemapEntries)).toEqual([{ loc: site + '/', lastmod: '2026-12-29' }])
    expect(read).not.toHaveBeenCalled()
  })

  it('resolves alternate links, dates and city aliases across parts', async () => {
    const read = jest.fn(async (url: string) => url === one ? first : last)
    const pages = await load(index, read, parseSitemap)
    expect(read.mock.calls).toEqual([[one], [two]])
    expect(evaluatePages(pages, { site })).toMatchObject({ urlCount: 2, missingAlternates: [], alternateUrlCount: 1 })
    expect(await load(index, read, sitemapQuestAliases)).toEqual(['minsk'])
    expect(await load(index, read, parseSitemapEntries)).toEqual([
      { loc: site + '/', lastmod: '2026-12-29' }, { loc: site + '/quests/minsk', lastmod: '' },
    ])
  })

  it.each([one, two + '&extra=1', two.replace(site, 'https://other.test'), root + '?part=3'])(
    'validates the entire index before fetching %s', async (bad) => {
      const read = jest.fn()
      await expect(load(index.replace(two.replace('&', '&amp;'), bad.replace('&', '&amp;')), read, parseSitemap)).rejects.toThrow()
      expect(read).not.toHaveBeenCalled()
    },
  )

  it.each([index, '', '<urlset/>', last.slice(0, -1), last.replace('</url>', ''), last.replace('</url>', '</url><url/>')])(
    'rejects invalid second part %#', async (bad) => {
      const read = async (url: string) => url === one ? first : bad
      await expect(load(index, read, parseSitemap)).rejects.toThrow()
    },
  )

  it('repeats the complete watch attempt and never samples partial rows', async () => {
    const read = jest.fn(async (url: string, _options?: unknown) =>
      url === two ? { status: 503, body: '' } : { status: 200, body: url === root ? index : first })
    const results = await sitemapChecks(site, '2026-W48', 0, read)
    expect(results).toEqual([expect.objectContaining({ verdict: 'confirmed', locCount: 0 })])
    expect(read.mock.calls.slice(3)).toEqual([root, one, two].map((url) => [url, { clean: true }]))
  })

  it('rejects a valid replacement or an omitted tail even when XML is intact', async () => {
    const changed = last.replace('minsk', 'other')
    await expect(load(index, async (url) => url === one ? first : changed, parseSitemap)).rejects.toThrow('version')
    const truncated = index.slice(0, index.lastIndexOf('<sitemap>')) + '</sitemapindex>'
    await expect(load(truncated, async () => first, parseSitemap)).rejects.toThrow('version')
    await expect(load(index, async (url) => url === one ? first : last + '\n', parseSitemap)).rejects.toThrow('version')
  })

  it('enforces bounds before filtering, including time spent fetching the root', async () => {
    const read = jest.fn(async (url: string) => url === one ? first : last)
    await expect(load(snapshot(Array(9).fill(first)).index, read, parseSitemap)).rejects.toThrow('part limit')
    await expect(load(index.replace(/&amp;v=[a-f0-9]+/g, ''), read, parseSitemap)).rejects.toThrow('Unexpected')
    expect(read).not.toHaveBeenCalled()
    const bytes = Buffer.byteLength(index + first + last) - 1
    await expect(load(index, read, parseSitemap, { ...sitemapBudget(), bytes })).rejects.toThrow('byte limit')
    await expect(load(index, read, () => [], { ...sitemapBudget(), rows: 1 })).rejects.toThrow('row limit')
    const remaining = jest.fn().mockReturnValueOnce(30000).mockReturnValue(0)
    await expect(load(index, read, parseSitemap, { ...sitemapBudget(), remaining })).rejects.toThrow('deadline')
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('compares 50001 original locations and alternates across the file boundary', async () => {
    const parts = [0, 25000].map((start) => {
      const rows = Array.from({ length: start ? 25001 : 25000 }, (_, i) =>
        `<url><loc>${site}/${start + i}</loc><xhtml:link rel="alternate" hreflang="pl" href="${site}/${50000 - start - i}"/></url>`)
      return '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' + rows.join('') + '</urlset>'
    })
    const snap = snapshot(parts)
    const rows = await load(snap.index, async (url) => parts[snap.urls.indexOf(url)], parseSitemap)
    const facts = evaluatePages(rows, { site })
    expect(facts).toMatchObject({ urlCount: 50001, missingAlternates: [], alternateUrlCount: 50001 })
    expect(rows.map((r: { loc: string }) => r.loc)).toEqual(Array.from({ length: 50001 }, (_, i) => site + '/' + i))
  })

  it('bounds bytes while receiving and rejects a redirect or an unexpected encoding', async () => {
    const http = require('node:http')
    const { PassThrough } = require('node:stream')
    const { EventEmitter } = require('node:events')
    const get = jest.spyOn(http, 'get')
    try {
      for (const [statusCode, encoding] of [[302, 'identity'], [200, 'gzip'], [200, 'identity']]) {
        const stream = Object.assign(new PassThrough(), { statusCode, headers: { 'content-encoding': encoding } })
        get.mockImplementationOnce((...args: unknown[]) => {
          const [, opts, respond] = args as [string, { headers: Record<string, string> }, (body: unknown) => void]
          expect(opts.headers['Accept-Encoding']).toBe('identity')
          respond(stream)
          stream.write(Buffer.from('АБ'))
          return new EventEmitter()
        })
        await expect(readSitemap('http://example.test/sitemap.xml', parseSitemap, {
          budget: { ...sitemapBudget(), bytes: 3 },
        })).rejects.toThrow(statusCode === 302 || encoding === 'gzip' ? /HTTP/ : /byte limit/)
        expect(stream.destroyed).toBe(true)
      }
      expect(get).toHaveBeenCalledTimes(3)
    } finally {
      get.mockRestore()
    }
  })

  it('aborts a pending request without waiting for a socket inactivity timeout', async () => {
    const http = require('node:http')
    const { EventEmitter } = require('node:events')
    const get = jest.spyOn(http, 'get').mockImplementation((...args: unknown[]) => {
      const req = new EventEmitter()
      const { signal } = args[1] as { signal: AbortSignal }
      signal.addEventListener('abort', () => req.emit('error', new Error('aborted')))
      return req
    })
    try {
      await expect(readSitemap('http://example.test/sitemap.xml', parseSitemap, {
        budget: { ...sitemapBudget(), remaining: () => 10 },
      })).rejects.toThrow('aborted')
    } finally {
      get.mockRestore()
    }
  })

  it('does not confirm a single failure when the retry would exceed the deadline', async () => {
    const read = jest.fn(async () => ({ status: 503, body: '' }))
    await expect(sitemapChecks(site, '2026-W48', 30000, read)).rejects.toThrow('Incomplete sitemap check')
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('does not confirm a finding from a retry that cannot read all parts', async () => {
    const parts = Array.from({ length: 8 }, (_, i) => last.replace('minsk', 'city-' + i))
    const snap = snapshot(parts)
    const read = jest.fn(async (url: string) => response(url === root ? snap.index : parts[snap.urls.indexOf(url)]))
    await expect(sitemapChecks(site, '2026-W48', 0, read)).rejects.toThrow('part limit')
    expect(read).toHaveBeenCalledTimes(10)
  })
})
