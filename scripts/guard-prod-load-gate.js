#!/usr/bin/env node
'use strict'

/**
 * Guard: скрипт с сетевыми запросами ходит на прод только через общий бюджет (#5229).
 *
 * 22.12.2026 собственные скрипты и QA дали 80 % запросов прода: у каждого обходчика
 * был свой темп, а суммы никто не считал. Общий бюджет работает, только пока через
 * него идут все, поэтому правило закрыто по умолчанию: файл с сетевым примитивом
 * (`fetch`, `http(s).get/request`, `curl`, `urllib`) обязан подключать шлюз сам или
 * через свои импорты, либо стоять в списке EXEMPT с причиной. Адрес сервера guard
 * не угадывает: он часто приходит флагом. Чужие хосты шлюз пропускает без задержки,
 * так что лишнее подключение ничего не стоит.
 *
 * Сервис помощника отвечает живым посетителям: шлюз поставил бы их в очередь за
 * нашими обходами, поэтому для него проверяется обратное.
 *
 * Браузер шлюз не видит, поэтому его запускает только `lib/prodBrowserRelay.js`
 * (#5278): кэш статики, ответ 204 на запись просмотра, учёт запросов. Скрипт,
 * которому прод в браузере не нужен, стоит в BROWSER_EXEMPT с причиной.
 *
 *   node scripts/guard-prod-load-gate.js
 */

const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const { maskSource } = require('./lib/maskSource')
const { launchesBrowser } = require('./lib/rawBrowserLaunch')

const ROOTS = ['scripts', '.claude/skills', '.codex/skills', '.grok', 'e2e/prod-probe', 'tools']
const JS_GATE = 'scripts/lib/prodLoadGate.js'
const PY_GATE_RE = /^\s*(?:import|from)\s+prod_load_gate\b/m
const SHELL_GATE_RE = /prod-load-gate-cli\.js/

const THIRD_PARTY = 'ходит только к чужому API или хранилищу, не к metravel.by'
const LOCAL = 'ходит только к локальному серверу'
const VISITORS = 'сервис помощника: запросы живых посетителей нельзя ставить в очередь за обходами'

const EXEMPT = {
  // Единицы запросов (фото одного поста, тайлы подложки), запуск руками. Файл в незакоммиченной
  // правке другой сессии — подключение к бюджету добавить вместе с её коммитом (#5229).
  'scripts/instagram/carousel_ef.py': 'фото одного поста и тайлы подложки, запуск руками; подключить после чужой незавершённой правки файла',
  'scripts/instagram/make-carousel.py': 'фото одного поста, запуск руками; подключить после чужой незавершённой правки файла',
  'scripts/ai-assist/app.ts': VISITORS,
  'scripts/ai-assist/bench.ts': LOCAL,
  'scripts/ai-assist/feedback.ts': VISITORS,
  'scripts/ai-assist/generator.ts': VISITORS,
  'scripts/ai-assist/lexical.ts': VISITORS,
  'scripts/ai-assist/suggestTags.ts': VISITORS,
  'scripts/ai-assist/visitorProfile.ts': VISITORS,
  'scripts/ai-index/world/net.ts': THIRD_PARTY,
  'scripts/ai-train/bench_server.py': LOCAL,
  'scripts/ai-train/eval.py': LOCAL,
  'scripts/ai-train/sources/osm.py': THIRD_PARTY,
  'scripts/ai-train/sources/osm_pbf.py': THIRD_PARTY,
  'scripts/ai-train/sources/wikidata.py': THIRD_PARTY,
  'scripts/ai-train/sources/wikivoyage.py': THIRD_PARTY,
  'scripts/android-play-release.js': THIRD_PARTY,
  'scripts/backfill-article-body-derivatives.sh': 'один запрос контракта; работа идёт в контейнере под собственным локом',
  'scripts/backup_media_storage.py': THIRD_PARTY,
  'scripts/enable-prod-security-report.sh': THIRD_PARTY,
  'scripts/fetch-ga4-stats.js': THIRD_PARTY,
  'scripts/fetch-gsc-stats.js': THIRD_PARTY,
  'scripts/fetch-lasy-wfs-data.js': THIRD_PARTY,
  'scripts/indexnow_daily.py': 'ставится на хост одним файлом; один запрос sitemap в сутки',
  'scripts/instagram-media.js': THIRD_PARTY,
  'scripts/ios-eas-artifact-download.js': THIRD_PARTY,
  'scripts/ios-release-guard-lib.js': 'одно чтение файла AASA с прода за проверку релиза iOS',
  'scripts/lib/google-auth.js': THIRD_PARTY,
  'scripts/lib/google-oauth.js': THIRD_PARTY,
  'scripts/lib/instagramGraph.js': THIRD_PARTY,
  'scripts/lib/live-build-source.js': 'одно чтение маркера релиза, от него зависит откат выката',
  'scripts/local-stack-preflight-lib.js': LOCAL,
  'scripts/lib/ssrApiTransport.js': 'транспорт сервера SSR, а не скрипта',
  'scripts/prepare-book-renderer-fonts.js': THIRD_PARTY,
  'scripts/run-lighthouse.js': 'прокси локальной сборки для браузера',
  'scripts/run-nightly-e2e.js': 'одна проба доступности API перед прогоном',
  'scripts/security-report.py': 'работает на самом хосте прода по расписанию',
  'scripts/serve-web-build.js': 'прокси локальной сборки для браузера',
  'scripts/ssr-memory-probe.cjs': LOCAL,
  'scripts/test-cors-proxy.js': LOCAL,
  'scripts/verify-live-release.sh': 'итоговая сверка выката, несколько запросов; ожидание дало бы ложный отказ',
  '.claude/skills/metravel-travel-article/scripts/photo_survey.py': THIRD_PARTY,
}

const BROWSER_RELAY = 'scripts/lib/prodBrowserRelay.js'
const LOCAL_RENDER = 'рендер локального HTML через setContent, прод браузером не открывает'
const BROWSER_EXEMPT = {
  'scripts/books/build-quest-books.mjs': LOCAL_RENDER,
  'scripts/books/build-series-books.mjs': LOCAL_RENDER,
  'scripts/books/quest-maps.mjs': 'каждый запрос страницы подменён; тайлы берёт Node через общий бюджет',
  'scripts/books/render-ready-book.mjs': LOCAL_RENDER,
  'scripts/gen-warsaw-cover.js': LOCAL_RENDER,
}

/** Точки входа, которым шлюз запрещён. */
const VISITOR_SERVICES = ['scripts/ai-assist/main.ts']

const isJs = (file) => /\.(?:js|cjs|mjs|ts)$/.test(file)
const isScript = (file) => (isJs(file) || /\.(?:py|sh)$/.test(file)) && !/\.(?:test|spec)\.|\.d\.ts$/.test(file)

function networkPrimitive(file, source) {
  if (file.endsWith('.py')) {
    const code = source.replace(/("""|''')[\s\S]*?\1/g, '').replace(/#[^\n]*/g, '')
    return /\burllib\.request\b|^\s*(?:import|from)\s+(?:requests|httpx|aiohttp|http\.client)\b/m.test(code)
  }
  if (file.endsWith('.sh')) return source.split('\n').some((line) => !/^\s*#/.test(line) && /(?:^|[\s($`"'])curl\s+-/.test(line))
  // Вызов ищем вне строк, имена модулей — в строках.
  const calls = maskSource(source, { literals: true })
  const code = maskSource(source)
  // Имя модуля или команды — это литерал целиком. Слово в кавычках внутри другой строки
  // (вариант ответа "curl" или "got" в JSON-строке данных квеста) остаётся её текстом:
  // в чтении с закрытыми литералами такая кавычка стёрта, а граница литерала сохранена.
  const namesLiteral = (pattern) => [...code.matchAll(pattern)].some((match) => calls[match.index] === code[match.index])
  return (
    /(?<![.\w$])fetch\s*\(/.test(calls) ||
    /(?:=|\?\?|\|\||:)\s*(?:globalThis\.)?fetch\b(?!\s*\.)/.test(calls) ||
    /globalThis\.fetch\b/.test(calls) ||
    namesLiteral(/['"](?:undici|axios|got|node-fetch)['"]/g) ||
    namesLiteral(/['"]curl['"]/g) ||
    (namesLiteral(/['"](?:node:)?https?['"]/g) &&
      (/\.(?:get|request)\s*\(/.test(code) || /\{[^}]*\b(?:get|request)\b[^}]*\}\s*(?:=\s*require\(|from\s*)['"](?:node:)?https?['"]/.test(code)))
  )
}

const IMPORT_RE = /(?:\brequire\(\s*|\bimport\(\s*|\bimport\s+|\bfrom\s+)['"](\.{1,2}\/[^'"]+)['"]/g
const EXTENSIONS = ['', '.js', '.ts', '.mjs', '.cjs', '/index.js', '/index.ts']

function reachesGate(file, files) {
  const seen = new Set([file])
  const queue = [file]
  while (queue.length) {
    const current = queue.pop()
    if (current === JS_GATE) return true
    if (!files[current]) continue
    // Типовые импорты при запуске стираются и модуль не загружают.
    const code = maskSource(files[current]).replace(/\bimport\s+type\b[^;'"]*['"][^'"]+['"]/g, '')
    for (const [, target] of code.matchAll(IMPORT_RE)) {
      const base = path.posix.join(path.posix.dirname(current), target)
      const resolved = EXTENSIONS.map((extension) => base + extension).find((name) => files[name] !== undefined)
      if (resolved && !seen.has(resolved)) {
        seen.add(resolved)
        queue.push(resolved)
      }
    }
  }
  return false
}

/**
 * @param {Record<string, string>} files путь от корня → исходник
 */
function inspectFiles(files, { exempt = EXEMPT, browserExempt = BROWSER_EXEMPT, visitorServices = VISITOR_SERVICES } = {}) {
  const findings = []
  let covered = 0
  for (const [file, source] of Object.entries(files)) {
    if (file === JS_GATE || !isScript(file) || !ROOTS.some((root) => file.startsWith(`${root}/`))) continue
    if (file !== BROWSER_RELAY) {
      const launches = launchesBrowser(file, source)
      if (launches && !browserExempt[file]) {
        findings.push({ rule: 'raw_browser', file, detail: 'собственный запуск браузера — открывай прод через openProdProbe (e2e/prod-probe/prodProbe.js) или launchProdBrowser (scripts/lib/prodBrowserRelay.js)' })
      } else if (!launches && browserExempt[file]) {
        findings.push({ rule: 'stale_exemption', file, detail: 'браузер больше не запускается — убери строку из BROWSER_EXEMPT' })
      }
    }
    const network = networkPrimitive(file, source)
    if (exempt[file]) {
      if (!network) findings.push({ rule: 'stale_exemption', file, detail: 'сетевых запросов больше нет — убери строку из EXEMPT' })
      continue
    }
    if (!network) continue
    const gated = file.endsWith('.py') ? PY_GATE_RE.test(source) || file === 'scripts/lib/prod_load_gate.py'
      : file.endsWith('.sh') ? SHELL_GATE_RE.test(source)
        : reachesGate(file, files)
    if (gated) covered += 1
    else findings.push({ rule: 'ungated_network', file, detail: 'запросы идут мимо общего бюджета прода — подключи scripts/lib/prodLoadGate.js (Python: prod_load_gate)' })
  }
  for (const file of new Set([...Object.keys(exempt), ...Object.keys(browserExempt)])) {
    if (files[file] === undefined) findings.push({ rule: 'stale_exemption', file, detail: 'файла нет — убери строку из списка исключений' })
  }
  for (const file of visitorServices) {
    if (files[file] !== undefined && reachesGate(file, files)) {
      findings.push({ rule: 'gated_visitors', file, detail: 'сервис для посетителей подключил бюджет наших обходов' })
    }
  }
  return { findings, covered }
}

function readRepository(root = path.resolve(__dirname, '..')) {
  const names = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...ROOTS, 'api', 'utils'], {
    cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  }).split('\0')
  const files = {}
  for (const name of new Set(names)) {
    if (!isScript(name) || !fs.existsSync(path.join(root, name))) continue
    files[name] = fs.readFileSync(path.join(root, name), 'utf8')
  }
  return files
}

function main() {
  const { findings, covered } = inspectFiles(readRepository())
  if (!covered) {
    console.error('guard-prod-load-gate: не найдено ни одного скрипта с сетью — проверять нечего, это поломка обхода')
    process.exit(1)
  }
  if (findings.length) {
    for (const { rule, file, detail } of findings) console.error(`✗ ${rule} ${file}: ${detail}`)
    process.exit(1)
  }
  console.log(`guard-prod-load-gate: ок — через общий бюджет ${covered}, исключений с причиной ${Object.keys(EXEMPT).length}`)
}

if (require.main === module) main()

module.exports = { BROWSER_EXEMPT, EXEMPT, inspectFiles, networkPrimitive, readRepository }
