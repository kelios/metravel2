'use strict'

const { createHash } = require('node:crypto')
const { performance } = require('node:perf_hooks')
const { TextDecoder } = require('node:util')
const http = require('node:http')
const https = require('node:https')
const { readResponseBuffer } = require('./httpText')

const MIB = 1024 * 1024
class SitemapLimitError extends Error {}

// #5506. A clean site-watch retry shares these limits with its first attempt.
function sitemapBudget() {
  const end = performance.now() + 30000
  return { bytes: 48 * MIB, rows: 100000, parts: 8, remaining: () => end - performance.now() }
}

function timeLeft(budget) {
  const left = Math.ceil(budget.remaining())
  if (left <= 0) throw new SitemapLimitError('Sitemap deadline exceeded')
  return left
}

function fetchDocument(url, { userAgent, clean, insecure, budget }, limit) {
  return new Promise((resolve, reject) => {
    const transport = url.startsWith('https:') ? https : http
    const headers = {
      'User-Agent': userAgent || 'MeTravelSitemap/1.0',
      'Accept-Encoding': 'identity',
      ...(clean ? { 'Cache-Control': 'no-cache', Pragma: 'no-cache', Connection: 'close' } : {}),
    }
    const options = {
      headers, signal: AbortSignal.timeout(timeLeft(budget)),
      ...(clean ? { agent: false } : {}),
      ...(transport === https ? { rejectUnauthorized: insecure !== true } : {}),
    }
    const req = transport.get(url, options, (res) => {
      const encoding = res.headers['content-encoding']
      if (res.statusCode !== 200 || (encoding && encoding.toLowerCase() !== 'identity')) {
        res.destroy()
        reject(Object.assign(new Error(url + ': HTTP ' + res.statusCode + ', encoding ' + (encoding || 'identity')),
          { status: res.statusCode, url }))
        return
      }
      readResponseBuffer(res, limit, (size) => { budget.bytes -= size }).then((bytes) => {
        const body = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
        resolve({ status: res.statusCode, headers: res.headers, url, finalUrl: url, body })
      }).catch(reject)
    })
    req.on('error', reject)
  })
}

async function documentAt(url, options, isPart) {
  const { budget, read, clean } = options
  timeLeft(budget)
  const limit = Math.min(budget.bytes, (isPart ? 12 : 16) * MIB)
  if (limit <= 0) throw new SitemapLimitError('Sitemap byte limit exceeded')
  const response = read ? await read(url, clean ? { clean } : undefined) : await fetchDocument(url, options, limit)
  timeLeft(budget)
  if (response.status !== 200) throw Object.assign(new Error(url + ': HTTP ' + response.status), { status: response.status, url })
  const size = Buffer.byteLength(response.body)
  if (size > limit) throw new SitemapLimitError('Sitemap byte limit exceeded')
  if (read) budget.bytes -= size
  if (options.validate) options.validate(response)
  return response
}

function partUrls(rootUrl, xml, budget) {
  if (!xml.startsWith(INDEX) || !xml.endsWith('</sitemapindex>')) throw new Error('Invalid sitemap index')
  const entries = xml.slice(INDEX.length, -'</sitemapindex>'.length).trim()
  const item = /<sitemap>\s*<loc>([^<]+)<\/loc>\s*<\/sitemap>\s*/y
  const parts = []
  let version
  while (item.lastIndex < entries.length) {
    const loc = item.exec(entries)?.[1].trim()
    const prefix = rootUrl + '?part=' + (parts.length + 1)
    const digest = loc?.match(/&amp;v=([a-f0-9]{64})$/)?.[1]
    if (!version) version = digest
    if (parts.length >= budget.parts) throw new SitemapLimitError('Sitemap part limit exceeded')
    if (!digest || loc !== prefix + '&amp;v=' + version) {
      throw new Error('Unexpected sitemap part, expected ' + prefix)
    }
    parts.push(prefix + '&v=' + version)
  }
  if (!parts.length) throw new Error('Empty sitemap index')
  return { parts, version }
}

const NS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
const XHTML = 'xmlns:xhtml="http://www.w3.org/1999/xhtml"'
const HEADER = '<?xml version="1.0" encoding="UTF-8"?>'
const INDEX = '<sitemapindex ' + NS + '>'
const URLSET = '<urlset ' + NS + '>'
const WITH_LINKS = '<urlset ' + NS + ' ' + XHTML + '>'
const ROW = /<url>\s*<loc>([^<]{1,2048})<\/loc>\s*(?:<lastmod>([0-9]{4}-[0-9]{2}-[0-9]{2})<\/lastmod>\s*)?(?:<changefreq>(?:always|hourly|daily|weekly|monthly|yearly|never)<\/changefreq>\s*)?(?:<priority>(?:0(?:\.[0-9]+)?|1(?:\.0+)?)<\/priority>\s*)?/uy
const LINK = /<xhtml:link rel="alternate" hreflang="([A-Za-z0-9-]+)" href="([^"\s]{1,2048})"\/>\s*/uy

function decodeLocation(text) {
  return text.trim().replace(/&(?:apos|#x27);/g, "'").replace(/&amp;/g, '&')
}

function locationKey(text, origin) {
  if (/[<>"\\]|&(?!(?:amp|apos|#x27);)/.test(text)) throw new Error('Invalid sitemap XML value')
  const loc = decodeLocation(text)
  if (!(loc.startsWith(origin + '/') || loc.startsWith('https://metravel.by/')) ||
      /[\s#]|%(?![\da-fA-F]{2})/.test(loc)) throw new Error('Invalid sitemap location')
  const key = loc.replace(/%[\da-fA-F]{2}/g, (hex) => {
    const char = String.fromCharCode(parseInt(hex.slice(1), 16))
    return /[A-Za-z0-9._~-]/.test(char) ? char : hex.toUpperCase()
  })
  if (/\/\.{1,2}(?=\/|\?|$)/.test(key)) throw new Error('Invalid sitemap path')
  return key
}

function documentBody(text) {
  // Only XML whitespace, before either runtime can trim the value differently.
  if (/[\u0085\uFEFF]|[^\S \t\n\r]/u.test(text)) throw new Error('Invalid XML whitespace')
  if (/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(text)) throw new Error('Invalid XML character')
  return (text.startsWith(HEADER) ? text.slice(HEADER.length) : text).trim()
}

// The standalone job checks this same producer format. Validate every URL,
// including rows the caller will omit, before invoking its selector.
function pageRows(url, xml, select, budget, rowLimit, seen) {
  const opening = xml.startsWith(WITH_LINKS) ? WITH_LINKS : URLSET
  if (!xml.startsWith(opening) || !xml.endsWith('</urlset>')) throw new Error('Invalid sitemap root')
  const entries = xml.slice(opening.length, -'</urlset>'.length).trim()
  if (!entries) throw new Error('Empty sitemap')
  const origin = new URL(url).origin
  const row = new RegExp(ROW), link = new RegExp(LINK), end = /<\/url>\s*/y
  while (row.lastIndex < entries.length) {
    if (--rowLimit < 0 || --budget.rows < 0) throw new SitemapLimitError('Sitemap row limit exceeded')
    const entry = row.exec(entries)
    if (!entry) throw new Error('Invalid sitemap entry in ' + url)
    const key = locationKey(entry[1], origin)
    if (seen.has(key)) throw new Error('Duplicate sitemap location')
    seen.add(key)
    const stamp = entry[2]
    if (stamp && (stamp.startsWith('0000') || new Date(stamp).toISOString().slice(0, 10) !== stamp)) {
      throw new Error('Invalid sitemap date')
    }
    const languages = new Set()
    while (opening === WITH_LINKS && entries.startsWith('<xhtml:', row.lastIndex)) {
      link.lastIndex = row.lastIndex
      const alternate = link.exec(entries)
      if (!alternate || languages.has(alternate[1])) throw new Error('Invalid sitemap alternate')
      languages.add(alternate[1])
      locationKey(alternate[2], origin)
      row.lastIndex = link.lastIndex
    }
    end.lastIndex = row.lastIndex
    if (!end.test(entries)) throw new Error('Invalid sitemap fields')
    row.lastIndex = end.lastIndex
  }
  return select(xml.replace(/<loc>([^<]*)<\/loc>/g, (_, value) => '<loc>' + value.trim() + '</loc>'))
}


async function readSitemap(rootUrl, select, options = {}) {
  const budget = options.budget || sitemapBudget()
  const request = { ...options, budget }
  const seen = new Set()
  const root = await documentAt(rootUrl, request, false)
  const xml = documentBody(root.body)
  if (!xml.startsWith('<sitemapindex')) {
    const rows = Array.from(pageRows(rootUrl, xml, select, budget, 50000, seen))
    timeLeft(budget)
    return { root, rows }
  }
  if (Buffer.byteLength(root.body) > 12 * MIB) throw new SitemapLimitError('Sitemap index byte limit exceeded')
  const { parts, version } = partUrls(rootUrl, xml, budget)
  const hash = createHash('sha256')
  const rows = []
  for (const url of parts) {
    budget.parts--
    const { body } = await documentAt(url, request, true)
    hash.update(body)
    for (const row of pageRows(url, documentBody(body), select, budget, 40000, seen)) rows.push(row)
  }
  if (hash.digest('hex') !== version) throw new Error('Sitemap version mismatch')
  timeLeft(budget)
  return { root, rows }
}

module.exports = { readSitemap, decodeLocation, sitemapBudget, SitemapLimitError }
