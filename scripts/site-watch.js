#!/usr/bin/env node
'use strict'

/**
 * Site watch — weekly and post-deploy connectivity run against production (#3249).
 *
 * Why a script and not an agent improvising curl: the growth audit of 09.11.2026
 * (docs/GROWTH_AUDIT_2026-11-09.md §2.2, §2.5, §2.7) found a locale dead end with
 * 804 sitemap URLs, hubs without a single server-side link and a raw error text on
 * a missing quest — each by chance, weeks after it shipped. A comparison «this week
 * against last week» only means something when both runs probe the same URLs with
 * the same rules, so the rules live here and the `site-watcher` agent only runs,
 * re-checks and reports (`.claude/agents/site-watcher.md`).
 *
 * Checks:
 *   - 20 key URLs: status without following redirects, `<html lang>`, one `<h1>`
 *     where the page has one, server-side links of the expected shape;
 *   - locale hubs /{be,uk,pl,en}/quests: own `lang`, quest links stay in the locale,
 *     the first quest page answers 200 in the same locale and links back to its hub;
 *   - missing article/quest URLs: 404 with a title and no raw error text;
 *   - sitemap: enough `<loc>`, a weekly sample of 10 URLs answers 200 directly;
 *   - weekly only: `scripts/test-seo-prod.js` and mobile Lighthouse of two URLs.
 *
 * A failed check is repeated once in a clean context (new connection, no-cache,
 * after a pause). Only a repeated failure is a finding; a single failure is listed
 * as transient. The report goes to the growth digest, not to the board.
 *
 * Exit codes: 0 = no confirmed findings, 1 = confirmed findings or the run broke,
 * 2 = bad invocation.
 */

const { decodeLocation, readSitemap, sitemapBudget, SitemapLimitError } = require('./lib/sitemapReader')
const fs = require('fs')
const path = require('path')
const https = require('https')
const http = require('http')
const { spawnSync } = require('child_process')
const {
  ExpectedFailureError,
  parseCliArgs,
  requireNonEmptySelection,
  requireNoBatchFailures,
  runCli,
} = require('./lib/cli-contract')
const { readResponseText, withAcceptEncoding } = require('./lib/httpText')

const USAGE = `Site watch — connectivity run against production metravel.by (#3249)

Usage:
  node scripts/site-watch.js --weekly | --post-deploy [options]

Modes:
  --weekly              full run: key URLs, locales, missing pages, sitemap sample,
                        test-seo-prod and mobile Lighthouse, compared with last week
  --post-deploy         quick run without test-seo-prod and Lighthouse

Options:
  --origin <origin>     target (default https://metravel.by)
  --sha <sha>           deployed sha, recorded in the report
  --extra-url <path>    one more path expected to answer 200 (validation of the run)
  --out-dir <dir>       report directory (default .codex-temp/site-watch)
  --recheck-delay <s>   pause before the clean-context repeat (default 15)
  --help, -h            print this help and exit

Examples:
  npm run site-watch -- --weekly
  npm run site-watch -- --post-deploy --sha 1df322668
  npm run site-watch -- --weekly --extra-url /travels/zzz-known-broken`

const CLI_SPEC = {
  name: 'site-watch',
  usage: USAGE,
  selection: 'key URLs',
  modes: { flags: ['weekly', 'post-deploy'], label: 'run modes' },
  flags: {
    weekly: { type: 'boolean' },
    'post-deploy': { type: 'boolean' },
    origin: { type: 'string', valueName: 'an origin', default: 'https://metravel.by', stripTrailingSlash: true },
    sha: { type: 'string', valueName: 'a sha' },
    'extra-url': { type: 'string', valueName: 'a path' },
    'out-dir': { type: 'string', valueName: 'a directory', default: '.codex-temp/site-watch' },
    'recheck-delay': { type: 'int', valueName: 'seconds', default: 15, min: 0 },
  },
}

const LOCALES = ['be', 'uk', 'pl', 'en']
const RAW_ERROR_MARKERS = /TypeError|ReferenceError|SyntaxError: Unexpected|Request failed with status code|Internal Server Error|Traceback \(most recent call last\)|\[object Object\]/

/**
 * The 20 key URLs. `links` = server-side `href` that must be present in the raw
 * HTML (#3218: hubs once shipped with zero). Thresholds sit well below the
 * 28.11.2026 counts so that a normal catalogue change is not a finding.
 */
const KEY_URLS = [
  { path: '/', lang: 'ru', h1: true, links: [{ prefix: '/travels/', min: 3 }, { prefix: '/', min: 15 }] },
  { path: '/search', lang: 'ru', h1: true, links: [{ prefix: '/travels/', min: 8 }] },
  { path: '/travelsby', lang: 'ru', h1: true },
  { path: '/map', lang: 'ru' },
  { path: '/quests', lang: 'ru', h1: true, links: [{ prefix: '/quests/', min: 100 }] },
  { path: '/quests/minsk', lang: 'ru', h1: true, links: [{ prefix: '/quests/4/', min: 5 }] },
  { path: '/quests/4/minsk-cmok', lang: 'ru', h1: true },
  { path: '/quests/scenario', lang: 'ru', h1: true },
  { path: '/be/quests', lang: 'be', h1: true, links: [{ prefix: '/be/quests/', min: 100 }] },
  { path: '/uk/quests', lang: 'uk', h1: true, links: [{ prefix: '/uk/quests/', min: 100 }] },
  { path: '/pl/quests', lang: 'pl', h1: true, links: [{ prefix: '/pl/quests/', min: 100 }] },
  { path: '/en/quests', lang: 'en', h1: true, links: [{ prefix: '/en/quests/', min: 100 }] },
  { path: '/en/quests/99/vienna-imperial-secrets', lang: 'en', h1: true, links: [{ exact: '/en/quests', min: 1 }] },
  { path: '/travels/tropa-vedm-v-gartse-kak-proiti-hexenstieg', lang: 'ru', h1: true },
  { path: '/travels/zabroshennye-usadby-i-zamki-belarusi-38-mest', lang: 'ru', h1: true },
  { path: '/books', lang: 'ru' },
  { path: '/places', lang: 'ru' },
  { path: '/about', lang: 'ru' },
  { path: '/app', lang: 'ru' },
  { path: '/contact', lang: 'ru' },
]

const MISSING_URLS = [
  '/travels/zzz-site-watch-missing',
  '/quests/zzz-site-watch-missing',
  '/en/quests/999999/zzz-site-watch-missing',
]

const LIGHTHOUSE_URLS = ['/', '/travels/tropa-vedm-v-gartse-kak-proiti-hexenstieg']
const SITEMAP_MIN_LOCS = 1000
const SITEMAP_SAMPLE = 10
const LOCALE_LINK_SHARE_MIN = 0.8
// A healthy post-deploy run takes ~10 s (28.11.2026).
const POST_DEPLOY_BUDGET_MS = 3 * 60 * 1000

// ---------------------------------------------------------------------------
// Pure helpers (exported for tests)
// ---------------------------------------------------------------------------

const hrefsOf = (html) => Array.from(String(html).matchAll(/href="([^"]*)"/g), (m) => m[1])
const internalHrefs = (html) => hrefsOf(html).filter((href) => href.startsWith('/') && !href.startsWith('//'))
const htmlLang = (html) => (String(html).match(/<html[^>]*\blang="([^"]+)"/i) || [])[1] || null
const h1Count = (html) => (String(html).match(/<h1[\s>]/gi) || []).length
const hasTitle = (html) => /<title(\s[^>]*)?>[^<]+<\/title>/i.test(String(html))
const rawErrorMarker = (html) => (String(html).match(RAW_ERROR_MARKERS) || [])[0] || null

const countLinks = (hrefs, rule) =>
  hrefs.filter((href) => (rule.exact ? href === rule.exact : href.startsWith(rule.prefix))).length

/** Quest links of a locale hub that leave the locale — the #3217 dead end. */
const localeLinkShare = (html, locale) => {
  const questLinks = internalHrefs(html).filter((href) => /^\/([a-z]{2}\/)?quests\/\d+\//.test(href))
  if (!questLinks.length) return { total: 0, inLocale: 0, share: 0 }
  const inLocale = questLinks.filter((href) => href.startsWith(`/${locale}/quests/`)).length
  return { total: questLinks.length, inLocale, share: inLocale / questLinks.length }
}

/** ISO week «2026-W48» — the seed of the sitemap sample and the report name. */
const isoWeek = (date) => {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Deterministic per week: the repeat of a run probes the same sample. */
const sampleBySeed = (items, count, seed) => {
  let h = 2166136261
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  const pool = items.slice()
  const picked = []
  while (pool.length && picked.length < count) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
    picked.push(pool.splice(h % pool.length, 1)[0])
  }
  return picked
}

/**
 * Compare with the previous report of the same mode: a check that is failing now
 * and passed (or did not exist) before is «new», the reverse is «fixed».
 */
const diffReports = (current, previous) => {
  const prev = new Map((previous?.checks || []).map((c) => [c.id, c]))
  const rows = []
  for (const check of current.checks) {
    const before = prev.get(check.id)
    const was = before ? before.verdict : 'absent'
    if (was !== check.verdict) rows.push({ id: check.id, was, now: check.verdict })
  }
  for (const [id, before] of prev) {
    if (!current.checks.some((c) => c.id === id)) rows.push({ id, was: before.verdict, now: 'absent' })
  }
  const lighthouse = (current.lighthouse || []).map((lh) => {
    const before = (previous?.lighthouse || []).find((p) => p.path === lh.path)
    const delta = (key) =>
      before && typeof before[key] === 'number' && typeof lh[key] === 'number' ? lh[key] - before[key] : null
    return { path: lh.path, perf: lh.perf, perfDelta: delta('perf'), lcp: lh.lcp, lcpDelta: delta('lcp'), cls: lh.cls, clsDelta: delta('cls') }
  })
  return { previousAt: previous?.startedAt || null, rows, lighthouse }
}

const verdictOf = (first, repeat) => {
  if (first.ok) return 'pass'
  return repeat && !repeat.ok ? 'confirmed' : 'transient'
}

// ---------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------

function fetchOnce(url, { clean = false } = {}) {
  return new Promise((resolve) => {
    const mod = url.startsWith('https') ? https : http
    const headers = withAcceptEncoding({
      'User-Agent': 'MeTravelSiteWatch/1.0 (+https://metravel.by)',
      ...(clean ? { 'Cache-Control': 'no-cache', Pragma: 'no-cache', Connection: 'close' } : {}),
    })
    const started = Date.now()
    const req = mod.get(url, { timeout: 30000, headers, ...(clean ? { agent: false } : {}) }, (res) => {
      readResponseText(res).then(
        (body) => resolve({ status: res.statusCode, location: res.headers.location || null, body, ms: Date.now() - started }),
        (error) => resolve({ status: 0, error: String(error.message || error), body: '', ms: Date.now() - started }),
      )
    })
    req.on('error', (error) => resolve({ status: 0, error: String(error.code || error.message), body: '', ms: Date.now() - started }))
    req.on('timeout', () => req.destroy(new Error('timeout')))
  })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---------------------------------------------------------------------------
// Checks: each returns { ok, detail } from one response; run() repeats failures
// ---------------------------------------------------------------------------

const evaluateKeyUrl = (spec, res) => {
  const problems = []
  if (res.status !== 200) problems.push(`HTTP ${res.status}${res.location ? ` → ${res.location}` : ''}${res.error ? ` (${res.error})` : ''}`)
  if (res.status === 200) {
    const lang = htmlLang(res.body)
    if (spec.lang && lang !== spec.lang) problems.push(`lang=${lang} вместо ${spec.lang}`)
    if (spec.h1 && h1Count(res.body) !== 1) problems.push(`<h1>: ${h1Count(res.body)}`)
    const marker = rawErrorMarker(res.body)
    if (marker) problems.push(`сырой текст ошибки «${marker}»`)
    const hrefs = internalHrefs(res.body)
    for (const rule of spec.links || []) {
      const n = countLinks(hrefs, rule)
      if (n < rule.min) problems.push(`ссылок ${rule.exact || rule.prefix + '*'}: ${n} < ${rule.min}`)
    }
  }
  return { ok: problems.length === 0, detail: problems.join('; ') || `200, ${res.ms} мс` }
}

const evaluateMissing = (res) => {
  const problems = []
  if (res.status !== 404) problems.push(`HTTP ${res.status} вместо 404`)
  if (!hasTitle(res.body)) problems.push('нет <title>')
  const marker = rawErrorMarker(res.body)
  if (marker) problems.push(`сырой текст ошибки «${marker}»`)
  return { ok: problems.length === 0, detail: problems.join('; ') || '404 со страницей' }
}

async function runCheck(id, group, target, url, evaluate, recheckDelayMs, extra = {}) {
  const first = evaluate(await fetchOnce(url))
  let repeat = null
  if (!first.ok) {
    await sleep(recheckDelayMs)
    repeat = evaluate(await fetchOnce(url, { clean: true }))
  }
  return { id, group, target, verdict: verdictOf(first, repeat), detail: first.detail, repeatDetail: repeat ? repeat.detail : null, ...extra }
}

async function localeChecks(origin, recheckDelayMs) {
  const out = []
  for (const locale of LOCALES) {
    const hubPath = `/${locale}/quests`
    let questPath = null
    const evaluateHub = (res) => {
      if (res.status !== 200) return { ok: false, detail: `HTTP ${res.status}` }
      const share = localeLinkShare(res.body, locale)
      const firstInLocale = internalHrefs(res.body).find((href) => href.startsWith(`/${locale}/quests/`) && /\/\d+\//.test(href))
      if (firstInLocale) questPath = firstInLocale
      const ok = share.total > 0 && share.share >= LOCALE_LINK_SHARE_MIN
      return { ok, detail: `ссылок на квесты ${share.total}, в локали ${share.inLocale} (${Math.round(share.share * 100)} %)` }
    }
    out.push(await runCheck(`locale:${locale}:hub-links`, 'locale', hubPath, origin + hubPath, evaluateHub, recheckDelayMs))
    if (!questPath) {
      out.push({ id: `locale:${locale}:quest-page`, group: 'locale', target: hubPath, verdict: 'confirmed', detail: 'на хабе нет ссылки на квест в локали', repeatDetail: null })
      continue
    }
    const evaluateQuest = (res) => {
      const problems = []
      if (res.status !== 200) problems.push(`HTTP ${res.status}`)
      else {
        const lang = htmlLang(res.body)
        if (lang !== locale) problems.push(`lang=${lang}`)
        if (!internalHrefs(res.body).includes(hubPath)) problems.push(`нет ссылки назад на ${hubPath}`)
        const marker = rawErrorMarker(res.body)
        if (marker) problems.push(`сырой текст ошибки «${marker}»`)
      }
      return { ok: problems.length === 0, detail: problems.join('; ') || `200, lang=${locale}, ссылка на хаб есть` }
    }
    out.push(await runCheck(`locale:${locale}:quest-page`, 'locale', questPath, origin + questPath, evaluateQuest, recheckDelayMs))
  }
  return out
}

const locsOf = (xml) => Array.from(String(xml).matchAll(/<loc>([^<]+)<\/loc>/g), (m) => decodeLocation(m[1]))

async function sitemapChecks(origin, week, recheckDelayMs, read) {
  const budget = sitemapBudget()
  const attempt = async (clean) => {
    try {
      const { rows: locs } = await readSitemap(origin + '/sitemap.xml', locsOf, {
        read, clean, budget, userAgent: 'MeTravelSiteWatch/1.0 (+https://metravel.by)',
      })
      const detail = `HTTP 200, <loc>: ${locs.length} (порог ${SITEMAP_MIN_LOCS})`
      return { ok: locs.length >= SITEMAP_MIN_LOCS, detail, locs }
    } catch (error) {
      if (error instanceof SitemapLimitError || ['ABORT_ERR', 'ERR_RESPONSE_TOO_LARGE'].includes(error.code) || budget.remaining() <= 0) {
        throw new Error('Incomplete sitemap check: ' + error.message)
      }
      const detail = error.url === origin + '/sitemap.xml' && error.status !== 200
        ? `HTTP ${error.status}, <loc>: 0 (порог ${SITEMAP_MIN_LOCS})`
        : error.message
      return { ok: false, detail, locs: [] }
    }
  }
  const first = await attempt(false)
  let repeat = null
  if (!first.ok) {
    if (budget.remaining() <= recheckDelayMs) throw new Error('Incomplete sitemap check: retry exceeds deadline')
    await sleep(recheckDelayMs)
    repeat = await attempt(true)
  }
  const { locs } = repeat || first
  const out = [{
    id: 'sitemap:size',
    group: 'sitemap',
    target: '/sitemap.xml',
    verdict: verdictOf(first, repeat),
    detail: first.detail,
    repeatDetail: repeat ? repeat.detail : null,
    locCount: locs.length,
  }]
  // Sitemap URLs must answer 200 themselves: a redirect or a 404 there is what
  // Search Console reports weeks later. Same week → same sample, so the repeat
  // run of the week probes the same URLs.
  const sample = sampleBySeed(locs.filter((loc) => loc.startsWith(origin)), SITEMAP_SAMPLE, week)
  for (const loc of sample) {
    const evaluate = (r) => ({ ok: r.status === 200, detail: `HTTP ${r.status}${r.location ? ` → ${r.location}` : ''}` })
    out.push(await runCheck(`sitemap:url:${loc.slice(origin.length)}`, 'sitemap', loc.slice(origin.length), loc, evaluate, recheckDelayMs))
  }
  return out
}

function seoProdCheck(origin) {
  const result = spawnSync(process.execPath, [path.join(__dirname, 'test-seo-prod.js'), '--url', origin], {
    encoding: 'utf8',
    timeout: 10 * 60 * 1000,
  })
  const output = `${result.stdout || ''}\n${result.stderr || ''}`
  const failures = output.split('\n').filter((line) => line.includes('❌')).map((line) => line.trim())
  return {
    id: 'seo:test-seo-prod',
    group: 'seo',
    target: 'scripts/test-seo-prod.js',
    // test-seo-prod has its own retries; a red exit is already a repeated observation.
    verdict: result.status === 0 ? 'pass' : 'confirmed',
    detail: result.status === 0 ? 'все проверки зелёные' : `exit ${result.status}, ❌ строк: ${failures.length}`,
    repeatDetail: null,
    failures: failures.slice(0, 20),
  }
}

function lighthouseRuns(origin, runDir) {
  const out = []
  for (const urlPath of LIGHTHOUSE_URLS) {
    const file = path.join(runDir, `lighthouse${urlPath === '/' ? '-home' : urlPath.replace(/[^a-z0-9]+/gi, '-')}.json`)
    const result = spawnSync(
      process.execPath,
      [path.join(__dirname, 'lighthouse-produrl.js'), '--formFactor', 'mobile', '--url', origin + urlPath, '--output', file],
      { encoding: 'utf8', timeout: 6 * 60 * 1000 },
    )
    let lhr = null
    try { lhr = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { lhr = null }
    const audits = lhr?.audits || {}
    const metric = (key) => (typeof audits[key]?.numericValue === 'number' ? audits[key].numericValue : null)
    const score = lhr?.categories?.performance?.score
    out.push({
      path: urlPath,
      ok: Boolean(lhr) && result.status === 0,
      perf: typeof score === 'number' ? Math.round(score * 100) : null,
      lcp: metric('largest-contentful-paint'),
      cls: metric('cumulative-layout-shift'),
      tbt: metric('total-blocking-time'),
      error: lhr ? null : `exit ${result.status}: ${(result.stderr || '').split('\n').filter(Boolean).slice(-1)[0] || 'нет отчёта'}`,
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

function previousReport(outDir, mode, currentFile) {
  if (!fs.existsSync(outDir)) return null
  const files = fs.readdirSync(outDir)
    .filter((f) => f.endsWith(`-${mode}.json`) && path.join(outDir, f) !== currentFile)
    .sort()
  if (!files.length) return null
  try { return JSON.parse(fs.readFileSync(path.join(outDir, files[files.length - 1]), 'utf8')) } catch { return null }
}

const fmtDelta = (v, digits = 0, unit = '') => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}${unit}`)
const VERDICT_LABEL = { pass: '✅', transient: '⚠️ разовый', confirmed: '❌ повторился' }

function renderMarkdown(report, diff) {
  const lines = []
  lines.push(`# Сторож сайта · ${report.week} · ${report.mode}`)
  lines.push('')
  lines.push(`Прогон ${report.startedAt} → ${report.finishedAt}, цель ${report.origin}${report.sha ? `, sha ${report.sha}` : ''}.`)
  lines.push(`Сравнение с прошлым прогоном того же режима: ${diff.previousAt || 'прошлого прогона нет'}.`)
  lines.push('')
  const confirmed = report.checks.filter((c) => c.verdict === 'confirmed')
  const transient = report.checks.filter((c) => c.verdict === 'transient')
  lines.push(`Итог: проверок ${report.checks.length}, находок с повтором ${confirmed.length}, разовых сбоев ${transient.length}.`)
  lines.push('')
  lines.push('## Находки (повторились в чистом контексте)')
  lines.push('')
  if (!confirmed.length) lines.push('Нет.')
  for (const c of confirmed) lines.push(`- \`${c.target}\` — ${c.detail}${c.repeatDetail ? `; повтор: ${c.repeatDetail}` : ''}`)
  lines.push('')
  lines.push('## Изменения против прошлого прогона')
  lines.push('')
  if (!diff.previousAt) lines.push('Первый прогон этого режима — сравнивать не с чем.')
  else if (!diff.rows.length) lines.push('Без изменений.')
  else {
    lines.push('| Проверка | Было | Стало |')
    lines.push('| --- | --- | --- |')
    for (const row of diff.rows) lines.push(`| \`${row.id}\` | ${row.was} | ${row.now} |`)
  }
  lines.push('')
  lines.push('## Ключевые URL')
  lines.push('')
  lines.push('| URL | Итог | Деталь |')
  lines.push('| --- | --- | --- |')
  for (const c of report.checks.filter((x) => x.group === 'key' || x.group === 'extra')) {
    lines.push(`| \`${c.target}\` | ${VERDICT_LABEL[c.verdict]} | ${c.detail} |`)
  }
  lines.push('')
  lines.push('## Языковые переходы, несуществующие страницы, sitemap, SEO')
  lines.push('')
  lines.push('| Проверка | Итог | Деталь |')
  lines.push('| --- | --- | --- |')
  for (const c of report.checks.filter((x) => !['key', 'extra'].includes(x.group))) {
    lines.push(`| \`${c.id}\` | ${VERDICT_LABEL[c.verdict]} | ${c.detail} |`)
  }
  if (report.lighthouse.length) {
    lines.push('')
    lines.push('## Lighthouse mobile против прошлой недели')
    lines.push('')
    lines.push('| URL | Perf | Δ | LCP | Δ | CLS | Δ |')
    lines.push('| --- | --- | --- | --- | --- | --- | --- |')
    for (const lh of diff.lighthouse) {
      const src = report.lighthouse.find((x) => x.path === lh.path)
      if (!src.ok) { lines.push(`| \`${lh.path}\` | нет замера: ${src.error} | | | | | |`); continue }
      lines.push(`| \`${lh.path}\` | ${lh.perf} | ${fmtDelta(lh.perfDelta)} | ${Math.round(lh.lcp)} мс | ${fmtDelta(lh.lcpDelta, 0, ' мс')} | ${lh.cls.toFixed(3)} | ${fmtDelta(lh.clsDelta, 3)} |`)
    }
    lines.push('')
    lines.push('Один прогон Lighthouse шумит на ±5 баллов: падение засчитывается, только если повторилось и на следующей неделе.')
  }
  lines.push('')
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const mode = args.mode
  const origin = args.origin
  const recheckDelayMs = args.recheckDelay * 1000
  const started = new Date()
  const week = isoWeek(started)
  const outDir = path.resolve(args.outDir)
  const stamp = started.toISOString().replace(/[:]/g, '').replace(/\.\d+Z$/, 'Z')
  const runDir = path.join(outDir, `${stamp}-${mode}`)
  fs.mkdirSync(runDir, { recursive: true })
  const jsonFile = path.join(outDir, `${stamp}-${mode}.json`)

  if (mode === 'post-deploy') {
    // deploy-prod.sh runs this while it still holds the build lock: a prod that
    // turned slow right after the release must not keep a rollback waiting for
    // ~40 checks × (2 timeouts + recheck pause).
    setTimeout(() => {
      console.log(`🛰  Сторож сайта: прерван по бюджету ${POST_DEPLOY_BUDGET_MS / 1000} с — прод отвечает медленно, отчёт не записан`)
      process.exit(1)
    }, POST_DEPLOY_BUDGET_MS).unref()
  }

  const keys = KEY_URLS.slice()
  requireNonEmptySelection(keys, { what: 'key URLs', source: 'KEY_URLS' })

  const checks = []
  for (const spec of keys) {
    checks.push(await runCheck(`key:${spec.path}`, 'key', spec.path, origin + spec.path, (res) => evaluateKeyUrl(spec, res), recheckDelayMs))
  }
  if (args.extraUrl) {
    const spec = { path: args.extraUrl }
    checks.push(await runCheck(`extra:${spec.path}`, 'extra', spec.path, origin + spec.path, (res) => evaluateKeyUrl(spec, res), recheckDelayMs))
  }
  checks.push(...(await localeChecks(origin, recheckDelayMs)))
  for (const missing of MISSING_URLS) {
    checks.push(await runCheck(`missing:${missing}`, 'missing', missing, origin + missing, evaluateMissing, recheckDelayMs))
  }
  checks.push(...(await sitemapChecks(origin, week, recheckDelayMs)))

  let lighthouse = []
  if (mode === 'weekly') {
    checks.push(seoProdCheck(origin))
    lighthouse = lighthouseRuns(origin, runDir)
  }

  const report = {
    mode,
    week,
    origin,
    sha: args.sha || null,
    startedAt: started.toISOString(),
    finishedAt: new Date().toISOString(),
    checks,
    lighthouse,
  }
  const diff = diffReports(report, previousReport(outDir, mode, jsonFile))
  report.diff = diff
  fs.writeFileSync(jsonFile, `${JSON.stringify(report, null, 2)}\n`)
  const markdown = renderMarkdown(report, diff)
  const mdFile = jsonFile.replace(/\.json$/, '.md')
  fs.writeFileSync(mdFile, markdown)

  const confirmed = checks.filter((c) => c.verdict === 'confirmed')
  if (mode === 'post-deploy') {
    console.log(`🛰  Сторож сайта: проверок ${checks.length}, находок с повтором ${confirmed.length}, отчёт ${path.relative(process.cwd(), mdFile)}`)
    for (const c of confirmed) console.log(`   ❌ ${c.target}: ${c.detail}`)
  } else {
    console.log(markdown)
    console.log(`Отчёт: ${path.relative(process.cwd(), mdFile)}`)
  }
  requireNoBatchFailures(confirmed.length, {
    total: checks.length,
    what: 'site-watch checks',
    message: `${confirmed.length} находок повторились в чистом контексте — см. ${path.relative(process.cwd(), mdFile)}`,
  })
  const lighthouseMissing = lighthouse.filter((lh) => !lh.ok)
  if (lighthouseMissing.length) {
    throw new ExpectedFailureError(`Lighthouse не дал отчёта для ${lighthouseMissing.map((lh) => lh.path).join(', ')}`)
  }
}

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}

module.exports = {
  CLI_SPEC,
  KEY_URLS,
  diffReports,
  evaluateKeyUrl,
  evaluateMissing,
  h1Count,
  htmlLang,
  internalHrefs,
  isoWeek,
  localeLinkShare,
  rawErrorMarker,
  renderMarkdown,
  sampleBySeed,
  sitemapChecks,
  verdictOf,
}
