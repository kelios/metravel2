#!/usr/bin/env node
'use strict'

/**
 * Проверка внешних ссылок статей.
 *
 *   --all         обойти все опубликованные статьи (еженедельный запуск);
 *   --file <путь> проверить ссылки текста до записи (HTML или Markdown);
 *   --url <адрес> проверить один сайт перед тем, как ставить на него ссылку;
 *   --write-check проверить запись из stdin `{before, after}` — для Python-движка.
 *
 * Что считается опасным, решает `scripts/lib/articleLinkSafety.js`; списки —
 * `scripts/article-link-policy.json`. Код 1 — есть ссылки, которые ставить нельзя;
 * в `--all` — есть опасные. `--all` пишет `latest.json` и `latest.md`
 * в `.codex-temp/article-links/` и сравнивает их с прошлым обходом.
 */

require('./lib/prodLoadGate')

const fs = require('node:fs')
const path = require('node:path')

const { ExpectedFailureError, UsageError, parseCliArgs, requireNonEmptySelection, runCli } = require('./lib/cli-contract')
const {
  VERDICTS, assertSafeArticleWrite, blockedMentions, checkUrls, describeResult, extractExternalUrls, maskUrl, urlsOfRecord,
} = require('./lib/articleLinkSafety')
const { parseResponseJson, publicRequest } = require('./lib/metravel-tool-session')

const ORIGIN = 'https://metravel.by'
const DEFAULT_REPORT_DIR = path.resolve(__dirname, '..', '.codex-temp', 'article-links')
const READERS = 6
// Пределы обхода. Статей сейчас 466, обход занимает до пяти минут.
const MAX_CATALOG_PAGES = 50
const READ_BUDGET_MS = 600000
const CRAWL_BUDGET_MS = 1200000

const USAGE = `Usage:
  node scripts/article-links-check.js --all [--report-dir <dir>]
  node scripts/article-links-check.js --file <article.html|article.md>
  node scripts/article-links-check.js --url <https://…>
  node scripts/article-links-check.js --write-check < {"before": …, "after": …}`

const CLI_SPEC = {
  name: 'article-links-check',
  usage: USAGE,
  selection: 'articles',
  flags: {
    all: { type: 'boolean' },
    file: { type: 'string', valueName: 'a path' },
    url: { type: 'string', valueName: 'an address' },
    'write-check': { type: 'boolean' },
    'report-dir': { type: 'string', valueName: 'a directory', default: DEFAULT_REPORT_DIR, requiresMode: 'all', reason: 'only the full crawl writes a report' },
  },
  modes: { flags: ['all', 'file', 'url', 'write-check'], label: 'actions' },
}

async function getJson(endpoint) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await publicRequest(ORIGIN, endpoint, { method: 'GET', headers: { Accept: 'application/json' } })
      if (response.status !== 200) throw new Error(`${endpoint}: HTTP ${response.status}`)
      return parseResponseJson(await response.text())
    } catch (error) { if (attempt === 3) throw error }
  }
}

async function readArticles({ get = getJson, budgetMs = READ_BUDGET_MS } = {}) {
  const deadline = Date.now() + budgetMs
  // Предел действует и на начатый запрос: он может долго ждать общего бюджета прода.
  const read = async (endpoint) => {
    const left = deadline - Date.now()
    const late = () => new Error('статьи не прочитаны за отведённое время, отчёта нет')
    if (left <= 0) throw late()
    let timer
    const expired = new Promise((_resolve, reject) => { timer = setTimeout(() => reject(late()), left) })
    try { return await Promise.race([get(endpoint), expired]) } finally { clearTimeout(timer) }
  }
  const ids = new Set()
  for (let page = 1; ; page++) {
    if (page > MAX_CATALOG_PAGES) throw new Error(`каталог длиннее ${MAX_CATALOG_PAGES} страниц, отчёта нет`)
    const list = await read(`/api/travels/?perPage=100&page=${page}`)
    // Неполный список дал бы отчёт «опасных нет» о непрочитанных статьях.
    if (!Array.isArray(list.results)) throw new Error(`каталог статей, страница ${page}: в ответе нет списка`)
    for (const row of list.results) ids.add(row.id)
    if (!list.next) break
  }
  const queue = [...ids]
  const articles = []
  await Promise.all(Array.from({ length: READERS }, async () => {
    while (queue.length) articles.push(await read(`/api/travels/${queue.shift()}/`))
  }))
  return articles
}

/** Адрес → статьи, где он стоит; отдельно домены из списка запрета, написанные словами. */
function indexArticles(articles) {
  const links = new Map()
  const mentions = []
  for (const article of articles) {
    const urls = urlsOfRecord(article)
    for (const url of urls) links.set(url, [...(links.get(url) || []), article.id])
    for (const domain of blockedMentions(article)) {
      if (![...urls].some((url) => url.includes(domain))) mentions.push({ url: domain, verdict: 'danger', reasons: ['запрещённый домен написан в тексте'], articles: [article.id] })
    }
  }
  return { links, mentions }
}

const keyOf = ({ url, verdict }) => `${verdict} ${url}`

function buildReport({ articles, results, previous = null, checkedAt }) {
  const found = results.filter(({ verdict }) => verdict !== 'ok')
  const seen = new Set(((previous && previous.found) || []).map(keyOf))
  const count = (verdict) => results.filter((result) => result.verdict === verdict).length
  return {
    checkedAt,
    previousAt: previous ? previous.checkedAt : null,
    articles,
    links: results.length,
    counts: Object.fromEntries(VERDICTS.map((verdict) => [verdict, count(verdict)])),
    found: found.map((item) => ({ ...item, isNew: !seen.has(keyOf(item)) }))
      .sort((a, b) => VERDICTS.indexOf(a.verdict) - VERDICTS.indexOf(b.verdict) || a.url.localeCompare(b.url)),
  }
}

const HEADINGS = {
  danger: 'Опасные: снять срочно',
  dead: 'Пропавшие страницы и домены',
  moved: 'Уводят на другой сайт',
  unreadable: 'Не прочитались, вердикта нет',
}

function renderReport(report) {
  const lines = [`# Внешние ссылки статей, ${report.checkedAt}`, '', `Статей ${report.articles}, адресов ${report.links}. ` +
    `Опасных ${report.counts.danger}, пропавших ${report.counts.dead}, переехавших ${report.counts.moved}, не прочитались ${report.counts.unreadable}.`]
  for (const [verdict, heading] of Object.entries(HEADINGS)) {
    const items = report.found.filter((item) => item.verdict === verdict)
    if (!items.length) continue
    lines.push('', `## ${heading}`, '')
    for (const item of items) lines.push(`- ${item.isNew ? 'новая, ' : ''}статьи ${item.articles.join(', ')}: ${describeResult(item)}`)
  }
  return `${lines.join('\n')}\n`
}

function readPrevious(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/** Через соседний файл: нехватка места на диске не портит прошлый отчёт. */
function writeWhole(file, text) {
  fs.writeFileSync(`${file}.tmp`, text)
  fs.renameSync(`${file}.tmp`, file)
}

async function runAll(reportDir, { read = readArticles, check = checkUrls } = {}) {
  const articles = requireNonEmptySelection(await read(), { what: 'статей', source: 'каталог сайта' })
  const { links, mentions } = indexArticles(articles)
  const results = (await check([...links.keys()], { budgetMs: CRAWL_BUDGET_MS })).map((result) => ({ ...result, url: maskUrl(result.url), final: maskUrl(result.final), articles: links.get(result.url) }))
  const file = path.join(reportDir, 'latest.json')
  const report = buildReport({ articles: articles.length, results: [...results, ...mentions], previous: readPrevious(file), checkedAt: new Date().toISOString() })
  const markdown = renderReport(report)
  const skipped = results.filter((result) => result.skipped).length
  if (skipped) {
    // Неполный обход не заменяет прошлый отчёт: «опасных нет» в нём ничего не доказывает.
    console.log(markdown)
    throw new ExpectedFailureError(`обход неполный, отчёт не записан: не проверено ссылок ${skipped}, опасных среди проверенных ${report.counts.danger}`)
  }
  fs.mkdirSync(reportDir, { recursive: true })
  writeWhole(file, `${JSON.stringify(report, null, 1)}\n`)
  writeWhole(path.join(reportDir, 'latest.md'), markdown)
  console.log(markdown)
  if (report.counts.danger) throw new ExpectedFailureError(`опасных ссылок: ${report.counts.danger}`)
}

/** Один текст или адрес: печатает вердикт каждой ссылки, затем отказывает как при записи. */
async function runText(after) {
  const results = await assertSafeArticleWrite({ after })
  if (!results.length) console.log('внешних ссылок нет')
  for (const result of results) {
    console.log(`${result.verdict}: ${maskUrl(result.url)}${result.reasons.length ? ` — ${result.reasons.join('; ')}` : ''}`)
  }
}

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  if (args.all) return runAll(args.reportDir)
  if (args.writeCheck) return assertSafeArticleWrite(JSON.parse(fs.readFileSync(0, 'utf8')))
  if (args.file) return runText(fs.readFileSync(args.file, 'utf8'))
  const urls = extractExternalUrls(args.url)
  if (urls.length !== 1) throw new UsageError(`--url: нужен один внешний адрес с https://, получено «${args.url}»`)
  return runText(args.url)
}

module.exports = { CLI_SPEC, buildReport, indexArticles, readArticles, renderReport, runAll }

if (require.main === module) runCli(main, { name: 'article-links-check', usage: USAGE })
