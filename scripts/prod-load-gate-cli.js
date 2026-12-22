#!/usr/bin/env node
'use strict'

/**
 * Общий бюджет запросов к проду (#5229): состояние и вход для не-Node скриптов.
 *
 * Node-скрипты подключают `scripts/lib/prodLoadGate.js` и сюда не ходят. Python
 * делает это через `scripts/lib/prod_load_gate.py`, чтобы правила бюджета жили в
 * одном месте.
 */

const { UsageError, parseCliArgs, runCli } = require('./lib/cli-contract')
const { createGate } = require('./lib/prodLoadGate')
const { createLedger } = require('./lib/prodLoadLedger')

const USAGE = `Общий бюджет запросов к проду

Usage:
  node scripts/prod-load-gate-cli.js --status
  node scripts/prod-load-gate-cli.js --reserve --url <url> --pid <pid> --name <script> [--method GET] [--count 0]
  node scripts/prod-load-gate-cli.js --release --ticket <ticket>

Modes:
  --status     запросы за час, пределы и текущий обходчик
  --reserve    дождаться места для одного запроса; печатает {"ticket": …}
  --release    картинка ответила, место свободно`

const CLI_SPEC = {
  name: 'prod-load-gate-cli',
  usage: USAGE,
  selection: 'none',
  modes: { flags: ['status', 'reserve', 'release'], label: 'actions' },
  flags: {
    status: { type: 'boolean' },
    reserve: { type: 'boolean' },
    release: { type: 'boolean' },
    url: { type: 'string', valueName: 'a url' },
    method: { type: 'string', valueName: 'an HTTP method', default: 'GET' },
    pid: { type: 'int', min: 1, valueName: 'a process id' },
    name: { type: 'string', valueName: 'a script name' },
    count: { type: 'int', min: 0, valueName: 'requests already made', default: 0 },
    ticket: { type: 'string', valueName: 'a ticket' },
  },
}

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const ledger = createLedger()
  if (args.mode === 'status') {
    console.log(JSON.stringify(ledger.status(), null, 2))
    return
  }
  if (args.mode === 'release') {
    if (!args.ticket) throw new UsageError('--release needs --ticket')
    ledger.releaseMedia(args.ticket)
    return
  }
  if (!args.url || !args.pid || !args.name) throw new UsageError('--reserve needs --url, --pid and --name')
  const gate = createGate({ ledger, pid: args.pid, name: args.name, count: args.count })
  try {
    const release = await gate.admit(args.url, args.method)
    console.log(JSON.stringify({ ticket: release.ticket }))
  } catch (error) {
    if (error?.code !== 'PROD_BUDGET_REFUSED') throw error
    console.error(`❌ ${error.message}`)
    process.exitCode = 75
  }
}

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}
