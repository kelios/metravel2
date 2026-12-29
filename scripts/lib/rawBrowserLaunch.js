'use strict'

/**
 * scripts/lib/rawBrowserLaunch.js
 * Узнаёт собственный запуск браузера в обход `prodBrowserRelay` (#5278).
 * Общее определение для двух стражей: `guard:prod-load-gate` читает файлы
 * репозитория, хук `.claude/hooks/prod-probe-gate.mjs` — временные пробы.
 */

const fs = require('node:fs')
const path = require('node:path')

const { maskSource } = require('./maskSource')

const LIBRARY_RE = /\b(?:playwright|puppeteer)\b/
const LAUNCH_RE = /(?:\.|\?\.)\s*(?:launch|launchPersistentContext|launchServer|launch_persistent_context)\s*\(/
const PROD_RE = /\bmetravel\.by\b/
// Проба, где браузер до прода не доходит (все запросы подменены, рендер локального HTML).
const LOCAL_MARK_RE = /browser-local:\s*\S/
const SCRIPT_RE = /\.(?:js|cjs|mjs|ts|tsx|py)$/
const JS_RUNTIME = String.raw`(?:^|[\s;&|(/])(?:node|nodejs|tsx|ts-node|bun|deno`
// Запускаемый файл — первый скрипт после интерпретатора и его ключей. Остальные имена
// в команде (что читают, правят или пишут) к запуску не относятся.
const RUN_RE = new RegExp(String.raw`${JS_RUNTIME}|python3?)(?:[ \t]+[^\s;|&<>]+?){0,8}?[ \t]+["']?([^\s'"\`;|&()<>=]+\.(?:js|cjs|mjs|tsx?|py))(?![\w.])`, 'g')
// Код пробы внутри самой команды: `node -e '…'`, `node - <<EOF`, `node <<EOF`.
const INLINE_RE = new RegExp(String.raw`${JS_RUNTIME})(?:[ \t]+-[^\s;|&<>]+)*[ \t]+(?:-e|-p|--eval|--print|-(?=\s)|<<)`)
// Оболочный скрипт: `bash x.sh`, `source x.sh`, `./x.sh`.
const SHELL_RE = /(?:^|[\s;&|(])(?:(?:ba|z)?sh|source|\.)(?:[ \t]+-[^\s;|&<>]+)*[ \t]+([^\s'"`;|&()<>=]+\.sh)(?![\w.])|(?:^|[\n;&|(])[ \t]*([^\s'"`;|&()<>=]*\/[^\s'"`;|&()<>=]+\.sh)(?![\w.])/g
const VARIABLE_RE = /((?:^|[\s;&|(])([A-Za-z_]\w*)=)("[^"]*"|'[^']*'|[^\s;&|)]*)|\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/g
const IMPORT_RE = /(?:\brequire\(\s*|\bimport\(\s*|\bimport\s+|\bfrom\s+)['"](\.{1,2}\/[^'"]+)['"]/g
const EXTENSIONS = ['', '.js', '.cjs', '.mjs', '.ts']
// По этому файлу узнаётся чекаут проекта, в том числе соседний worktree.
const REPO_GUARD = 'scripts/guard-prod-load-gate.js'

/** Есть ли в исходнике запуск браузера: библиотека названа, вызов стоит в коде, а не в строке. */
function launchesBrowser(file, source) {
  // Маскировка большого файла стоит секунды: сначала дешёвая проверка по сырому тексту.
  if (!LIBRARY_RE.test(source) || !LAUNCH_RE.test(source)) return false
  const code = file.endsWith('.py') ? source.replace(/#[^\n]*/g, '') : maskSource(source, { literals: true })
  return LAUNCH_RE.test(code)
}

const readOrNull = (file) => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

/**
 * Временный ли файл: лежит вне чекаута проекта или в его `.codex-temp/`. Чекаут ищется от
 * самого файла: сессия, открытая в основном дереве, запускает скрипты и из worktree.
 */
function isTemporary(file) {
  let dir = path.dirname(file)
  while (!fs.existsSync(path.join(dir, REPO_GUARD))) {
    if (dir === path.dirname(dir)) return true
    dir = path.dirname(dir)
  }
  return /(?:^|\/)\.codex-(?:temp|debug)\//.test(path.relative(dir, file))
}

/** Проба и её локальные модули. Файлы репозитория вне `.codex-temp/` проверяет обычный страж. */
function probeSources(entry) {
  const sources = new Map()
  const queue = [entry]
  while (queue.length && sources.size < 30) {
    const file = queue.pop()
    if (sources.has(file) || !isTemporary(file)) continue
    const source = readOrNull(file)
    if (source === null) continue
    sources.set(file, source)
    for (const [, target] of source.matchAll(IMPORT_RE)) {
      const base = path.resolve(path.dirname(file), target)
      const resolved = EXTENSIONS.map((extension) => base + extension).find((name) => SCRIPT_RE.test(name) && fs.existsSync(name))
      if (resolved) queue.push(resolved)
    }
  }
  return sources
}

/**
 * Команда с подставленными переменными: обычная форма запуска — `D=…; node "$D/probe.cjs"`.
 * Значения берутся из самой команды по порядку, затем из окружения. Кавычки вокруг слова
 * без пробелов снимаются, чтобы путь читался целиком. Неизвестная переменная остаётся как есть.
 */
function expandVariables(command, cwd) {
  const variables = { ...process.env, PWD: cwd }
  const expand = (text) => text.replace(VARIABLE_RE, (match, assignment, name, value, braced, plain) => {
    if (assignment === undefined) return variables[braced ?? plain] ?? match
    variables[name] = expand(value.replace(/^(["'])(.*)\1$/s, '$2'))
    return assignment + variables[name]
  })
  return expand(command.replace(/\$\(pwd\)/g, () => cwd)).replace(/(["'])([^\s"']*)\1/g, '$2')
}

/**
 * Проба с собственным браузером на прод, которую запускает команда оболочки.
 * Чтение, поиск и запись файла пробу не запускают.
 *
 * @param {{ command: string, cwd: string }} input
 * @param {number} [depth] вложенность оболочных скриптов
 * @returns {string | null} путь пробы, `команда` для кода внутри самой команды или null
 */
function findRawProdProbe({ command, cwd }, depth = 0) {
  const offends = (file, source, context = '') =>
    launchesBrowser(file, source) && PROD_RE.test(`${source}\n${context}`) && !LOCAL_MARK_RE.test(source)
  // В тексте команды код стоит внутри кавычек и heredoc, поэтому строки здесь не маскируются.
  const inlineOffends = LIBRARY_RE.test(command) && LAUNCH_RE.test(command) && PROD_RE.test(command) && !LOCAL_MARK_RE.test(command)
  if (inlineOffends && INLINE_RE.test(command)) return 'команда'

  const expanded = expandVariables(command, cwd)
  const directories = [cwd, ...[...expanded.matchAll(/(?:^|[\s;&|(])cd\s+["']?([^\s"';&|)]+)/g)].map(([, target]) => path.resolve(cwd, target))]
  for (const [run, token] of expanded.matchAll(RUN_RE)) {
    // Проверка синтаксиса код не выполняет.
    if (/[ \t](?:--check|-c)[ \t]/.test(run)) continue
    const candidates = [...new Set(directories.map((directory) => path.resolve(directory, token)))]
    // Файл появится этой же командой: на диске его ещё нет, код — в её тексте.
    if (inlineOffends && !candidates.some((file) => fs.existsSync(file))) return 'команда'
    for (const file of candidates) {
      for (const [name, source] of probeSources(file)) if (offends(name, source, command)) return name
    }
  }
  if (depth > 2) return null
  for (const [, called, direct] of expanded.matchAll(SHELL_RE)) {
    for (const file of new Set(directories.map((directory) => path.resolve(directory, called ?? direct)))) {
      const source = isTemporary(file) ? readOrNull(file) : null
      if (source === null) continue
      // Скрипт часто переходит в свой каталог через `dirname "$0"`, поэтому путь ищется и от него.
      for (const directory of new Set([...directories, path.dirname(file)])) {
        const probe = findRawProdProbe({ command: source, cwd: directory }, depth + 1)
        if (probe) return probe === 'команда' ? file : probe
      }
    }
  }
  return null
}

module.exports = { findRawProdProbe, launchesBrowser }
