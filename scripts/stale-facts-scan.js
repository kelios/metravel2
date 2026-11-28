#!/usr/bin/env node
'use strict'

/**
 * Stale facts scan — candidates for the monthly «детектор устаревшего» (#3252).
 *
 * Prices, opening hours, «актуально на» and seasonal dates in author-1 articles
 * age silently: `updated_at` is mass-bumped (133 of 434 articles on 23.09.2026,
 * docs/GROWTH_AUDIT_2026-11-09.md §2.8), so it says nothing about whether a fact
 * was rechecked. This script only finds sentences that carry a perishable fact
 * and writes them with a quote; checking each against an official source is the
 * job of the `stale-facts-detector` agent (`.claude/agents/stale-facts-detector.md`).
 * Read-only: GET to the public API, nothing is written to production.
 *
 * Exit codes: 0 = scan done, 1 = API failure or empty selection, 2 = bad invocation.
 */

const fs = require('fs')
const path = require('path')
const https = require('https')
const {
  EmptySelectionError,
  parseCliArgs,
  requireNonEmptySelection,
  requireNoBatchFailures,
  runCli,
} = require('./lib/cli-contract')
const { readResponseText, withAcceptEncoding } = require('./lib/httpText')

const USAGE = `Stale facts scan — perishable facts in author-1 articles (#3252)

Usage:
  node scripts/stale-facts-scan.js [options]

Options:
  --origin <origin>       API origin (default https://metravel.by)
  --user-id <id>          author (default 1 — only author 1 is in scope)
  --season-ahead <days>   flag seasonal facts whose season starts within N days (default 60)
  --out <file>            JSON report (default .codex-temp/stale-facts/<YYYY-MM>-candidates.json)
  --help, -h              print this help and exit`

const CLI_SPEC = {
  name: 'stale-facts-scan',
  usage: USAGE,
  selection: 'articles',
  flags: {
    origin: { type: 'string', valueName: 'an origin', default: 'https://metravel.by', stripTrailingSlash: true },
    'user-id': { type: 'int', valueName: 'an id', default: 1, min: 1 },
    'season-ahead': { type: 'int', valueName: 'days', default: 60, min: 0 },
    out: { type: 'string', valueName: 'a file' },
  },
}

const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'ма[йя]', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр']

/** Kinds of perishable facts. Order = priority when a sentence matches several. */
const PATTERNS = [
  { kind: 'актуальность', re: /актуальн\S* на|по состоянию на|на момент (поездки|написания|публикации)|цены (на|за) 20\d\d/i },
  { kind: 'цена', re: /\d[\d\s.,]*\s?(?:руб\S*|BYN|byn|бел\.?\s?руб|€|евро|EUR|zł|злот\S*|PLN|\$|долл\S*|USD|Kč|крон\S*|CZK|Ft|форинт\S*|лей|лари|GEL|драм\S*)(?![a-zа-я])/i },
  { kind: 'цена', re: /(?:стоимость|цена|билет\S*|вход)\s[^.!?]{0,40}?\d/i },
  { kind: 'расписание', re: /\b\d{1,2}[:.]\d{2}\s?[–—-]\s?\d{1,2}[:.]\d{2}\b|часы работы|режим работы|работает (?:с|ежедневно|кроме)|выходной\s?[–—-]|расписани\S*|отправля\S* в \d/i },
  // A dated seasonal event, not the word «сезон» in a story («весна — наш любимый сезон»).
  { kind: 'сезон', re: new RegExp(`(?:ярмарк|фестивал|рождественск\\S* (?:рын|базар)|(?:^|\\s)(?:с|до|по)\\s\\d{1,2}\\s(?:${MONTHS.join('|')}))`, 'i') },
]

const stripHtml = (html) =>
  String(html || '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|li|h[1-6]|div|tr)>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const sentences = (text) =>
  text
    .split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z0-9«"])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12)

const classify = (sentence) => {
  const kinds = []
  for (const { kind, re } of PATTERNS) if (re.test(sentence) && !kinds.includes(kind)) kinds.push(kind)
  return kinds
}

const quote = (sentence, max = 220) => (sentence.length > max ? `${sentence.slice(0, max - 1)}…` : sentence)

/** Years named next to the fact — a 2019 price is a stronger candidate than an undated one. */
const yearsIn = (sentence) => Array.from(new Set(sentence.match(/\b20(1\d|2\d)\b/g) || [])).sort()

/**
 * Month index of a seasonal fact («ярмарка с 22 ноября» → 10) or null. Used to
 * raise articles whose season starts within --season-ahead days.
 */
const seasonMonth = (sentence) => {
  for (let i = 0; i < MONTHS.length; i++) {
    if (new RegExp(`\\d{1,2}\\s${MONTHS[i]}`, 'i').test(sentence)) return i
  }
  if (/рождеств|новогод/i.test(sentence)) return 11
  return null
}

const monthsAhead = (month, now, days) => {
  if (month === null) return false
  const start = new Date(Date.UTC(now.getUTCFullYear(), month, 1))
  if (start < now) start.setUTCFullYear(start.getUTCFullYear() + 1)
  const diff = (start - now) / 86400000
  return diff <= days || now.getUTCMonth() === month
}

/**
 * Score for ordering. A fact already marked «актуально на <this year>» was
 * rechecked recently (the 2026 annotation pass) and only counts when its season
 * is near; a fact tied to an earlier year is the strongest candidate; an undated
 * price or timetable is a weak one.
 */
const isFreshlyChecked = (fact, year) =>
  fact.kinds.includes('актуальность') && fact.years.length > 0 && Number(fact.years[fact.years.length - 1]) >= year

const scoreFact = (fact, year) => {
  if (isFreshlyChecked(fact, year)) return fact.seasonSoon ? 1 : 0
  const oldest = fact.years[0] ? Number(fact.years[0]) : null
  return (oldest && oldest < year ? 3 : 1) + (fact.seasonSoon ? 2 : 0)
}

const scoreArticle = (facts, now) => facts.reduce((sum, fact) => sum + scoreFact(fact, now.getUTCFullYear()), 0)

const scanArticle = (article, now, seasonAheadDays) => {
  const fields = ['description', 'recommendation', 'plus', 'minus']
  const facts = []
  for (const field of fields) {
    for (const sentence of sentences(stripHtml(article[field]))) {
      const kinds = classify(sentence)
      if (!kinds.length) continue
      const month = kinds.includes('сезон') ? seasonMonth(sentence) : null
      facts.push({
        field,
        kinds,
        years: yearsIn(sentence),
        seasonSoon: monthsAhead(month, now, seasonAheadDays),
        quote: quote(sentence),
      })
    }
  }
  return facts
}

// ---------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * nginx `limit_req` answers a burst with 429/503 (docs: «503 rt=0 = limit_req»);
 * that is our pace, not a missing article, so it is retried with a pause.
 */
async function getJson(url, attempts = 5) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await getJsonOnce(url)
    } catch (error) {
      if (!error.retryable || attempt >= attempts) throw error
      await sleep(1500 * attempt)
    }
  }
}

function getJsonOnce(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 30000, headers: withAcceptEncoding({ 'User-Agent': 'MeTravelStaleFacts/1.0', Accept: 'application/json' }) }, (res) => {
      readResponseText(res).then((body) => {
        if (res.statusCode !== 200) {
          const error = new Error(`HTTP ${res.statusCode} for ${url}`)
          error.retryable = res.statusCode === 429 || res.statusCode === 503
          return reject(error)
        }
        try { resolve(JSON.parse(body)) } catch (error) { reject(new Error(`Bad JSON from ${url}: ${error.message}`)) }
      }, reject)
    })
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error(`Timeout: ${url}`)))
  })
}

async function listArticles(origin, userId) {
  const where = JSON.stringify({ user_id: userId, publish: 1, moderation: 1 })
  const out = []
  for (let page = 1; page < 50; page++) {
    const data = await getJson(`${origin}/api/travels/?where=${encodeURIComponent(where)}&page=${page}&perPage=100`)
    out.push(...(data.results || []))
    if (!data.next) break
  }
  // The list filter has been loose before; the detail's own author decides.
  return out
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      results[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return results
}

/**
 * Every listed article read as «another author» is a changed detail envelope
 * (no `user.id`, a list in `userIds`), not a month without stale facts — the
 * green «0 checked» of #1325. Failed reads are reported by the batch check.
 */
function requireOwnArticles({ listed, otherAuthor, failed, userId }) {
  if (failed || otherAuthor < listed) return
  throw new EmptySelectionError(
    `${listed} listed articles, 0 of them by author ${userId} in the detail — refusing to report success`,
  )
}

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const now = new Date()
  const month = now.toISOString().slice(0, 7)
  const outFile = path.resolve(args.out || `.codex-temp/stale-facts/${month}-candidates.json`)

  const list = requireNonEmptySelection(await listArticles(args.origin, args.userId), {
    what: 'articles',
    source: `GET /api/travels/?where={user_id:${args.userId}}`,
  })

  let failed = 0
  let otherAuthor = 0
  const scanned = await mapLimit(list, 2, async (item) => {
    try {
      const article = await getJson(`${args.origin}/api/travels/${item.id}/`)
      const authorId = article.user?.id ?? article.userIds
      if (Number(authorId) !== args.userId) { otherAuthor++; return null }
      const facts = scanArticle(article, now, args.seasonAhead)
        .map((fact) => ({ ...fact, freshlyChecked: isFreshlyChecked(fact, now.getUTCFullYear()) }))
      if (!facts.some((fact) => !fact.freshlyChecked || fact.seasonSoon)) return null
      return {
        id: article.id,
        url: `${args.origin}${article.url || `/travels/${article.slug}`}`,
        title: article.name,
        updatedAt: article.updated_at,
        contentUpdatedAt: article.content_updated_at || null,
        score: scoreArticle(facts, now),
        seasonSoon: facts.some((f) => f.seasonSoon),
        kinds: Array.from(new Set(facts.flatMap((f) => f.kinds))),
        facts,
      }
    } catch (error) {
      failed++
      console.error(`  ✗ #${item.id}: ${error.message}`)
      return null
    }
  })

  requireOwnArticles({ listed: list.length, otherAuthor, failed, userId: args.userId })

  const candidates = scanned.filter(Boolean).sort((a, b) => b.score - a.score || a.id - b.id)
  const report = {
    generatedAt: now.toISOString(),
    origin: args.origin,
    userId: args.userId,
    seasonAheadDays: args.seasonAhead,
    listed: list.length,
    otherAuthorSkipped: otherAuthor,
    failed,
    candidates,
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true })
  fs.writeFileSync(outFile, `${JSON.stringify(report, null, 2)}\n`)

  const byKind = {}
  for (const c of candidates) for (const k of c.kinds) byKind[k] = (byKind[k] || 0) + 1
  console.log(`Статей автора ${args.userId}: ${list.length - otherAuthor}; с подозрительными фактами: ${candidates.length}; сезон в ближайшие ${args.seasonAhead} дн.: ${candidates.filter((c) => c.seasonSoon).length}.`)
  console.log(`По видам: ${Object.entries(byKind).map(([k, v]) => `${k} ${v}`).join(', ') || '—'}.`)
  console.log(`Топ-20 по приоритету:`)
  for (const c of candidates.slice(0, 20)) console.log(`  ${String(c.score).padStart(3)}  #${c.id} ${c.title} — ${c.facts.length} факт(ов)${c.seasonSoon ? ', сезон скоро' : ''}`)
  console.log(`Отчёт: ${path.relative(process.cwd(), outFile)}`)
  requireNoBatchFailures(failed, { total: list.length, what: 'articles' })
}

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}

module.exports = { CLI_SPEC, classify, isFreshlyChecked, monthsAhead, requireOwnArticles, scanArticle, scoreArticle, seasonMonth, sentences, stripHtml, yearsIn }
