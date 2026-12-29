/** @jest-environment node */
// #5229: новый обходчик прода не должен пройти мимо общего бюджета запросов.
const { inspectFiles, readRepository } = require('@/scripts/guard-prod-load-gate')

const GATE = { 'scripts/lib/prodLoadGate.js': '' }
const inspect = (files: Record<string, string>, options = {}) =>
  inspectFiles({ ...GATE, ...files }, { exempt: {}, browserExempt: {}, visitorServices: [], ...options }).findings
const rules = (files: Record<string, string>, options = {}) => inspect(files, options).map((item: any) => `${item.rule} ${item.file}`)

describe('guard-prod-load-gate', () => {
  it('репозиторий чист, и обход не пустой', () => {
    const result = inspectFiles(readRepository())
    expect(result.findings).toEqual([])
    expect(result.covered).toBeGreaterThan(30)
  })

  it.each([
    ['fetch', 'scripts/new.js', "async function f() { await fetch('https://metravel.by/') }"],
    ['fetch параметром', 'scripts/new.mjs', 'export const run = ({ fetchImpl = fetch }) => fetchImpl(u)'],
    ['https.get', 'scripts/new.js', "const https = require('https'); https.get(url, cb)"],
    ['выбор модуля', 'scripts/a/new.cjs', "const http = require('node:http'); const mod = http; mod.request(url)"],
    ['деструктуризация', 'scripts/new.js', "const { get } = require('https'); get(url)"],
    ['клиентская библиотека', 'scripts/new.ts', "import axios from 'axios'"],
    ['curl из Node', 'scripts/new.js', "run('curl', ['-fsS', url])"],
    ['curl в shell', 'scripts/new.sh', '#!/bin/sh\ncode="$(curl -s https://metravel.by/)"'],
    ['urllib', 'scripts/new.py', 'import urllib.request\nurllib.request.urlopen(u)'],
    ['requests', '.claude/skills/x/scripts/new.py', 'import requests'],
  ])('краснеет на новом скрипте без бюджета: %s', (_name, file, source) => {
    expect(rules({ [file]: source })).toEqual([`ungated_network ${file}`])
  })

  it('принимает прямое подключение и подключение через общий модуль', () => {
    expect(rules({
      'scripts/a.js': "require('./lib/prodLoadGate')\nfetch(u)",
      'scripts/lib/net.js': "require('./prodLoadGate')",
      'scripts/deep/b.mjs': "import { x } from '../lib/net.js'\nfetch(u)",
      'scripts/c.py': 'import urllib.request\nimport prod_load_gate',
      'scripts/d.sh': 'node scripts/prod-load-gate-cli.js --reserve\ncurl -s "$url"',
    })).toEqual([])
  })

  it('собственный запуск браузера — находка, кроме ретранслятора и исключений с причиной (#5278)', () => {
    const launch = "const { chromium } = require('playwright')\nchromium.launch()"
    expect(rules({ 'e2e/prod-probe/new.js': launch, 'scripts/new.mjs': launch, 'scripts/lib/prodBrowserRelay.js': launch }))
      .toEqual(['raw_browser e2e/prod-probe/new.js', 'raw_browser scripts/new.mjs'])
    expect(rules({ 'scripts/book.mjs': launch, 'scripts/old.js': 'const x = 1' }, { browserExempt: { 'scripts/book.mjs': 'r', 'scripts/old.js': 'r', 'scripts/gone.js': 'r' } }))
      .toEqual(['stale_exemption scripts/old.js', 'stale_exemption scripts/gone.js'])
  })

  it('слово в кавычках внутри строки данных — не имя модуля и не команда', () => {
    // Словарь ответов квеста хранится JSON-строкой: "curl" и "got" в ней — варианты ответа игрока.
    expect(rules({
      'scripts/x-quest-data.js': `module.exports = [{ value: '["завиток","curl","got","axios","http"]', hint: "скажи 'curl'" }]`,
      'scripts/y-quest-data.js': 'module.exports = [{ value: `["curl","https"]`, get: (x) => x.get(1) }]',
    })).toEqual([])
    expect(rules({ 'scripts/new.js': `const note = '["curl"]'; run("curl", ['-fsS', url])` })).toEqual(['ungated_network scripts/new.js'])
  })

  it('комментарий и типовой импорт подключением не считаются', () => {
    expect(rules({
      'scripts/a.js': "// require('./lib/prodLoadGate')\nfetch(u)",
      'scripts/lib/net.ts': "import './prodLoadGate.js'",
      'scripts/b.ts': "import type { X } from './lib/net.ts'\nfetch(u)",
    })).toEqual(['ungated_network scripts/a.js', 'ungated_network scripts/b.ts'])
  })

  it('устаревшее исключение — находка', () => {
    expect(rules({ 'scripts/a.js': 'const x = 1' }, { exempt: { 'scripts/a.js': 'r', 'scripts/gone.js': 'r' } }))
      .toEqual(['stale_exemption scripts/a.js', 'stale_exemption scripts/gone.js'])
  })

  it('сервис для посетителей не должен попасть в очередь обходов', () => {
    expect(rules({
      'scripts/ai-assist/main.ts': "import './x.ts'",
      'scripts/ai-assist/x.ts': "import '../lib/prodLoadGate.js'",
    }, { visitorServices: ['scripts/ai-assist/main.ts'] })).toEqual(['gated_visitors scripts/ai-assist/main.ts'])
  })
})
