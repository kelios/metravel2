#!/usr/bin/env node
// Monthly CTR report: travel pages that rank on positions 5-10, get plenty of
// impressions, click below CTR_MAX, and whose meta_description / lead do not
// answer the page's main query (#3504). Pure threshold logic is exported for tests.
//
// Usage:
//   node scripts/seo-ctr-report.js                       # live GSC, last 60 days
//   node scripts/seo-ctr-report.js --days 60 --json
//   node scripts/seo-ctr-report.js --input gsc.json      # offline: {pages, pageQuery}
//   node scripts/seo-ctr-report.js --offline             # skip API lead/meta fetch (answer unknown)
//   node scripts/seo-ctr-report.js --min-impressions 800 --include-answered
const fs = require('fs')
const { monthlyPeriod, selectMonthly, finalPeriod } = require('./lib/seo-ctr-monthly')
const { parseCliArgs, runCli } = require('./lib/cli-contract')
const { query } = require('./fetch-gsc-stats')
const { getAccessToken } = require('./lib/google-token')
const { fetchJson } = require('./lib/fetchJson')
const { stripHtmlToText, keywordStem, LEAD_CHARS } = require('./seo-audit')

const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly'
const SITE = 'sc-domain:metravel.by'
const API_BASE = process.env.METRAVEL_API_BASE || 'https://metravel.by'
const POS_MIN = 5
const POS_MAX = 10
const CTR_MAX = 0.02
const MIN_IMPRESSIONS = 800
const COVERAGE_MIN = 0.67 // share of query words (by stem) that must appear
const CLI_SPEC = {
  name: 'seo-ctr-report',
  usage: 'npm run seo:ctr -- [--monthly | --days 60 --min-impressions 800] [--input gsc.json] [--offline] [--include-answered] [--json]',
  selection: 'none', // One report over the whole property; an empty list is a valid "nothing to fix".
  flags: {
    monthly: { type: 'boolean' },
    days: { type: 'int', valueName: 'N' },
    'min-impressions': { type: 'int', valueName: 'N' },
    input: { type: 'string', valueName: 'gsc.json' },
    offline: { type: 'boolean' },
    'include-answered': { type: 'boolean' },
    json: { type: 'boolean' },
  },
}
const STOP_WORDS = new Set(['в', 'во', 'на', 'по', 'из', 'за', 'до', 'от', 'для', 'и', 'с', 'со', 'к', 'о', 'у', 'что', 'как', 'где', 'это'])

function slugOf(url) {
  const m = String(url).match(/\/travels\/([^/?#]+)/)
  return m ? decodeURIComponent(m[1]) : null
}

function queryWords(q) {
  const words = String(q).toLowerCase().replace(/ё/g, 'е').match(/[\p{L}\p{N}]+/gu) || []
  return words.filter((w) => !STOP_WORDS.has(w))
}

/** Does `text` mention the query? Compares stems; numbers must match exactly. */
function queryCoverage(q, text) {
  const words = queryWords(q)
  if (!words.length) return { words, matched: [], ratio: 1, answers: true }
  const hay = String(text || '').toLowerCase().replace(/ё/g, 'е')
  const matched = words.filter((w) => hay.includes(/\d/.test(w) ? w : keywordStem(w)))
  const ratio = matched.length / words.length
  return { words, matched, ratio, answers: ratio >= COVERAGE_MIN }
}

/** Pages on positions POS_MIN..POS_MAX, CTR < ctrMax, impressions >= minImpressions. */
function selectCtrCandidates(pageRows, opts = {}) {
  const { posMin = POS_MIN, posMax = POS_MAX, ctrMax = CTR_MAX, minImpressions = MIN_IMPRESSIONS } = opts
  return (pageRows || [])
    .filter((r) => slugOf(r.keys[0]))
    .filter((r) => r.position >= posMin && r.position <= posMax && r.ctr < ctrMax && r.impressions >= minImpressions)
    .map((r) => ({ page: r.keys[0], slug: slugOf(r.keys[0]), clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }))
    .sort((a, b) => b.impressions - a.impressions)
}

/** Main query of a page = the one with most impressions. */
function mainQueryByPage(pageQueryRows) {
  const best = new Map()
  for (const r of pageQueryRows || []) {
    const [page, q] = r.keys
    const cur = best.get(page)
    if (!cur || r.impressions > cur.impressions) best.set(page, { query: q, impressions: r.impressions, clicks: r.clicks, position: r.position })
  }
  return best
}

/** Verdict for one page given its main query, meta_description and body HTML. */
function judgeAnswer(mainQuery, metaDescription, descriptionHtml) {
  const meta = stripHtmlToText(metaDescription || '')
  const lead = stripHtmlToText(descriptionHtml || '').slice(0, LEAD_CHARS)
  const metaCov = queryCoverage(mainQuery, meta)
  const leadCov = queryCoverage(mainQuery, lead)
  return { metaAnswers: metaCov.answers, leadAnswers: leadCov.answers, needsFix: !metaCov.answers || !leadCov.answers, metaRatio: metaCov.ratio, leadRatio: leadCov.ratio, meta, lead }
}

/** `userIds` comes from the API as a comma-separated string ("1,12"). */
function hasOwnAuthor(userIds, ownId = 1) {
  if (userIds == null) return true // unknown author: do not flag as guest
  return String(userIds).split(',').some((id) => id.trim() === String(ownId))
}

// Sequential calls through the shared helper: prod /api answers 429 under a
// burst, and fetchJson backs off on 429/5xx instead of reporting "unknown".
async function fetchTravel(slug) {
  try {
    return await fetchJson(`${API_BASE}/api/travels/by-slug/${encodeURIComponent(slug)}/`)
  } catch {
    return null
  }
}

async function monthlyRow(row, offline, fetch = fetchTravel) {
  if (offline) return { ...row, authorVerified: false }
  const travel = await fetch(row.slug)
  if (!travel || travel.userIds == null || !hasOwnAuthor(travel.userIds)) return null
  const answer = row.mainQuery ? judgeAnswer(row.mainQuery, travel.meta_description, travel.description) : {}
  return { ...row, ...answer, userIds: travel.userIds, authorVerified: true }
}

async function loadGsc(args) {
  if (args.input) {
    const d = JSON.parse(fs.readFileSync(args.input, 'utf8'))
    return { pages: d.pages, pageQuery: d.pageQuery, window: 'file:' + args.input }
  }
  const end = new Date(Date.now() - 3 * 86400000)
  const start = new Date(end.getTime() - (args.days - 1) * 86400000)
  const f = (d) => d.toISOString().slice(0, 10)
  const { accessToken } = await getAccessToken(SCOPE)
  const base = args.monthly
    ? await monthlyPeriod(body => query(accessToken, SITE, body))
    : { startDate: f(start), endDate: f(end), dataState: 'all' }
  const pages = await query(accessToken, SITE, { ...base, dimensions: ['page'], rowLimit: 5000 })
  const pq = await query(accessToken, SITE, { ...base, dimensions: ['page', 'query'], rowLimit: 25000 })
  return { pages: pages.rows || [], pageQuery: pq.rows || [], window: `${base.startDate}..${base.endDate}` }
}

async function main() {
  const v = parseCliArgs(process.argv, CLI_SPEC)
  if (v.monthly && (v.days != null || v.minImpressions != null)) {
    throw new Error('--monthly задаёт период 28 дней и порог 150 показов')
  }
  const args = { monthly: !!v.monthly, days: v.days ?? 60, json: !!v.json, input: v.input || null, offline: !!v.offline, all: !!v.includeAnswered, minImpressions: v.minImpressions ?? MIN_IMPRESSIONS }
  const gsc = await loadGsc(args)
  const mainQ = mainQueryByPage(gsc.pageQuery)
  const out = []
  const candidates = args.monthly ? selectMonthly(gsc.pages) : selectCtrCandidates(gsc.pages, { minImpressions: args.minImpressions })
  for (const c of candidates) {
    const mq = mainQ.get(c.page)
    const row = { ...c, mainQuery: mq ? mq.query : null, mainQueryImpressions: mq ? mq.impressions : 0, mainQueryClicks: mq ? mq.clicks : 0 }
    if (args.monthly) {
      const result = await monthlyRow(row, args.offline)
      if (result) out.push(result)
      continue
    }
    if (mq && !args.offline) {
      const t = await fetchTravel(c.slug)
      if (t) Object.assign(row, judgeAnswer(mq.query, t.meta_description, t.description), { userIds: t.userIds || null })
      else row.fetchError = true
    }
    out.push(row)
  }
  if (args.monthly) {
    const report = { window: gsc.window, finalDatesVerified: !args.input, authorVerified: !args.offline,
      excludedByAuthorOrMissingData: candidates.length - out.length, rows: out }
    if (args.json) return process.stdout.write(JSON.stringify(report, null, 2) + '\n')
    console.log(`CTR ${gsc.window} · 4–10 · ≥150 · выбрано ${out.length} из ${candidates.length}`)
    if (args.input) console.log('Даты и полнота данных из файла не проверены')
    if (args.offline) console.log('Предварительно, авторство не проверено')
    for (const row of out) {
      const rate = (row.ctr * 100).toFixed(2)
      const reference = (row.expectedCtr * 100).toFixed(2)
      console.log(`${row.clicks}/${row.impressions} · ${rate}% против ${reference}% (${row.peerImpressions} показов) · ${row.position.toFixed(2)} · ${row.mainQuery || '—'} · ${row.page}`)
    }
    return
  }
  const list = args.all ? out : out.filter((r) => r.needsFix !== false)
  if (args.json) return process.stdout.write(JSON.stringify({ window: gsc.window, rows: list }, null, 2) + '\n')
  console.log(`CTR-report ${gsc.window}: pos ${POS_MIN}-${POS_MAX}, CTR<${CTR_MAX * 100}%, impressions>=${args.minImpressions}; ${list.length}/${out.length} need answer`)
  for (const r of list) {
    const flag = r.needsFix === undefined ? 'unknown' : `meta:${r.metaAnswers ? 'ok' : 'NO'} lead:${r.leadAnswers ? 'ok' : 'NO'}`
    console.log(`${r.impressions}\t${(r.ctr * 100).toFixed(1)}%\tpos ${r.position.toFixed(1)}\t${flag}\t«${r.mainQuery}»\t${r.page}${hasOwnAuthor(r.userIds) ? '' : '\t[guest author]'}`)
  }
}

if (require.main === module) {
  runCli(main, CLI_SPEC)
}

module.exports = { selectMonthly, monthlyRow, finalPeriod, slugOf, hasOwnAuthor, queryWords, queryCoverage, selectCtrCandidates, mainQueryByPage, judgeAnswer, POS_MIN, POS_MAX, CTR_MAX, MIN_IMPRESSIONS }
