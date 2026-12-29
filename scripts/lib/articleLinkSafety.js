'use strict'

/**
 * Безопасность внешних ссылок в статьях.
 *
 * 29.12.2026 в 14 статьях стояли ссылки на взломанные, брошенные и перекупленные
 * сайты. Одни были исправны, когда их вписали, другие вписаны уже испорченными:
 * инструменты записи принимали любой адрес. Здесь одна проверка на оба случая:
 *   - `assertSafeArticleWrite` — отказ при записи, вызывается из общей сессии
 *     (`metravel-tool-session.js`) и смотрит только НОВЫЕ ссылки статьи;
 *   - `checkUrls` — та же проверка для еженедельного обхода
 *     (`scripts/article-links-check.js --all`).
 *
 * Вердикты: danger — спам, взлом, продажа домена, список запрета; dead — 404, 410
 * или исчезнувший домен; moved — уводит на другой домен; unreadable — сайт не дал
 * себя прочитать (403, таймаут, 5xx); ok. Признак опасности — чужая спам-ссылка,
 * спам-бренд или скрытый блок, а не слово «казино» в тексте: у музея бывает зал
 * Casino, а у торгового центра магазин с таким именем.
 */

const dns = require('node:dns')
const http = require('node:http')
const https = require('node:https')
const net = require('node:net')
const zlib = require('node:zlib')

require('./prodLoadGate')

const { ExpectedFailureError } = require('./cli-contract')

const POLICY = require('../article-link-policy.json')

const MAX_REDIRECTS = 6
const MAX_BODY_BYTES = 3000000
const TIMEOUT_MS = 12000
// Предел на адрес целиком, со всеми перенаправлениями и повторами.
const PAGE_TIMEOUT_MS = 40000
const CONCURRENCY = 40
const PER_HOST = 4
// Пределы на одну проверку целиком: дальше сайты не открываются, а ссылки остаются без вердикта.
const CHECK_BUDGET_MS = 240000
const CHECK_BUDGET_CHARS = 1500000000
const DNS_RETRY_MS = 1000
// Нейтральный браузерный заголовок: имя проекта чужим сайтам не сообщаем.
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

const VERDICTS = Object.freeze(['danger', 'dead', 'moved', 'unreadable', 'ok'])
const REFUSED = new Set(['danger', 'dead', 'moved'])

const OWN_HOST = /(?:^|\.)metravel\.by$|^metravel[\w-]*\.s3[\w.-]*\.amazonaws\.com$/

// Границы у cialis, porn и slot не украшение: specialist.ru, pornic.fr, Kronborg Slot (дат. «замок»).
const SPAM_HOST = /casino|kasyno|kazino|vavada|1xbet|mostbet|melbet|pin-?up-?(?:bet|casino)|casibom|bookmaker|bukmacher|bukmeker|poker|togel|gacor|bahis|(?:^|[.-])slots(?:[.-]|$)|(?:^|[.-])slots?-?(?:\d|online|gacor)|viagra|(?:^|[.-]|buy|cheap|generic|order)cialis|kamagra|(?:^|[.-])porn(?!ic)|(?:^|[.-])escorts?(?:[.-]|$)/
const SPAM_TEXT = /(?<![\p{L}\p{N}])(?:vavada|вавада|1xbet|1хбет|mostbet|мостбет|melbet|casibom|gacor|togel|situs (?:slot|judi)|judi online|deneme bonusu|canlı bahis|kasyno online|casino online|online casino|онлайн[- ]казино|казино онлайн|ставки на спорт|automaty do gier online|buy (?:viagra|cialis))(?![\p{L}\p{N}])|สล็อต|บาคาร่า|オンラインカジノ|博彩|娱乐城/iu
const SPAM_TITLE = /(?<![\p{L}\p{N}])(?:casino|kasyno|kasíno|казино|bukmacher\p{L}*|букмекер\p{L}*|bookmakers?|poker|betting|(?<!time[- ])slots|slot (?:online|gacor|machines?)|porno?|порно|escorts?)(?![\p{L}\p{N}])/iu
const DEFACED = /(?<![\p{L}\p{N}])(?:pwned|hacked by|defaced by|h4cked)(?![\p{L}\p{N}])/iu
const PARKED = /(?:this )?domain (?:name )?(?:is |may be )?for sale|buy this domain|domain (?:is )?parked|parked (?:free|domain)|domena (?:jest )?na sprzedaż|ta domena jest na sprzedaż|домен (?:продаётся|продается|выставлен на продажу)|срок регистрации домена (?:истек|истёк)|diese domain steht zum verkauf|sedoparking|hugedomains\.com|dan\.com\/buy-domain/i
const OFFSCREEN = /(?:left|right|top|text-indent|margin-left)\s*:\s*-\d{4,}(?:\.\d+)?(?:px|em|pt)/gi

const PERSONAL_PARAM = /^(?:(?:access|auth|refresh)[_-]?token|token|password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|session[_-]?id|jwt|sig|(?:x-(?:amz|goog)-)?signature)$/i

const SECOND_LEVEL = new Set(['com', 'co', 'gov', 'org', 'edu', 'net', 'ac', 'gob', 'gouv', 'nic', 'or', 'ne', 'go'])

// Ожидаемый отказ: `runCli` печатает причину одной строкой, без стека.
class LinkSafetyError extends ExpectedFailureError {
  constructor(message, problems = []) {
    super(message)
    this.name = 'LinkSafetyError'
    this.problems = problems
  }
}

const hostOf = (url) => {
  try { return new URL(url).hostname.toLowerCase().replace(/\.$/, '').replace(/^www\./, '') } catch { return '' }
}

const underDomain = (host, domain) => host === domain || host.endsWith(`.${domain}`)

/** Регистрируемый домен без внешнего списка: два уровня, три — для `com.pl`, `gov.by`. */
function siteOf(host) {
  const labels = host.split('.')
  const deep = labels.length > 2 && labels[labels.length - 1].length === 2 && SECOND_LEVEL.has(labels[labels.length - 2])
  return labels.slice(deep ? -3 : -2).join('.')
}

const isTrusted = (url) => {
  let parsed
  try { parsed = new URL(url) } catch { return false }
  const host = hostOf(url)
  // `google.com/url?q=…` и `l.facebook.com/l.php?u=…` — чужие адреса под именем площадки.
  if (/^\/(?:url|l\.php|redirect)$/.test(parsed.pathname) && parsed.search) return false
  return POLICY.trusted.some((domain) => host === domain || host === `m.${domain}` || host === `maps.${domain}` ||
    (domain === 'wikipedia.org' && host.endsWith('.wikipedia.org')))
}

const findBlocked = (host) => POLICY.blocked.find((entry) => underDomain(host, entry.domain)) || null

const isReviewed = (host, signal) =>
  POLICY.reviewed.some((entry) => underDomain(host, entry.domain) && entry.signal === signal)

/** Просмотрен переезд на один конкретный сайт, а не право уводить куда угодно. */
const isReviewedMove = (from, to) =>
  POLICY.reviewed.some((entry) => entry.signal === 'moved' && underDomain(from, entry.domain) && Boolean(entry.target) && siteOf(to) === siteOf(entry.target))

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' }
const decodeEntities = (text) => String(text).replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w+));/gi, (all, hex, dec, name) => {
  if (name) return ENTITIES[name.toLowerCase()] || all
  const code = hex ? parseInt(hex, 16) : Number(dec)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
})

function normalizeUrl(raw) {
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw)
    if (!/^https?:$/.test(url.protocol) || !url.hostname) return null
    url.hash = ''
    return url.href
  } catch { return null }
}

// Значение в кавычках берётся целиком: в адресе бывает апостроф (`l'abbaye`).
const RAW_URL = /(["'])((?:https?:)?\/\/(?:(?!\1)[^\s<>\\])+)\1|(?:https?:)?\/\/[^\s"'<>\\]+/gi

/** Внешние адреса из HTML или простого текста, без повторов и без своих доменов. */
function extractExternalUrls(html) {
  const text = decodeEntities(html || '')
  const found = new Set()
  for (const match of text.matchAll(RAW_URL)) {
    const quoted = match[2]
    const raw = quoted || match[0]
    // Адрес без схемы — это ссылка только внутри атрибута; `//` в тексте не адрес.
    if (!quoted && raw.startsWith('//') && !/["'=]/.test(text[match.index - 1] || '')) continue
    let clean = raw
    // Скобка в конце — от текста вокруг, если в самом адресе она не открывалась.
    while (!quoted && (/[.,;:!?»”…]$/u.test(clean) || (clean.endsWith(')') && clean.split('(').length < clean.split(')').length))) clean = clean.slice(0, -1)
    const url = normalizeUrl(clean)
    if (url && !OWN_HOST.test(hostOf(url))) found.add(url)
  }
  return [...found]
}

// Ответ API повторяет текст в служебных проекциях; в запросе на запись их нет.
const DERIVED_FIELDS = new Set(['rich_text', 'media'])

/** Все строки записи статьи: тело, советы, плюсы, минусы, поля адресов. */
function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach((item) => collectStrings(item, out))
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) if (!DERIVED_FIELDS.has(key)) collectStrings(item, out)
  }
  return out
}

const urlsOfRecord = (record) => new Set(collectStrings(record).flatMap(extractExternalUrls))

/** Домены из списка запрета, написанные словами: их читатель наберёт сам. */
function blockedMentions(record) {
  const text = collectStrings(record).join('\n').toLowerCase()
  return new Set(POLICY.blocked.filter(({ domain }) =>
    new RegExp(`(?<![\\w-])${domain.replace(/[.]/g, '\\.')}(?![\\w-]|\\.\\w)`).test(text)).map(({ domain }) => domain))
}

// BlockList сам сводит `::ffff:7f00:1` к 127.0.0.1.
const PRIVATE = new net.BlockList()
for (const [address, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]]) PRIVATE.addSubnet(address, prefix, 'ipv4')
for (const [address, prefix] of [['::', 127], ['fc00::', 7], ['fe80::', 10]]) PRIVATE.addSubnet(address, prefix, 'ipv6')

function isPrivateAddress(address) {
  const ip = address.replace(/^\[|\]$|%.*$/g, '')
  return PRIVATE.check(ip, net.isIPv4(ip) ? 'ipv4' : 'ipv6')
}

// Адреса пишут и гости сайта: обход не должен открывать чужими ссылками домашнюю сеть.
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error)
    if (addresses.some(({ address }) => isPrivateAddress(address))) {
      return callback(Object.assign(new Error('private address'), { code: 'EPRIVATE' }))
    }
    return options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family)
  })
}

function decodeBody(buffer, contentType) {
  const head = buffer.subarray(0, 4096).toString('latin1')
  const charset = (/charset=["']?([\w-]+)/i.exec(contentType || '') || /<meta[^>]+charset=["']?([\w-]+)/i.exec(head) || [])[1] || 'utf-8'
  try { return new TextDecoder(charset).decode(buffer) } catch { return buffer.toString('utf8') }
}

const UNZIP = new Map([['gzip', zlib.createGunzip], ['deflate', zlib.createInflate], ['br', zlib.createBrotliDecompress]])

/** Один GET без перехода по перенаправлениям. */
function requestOnce(url, { timeoutMs = TIMEOUT_MS, insecure = false } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    if (net.isIP(parsed.hostname.replace(/^\[|\]$/g, '')) && isPrivateAddress(parsed.hostname)) {
      reject(Object.assign(new Error('private address'), { code: 'EPRIVATE' }))
      return
    }
    const request = (parsed.protocol === 'https:' ? https : http).get(url, {
      agent: false,
      lookup: publicLookup,
      rejectUnauthorized: !insecure,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'ru,pl;q=0.8,en;q=0.7', 'Accept-Encoding': 'gzip, deflate, br' },
    }, (response) => {
      const { statusCode: status, headers } = response
      // Node отдаёт заголовок как latin1, а сайты пишут кириллицу в UTF-8 без кодирования.
      const location = headers.location && Buffer.from(headers.location, 'latin1').toString('utf8')
      const finish = (buffer, partial = false) => { clearTimeout(timer); resolve({ status, location, partial, html: decodeBody(buffer, headers['content-type']) }) }
      if (status >= 300 && status < 400 && location) { finish(Buffer.alloc(0)); response.destroy(); return }
      if (headers['content-type'] && !/text|html|xml|json/i.test(headers['content-type'])) { finish(Buffer.alloc(0)); response.destroy(); return }
      const encoding = (headers['content-encoding'] || 'identity').toLowerCase()
      const unzip = UNZIP.get(encoding)
      const stream = unzip ? response.pipe(unzip()) : response
      const chunks = []
      let size = 0
      stream.on('data', (chunk) => {
        chunks.push(chunk)
        size += chunk.length
        if (size > MAX_BODY_BYTES) { finish(Buffer.concat(chunks), true); stream.destroy(); request.destroy() }
      })
      // Пустое тело и незнакомое сжатие — тоже не прочитанная страница.
      stream.on('end', () => finish(Buffer.concat(chunks), size === 0 || (!unzip && encoding !== 'identity')))
      // Оборванный поток может показать взлом, но не может доказать, что сайт чист.
      stream.on('error', () => finish(Buffer.concat(chunks), true))
      response.on('error', () => finish(Buffer.concat(chunks), true))
    })
    const timer = setTimeout(() => request.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })), timeoutMs)
    request.on('error', (error) => { clearTimeout(timer); reject(error) })
  })
}

/** Перенаправление, спрятанное в самой странице: meta refresh или скрипт на пустой странице. */
function pageRedirect(html, base) {
  // Комментарии для старого IE и `<noscript>` обычный посетитель не выполняет.
  const active = html.replace(/<!--[\s\S]*?(?:-->|$)|<noscript\b[\s\S]*?(?:<\/noscript>|$)/gi, ' ')
  const meta = /<meta[^<>]+http-equiv=["']?refresh["']?[^<>]*content=["'][^"'<>]*url=\s*['"]?([^"'>\s]+)/i.exec(active)
  const script = html.length < 5000 && /(?:^|[\s;.{])location(?:\.href)?\s*(?:=|\.(?:replace|assign)\()\s*["']([^"']+)["']/.exec(html)
  const target = (meta && meta[1]) || (script && script[1])
  if (!target) return null
  try { return new URL(decodeEntities(target), base).href } catch { return null }
}

const BAD_CERTIFICATE = /^(?:CERT_|ERR_TLS_CERT|SELF_SIGNED|DEPTH_ZERO|UNABLE_TO_)/

/**
 * Разовый сбой DNS неотличим от исчезнувшего домена: спрашиваем дважды.
 * Сайт с негодным сертификатом читаем ещё раз без проверки подлинности только
 * затем, чтобы заметить взлом: `unverified` не даёт ему вердикта «в порядке».
 */
async function requestWithRetry(url, request, deadline) {
  // Каждому запросу достаётся только остаток общего предела.
  const send = (options) => request(url, { ...options, timeoutMs: Math.max(1, Math.min(TIMEOUT_MS, deadline - Date.now())) })
  try { return await send() } catch (error) {
    if (BAD_CERTIFICATE.test(error.code || '')) return { ...await send({ insecure: true }), unverified: error.code }
    if (error.code !== 'ENOTFOUND') throw error
    await new Promise((resolve) => setTimeout(resolve, DNS_RETRY_MS))
    return send()
  }
}

async function openPage(url, request = requestOnce) {
  const chain = [url]
  const deadline = Date.now() + PAGE_TIMEOUT_MS
  let current = url
  let unverified = null
  for (let hop = 0; ; hop++) {
    if (Date.now() > deadline) return { url, final: current, chain, unverified, error: 'ETIMEDOUT' }
    let response
    try { response = await requestWithRetry(current, request, deadline) } catch (error) { return { url, final: current, chain, unverified, error: error.code || 'ENETWORK' } }
    unverified = unverified || response.unverified || null
    const redirected = response.status >= 300 && response.status < 400
    let next
    try { next = redirected ? (response.location ? new URL(response.location, current).href : null) : pageRedirect(response.html || '', current) } catch { next = null }
    // Нет адреса, битый адрес, петля или `market://`: страницу так и не прочитали.
    if (redirected && (!next || chain.includes(next) || !/^https?:/.test(next))) return { url, final: current, chain, unverified, error: 'EREDIRECT' }
    if (!next || chain.includes(next) || !/^https?:/.test(next)) return { url, final: current, chain, unverified, partial: response.partial === true, status: response.status, html: response.html || '' }
    if (hop >= MAX_REDIRECTS) return { url, final: current, chain, unverified, error: 'ELOOP' }
    chain.push(next)
    current = next
  }
}

// Выражения по странице не перешагивают `<` и доходят до конца без закрывающего тега:
// иначе битая разметка на несколько мегабайт разбирается минутами.
const visibleText = (html) => decodeEntities(html.replace(/<(script|style|noscript)\b[\s\S]*?(?:<\/\1>|$)/gi, ' ').replace(/<[^<>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

const foreignLinks = (html, host) => [...html.matchAll(/<a\s[^<>]*?href\s*=\s*["']?((?:https?:)?\/\/[^"'\s>]+)/gi)]
  .map((match) => hostOf(normalizeUrl(decodeEntities(match[1])) || ''))
  .filter((linked) => linked && siteOf(linked) !== siteOf(host))

/** Блок, унесённый за край экрана, с пачкой ссылок на чужие сайты. */
function hiddenLinkFarm(html, host) {
  for (const match of html.matchAll(OFFSCREEN)) {
    const hosts = new Set(foreignLinks(html.slice(match.index, match.index + 1500), host)
      // Иконки соцсетей прячут подпись тем же приёмом.
      .filter((linked) => !isTrusted(`https://${linked}/`)).map(siteOf))
    if (hosts.size >= 3) return [...hosts].slice(0, 3).join(', ')
  }
  return null
}

/** Признаки опасной страницы: `[{ signal, detail }]`. */
function dangerSignals({ final, chain = [final], html = '' }) {
  const host = hostOf(final)
  const signals = []
  const add = (signal, detail) => { if (!isReviewed(host, signal)) signals.push({ signal, detail }) }
  for (const hop of new Set(chain.map(hostOf))) {
    const blocked = findBlocked(hop)
    if (blocked) signals.push({ signal: 'blocked', detail: `${hop}: ${blocked.reason}${blocked.replacement ? `; верный адрес — ${blocked.replacement}` : ''}` })
    else if (SPAM_HOST.test(hop)) add('spam-host', hop)
  }
  const title = decodeEntities((/<title[^<>]*>([^<]*)/i.exec(html) || [])[1] || '').replace(/\s+/g, ' ').trim()
  if (SPAM_TITLE.test(title)) add('spam-title', title.slice(0, 80))
  const text = visibleText(html)
  const brand = SPAM_TEXT.exec(text)
  if (brand) add('spam-text', text.slice(Math.max(0, brand.index - 30), brand.index + 50))
  const spamLink = foreignLinks(html, host).find((linked) => SPAM_HOST.test(linked))
  if (spamLink) add('spam-link', spamLink)
  const farm = hiddenLinkFarm(html, host)
  if (farm) add('hidden-links', farm)
  if (DEFACED.test(title) || DEFACED.test(text.slice(0, 1500))) add('defaced', (title || text).slice(0, 80))
  // Фраза о продаже домена значима на пустой странице, а не в длинной статье.
  if (PARKED.test(title) || (text.length < 3000 && PARKED.test(html))) add('parked', (title || text).slice(0, 80))
  return signals
}

const SIGNAL_TEXT = {
  blocked: 'домен в списке запрета',
  'spam-host': 'адрес спам-сайта',
  'spam-title': 'спам в заголовке страницы',
  'spam-text': 'спам в тексте страницы',
  'spam-link': 'страница ссылается на спам-сайт',
  'hidden-links': 'скрытый блок чужих ссылок',
  defaced: 'сайт взломан',
  parked: 'домен продаётся',
  private: 'адрес внутренней сети',
}

/** Почему страница не доказывает, что сайт чист; `null` — прочитана целиком. */
function unreadReason(page) {
  if (page.unverified) return `сертификат сайта не проходит проверку (${page.unverified})`
  if (page.error === 'EBUDGET') return 'не проверена: исчерпан предел проверки'
  if (page.error) return page.error
  if (page.status >= 400) return `ответ ${page.status}`
  return page.partial ? 'страница прочитана не полностью' : null
}

/** Вердикт по открытой странице и главной того же сайта; `signals` — итог `dangerSignals`. */
function classify(page, home = null) {
  const describe = (list, where) => list.map(({ signal, detail }) => ({ signal, reason: `${where}${SIGNAL_TEXT[signal]} (${detail})` }))
  const danger = [
    ...(page.error === 'EPRIVATE' ? [{ signal: 'private', reason: SIGNAL_TEXT.private }] : []),
    ...describe(page.signals, ''),
    ...(home ? describe(home.signals, 'на главной сайта: ') : []),
  ]
  const skipped = [page, home].some((opened) => opened && opened.error === 'EBUDGET')
  const base = { url: page.url, final: page.final, status: page.status || null, ...(skipped && { skipped }) }
  if (danger.length) return { ...base, verdict: 'danger', reasons: [...new Set(danger.map(({ reason }) => reason))], signals: [...new Set(danger.map(({ signal }) => signal))] }
  // Без проверенного сертификата не верим ни коду ответа, ни перенаправлению.
  if (page.unverified) return { ...base, verdict: 'unreadable', reasons: [unreadReason(page)] }
  if (page.error === 'ENOTFOUND') return { ...base, verdict: 'dead', reasons: ['домен не существует'] }
  if (page.status === 404 || page.status === 410) return { ...base, verdict: 'dead', reasons: [`страницы нет (${page.status})`] }
  // Куда уводит, важнее кода ответа: 403 на чужом домене — всё ещё чужой домен.
  if (siteOf(hostOf(page.url)) !== siteOf(hostOf(page.final)) && !isReviewedMove(hostOf(page.url), hostOf(page.final))) {
    return { ...base, verdict: 'moved', reasons: [`уводит на другой сайт: ${maskUrl(page.final)}`] }
  }
  const unread = unreadReason(page) || (home && unreadReason(home) && `главная сайта не прочиталась: ${unreadReason(home)}`)
  if (unread) return { ...base, verdict: 'unreadable', reasons: [unread] }
  return { ...base, verdict: 'ok', reasons: [] }
}

/** Проверка списка адресов; известные площадки (`trusted`) не открываются. */
async function checkUrls(urls, { request = requestOnce, concurrency = CONCURRENCY, budgetMs = CHECK_BUDGET_MS, budgetChars = CHECK_BUDGET_CHARS } = {}) {
  const deadline = Date.now() + budgetMs
  let received = 0
  const active = new Map()
  const waiting = []
  let running = 0
  const pump = () => {
    for (let i = 0; i < waiting.length && running < concurrency; i++) {
      const { host, start } = waiting[i]
      if ((active.get(host) || 0) >= PER_HOST) continue
      waiting.splice(i--, 1)
      active.set(host, (active.get(host) || 0) + 1)
      running++
      start().finally(() => { running--; active.set(host, active.get(host) - 1); pump() })
    }
  }
  const pages = new Map()
  const open = (url) => {
    if (!pages.has(url)) {
      pages.set(url, new Promise((resolve, reject) => {
        // Хранятся признаки, а не тексты: в полном обходе тысячи страниц до 3 МБ.
        const inspect = ({ html, ...page }) => {
          received += (html || '').length
          return { ...page, signals: dangerSignals({ ...page, html }) }
        }
        const visit = async () => (Date.now() >= deadline || received >= budgetChars
          ? { url, final: url, chain: [url], error: 'EBUDGET' }
          : openPage(url, request))
        waiting.push({ host: hostOf(url), start: () => visit().then(inspect).then(resolve, reject) })
      }))
    }
    return pages.get(url)
  }
  const jobs = [...new Set(urls)].map(async (url) => {
    const host = hostOf(url)
    if (findBlocked(host)) return classify({ url, final: url, signals: dangerSignals({ final: url }) })
    // Ссылка с чужим доступом: не открываем, чтобы не израсходовать её и не раскрыть.
    const { username, password, searchParams } = new URL(url)
    if (username || password) return { url, final: url, status: null, verdict: 'danger', reasons: ['в адресе записан логин или пароль'], signals: ['credentials'] }
    if ([...searchParams.keys()].some((key) => PERSONAL_PARAM.test(key))) return { url, final: url, status: null, verdict: 'unreadable', reasons: ['личная ссылка с ключом доступа, не открывалась'] }
    if (isTrusted(url)) return { url, final: url, status: null, verdict: 'ok', reasons: ['известная площадка'] }
    // Взлом часто виден только на главной: у внутренних страниц чистый шаблон.
    const [page, home] = await Promise.all([open(url), open(new URL('/', url).href)])
    return classify(page, home)
  })
  pump()
  return Promise.all(jobs)
}

/** Адрес для журнала и отчёта: без логина, пароля и ключей доступа. */
function maskUrl(raw) {
  let url
  try { url = new URL(raw) } catch { return raw }
  const keys = [...url.searchParams.keys()].filter((key) => PERSONAL_PARAM.test(key))
  if (!url.username && !url.password && !keys.length) return raw
  url.username = ''
  url.password = ''
  for (const key of keys) url.searchParams.set(key, '***')
  return url.href
}

const describeResult = ({ url, reasons }) => `${maskUrl(url)} — ${reasons.join('; ')}`

/**
 * Отказ в записи, если НОВАЯ ссылка статьи ведёт на опасный, пропавший или
 * подменённый сайт. Уже стоявшие ссылки не мешают править остальное: их ловит
 * еженедельный обход. Сайт, который не дал себя прочитать, — предупреждение.
 * `restoring` — возврат текста из копии: вернуть статью важнее битой ссылки,
 * поэтому отказ остаётся только для опасных.
 */
async function assertSafeArticleWrite({ before = null, after, restoring = false }, { request, log = console.error } = {}) {
  const old = before ? urlsOfRecord(before) : new Set()
  const oldMentions = before ? blockedMentions(before) : new Set()
  const fresh = [...urlsOfRecord(after)].filter((url) => !old.has(url))
  const results = await checkUrls(fresh, { request })
  const isRefused = ({ verdict }) => (restoring ? verdict === 'danger' : REFUSED.has(verdict))
  const problems = results.filter(isRefused).map(describeResult)
  const reported = new Set(fresh.map(hostOf))
  for (const domain of blockedMentions(after)) {
    if (oldMentions.has(domain) || [...reported].some((host) => underDomain(host, domain))) continue
    problems.push(`${domain} — ${SIGNAL_TEXT.blocked} (${findBlocked(domain).reason})`)
  }
  if (problems.length) {
    throw new LinkSafetyError(`статья не записана, ссылки не прошли проверку:\n  - ${problems.join('\n  - ')}\n` +
      'Уберите ссылку или поставьте верный адрес. Ложное срабатывание: откройте сайт и его главную, затем внесите домен и признак (для moved ещё `target`) в `reviewed` файла scripts/article-link-policy.json.', problems)
  }
  for (const result of results) {
    if (result.verdict === 'unreadable') log(`⚠️  Ссылка не проверена, откройте её сами: ${describeResult(result)}`)
    else if (result.verdict !== 'ok') log(`⚠️  Восстановлена ссылка, которую надо заменить: ${describeResult(result)}`)
  }
  return results
}

module.exports = {
  LinkSafetyError, VERDICTS, assertSafeArticleWrite, blockedMentions, checkUrls, classify, dangerSignals,
  describeResult, extractExternalUrls, hostOf, isPrivateAddress, maskUrl, openPage, siteOf, urlsOfRecord,
}
