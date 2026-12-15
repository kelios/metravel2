#!/usr/bin/env node
'use strict'

/**
 * Расписание ночного e2e фронта (#4239): launchd-агент `by.metravel.frontend-nightly-e2e`.
 *
 *   node scripts/nightly-e2e-launchd.js install     записать агента и загрузить его в launchd
 *   node scripts/nightly-e2e-launchd.js uninstall   выгрузить и удалить агента
 *   node scripts/nightly-e2e-launchd.js status      состояние агента и итог последней ночи
 *   … --print                                       (с install) только показать plist
 *
 * Агент каждую ночь в 03:30 — после ночного бэкенда (02:30, `by.metravel.backend-nightly`) —
 * запускает из основного чекаута `scripts/run-nightly-e2e.js --suite full --board --skip-tested`:
 * полный набор (быстрый проход и `@perf`) на снимке `origin/main` против локального стенда :8000,
 * итог — на борд карточкой `[FE-E2E-NIGHTLY]`. Пропущенный, пока Mac спал, слот launchd
 * запускает при пробуждении. Снимок живёт вне чекаута (`../worktrees/nightly-e2e`) под своим
 * lock, поэтому сессии основного чекаута и выкат прогон не останавливает.
 */

const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const LABEL = 'by.metravel.frontend-nightly-e2e'
const MAIN_ROOT = path.resolve(__dirname, '..')
const PLIST_PATH = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`)
const LOG_FILE = path.join(MAIN_ROOT, '.codex-temp', 'nightly-e2e', 'launchd.log')
const LATEST_FILE = path.join(MAIN_ROOT, '.codex-temp', 'nightly-e2e', 'full', 'latest.json')
const RUN_ARGS = Object.freeze(['--suite', 'full', '--board', '--skip-tested'])
const SCHEDULE = Object.freeze({ Hour: 3, Minute: 30 })
// launchd не читает профиль оболочки: git, curl, colima и docker-compose должны быть в PATH явно.
const SYSTEM_PATH = ['/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin']

const escapeXml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const xmlString = (value) => `<string>${escapeXml(value)}</string>`

const buildPlist = ({ nodePath, mainRoot = MAIN_ROOT, logFile = LOG_FILE, home = os.homedir() }) => {
  const pathValue = [path.dirname(nodePath), ...SYSTEM_PATH].filter((dir, index, all) => all.indexOf(dir) === index).join(':')
  const program = [nodePath, path.join(mainRoot, 'scripts', 'run-nightly-e2e.js'), ...RUN_ARGS]
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    `  <key>Label</key>${xmlString(LABEL)}`,
    '  <key>ProgramArguments</key>',
    '  <array>',
    ...program.map((arg) => `    ${xmlString(arg)}`),
    '  </array>',
    `  <key>WorkingDirectory</key>${xmlString(mainRoot)}`,
    '  <key>EnvironmentVariables</key>',
    '  <dict>',
    `    <key>PATH</key>${xmlString(pathValue)}`,
    `    <key>HOME</key>${xmlString(home)}`,
    '  </dict>',
    '  <key>StartCalendarInterval</key>',
    '  <dict>',
    `    <key>Hour</key><integer>${SCHEDULE.Hour}</integer>`,
    `    <key>Minute</key><integer>${SCHEDULE.Minute}</integer>`,
    '  </dict>',
    `  <key>StandardOutPath</key>${xmlString(logFile)}`,
    `  <key>StandardErrorPath</key>${xmlString(logFile)}`,
    '  <key>Nice</key><integer>10</integer>',
    '  <key>LowPriorityIO</key><true/>',
    // `AbandonProcessGroup` не ставится: стенд раннер поднимает своей сессией (`detached`), его группа
    // launchd не касается, а осиротевшие процессы прогона (веб-сервер e2e, браузеры) launchd должен добить.
    '</dict>',
    '</plist>',
    '',
  ].join('\n')
}

const domain = () => `gui/${process.getuid()}`
const launchctl = (args) => spawnSync('launchctl', args, { encoding: 'utf8' })

const install = ({ print }) => {
  const plist = buildPlist({ nodePath: process.execPath })
  if (print) { process.stdout.write(plist); return 0 }
  fs.mkdirSync(path.dirname(PLIST_PATH), { recursive: true })
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true })
  fs.writeFileSync(PLIST_PATH, plist)
  launchctl(['bootout', `${domain()}/${LABEL}`])
  const loaded = launchctl(['bootstrap', domain(), PLIST_PATH])
  if (loaded.status !== 0) {
    console.error(`nightly-e2e-launchd: launchctl bootstrap не удался: ${(loaded.stderr || loaded.stdout).trim()}`)
    return 1
  }
  console.log(`nightly-e2e-launchd: агент ${LABEL} установлен — каждую ночь в 0${SCHEDULE.Hour}:${SCHEDULE.Minute}, node ${process.execPath}, журнал ${path.relative(MAIN_ROOT, LOG_FILE)}`)
  return 0
}

const uninstall = () => {
  launchctl(['bootout', `${domain()}/${LABEL}`])
  fs.rmSync(PLIST_PATH, { force: true })
  console.log(`nightly-e2e-launchd: агент ${LABEL} удалён`)
  return 0
}

const status = () => {
  const printed = launchctl(['print', `${domain()}/${LABEL}`])
  if (printed.status !== 0) console.log(`nightly-e2e-launchd: агент ${LABEL} не загружен`)
  else {
    const pick = (key) => (printed.stdout.match(new RegExp(`^\\s*${key} = (.*)$`, 'm')) || [])[1] || '—'
    console.log(`nightly-e2e-launchd: агент ${LABEL} загружен; state ${pick('state')}, runs ${pick('runs')}, last exit code ${pick('last exit code')}`)
  }
  try {
    const latest = JSON.parse(fs.readFileSync(LATEST_FILE, 'utf8'))
    console.log(`nightly-e2e-launchd: последняя ночь ${latest.date} на ${String(latest.sha).slice(0, 9)} — ${latest.distBuilt ? `красных спеков ${latest.redCount}` : 'e2e-dist не собран'}, тестов ${latest.tests}`)
  } catch {
    console.log('nightly-e2e-launchd: отчёта полного набора ещё нет')
  }
  return 0
}

const main = (argv) => {
  const [command, ...rest] = argv
  if (command === 'install') return install({ print: rest.includes('--print') })
  if (command === 'uninstall') return uninstall()
  if (command === 'status') return status()
  console.error('usage: node scripts/nightly-e2e-launchd.js install [--print] | uninstall | status')
  return 2
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)))
}

module.exports = { LABEL, PLIST_PATH, RUN_ARGS, SCHEDULE, buildPlist }
