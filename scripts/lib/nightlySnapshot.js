'use strict'

/**
 * Общая часть регулярных прогонов на чистом снимке `origin/main`
 * (RED-TEST-ON-MAIN-OUTSIDE-GATE-001): `scripts/run-nightly-jest.js` (#3468) и
 * `scripts/run-nightly-e2e.js` (#3478).
 *
 * Снимок — отдельный worktree РЯДОМ с репозиторием, а не внутри: у него свои
 * quality-gate и build lock, и сессии основного чекаута прогон не видят.
 * `node_modules` копируется (`cp -c -R`, на APFS это клон без данных), а не
 * подключается симлинком: дочерние процессы по симлинку получили бы пути
 * основного чекаута, и `findConflictingQualityProcesses` глушил бы там проверки
 * на всё время прогона.
 */

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options })
  return { status: result.status ?? 1, stdout: String(result.stdout || ''), stderr: String(result.stderr || '') }
}

const toPosix = (value) => String(value || '').replace(/\\/g, '/')

const localDate = (date = new Date()) => {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Отличие от прошлого прогона: новые красные, починенные, оставшиеся. */
const compareWithPrevious = (redFiles, previous) => {
  const current = [...new Set(redFiles)].sort()
  const before = Array.isArray(previous?.redFiles) ? [...new Set(previous.redFiles)].sort() : null
  if (!before) return { baseline: true, newRed: current, fixed: [], stillRed: [] }
  return {
    baseline: false,
    newRed: current.filter((file) => !before.includes(file)),
    fixed: before.filter((file) => !current.includes(file)),
    stillRed: current.filter((file) => before.includes(file)),
  }
}

/**
 * Делит красное на «только стенд» (подготовка не удалась) и настоящее.
 * Правило `{ pattern, needs, why }` прощает файл, только пока `ready[needs]` ложно:
 * если подготовка удалась, запись ничего не прощает — тест обязан быть зелёным.
 * Необязательный `tests` сужает правило до тестов файла: файл прощается, только если
 * КАЖДЫЙ его упавший тест подходит под `tests`. Красный соседний тест того же файла,
 * которому стенд не нужен, остаётся настоящим сигналом.
 */
const coversEveryFailure = (rule, item) => {
  if (!rule.tests) return true
  const failed = Array.isArray(item.failedTests) ? item.failedTests : []
  return failed.length > 0 && failed.every((name) => rule.tests.test(name))
}

const splitEnvironmentRed = (red, rules, ready = {}) => {
  const environment = []
  const real = []
  for (const item of red) {
    const rule = rules.find((entry) => entry.pattern.test(item.file) && !ready[entry.needs] && coversEveryFailure(entry, item))
    if (rule) environment.push({ ...item, why: rule.why })
    else real.push(item)
  }
  return { environment, real }
}

const formatList = (title, files) => [
  `${title}: ${files.length}`,
  ...files.map((file) => `  - ${file}`),
]

const isProcessAlive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (error) { return error?.code === 'EPERM' }
}

/** Один прогон на каталог отчётов: lock-файл с pid владельца, мёртвый владелец lock не держит. */
const acquireRunLock = (reportDir, lockName = 'run.lock') => {
  const lockPath = path.join(reportDir, lockName)
  fs.mkdirSync(reportDir, { recursive: true })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), { flag: 'wx' })
      return () => fs.rmSync(lockPath, { force: true })
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      let owner = null
      try { owner = JSON.parse(fs.readFileSync(lockPath, 'utf8')) } catch { owner = null }
      if (isProcessAlive(Number(owner?.pid))) throw new Error(`another nightly run is active (pid=${owner.pid}, started=${owner.startedAt})`)
      fs.rmSync(lockPath, { force: true })
    }
  }
  throw new Error('could not take the nightly run lock')
}

/** Снимок коммита в `worktreePath` с копией `node_modules` основного чекаута. */
const createSnapshot = ({ mainRoot, worktreePath }) => {
  const git = (args, cwd = mainRoot) => run('git', args, { cwd })

  const remove = () => {
    if (fs.existsSync(worktreePath)) {
      // Скопированный node_modules git не знает: `worktree remove --force` его уберёт, но медленнее.
      fs.rmSync(path.join(worktreePath, 'node_modules'), { recursive: true, force: true })
      if (git(['worktree', 'remove', '--force', worktreePath]).status !== 0) {
        fs.rmSync(worktreePath, { recursive: true, force: true })
      }
    }
    git(['worktree', 'prune'])
  }

  const copyNodeModules = () => {
    const installed = path.join(mainRoot, 'node_modules')
    if (!fs.existsSync(installed)) throw new Error('node_modules is missing in the primary checkout')
    // В harness-worktree `node_modules` бывает симлинком на основной чекаут: копируется сам каталог, не ссылка.
    const source = fs.realpathSync(installed)
    const flags = process.platform === 'darwin' ? ['-c', '-R'] : ['-R']
    const copied = run('cp', [...flags, source, path.join(worktreePath, 'node_modules')])
    if (copied.status !== 0) throw new Error(`node_modules copy failed: ${copied.stderr.trim().split('\n')[0]}`)
  }

  /** Возвращает sha снимка; `notes` получает оговорки, которые не срывают прогон. */
  const add = ({ ref, fetch, notes }) => {
    if (fetch && git(['fetch', '--quiet', 'origin']).status !== 0) notes.push('git fetch origin не удался — снимок по уже полученному состоянию')
    const sha = git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]).stdout.trim()
    if (!sha) throw new Error(`cannot resolve ${ref}`)
    remove()
    fs.mkdirSync(path.dirname(worktreePath), { recursive: true })
    const added = git(['worktree', 'add', '--detach', '--quiet', worktreePath, sha])
    if (added.status !== 0) throw new Error(`git worktree add failed: ${added.stderr.trim()}`)
    copyNodeModules()
    if (git(['diff', '--quiet', sha, '--', 'yarn.lock']).status !== 0) {
      notes.push('yarn.lock основного чекаута отличается от снимка: node_modules могут не соответствовать коммиту')
    }
    return sha
  }

  return { git, add, remove }
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Оставляет отчёты последних `keep` прогонов; имя прогона — `<дата>-<sha>` плюс один из суффиксов. */
const pruneReports = (reportDir, suffixes, keep) => {
  const suffixPattern = suffixes.map(escapeRegExp).join('|')
  const namePattern = new RegExp(`^\\d{4}-\\d{2}-\\d{2}-[0-9a-f]+(?:${suffixPattern})$`)
  const stemPattern = new RegExp(`(?:${suffixPattern})$`)
  const reports = fs.readdirSync(reportDir).filter((name) => namePattern.test(name)).sort()
  const stems = [...new Set(reports.map((name) => name.replace(stemPattern, '')))]
  for (const stem of stems.slice(0, Math.max(0, stems.length - keep))) {
    for (const suffix of suffixes) fs.rmSync(path.join(reportDir, `${stem}${suffix}`), { force: true })
  }
}

const readPrevious = (reportDir, latestFile = 'latest.json') => {
  try { return JSON.parse(fs.readFileSync(path.join(reportDir, latestFile), 'utf8')) } catch { return null }
}

module.exports = {
  run,
  toPosix,
  localDate,
  compareWithPrevious,
  splitEnvironmentRed,
  formatList,
  acquireRunLock,
  createSnapshot,
  pruneReports,
  readPrevious,
}
