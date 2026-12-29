const fs = require('fs')
const path = require('path')

const {
  FALLBACK_DESC,
  detectPageType,
  hasCatalogDecidedIndexability,
  parseSitemapUrls,
  loadTargetUrls,
  validateCanonical,
  validateCorePageH1,
  validateDescription,
  validateHomeAssets,
  validateLlmsResponse,
  validateLlmsFullResponse,
  validatePageResult,
  validateRobots,
  validateSitemapResponse,
  validateTravelHtml,
  hasVisibleTravelSsgH1,
  validateNotFoundProbe,
  NOT_FOUND_PROBE_PATHS,
} = require('@/scripts/post-deploy-seo-check')

describe('post-deploy SEO check helpers', () => {
  describe('/llms.txt', () => {
    const url = 'https://metravel.by/llms.txt'
    const response = {
      url,
      finalUrl: url,
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: fs.readFileSync(path.join(process.cwd(), 'public', 'llms.txt'), 'utf8'),
    }

    it('accepts the public index served directly as plain text', () => {
      expect(validateLlmsResponse(response).issues).toEqual([])
    })

    it('requires exactly one canonical public games hub, not individual game pages', () => {
      const gamesLine = response.body.split('\n').find((line: string) => line.includes('](https://metravel.by/games)'))!
      expect(gamesLine).toContain('печатных заданий')
      for (const body of [response.body.replace(gamesLine, ''), response.body + '\n' + gamesLine,
        response.body.replace('](https://metravel.by/games)', '](https://metravel.by/games/print)')]) {
        expect(validateLlmsResponse({ ...response, body }).issues).toEqual(expect.arrayContaining([
          expect.objectContaining({ code: 'llms.games_hub', severity: 'error' }),
        ]))
      }
      expect(response.body).toContain('](https://metravel.by/quests)')
      expect(response.body).toContain('](https://metravel.by/search)')
    })

    it.each([
      [{ status: 404 }, 'llms.status'],
      [{ finalUrl: 'https://metravel.by/' }, 'llms.status'],
      [{ headers: { 'content-type': 'text/html' }, body: '<html></html>' }, 'llms.content_type'],
      [{ body: '<html></html>' }, 'llms.body.invalid'],
      [{ body: '# MeTravel\n\n- [Hub](https://' }, 'llms.body.invalid'],
    ])('rejects an incorrect response (%j)', (override, code) => {
      expect(validateLlmsResponse({ ...response, ...override }).issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ severity: 'error', code })]),
      )
    })
  })

  // #4376: каталог /llms-full.txt строит бэкенд из того же источника, что sitemap.
  describe('/llms-full.txt', () => {
    const url = 'https://metravel.by/llms-full.txt'
    const body = [
      '# MeTravel', '', '> Путеводитель.', '', '## Статьи', '',
      '- [Красный \\[Берег\\]](https://metravel.by/travels/krasnyy-bereg): Усадьба; Беларусь',
      '- [Наш Вьетнам](https://metravel.by/travels/ourvietnam)',
      '', '## Квесты', '',
      '- [Хавис Аманда](https://metravel.by/quests/256/helsinki-havis-amanda): Финляндия, Хельсинки', '',
    ].join('\n')
    const sitemap = (paths: string[]) => `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => `<url><loc>https://metravel.by${p}</loc></url>`).join('')}</urlset>`
    const listed = sitemap(['/', '/travels/krasnyy-bereg', '/travels/ourvietnam', '/quests/256/helsinki-havis-amanda'])
    const response = { url, finalUrl: url, status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' }, body }
    const codes = (result: { issues: { code: string }[] }) => result.issues.map((issue) => issue.code)

    it('accepts the sitemap articles in sitemap order', () => {
      expect(validateLlmsFullResponse(response, listed).issues).toEqual([])
    })

    it('rejects the whole snapshot when a part disconnects after the headers', async () => {
      const http = require('node:http')
      const { EventEmitter } = require('node:events')
      const { PassThrough } = require('node:stream')
      const origin = 'http://example.test'
      const get = jest.spyOn(http, 'get').mockImplementation((...args: unknown[]) => {
        const [target, , respond] = args as [string, unknown, (body: unknown) => void]
        const stream = Object.assign(new PassThrough(), { statusCode: 200, headers: {} })
        respond(stream)
        if (target.includes('?part=1&v=')) stream.destroy(new Error('interrupted body'))
        else stream.end(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${origin}/sitemap.xml?part=1&amp;v=${'a'.repeat(64)}</loc></sitemap></sitemapindex>`)
        return new EventEmitter()
      })
      try {
        await expect(loadTargetUrls(origin)).rejects.toThrow('interrupted body')
        expect(get).toHaveBeenCalledTimes(2)
      } finally {
        get.mockRestore()
      }
    })

    it('compares llms-full with both loaded parts before adding static URLs', async () => {
      const origin = 'https://metravel.by'
      const root = origin + '/sitemap.xml'
      const parts = [sitemap(['/travels/krasnyy-bereg']), sitemap(['/travels/ourvietnam'])]
      const version = require('node:crypto').createHash('sha256').update(parts.join('')).digest('hex')
      const files: Record<string, string> = {
        [root]: '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + [1, 2].map((n) => `<sitemap><loc>${root}?part=${n}&amp;v=${version}</loc></sitemap>`).join('') + '</sitemapindex>',
        [root + '?part=1&v=' + version]: parts[0],
        [root + '?part=2&v=' + version]: parts[1],
      }
      const read = async (target: string) => ({ status: 200, headers: {}, body: files[target] })
      const { sitemapUrls, urls } = await loadTargetUrls(origin, read)
      expect(sitemapUrls).toHaveLength(2)
      expect(urls).toContain(origin + '/travels/ourvietnam')
      expect(validateLlmsFullResponse(response, sitemapUrls).issues).toEqual([])
      expect(codes(validateLlmsFullResponse(response, sitemapUrls.slice(0, 1)))).toEqual(['llms_full.sitemap_parity'])
    })

    it.each([
      [['/travels/ourvietnam', '/travels/krasnyy-bereg']],
      [['/travels/krasnyy-bereg']],
      [['/travels/krasnyy-bereg', '/travels/ourvietnam', '/travels/new-article']],
    ])('reports articles that differ from the sitemap (%j)', (paths) => {
      expect(codes(validateLlmsFullResponse(response, sitemap(paths)))).toEqual(['llms_full.sitemap_parity'])
    })

    it('does not compare against a sitemap index', () => {
      expect(validateLlmsFullResponse(response, '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>https://metravel.by/s.xml</loc></sitemap></sitemapindex>').issues).toEqual([])
    })

    it.each([
      [{ status: 404 }, 'llms_full.status'],
      [{ status: 503, body: '' }, 'llms_full.status'],
      [{ headers: { 'content-type': 'text/html' } }, 'llms_full.content_type'],
      [{ body: body.replace('## Квесты', '## Quests') }, 'llms_full.body.sections'],
    ])('rejects an incorrect response (%j)', (override, code) => {
      expect(codes(validateLlmsFullResponse({ ...response, ...override }, listed))).toContain(code)
    })
  })

  // #2896: неизвестный slug квеста обязан отвечать 404 без редиректа.
  it('requires the unknown quest slug probe to answer 404 in place', () => {
    const url = 'https://metravel.by/quests/this-quest-does-not-exist-404'
    expect(NOT_FOUND_PROBE_PATHS).toContain('/quests/this-quest-does-not-exist-404')
    expect(validateNotFoundProbe({ url, finalUrl: url, status: 404, headers: {}, body: '' }).issues).toEqual([])
    expect(validateNotFoundProbe({ url, finalUrl: url, status: 200, headers: {}, body: '<html></html>' }).issues.map((issue: { code: string }) => issue.code))
      .toEqual(['notfound.status'])
    expect(validateNotFoundProbe({ url, finalUrl: 'https://metravel.by/quests', status: 200, headers: {}, body: '' }).issues.map((issue: { code: string }) => issue.code))
      .toEqual(['notfound.status', 'notfound.redirect'])
  })

  it('classifies page types by URL', () => {
    expect(detectPageType('https://metravel.by/')).toBe('home')
    expect(detectPageType('https://metravel.by/travels/test')).toBe('travel')
    expect(detectPageType('https://metravel.by/article/1')).toBe('article')
    expect(detectPageType('https://metravel.by/login')).toBe('auth')
  })

  it('parses sitemap loc entries', () => {
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      '<url><loc>https://metravel.by/</loc></url>',
      '<url><loc>https://metravel.by/travels/test</loc></url>',
      '</urlset>',
    ].join('')

    expect(parseSitemapUrls(xml)).toEqual([
      'https://metravel.by/',
      'https://metravel.by/travels/test',
    ])
  })

  it('detects canonical mismatch', () => {
    const issues = validateCanonical(
      'https://metravel.by/travels/other',
      '<link rel="canonical" href="https://metravel.by/travels/other"/>',
      'https://metravel.by/travels/test'
    )

    expect(issues.some((issue: any) => issue.code === 'canonical.mismatch')).toBe(true)
  })

  it('requires home mobile assets', () => {
    const issues = validateHomeAssets('<head></head>')
    expect(issues.map((issue: any) => issue.code)).toEqual(
      expect.arrayContaining(['icon.apple-touch.missing', 'manifest.missing'])
    )
  })

  it('requires SSR travel h1 and article schema', () => {
    const issues = validateTravelHtml('<html><head></head><body></body></html>')
    expect(issues.map((issue: any) => issue.code)).toEqual(
      expect.arrayContaining(['travel.h1.count', 'travel.h1.marker', 'travel.schema.article'])
    )
  })

  it('accepts the real loader-owned heading and its shared Article graph', () => {
    const html = '<h1 data-router-travel-h1="true">Travel title</h1>'
      + '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Article"},{"@type":"BreadcrumbList"}]}</script>'
    expect(validateTravelHtml(html)).toEqual([])
    expect(validateTravelHtml(html.replace('<h1 ', '<h1 hidden ')).map((issue: { code: string }) => issue.code))
      .toContain('travel.h1.hidden')
    expect(validateTravelHtml(`<style>[data-router-travel-h1="true"]{display:none}</style>${html}`)
      .map((issue: { code: string }) => issue.code)).toContain('travel.h1.hidden')
  })

  it('rejects hidden, clipped, and duplicate travel H1 contracts', () => {
    const hidden = '<style>.ssg-travel-h1{position:absolute;width:1px;height:1px;clip:rect(0,0,0,0)}</style><h1 class="ssg-travel-h1">Travel title</h1>'
    expect(hasVisibleTravelSsgH1(hidden)).toBe(false)
    expect(validateTravelHtml(hidden).map((issue: any) => issue.code)).toContain('travel.h1.hidden')

    const visibleDuplicate = '<h1 class="ssg-travel-h1">Travel title</h1><h1>Duplicate</h1>'
    expect(hasVisibleTravelSsgH1(visibleDuplicate)).toBe(true)
    expect(validateTravelHtml(visibleDuplicate).map((issue: any) => issue.code)).toContain('travel.h1.count')

    const hiddenByLaterRule = '<style>.ssg-travel-h1{color:#111}html.ready .ssg-travel-h1{display:none}</style><h1 class="ssg-travel-h1">Travel title</h1>'
    expect(hasVisibleTravelSsgH1(hiddenByLaterRule)).toBe(false)
  })

  it.each(['/map', '/articles', '/contact'])(
    'requires exactly one raw H1 on %s',
    (path) => {
      expect(validateCorePageH1('<main></main>', `https://metravel.by${path}`)).toEqual([
        expect.objectContaining({ code: 'page.h1.count' }),
      ])
      expect(
        validateCorePageH1('<main><h1>Page title</h1></main>', `https://metravel.by${path}`),
      ).toEqual([])
      expect(
        validateCorePageH1(
          '<main><h1>Page title</h1><h1>Duplicate</h1></main>',
          `https://metravel.by${path}`,
        ),
      ).toEqual([expect.objectContaining({ code: 'page.h1.count' })])
    },
  )

  it('does not impose the core-page H1 contract on unrelated routes', () => {
    expect(validateCorePageH1('<main></main>', 'https://metravel.by/about')).toEqual([])
  })

  it('fails when sitemap sends X-Robots-Tag noindex', () => {
    const result = validateSitemapResponse({
      url: 'https://metravel.by/sitemap.xml',
      finalUrl: 'https://metravel.by/sitemap.xml',
      status: 200,
      headers: {
        'content-type': 'application/xml; charset=utf-8',
        'x-robots-tag': 'noindex, nofollow',
      },
      body: '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',
    })

    expect(result.issues.map((issue: any) => issue.code)).toContain('sitemap.xrobots.noindex')
  })

  it('accepts a valid sitemap response', () => {
    const result = validateSitemapResponse({
      url: 'https://metravel.by/sitemap.xml',
      finalUrl: 'https://metravel.by/sitemap.xml',
      status: 200,
      headers: {
        'content-type': 'application/xml; charset=utf-8',
      },
      body: '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://metravel.by/</loc></url></urlset>',
    })

    expect(result.issues).toEqual([])
  })

  it('accepts a valid travel page HTML', () => {
    const html = [
      '<!DOCTYPE html>',
      '<html lang="ru">',
      '<head>',
      '<title>Travel title | MeTravel</title>',
      '<meta name="description" content="1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890"/>',
      '<link rel="canonical" href="https://metravel.by/travels/test"/>',
      '<meta property="og:title" content="Travel title | MeTravel"/>',
      '<meta property="og:description" content="1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890"/>',
      '<meta property="og:image" content="https://metravel.by/image.jpg"/>',
      '<meta property="og:url" content="https://metravel.by/travels/test"/>',
      '<meta property="og:type" content="article"/>',
      '<meta name="twitter:card" content="summary_large_image"/>',
      '<meta name="twitter:title" content="Travel title | MeTravel"/>',
      '<meta name="twitter:description" content="1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890"/>',
      '<meta name="twitter:image" content="https://metravel.by/image.jpg"/>',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Travel title | MeTravel"}</script>',
      '</head>',
      '<body><h1 class="ssg-travel-h1">Travel title</h1></body>',
      '</html>',
    ].join('')

    const result = validatePageResult({
      url: 'https://metravel.by/travels/test',
      finalUrl: 'https://metravel.by/travels/test',
      status: 200,
      headers: {},
      body: html,
    })

    expect(result.issues).toEqual([])
  })

  it('fails when a checked URL redirects before the final HTML', () => {
    const html = [
      '<!DOCTYPE html>',
      '<html lang="ru">',
      '<head>',
      '<title>About | MeTravel</title>',
      '<meta name="description" content="1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890"/>',
      '<link rel="canonical" href="https://metravel.by/about"/>',
      '<meta property="og:title" content="About | MeTravel"/>',
      '<meta property="og:description" content="1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890"/>',
      '<meta property="og:image" content="https://metravel.by/image.jpg"/>',
      '<meta property="og:url" content="https://metravel.by/about"/>',
      '<meta property="og:type" content="website"/>',
      '<meta name="twitter:card" content="summary_large_image"/>',
      '<meta name="twitter:title" content="About | MeTravel"/>',
      '<meta name="twitter:description" content="1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890 1234567890"/>',
      '<meta name="twitter:image" content="https://metravel.by/image.jpg"/>',
      '</head>',
      '<body></body>',
      '</html>',
    ].join('')

    const result = validatePageResult({
      url: 'https://metravel.by/about/',
      finalUrl: 'https://metravel.by/about',
      status: 200,
      headers: {},
      body: html,
    })

    expect(result.issues.map((issue: any) => issue.code)).toContain('http.redirect')
  })

  describe('robots expectations', () => {
    const CLOSED = '<meta name="robots" content="noindex, nofollow"/>'
    const OPEN = '<meta name="robots" content="max-image-preview:large"/>'
    const codes = (html: string, pageType: string, url: string) =>
      validateRobots(html, pageType, url).map((issue: any) => issue.code)

    // The articles section is closed end to end by the shared static route table
    // (utils/seoRoutes/staticRoutes.js, applied by postprocess-route-shells.js) and is
    // absent from the sitemap, but the gate hardcodes /articles into its core
    // queue — so it used to report the intended state as robots.noindex on
    // every deploy.
    it.each([
      ['https://metravel.by/articles', 'page'],
      ['https://metravel.by/articles/', 'page'],
      ['https://metravel.by/article', 'page'],
      ['https://metravel.by/article/1', 'article'],
      ['https://metravel.by/places', 'page'],
    ])('accepts noindex on the deliberately closed %s', (url, pageType) => {
      expect(codes(CLOSED, pageType, url)).toEqual([])
    })

    it('still rejects noindex on routes that must stay indexable', () => {
      expect(codes(CLOSED, 'map', 'https://metravel.by/map')).toEqual(['robots.noindex'])
      expect(codes(CLOSED, 'travel', 'https://metravel.by/travels/test')).toEqual([
        'robots.noindex',
      ])
      expect(codes(CLOSED, 'home', 'https://metravel.by/')).toEqual(['robots.noindex'])
    })

    // The mirror defect: /places reached the 2026-08-08 audit precisely because
    // a closed route was live and indexable with no sitemap entry.
    it('rejects a closed route that quietly reopens', () => {
      expect(codes(OPEN, 'page', 'https://metravel.by/articles')).toEqual([
        'robots.closed.indexable',
      ])
      expect(codes('<title>x</title>', 'article', 'https://metravel.by/article/1')).toEqual([
        'robots.closed.indexable',
      ])
    })

    // #1762: страновой лендинг квестов идёт в выдачу, только если собирает
    // больше одного города, — на 04.09.2026 это 13 адресов из 32, а остальные
    // 19 несут `noindex, follow`. Все 32 лежат в sitemap.xml, который этот гейт
    // обходит целиком, поэтому без исключения деплой падал бы девятнадцатью
    // `robots.noindex`. Кто именно из них обязан быть закрыт, здесь неизвестно:
    // это знает каталог, и решает гейт глубины SSR-проекции квестов
    // (scripts/lib/questWebProjection.js).
    it('leaves the quest country family to the build-time gate, in both directions', () => {
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/country/france')).toEqual([])
      expect(codes(OPEN, 'page', 'https://metravel.by/quests/country/belarus')).toEqual([])
      expect(codes('<title>x</title>', 'page', 'https://metravel.by/quests/country/poland')).toEqual([])
    })

    // #1998: с 20.09.2026 сборка тем же build-owned `noindex, follow` снимает с
    // выдачи посадочную города без заметок о местах и детальную ниже порога
    // #1930 (партия 19.09.2026: 20 городов и 2 детальные), а backend sitemap.xml
    // перечисляет их по-прежнему — без исключения каждый деплой давал бы 22
    // `robots.noindex`. Обязан ли адрес быть закрыт, знает каталог, и это
    // решает гейт глубины SSR-проекции квестов (scripts/lib/questWebProjection.js).
    it('leaves city landings and quest pages to the build-time gate, in both directions', () => {
      expect(hasCatalogDecidedIndexability('https://metravel.by/quests/tartu')).toBe(true)
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/tartu')).toEqual([])
      expect(codes(OPEN, 'page', 'https://metravel.by/quests/grodno')).toEqual([])
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/94/luninets-railway')).toEqual([])
      expect(codes(OPEN, 'page', 'https://metravel.by/quests/nis/nis-eight-seals/')).toEqual([])
    })

    it('does not extend that exception to the static quest routes', () => {
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests')).toEqual(['robots.noindex'])
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/country')).toEqual(['robots.noindex'])
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/scenario')).toEqual(['robots.noindex'])
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/map')).toEqual(['robots.noindex'])
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/theme')).toEqual(['robots.noindex'])
      expect(hasCatalogDecidedIndexability('https://metravel.by/quests/theme/halloween')).toBe(false)
      expect(hasCatalogDecidedIndexability('https://metravel.by/quests/theme/unknown')).toBe(false)
      expect(codes(CLOSED, 'page', 'https://metravel.by/quests/grodno/castle/extra')).toEqual([
        'robots.noindex',
      ])
    })

    // Исключение отличает город от статического роута по СПИСКУ сегментов, а
    // список — ручной. Новый роут под `/quests/` (`app/(tabs)/quests/*`) без
    // строки в этом списке молча попадёт в семейство «решает каталог», и его
    // `noindex` перестанет быть ошибкой — ровно тот пермиссивный дефолт, ради
    // которого проверка и существует. Поэтому роутер спрашивается здесь.
    it('keeps every static quest route out of the catalog-decided family', () => {
      const routesDir = path.join(process.cwd(), 'app', '(tabs)', 'quests')
      // `scenario.web.tsx` — платформенный вариант того же сегмента, не новый роут.
      const staticSegments = [
        ...new Set(
          fs
            .readdirSync(routesDir, { withFileTypes: true })
            .map((entry: any) => entry.name.replace(/(\.(web|native|ios|android))?\.tsx$/, '')),
        ),
      ].filter((name: string) => name !== 'index' && !name.startsWith('[') && !name.startsWith('_'))

      expect(staticSegments.sort()).toEqual(['country', 'map', 'scenario', 'theme'])
      for (const segment of staticSegments) {
        expect(hasCatalogDecidedIndexability(`https://metravel.by/quests/${segment}`)).toBe(false)
      }
    })

    it('keeps the auth contract and falls back to strict when the URL is unknown', () => {
      expect(codes('<title>x</title>', 'auth', 'https://metravel.by/login')).toEqual([
        'robots.auth',
      ])
      expect(validateRobots(CLOSED, 'page', undefined).map((i: any) => i.code)).toEqual([
        'robots.noindex',
      ])
    })
  })

  // #2008: /articles закрыт (`noindex, nofollow`), а его описание в 78 символов
  // давало `description.length` на каждом деплое, хотя длина описания нужна
  // только сниппету в выдаче, куда закрытая страница не попадает.
  describe('description length on pages closed from search', () => {
    // Строка маршрута /articles из utils/seoRoutes/staticRoutes.js.
    const ARTICLES_DESC =
      'Читай статьи и заметки путешественников. Полезные советы, маршруты и лайфхаки.'
    const TOO_LONG_DESC = 'Описание длиннее ста семидесяти символов. '.repeat(5)
    const codes = (issues: any[]) => issues.map((issue) => issue.code)

    it('keeps the length rule on indexable pages', () => {
      expect(codes(validateDescription(ARTICLES_DESC, 1))).toEqual(['description.length'])
      expect(codes(validateDescription(ARTICLES_DESC, 1, { noindex: false }))).toEqual([
        'description.length',
      ])
      expect(codes(validateDescription(TOO_LONG_DESC, 1, { noindex: false }))).toEqual([
        'description.length',
      ])
    })

    it('skips the length rule on noindex pages, below and above the range', () => {
      expect(validateDescription(ARTICLES_DESC, 1, { noindex: true })).toEqual([])
      expect(validateDescription(TOO_LONG_DESC, 1, { noindex: true })).toEqual([])
    })

    it('still reports template breakage on noindex pages', () => {
      expect(codes(validateDescription('', 1, { noindex: true }))).toEqual(['description.missing'])
      expect(codes(validateDescription(FALLBACK_DESC, 1, { noindex: true }))).toEqual([
        'description.generic',
      ])
      expect(codes(validateDescription(ARTICLES_DESC, 2, { noindex: true }))).toEqual([
        'description.duplicate',
      ])
    })

    const pageIssues = (route: string, robots: string) => {
      const url = `https://metravel.by${route}`
      const title = 'Статьи о путешествиях, маршрутах и советах | MeTravel'
      const body = [
        '<!DOCTYPE html><html lang="ru"><head>',
        `<title>${title}</title>`,
        `<meta name="description" content="${ARTICLES_DESC}"/>`,
        `<meta name="robots" content="${robots}"/>`,
        `<link rel="canonical" href="${url}"/>`,
        `<meta property="og:title" content="${title}"/>`,
        `<meta property="og:description" content="${ARTICLES_DESC}"/>`,
        '<meta property="og:image" content="https://metravel.by/image.jpg"/>',
        `<meta property="og:url" content="${url}"/>`,
        '<meta property="og:type" content="website"/>',
        '<meta name="twitter:card" content="summary_large_image"/>',
        `<meta name="twitter:title" content="${title}"/>`,
        `<meta name="twitter:description" content="${ARTICLES_DESC}"/>`,
        '<meta name="twitter:image" content="https://metravel.by/image.jpg"/>',
        '</head><body><h1>Статьи</h1></body></html>',
      ].join('')
      return validatePageResult({ url, finalUrl: url, status: 200, headers: {}, body }).issues
    }

    it('lets the closed /articles pass clean and flags the same text on an indexable page', () => {
      expect(pageIssues('/articles', 'noindex, nofollow')).toEqual([])
      expect(codes(pageIssues('/about', 'max-image-preview:large'))).toEqual([
        'description.length',
      ])
    })

    // Признак читается из robots самой страницы, а не из списка маршрутов:
    // посадочная города квестов бывает и закрытой, и открытой (#1998).
    it('follows the page robots rather than a list of routes', () => {
      expect(pageIssues('/quests/tartu', 'noindex, follow')).toEqual([])
      expect(codes(pageIssues('/quests/tartu', 'max-image-preview:large'))).toEqual([
        'description.length',
      ])
    })
  })
})
