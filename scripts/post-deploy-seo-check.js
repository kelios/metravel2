#!/usr/bin/env node
/**
 * Post-deploy SEO checker.
 *
 * Validates raw HTML on production after deploy:
 * - status code / final URL
 * - title / description / canonical
 * - Open Graph / Twitter meta
 * - robots rules
 * - travel page SSR markers (H1 + Article JSON-LD)
 * - mobile icon / manifest presence on home
 * - plain-text discovery index at /llms.txt
 * - backend catalog index at /llms-full.txt: every sitemap article, in sitemap order (#4376)
 *
 * `--help` prints USAGE below; every flag goes through the shared SEO CLI
 * contract (#1391). The hand-rolled `args.indexOf('--url')` this replaced answered
 * a typo with the default target, so `--ur https://dev.metravel.by` gated
 * PRODUCTION while reporting on the site nobody asked about (`SEO-OPS-001`).
 *
 * Exit codes: 0 = clean, 1 = errors found, 2 = bad invocation.
 */

require('./lib/prodLoadGate')
const { decodeLocation, readSitemap } = require('./lib/sitemapReader')
const https = require('https')
const http = require('http')

const {
  parseCliArgs,
  requireNonEmptySelection,
  requireNoBatchFailures,
  runCli,
} = require('./lib/cli-contract')
const { mapWithConcurrency } = require('./lib/concurrency')
const { PROD_LOAD_CEILINGS, prodSafeConcurrency } = require('./lib/prodLoadBudget')

const USAGE = `Post-deploy SEO check — metravel.by

Usage:
  node scripts/post-deploy-seo-check.js [options]

Options:
  --url <origin>        origin to check (default https://metravel.by)
  --verbose             also list passing pages and warning-only pages
  --json                print the full summary as JSON instead of a report
  --limit <n>           check only the first n queued URLs, 0 = all (default 0)
  --concurrency <n>     parallel page fetches (default 3; production is capped at 3)
  --insecure            skip TLS certificate validation (same as SEO_TEST_INSECURE=1)
  --help, -h            print this help and exit

Examples:
  node scripts/post-deploy-seo-check.js
  node scripts/post-deploy-seo-check.js --url https://dev.metravel.by --limit 30 --verbose`

/**
 * Every flag this script accepts. Anything else is a UsageError, so a mistyped
 * flag can no longer widen or redirect a production gate silently (#1391).
 */
const CLI_SPEC = {
  name: 'post-deploy-seo-check',
  usage: USAGE,
  selection: 'sitemap entries',
  flags: {
    url: {
      type: 'string',
      valueName: 'an origin',
      default: 'https://metravel.by',
      stripTrailingSlash: true,
    },
    verbose: { type: 'boolean' },
    json: { type: 'boolean' },
    limit: { type: 'int', min: 0, valueName: 'a non-negative integer', default: 0 },
    concurrency: { type: 'int', min: 1, valueName: 'a positive integer', default: PROD_LOAD_CEILINGS.page },
    insecure: { type: 'boolean' },
  },
}

const parseArgs = (argv) => parseCliArgs(argv, CLI_SPEC)

// Assigned in main() right after the parse: a module-level parse would run
// before runCli() could map a UsageError onto exit code 2.
let SITE = ''
let VERBOSE = false
let JSON_OUTPUT = false
let INSECURE_TLS = false
let LIMIT = 0
let CONCURRENCY = PROD_LOAD_CEILINGS.page

// nginx gives an SSR render `proxy_read_timeout 15s` and then answers from its
// static fallback (503 + Retry-After when there is none). The client waits a
// little longer, so it sees nginx's verdict instead of cutting it off.
const PAGE_FETCH_TIMEOUT_MS = 20000
// A 5xx from the parallel pass is asked again alone; Retry-After is honoured
// within this cap so a retry never stalls the deploy tail.
const OVERLOAD_RETRY_MAX_DELAY_MS = 5000
// Our own load overloads a few pages; a site that is down answers 5xx on all
// of them, and retrying each alone (up to 5 s wait + 15 s nginx timeout) would
// stretch the deploy tail by minutes. Pages past this cap keep their 5xx error.
const OVERLOAD_RETRY_MAX_PAGES = 6

const FALLBACK_DESC = 'Найди место для путешествия и поделись своим опытом.'
const GENERIC_TITLES = new Set(['Metravel', 'MeTravel', 'Статья | Metravel', 'Статья | MeTravel'])

function fetchUrl(url, redirectDepth = 0, originalUrl = url, retried = false) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http
    const opts = {
      timeout: PAGE_FETCH_TIMEOUT_MS,
      headers: { 'User-Agent': 'MeTravelPostDeploySEOCheck/1.0' },
      ...(retried ? { agent: false } : {}),
    }
    if (mod === https) opts.rejectUnauthorized = !INSECURE_TLS

    let responded = false
    let timedOut = false
    const req = mod.get(url, opts, (res) => {
      responded = true
      const status = Number(res.statusCode || 0)
      if (status >= 300 && status < 400 && res.headers.location) {
        if (redirectDepth > 5) {
          reject(new Error(`Too many redirects for ${url}`))
          return
        }
        const nextUrl = res.headers.location.startsWith('http')
          ? res.headers.location
          : new URL(res.headers.location, url).toString()
        fetchUrl(nextUrl, redirectDepth + 1, originalUrl).then(resolve, reject)
        return
      }

      let body = ''
      res.setEncoding('utf8')
      res.once('error', reject)
      res.on('data', (chunk) => { body += chunk })
      res.on('end', () => {
        resolve({
          url: originalUrl,
          finalUrl: url,
          status,
          headers: res.headers,
          body,
        })
      })
    })

    req.on('error', (error) => {
      // nginx closes an idle keep-alive socket; a GET written into it at that
      // moment fails with "socket hang up" and never reaches the server (#2827).
      // Retry it once on a new connection; real answers are never repeated.
      // A timeout destroys the request, which also surfaces as ECONNRESET on a
      // reused socket; it is already rejected and must not turn into a retry.
      if (!retried && !responded && !timedOut && req.reusedSocket && ['ECONNRESET', 'EPIPE'].includes(error.code)) {
        fetchUrl(url, redirectDepth, originalUrl, true).then(resolve, reject)
        return
      }
      reject(error)
    })
    req.on('timeout', () => {
      timedOut = true
      req.destroy()
      reject(new Error(`Timeout: ${url}`))
    })
  })
}

function normalizeComparableUrl(input) {
  try {
    const parsed = new URL(input)
    parsed.hash = ''
    if (parsed.pathname !== '/') {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '')
    }
    return parsed.toString()
  } catch {
    return String(input || '').trim()
  }
}

function normalizeFetchedUrl(input) {
  try {
    const parsed = new URL(input)
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return String(input || '').trim()
  }
}

function extractTitle(html) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  return match ? match[1].replace(/\s+/g, ' ').trim() : ''
}

function extractCanonical(html) {
  const match = html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]*)"[^>]*\/?>/i)
  return match ? match[1].trim() : ''
}

function extractMetaContents(html, attr, value) {
  const pattern = new RegExp(`<meta[^>]*${attr}="${value}"[^>]*\\/?>`, 'gi')
  const matches = html.match(pattern) || []
  return matches.map((item) => item.match(/content="([^"]*)"/i)?.[1]?.trim() || '')
}

/**
 * Первый `<meta name="robots">` страницы — её фактическое состояние индексации:
 * по нему `validateRobots` сверяет ожидание маршрута, а `validateDescription`
 * решает, мерить ли сниппет.
 */
function extractRobots(html) {
  return extractMetaContents(html, 'name', 'robots')[0] || ''
}

function countMatches(html, pattern) {
  return (html.match(pattern) || []).length
}

function extractJsonLdScripts(html) {
  return [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
}

function getHeaderValue(headers, name) {
  const raw = headers?.[String(name || '').toLowerCase()]
  if (Array.isArray(raw)) return raw.join(', ')
  return typeof raw === 'string' ? raw : ''
}

function detectPageType(url) {
  const pathname = new URL(url).pathname
  if (pathname === '/') return 'home'
  if (pathname.startsWith('/travels/')) return 'travel'
  if (pathname.startsWith('/article/')) return 'article'
  if (pathname === '/search') return 'search'
  if (pathname === '/map') return 'map'
  if (pathname === '/login' || pathname === '/registration') return 'auth'
  return 'page'
}

function validateTitle(title, pageType) {
  const issues = []
  if (!title) {
    issues.push({ severity: 'error', code: 'title.missing', message: 'Missing <title>' })
    return issues
  }
  if (GENERIC_TITLES.has(title)) {
    issues.push({ severity: 'error', code: 'title.generic', message: `Generic title: "${title}"` })
  }
  if (title.length < 10 || title.length > 70) {
    issues.push({
      severity: pageType === 'travel' || pageType === 'article' ? 'warning' : 'warning',
      code: 'title.length',
      message: `Suspicious title length ${title.length}`,
    })
  }
  return issues
}

/**
 * `noindex` — страница закрыта от выдачи своим `<meta name="robots">`.
 * Длина описания — метрика сниппета в поисковой выдаче, а закрытая страница в
 * выдачу не попадает: `/articles` (`noindex, nofollow`, 78 символов при нижней
 * границе 80) давал этим правилом одно и то же предупреждение на каждом деплое
 * (#2008). `duplicate`, `missing` и `generic` ловят поломку шаблона, а не
 * качество сниппета, поэтому проверяются на любой странице.
 */
function validateDescription(desc, count, { noindex = false } = {}) {
  const issues = []
  if (count !== 1) {
    issues.push({
      severity: 'error',
      code: 'description.duplicate',
      message: `Expected exactly 1 meta description, found ${count}`,
    })
  }
  if (!desc) {
    issues.push({ severity: 'error', code: 'description.missing', message: 'Missing meta description' })
    return issues
  }
  if (desc === FALLBACK_DESC) {
    issues.push({
      severity: 'error',
      code: 'description.generic',
      message: 'Description is generic fallback',
    })
  }
  if (!noindex && (desc.length < 80 || desc.length > 170)) {
    issues.push({
      severity: 'warning',
      code: 'description.length',
      message: `Suspicious description length ${desc.length}`,
    })
  }
  return issues
}

function validateCanonical(canonical, html, finalUrl) {
  const issues = []
  const count = countMatches(html, /<link[^>]*rel="canonical"[^>]*\/?>/gi)
  if (!canonical) {
    issues.push({ severity: 'error', code: 'canonical.missing', message: 'Missing canonical' })
    return issues
  }
  if (count !== 1) {
    issues.push({
      severity: 'error',
      code: 'canonical.duplicate',
      message: `Expected exactly 1 canonical, found ${count}`,
    })
  }
  if (normalizeComparableUrl(canonical) !== normalizeComparableUrl(finalUrl)) {
    issues.push({
      severity: 'error',
      code: 'canonical.mismatch',
      message: `Canonical mismatch: "${canonical}" vs "${finalUrl}"`,
    })
  }
  return issues
}

function validateSocialMeta(html, title, desc, canonical, pageType) {
  const issues = []
  const ogTitle = extractMetaContents(html, 'property', 'og:title')[0] || ''
  const ogDesc = extractMetaContents(html, 'property', 'og:description')[0] || ''
  const ogImage = extractMetaContents(html, 'property', 'og:image')[0] || ''
  const ogUrl = extractMetaContents(html, 'property', 'og:url')[0] || ''
  const ogType = extractMetaContents(html, 'property', 'og:type')[0] || ''
  const twitterCard = extractMetaContents(html, 'name', 'twitter:card')[0] || ''
  const twitterTitle = extractMetaContents(html, 'name', 'twitter:title')[0] || ''
  const twitterDesc = extractMetaContents(html, 'name', 'twitter:description')[0] || ''
  const twitterImage = extractMetaContents(html, 'name', 'twitter:image')[0] || ''

  if (!ogTitle) issues.push({ severity: 'error', code: 'og.title.missing', message: 'Missing og:title' })
  if (!ogDesc) issues.push({ severity: 'error', code: 'og.description.missing', message: 'Missing og:description' })
  if (!ogImage) issues.push({ severity: 'error', code: 'og.image.missing', message: 'Missing og:image' })
  if (!ogUrl) issues.push({ severity: 'error', code: 'og.url.missing', message: 'Missing og:url' })
  if (!ogType) issues.push({ severity: 'error', code: 'og.type.missing', message: 'Missing og:type' })
  if (ogTitle && ogTitle !== title) {
    issues.push({ severity: 'error', code: 'og.title.mismatch', message: 'og:title differs from <title>' })
  }
  if (ogDesc && ogDesc !== desc) {
    issues.push({ severity: 'warning', code: 'og.description.mismatch', message: 'og:description differs from description' })
  }
  if (ogUrl && normalizeComparableUrl(ogUrl) !== normalizeComparableUrl(canonical)) {
    issues.push({ severity: 'error', code: 'og.url.mismatch', message: 'og:url differs from canonical' })
  }
  const expectedOgType = pageType === 'travel' || pageType === 'article' ? 'article' : 'website'
  if (ogType && ogType !== expectedOgType) {
    issues.push({
      severity: 'error',
      code: 'og.type.invalid',
      message: `Expected og:type="${expectedOgType}", got "${ogType}"`,
    })
  }
  if (ogImage && ogImage.includes('thumb_200')) {
    issues.push({ severity: 'error', code: 'og.image.thumb', message: 'og:image points to thumb_200' })
  }

  if (twitterCard !== 'summary_large_image') {
    issues.push({
      severity: 'error',
      code: 'twitter.card.invalid',
      message: `Expected twitter:card="summary_large_image", got "${twitterCard}"`,
    })
  }
  if (!twitterTitle) issues.push({ severity: 'error', code: 'twitter.title.missing', message: 'Missing twitter:title' })
  if (!twitterDesc) issues.push({ severity: 'error', code: 'twitter.description.missing', message: 'Missing twitter:description' })
  if (!twitterImage) issues.push({ severity: 'error', code: 'twitter.image.missing', message: 'Missing twitter:image' })

  return issues
}

/**
 * Routes the site deliberately keeps out of the index, where `noindex` is the
 * intended state and not a regression.
 *
 * The articles section is closed end to end: `scripts/postprocess-route-shells.js`
 * stamps `noindex, nofollow` on `/articles` (robots from
 * `utils/seoRoutes/staticRoutes.js`), on the id-less `/article` shell and
 * on every generated `/article/<id>` page, while `scripts/generate-sitemap.js`
 * emits none of them. This gate, though, hardcodes `/articles` into its core
 * route queue and treats every `page`/`article` as indexable, so it failed each
 * deploy on `robots.noindex` over a state the site had chosen on purpose.
 * `/places` is closed the same way (audit 2026-08-08) and would fail identically
 * the moment it entered the queue.
 *
 * Keep in sync with the `robots` fields in `utils/seoRoutes/staticRoutes.js` and
 * `scripts/postprocess-route-shells.js`.
 */
const INTENTIONALLY_NOINDEX_PATHS = new Set(['/articles', '/article', '/places'])

/**
 * Семейства, где ОБА состояния robots законны, а какое именно верно для
 * конкретного URL — решает каталог.
 *
 * `/quests/country/<alias>`: лендинг страны идёт в выдачу, только если его
 * собственный текст берёт общий порог глубины — объём и долю формулировок,
 * которых не повторяет другая страна (#1929); до этого порогом было «больше
 * одного города» (#1762). Замер по живому каталогу 15.09.2026: ни одна из 34
 * стран порога не берёт (112–270 слов при 300 и максимум 20,7% своей лексики
 * при 30%), поэтому все страновые адреса отдают `noindex, follow`, а 18 из них
 * всё ещё лежат в backend-owned sitemap.xml, который этот гейт обходит, — без
 * исключения он валил бы каждый деплой пачкой `robots.noindex` подряд.
 *
 * `/quests/<город>` и `/quests/<город>/<квест>` (#1998): с 20.09.2026 сборка
 * снимает с выдачи тем же build-owned `noindex, follow` посадочную города, чьи
 * квесты не оставляют заметок о местах (истории точек короче дайджеста
 * детальной, #1569), и детальную ниже порога #1930 — хотфикс по партии
 * 19.09.2026 дал 20 таких городов и 2 детальные, и все они лежат в том же
 * backend-owned sitemap.xml. Статические роуты каталога — `/quests`,
 * `/quests/country`, `/quests/scenario`, `/quests/map` — семейству не
 * принадлежат: их robots задаёт шаблон сборки, и здесь он проверяется строго.
 *
 * Инвариант при этом не теряется, он проверяется строже и раньше: текст
 * страницы известен только публикации, поэтому «этот лендинг обязан быть noindex, а
 * тот обязан им не быть» решает SSR-проекция квестов
 * (`scripts/lib/questWebProjection.js` → `scoreQuestPageLevel`) по всему
 * каталогу — до того, как страница станет доступна.
 * Здесь же остаются все прочие проверки страницы: title, description, canonical.
 */
const CATALOG_DECIDED_INDEXABILITY_PREFIXES = ['/quests/country/']
/** Посадочная города или детальная квеста: один или два сегмента после `/quests/`. */
const QUEST_CATALOG_PAGE_RE = /^\/quests\/([^/]+)(?:\/[^/]+)?$/
/** Первые сегменты под `/quests/`, которые городом не являются. */
const QUEST_STATIC_SEGMENTS = new Set(['country', 'scenario', 'map', 'theme'])

function pathnameOf(url) {
  if (!url) return null
  try {
    const pathname = new URL(url).pathname
    return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  } catch {
    return null
  }
}

function hasCatalogDecidedIndexability(url) {
  const normalized = pathnameOf(url)
  if (!normalized) return false
  if (CATALOG_DECIDED_INDEXABILITY_PREFIXES.some(
    (prefix) => normalized.startsWith(prefix) && normalized.length > prefix.length,
  )) {
    return true
  }
  const match = normalized.match(QUEST_CATALOG_PAGE_RE)
  return match !== null && !QUEST_STATIC_SEGMENTS.has(match[1])
}

function isIntentionallyNoindex(url) {
  const normalized = pathnameOf(url)
  if (!normalized) return false
  return INTENTIONALLY_NOINDEX_PATHS.has(normalized) || normalized.startsWith('/article/')
}

function validateRobots(html, pageType, url) {
  const issues = []
  // Ни «обязан быть индексируемым», ни «обязан быть закрытым» — обе проверки
  // ниже задают вопрос, ответ на который здесь неизвестен (см. комментарий у
  // CATALOG_DECIDED_INDEXABILITY_PREFIXES). Отвечает на него build-time гейт.
  if (hasCatalogDecidedIndexability(url)) return issues

  const robots = extractRobots(html)
  const deliberatelyClosed = isIntentionallyNoindex(url)
  if ((pageType === 'home' || pageType === 'search' || pageType === 'map' || pageType === 'page' || pageType === 'travel' || pageType === 'article') &&
      /noindex/i.test(robots) && !deliberatelyClosed) {
    issues.push({ severity: 'error', code: 'robots.noindex', message: `Indexable page has robots="${robots}"` })
  }
  // A closed route that quietly reopens is the same defect mirrored: `/places`
  // was found live as an indexable page with 605 characters of text and no
  // sitemap entry, which is how it reached the 2026-08-08 audit at all.
  if (deliberatelyClosed && !/noindex/i.test(robots)) {
    issues.push({
      severity: 'error',
      code: 'robots.closed.indexable',
      message: `Deliberately closed route has robots="${robots || '(none)'}"`,
    })
  }
  if (pageType === 'auth' && !/noindex/i.test(robots)) {
    issues.push({ severity: 'error', code: 'robots.auth', message: 'Auth page must be noindex' })
  }
  return issues
}

function validateSitemapResponse(result) {
  const issues = []
  const xRobotsTag = getHeaderValue(result.headers, 'x-robots-tag')
  const contentType = getHeaderValue(result.headers, 'content-type')

  if (result.status !== 200) {
    issues.push({
      severity: 'error',
      code: 'sitemap.status',
      message: `Sitemap returned HTTP ${result.status}`,
    })
  }

  if (xRobotsTag && /noindex/i.test(xRobotsTag)) {
    issues.push({
      severity: 'error',
      code: 'sitemap.xrobots.noindex',
      message: `Sitemap has X-Robots-Tag="${xRobotsTag}"`,
    })
  }

  if (contentType && !/xml/i.test(contentType)) {
    issues.push({
      severity: 'warning',
      code: 'sitemap.content_type',
      message: `Unexpected sitemap Content-Type "${contentType}"`,
    })
  }

  if (!/<(?:urlset|sitemapindex)\b/i.test(result.body || '')) {
    issues.push({
      severity: 'error',
      code: 'sitemap.body.invalid',
      message: 'Sitemap body is not valid XML sitemap markup',
    })
  }

  return {
    url: result.url,
    finalUrl: result.finalUrl,
    pageType: 'sitemap',
    title: '',
    issues,
  }
}

function validateLlmsResponse({ url, finalUrl, status, headers, body }) {
  const issues = []
  const contentType = getHeaderValue(headers, 'content-type')

  if (status !== 200 || finalUrl !== url) {
    issues.push({
      severity: 'error',
      code: 'llms.status',
      message: `Expected HTTP 200 without a redirect, got HTTP ${status} at ${finalUrl}`,
    })
  } else {
    if (!/^text\/plain(?:\s*;|$)/i.test(contentType)) {
      issues.push({
        severity: 'error',
        code: 'llms.content_type',
        message: `Expected text/plain, got "${contentType}"`,
      })
    }
    if (!/^# MeTravel\r?\n/.test(body) || !/^- \[[^\]\r\n]+\]\(https:\/\/[^\s)]+\)/m.test(body)) {
      issues.push({
        severity: 'error',
        code: 'llms.body.invalid',
        message: 'Expected a MeTravel Markdown heading and absolute hub links',
      })
    }
  }

  // #4501: the small public hub index (not /llms-full.txt) lists the canonical
  // games catalogue exactly once. Its text also covers printable activities.
  if (status === 200 && finalUrl === url && new URL(url).pathname === '/llms.txt') {
    const gamesLinks = [...body.matchAll(/^- \[[^\]\r\n]+\]\(https:\/\/metravel\.by\/games\)(?=:|\s|$)/gm)]
    if (gamesLinks.length !== 1) {
      issues.push({ severity: 'error', code: 'llms.games_hub', message: 'Expected exactly one canonical games catalogue link' })
    }
  }

  return { url, finalUrl, pageType: 'llms', title: '', issues }
}

const LLMS_FULL_ARTICLE_LINK = /^- \[(?:\\.|[^\]\\\r\n])+\]\((https:\/\/[^\s)]+)\)/gm

/**
 * #4376: the backend builds /llms-full.txt from the sitemap's own article source,
 * so its article links are exactly the sitemap's /travels/ URLs, in the same order.
 * The parity holds only for a single-page <urlset>; a sitemap index is not compared.
 */
function validateLlmsFullResponse(response, sitemapXml = '') {
  const result = validateLlmsResponse(response)
  const issues = result.issues.map((issue) => ({ ...issue, code: issue.code.replace(/^llms\./, 'llms_full.') }))
  const body = response.body || ''
  if (response.status === 200 && response.finalUrl === response.url) {
    if (!/\n## Статьи\n/.test(body) || !/\n## Квесты\n/.test(body)) {
      issues.push({
        severity: 'error',
        code: 'llms_full.body.sections',
        message: 'Expected the «Статьи» and «Квесты» sections',
      })
    }
    if (Array.isArray(sitemapXml) || /<urlset\b/i.test(sitemapXml)) {
      const articlesSection = body.split(/\n## Квесты\n/)[0]
      const indexed = [...articlesSection.matchAll(LLMS_FULL_ARTICLE_LINK)]
        .map((match) => normalizeComparableUrl(match[1]))
      const listed = (Array.isArray(sitemapXml) ? sitemapXml : parseSitemapUrls(sitemapXml))
        .filter((url) => /\/travels\/[^/]+$/.test(pathnameOf(url)))
        .map(normalizeComparableUrl)
      if (indexed.length !== listed.length || indexed.some((url, i) => url !== listed[i])) {
        issues.push({
          severity: 'error',
          code: 'llms_full.sitemap_parity',
          message: `Expected the sitemap's ${listed.length} articles in order, got ${indexed.length}`,
        })
      }
    }
  }
  return { ...result, pageType: 'llms-full', issues }
}

function getTravelSsgH1Tag(html) {
  const tags = String(html || '').match(/<h1\b[^>]*>/gi) || []
  return tags.find((tag) => {
    const className = tag.match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2] || ''
    return className.split(/\s+/).includes('ssg-travel-h1') || /\bdata-router-travel-h1=["']true["']/.test(tag)
  }) || ''
}

function hasHiddenTravelH1Declarations(value) {
  return /(?:^|;)\s*(?:position\s*:\s*absolute|display\s*:\s*none|visibility\s*:\s*hidden|overflow\s*:\s*hidden|clip(?:-path)?\s*:|(?:width|height)\s*:\s*(?:0(?:px)?|1px)|opacity\s*:\s*0)(?:\s*!important)?(?:;|$)/i.test(value)
}

function hasVisibleTravelSsgH1(html) {
  const tag = getTravelSsgH1Tag(html)
  if (!tag || /\s(?:hidden|inert)(?:\s|=|>)/i.test(tag) || /aria-hidden\s*=\s*["']true["']/i.test(tag)) {
    return false
  }
  const inlineStyle = tag.match(/\bstyle\s*=\s*(["'])(.*?)\1/i)?.[2] || ''
  const classStyles = [...String(html || '').matchAll(/(?:\.ssg-travel-h1|\[data-router-travel-h1(?:=["']true["'])?\])\s*\{([^}]*)\}/gi)]
    .map((match) => match[1])
  return !hasHiddenTravelH1Declarations(inlineStyle) &&
    !classStyles.some(hasHiddenTravelH1Declarations)
}

function validateTravelHtml(html) {
  const issues = []
  const h1Count = countMatches(html, /<h1\b/gi)
  if (h1Count !== 1) {
    issues.push({
      severity: 'error',
      code: 'travel.h1.count',
      message: `Expected exactly 1 raw HTML H1, found ${h1Count}`,
    })
  }
  if (!getTravelSsgH1Tag(html)) {
    issues.push({
      severity: 'error',
      code: 'travel.h1.marker',
      message: 'Missing normal-flow SSR travel H1 marker',
    })
  } else if (!hasVisibleTravelSsgH1(html)) {
    issues.push({
      severity: 'error',
      code: 'travel.h1.hidden',
      message: 'SSR travel H1 is hidden or clipped',
    })
  }
  const hasArticleJsonLd = extractJsonLdScripts(html).some((script) => {
    try {
      const parsed = JSON.parse(script)
      const graph = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.['@graph']) ? parsed['@graph'] : [parsed]
      return graph.some((node) => node?.['@type'] === 'Article')
    } catch {
      return false
    }
  })
  if (!hasArticleJsonLd) {
    issues.push({
      severity: 'error',
      code: 'travel.schema.article',
      message: 'Missing Article JSON-LD on travel page',
    })
  }
  return issues
}

const SINGLE_H1_CORE_PATHS = new Set(['/map', '/articles', '/contact'])

function validateCorePageH1(html, finalUrl) {
  const pathname = new URL(finalUrl).pathname.replace(/\/+$/, '') || '/'
  if (!SINGLE_H1_CORE_PATHS.has(pathname)) return []

  const h1Count = countMatches(html, /<h1\b/gi)
  if (h1Count === 1) return []

  return [{
    severity: 'error',
    code: 'page.h1.count',
    message: `Expected exactly 1 raw HTML H1 on ${pathname}, found ${h1Count}`,
  }]
}

function validateHomeAssets(html) {
  const issues = []
  if (!/<link(?=[^>]*rel="apple-touch-icon")(?=[^>]*sizes="180x180")(?=[^>]*href="[^"]+\.png")[^>]*>/i.test(html)) {
    issues.push({
      severity: 'error',
      code: 'icon.apple-touch.missing',
      message: 'Missing apple-touch-icon 180x180',
    })
  }
  if (!/<link[^>]*rel="manifest"[^>]*href="\/manifest\.json"/i.test(html)) {
    issues.push({
      severity: 'error',
      code: 'manifest.missing',
      message: 'Missing manifest link',
    })
  }
  return issues
}

function validatePageResult(result) {
  const issues = []
  const pageType = detectPageType(result.finalUrl)
  const html = result.body
  const title = extractTitle(html)
  const descriptions = extractMetaContents(html, 'name', 'description')
  const desc = descriptions[0] || ''
  const canonical = extractCanonical(html)
  const noindex = /noindex/i.test(extractRobots(html))

  if (result.status !== 200) {
    issues.push({
      severity: 'error',
      code: 'http.status',
      message: `Expected 200, got ${result.status}`,
    })
  }

  if (normalizeFetchedUrl(result.url) !== normalizeFetchedUrl(result.finalUrl)) {
    issues.push({
      severity: 'error',
      code: 'http.redirect',
      message: `URL redirected: "${result.url}" -> "${result.finalUrl}"`,
    })
  }

  issues.push(...validateTitle(title, pageType))
  issues.push(...validateDescription(desc, descriptions.length, { noindex }))
  issues.push(...validateCanonical(canonical, html, result.finalUrl))
  issues.push(...validateSocialMeta(html, title, desc, canonical, pageType))
  issues.push(...validateRobots(html, pageType, result.finalUrl))
  issues.push(...validateCorePageH1(html, result.finalUrl))

  if (pageType === 'travel') {
    issues.push(...validateTravelHtml(html))
  }
  if (pageType === 'home') {
    issues.push(...validateHomeAssets(html))
  }

  return {
    url: result.url,
    finalUrl: result.finalUrl,
    pageType,
    title,
    issues,
  }
}

function parseSitemapUrls(xml) {
  return [...xml.matchAll(/<loc>(https?:\/\/[^<]+)<\/loc>/gi)].map((match) => decodeLocation(match[1]))
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function fetchFailedResult(url, pageType, error) {
  return {
    url,
    finalUrl: url,
    pageType,
    title: '',
    issues: [{
      severity: 'error',
      code: 'fetch.failed',
      message: error instanceof Error ? error.message : String(error),
    }],
  }
}

/** A 5xx may be our own parallel load (#3160) or a real failure; one answer cannot tell. */
function isRetryableServerAnswer(response) {
  return Boolean(response) && Number(response.status) >= 500
}

function overloadRetryDelayMs(response) {
  const seconds = Number(response?.headers?.['retry-after'])
  const ms = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 1000
  return Math.min(ms, OVERLOAD_RETRY_MAX_DELAY_MS)
}

/**
 * Checks pages with bounded parallelism, then asks every 5xx page once more
 * ALONE, after the parallel pass has drained (#3160). The retry decides the
 * verdict: a page that is still 5xx keeps its error, a page that recovers
 * passes with an `http.overload-retried` warning, so the overload stays in
 * the report instead of being hidden. At most `maxRetries` pages are asked
 * again; the rest keep their first-pass 5xx error.
 *
 * @param {string[]} urls
 * @param {{ concurrency: number, check: (url: string) => Promise<{ response: any, result: any }>, wait?: (ms: number) => Promise<void>, maxRetries?: number }} options
 */
async function checkPagesWithOverloadRetry(urls, { concurrency, check, wait = sleep, maxRetries = OVERLOAD_RETRY_MAX_PAGES }) {
  const firstPass = await mapWithConcurrency(urls, concurrency, (url) => check(url))
  const results = []
  let retries = 0
  for (const [index, pass] of firstPass.entries()) {
    if (!isRetryableServerAnswer(pass.response) || retries >= maxRetries) {
      results.push(pass.result)
      continue
    }
    retries += 1
    await wait(overloadRetryDelayMs(pass.response))
    const retry = await check(urls[index])
    const retriedStatus = retry.response ? retry.response.status : 'no answer'
    retry.result.issues.push({
      severity: 'warning',
      code: 'http.overload-retried',
      message: `Got ${pass.response.status} under ${concurrency} parallel fetches; asked alone: ${retriedStatus}`,
    })
    results.push(retry.result)
  }
  return results
}

async function loadTargetUrls(origin = SITE, read) {
  const { root: sitemapResponse, rows: pages } = await readSitemap(origin + '/sitemap.xml', parseSitemapUrls, {
    read, userAgent: 'MeTravelPostDeploySEOCheck/1.0', insecure: INSECURE_TLS,
    validate(response) {
      const issue = validateSitemapResponse(response).issues.find((item) => item.severity === 'error')
      if (issue) throw new Error(issue.message)
    },
  })
  // Static routes cannot prove that the sitemap supplied any articles (#1325).
  const sitemapUrls = requireNonEmptySelection(pages, {
    what: '<loc> entries',
    source: `${origin}/sitemap.xml`,
    hint: 'the gate would pass on the static routes alone, checking no article at all',
  })
  const coreUrls = [
    `${origin}/`,
    `${origin}/search`,
    `${origin}/map`,
    `${origin}/articles`,
    `${origin}/contact`,
    `${origin}/travelsby`,
    `${origin}/about`,
    `${origin}/login`,
    `${origin}/registration`,
  ]

  const deduped = Array.from(new Set([...coreUrls, ...sitemapUrls]))
  return {
    sitemapResponse,
    sitemapUrls,
    urls: LIMIT > 0 ? deduped.slice(0, LIMIT) : deduped,
  }
}

/**
 * Адреса, которые ОБЯЗАНЫ отвечать 404 (#2896): неизвестный slug квеста раньше
 * отдавал оболочку без содержания; статус документа — единственное, что видит
 * робот, поэтому выкат проверяет его отдельно от карты сайта. Путь нарочно не
 * похож ни на город, ни на страну и не попадёт в каталог.
 */
const NOT_FOUND_PROBE_PATHS = ['/quests/this-quest-does-not-exist-404']

function validateNotFoundProbe(response) {
  const issues = []
  if (response.status !== 404) {
    issues.push({
      severity: 'error',
      code: 'notfound.status',
      message: `Unknown quest slug must answer 404, got HTTP ${response.status}`,
    })
  }
  if (response.finalUrl !== response.url) {
    issues.push({
      severity: 'error',
      code: 'notfound.redirect',
      message: `Unknown quest slug must not redirect (final URL ${response.finalUrl})`,
    })
  }
  return {
    url: response.url,
    finalUrl: response.finalUrl,
    pageType: 'not-found-probe',
    title: '',
    issues,
  }
}

function printSummary(summary) {
  if (JSON_OUTPUT) {
    console.log(JSON.stringify(summary, null, 2))
    return
  }

  console.log(`\n📊 Checked: ${summary.totalPages} pages`)
  console.log(`❌ Errors: ${summary.errorCount}`)
  console.log(`⚠️  Warnings: ${summary.warningCount}`)

  if (summary.failedPages.length > 0) {
    console.log('\nFailed pages:')
    for (const page of summary.failedPages) {
      console.log(`- ${page.finalUrl}`)
      for (const issue of page.issues) {
        console.log(`  ${issue.severity === 'error' ? '✗' : '!'} ${issue.code}: ${issue.message}`)
      }
    }
  }

  if (VERBOSE && summary.warningPages.length > 0) {
    console.log('\nWarning-only pages:')
    for (const page of summary.warningPages) {
      console.log(`- ${page.finalUrl}`)
      for (const issue of page.issues) {
        console.log(`  ! ${issue.code}: ${issue.message}`)
      }
    }
  }
}

async function main() {
  const args = parseArgs(process.argv)
  SITE = args.url
  VERBOSE = args.verbose
  JSON_OUTPUT = args.json
  INSECURE_TLS = args.insecure || String(process.env.SEO_TEST_INSECURE || '0') === '1'
  LIMIT = args.limit
  CONCURRENCY = prodSafeConcurrency(SITE, args.concurrency, 'page')
  if (CONCURRENCY < args.concurrency && !JSON_OUTPUT) {
    console.log(`ℹ️  --concurrency ${args.concurrency} capped at ${CONCURRENCY} for production (scripts/lib/prodLoadBudget.js)`)
  }

  const { sitemapResponse, sitemapUrls, urls } = await loadTargetUrls()
  // Right after the sitemap: both read the live catalog, so a publication during the
  // page pass would otherwise show up as a false parity error.
  const llmsFullUrl = `${SITE}/llms-full.txt`
  const llmsFullCheck = await fetchUrl(llmsFullUrl)
    .then((response) => validateLlmsFullResponse(response, sitemapUrls),
      (error) => fetchFailedResult(llmsFullUrl, 'llms-full', error))
  if (!JSON_OUTPUT) {
    console.log(`🌐 Post-deploy SEO check against ${SITE}`)
    console.log(`📄 Queue: ${urls.length + NOT_FOUND_PROBE_PATHS.length + 3} pages`)
  }

  const pageChecks = await checkPagesWithOverloadRetry(urls, {
    concurrency: CONCURRENCY,
    check: async (url) => {
      try {
        const response = await fetchUrl(url)
        const validated = validatePageResult(response)
        if (VERBOSE && validated.issues.length === 0 && !JSON_OUTPUT) {
          console.log(`✅ ${validated.finalUrl}`)
        }
        return { response, result: validated }
      } catch (error) {
        return { response: null, result: fetchFailedResult(url, detectPageType(url), error) }
      }
    },
  })
  const notFoundChecks = await mapWithConcurrency(NOT_FOUND_PROBE_PATHS, CONCURRENCY, async (probePath) => {
    const url = `${SITE}${probePath}`
    try {
      return validateNotFoundProbe(await fetchUrl(url))
    } catch (error) {
      return fetchFailedResult(url, 'not-found-probe', error)
    }
  })
  const llmsUrl = `${SITE}/llms.txt`
  const llmsCheck = await fetchUrl(llmsUrl)
    .then(validateLlmsResponse, (error) => fetchFailedResult(llmsUrl, 'llms', error))
  const checked = [
    validateSitemapResponse(sitemapResponse), llmsCheck, llmsFullCheck, ...pageChecks, ...notFoundChecks,
  ]

  const summary = {
    site: SITE,
    totalPages: checked.length,
    errorCount: checked.reduce((acc, page) => acc + page.issues.filter((issue) => issue.severity === 'error').length, 0),
    warningCount: checked.reduce((acc, page) => acc + page.issues.filter((issue) => issue.severity === 'warning').length, 0),
    failedPages: checked.filter((page) => page.issues.some((issue) => issue.severity === 'error')),
    warningPages: checked.filter((page) => page.issues.length > 0 && page.issues.every((issue) => issue.severity === 'warning')),
  }

  printSummary(summary)
  requireNoBatchFailures(summary.failedPages.length, {
    total: summary.totalPages,
    what: 'pages',
    message: `${summary.failedPages.length} of ${summary.totalPages} pages failed with ${summary.errorCount} SEO error(s) — see the report above`,
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CLI_SPEC,
    checkPagesWithOverloadRetry,
    fetchUrl,
    FALLBACK_DESC,
    USAGE,
    parseArgs,
    detectPageType,
    hasCatalogDecidedIndexability,
    validateLlmsResponse,
    validateLlmsFullResponse,
    extractTitle,
    extractCanonical,
    extractMetaContents,
    isIntentionallyNoindex,
    normalizeComparableUrl,
    normalizeFetchedUrl,
    parseSitemapUrls,
    loadTargetUrls,
    validateCanonical,
    validateCorePageH1,
    validateDescription,
    validateHomeAssets,
    validatePageResult,
    validateSitemapResponse,
    validateNotFoundProbe,
    NOT_FOUND_PROBE_PATHS,
    validateRobots,
    validateSocialMeta,
    validateTitle,
    validateTravelHtml,
    hasVisibleTravelSsgH1,
  }
}

if (require.main === module) {
  runCli(main, { name: 'post-deploy-seo-check', usage: USAGE })
}
