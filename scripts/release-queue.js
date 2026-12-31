#!/usr/bin/env node
'use strict'

/**
 * Очередь релиза: сессии задач сдают готовую работу, одна релизная сессия делает
 * commit, push и deploy (правило владельца 23.12.2026).
 *
 * Сессия задачи, из своего worktree, после вердикта ревью `pass`:
 *   node scripts/release-queue.js submit <имя> --tasks <id,id> --message "<сообщение коммита>" [--replace]
 *   node scripts/release-queue.js submit <имя> --no-task --paths-file <файл> --message "…" [--reviewer <роль>]
 *                                                 правка без карточки; вне docs/ рецензент обязателен
 *
 * Релизная сессия, из релизного worktree:
 *   … claim --label <imac|macbook> [--takeover]   стать владельцем релиза
 *   … take <имя>                                  положить передачу коммитом поверх origin/main
 *   … done <имя>                                  после push: записать вердикты и убрать из очереди
 *   … drop <имя>                                  убрать передачу без записи: карточка вернулась в todo
 *   … release                                     снять владельца; запрет выключается
 *
 * Любая сессия:
 *   … list                                        владелец, занятость прода и очередь
 *   … busy --message "<что делаю>" [--wait]       занять прод: выкат на обеих машинах подождёт
 *   … idle [--takeover]                           освободить прод
 *
 * Как устроено. Передача — коммит в `refs/handoff/<имя>` на origin: это не ветка,
 * GitHub Actions на неё не запускается, а вторая машина её видит. `submit` собирает
 * дерево во временном индексе из merge-base с `origin/main` и ровно тех файлов, что
 * прошли ревью (`scope` вердикта `review-gate.mjs`), и сверяет их содержимое с
 * вердиктом. HEAD, индекс и рабочее дерево сессии не меняются.
 *
 * Владелец — ref `refs/release/owner` на origin; тот же sha лежит в
 * `refs/worktree/release-owner` релизного worktree (проверка —
 * `scripts/lib/release-owner.sh`, её зовут хуки и `deploy-prod.sh`). Репозиторий
 * публичный: имя машины и пути в ref не пишутся, только метка.
 *
 * Занятость прода — один ref `refs/release/busy`, общий для обеих машин: его берёт
 * `deploy-prod.sh` на время выката и любая операция, которой выкат помешает
 * (выкат бэкенда, перезапуск сервера). Вторая сторона видит, кто занял, и ждёт.
 *
 * Все записи на origin идут с `--force-with-lease`: чужая запись, появившаяся между
 * чтением и push, даёт отказ, а не затирается.
 */

const { randomUUID } = require('crypto')
const { inflateSync } = require('zlib')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')
const { ExpectedFailureError, UsageError, parseCliArgs, runCli } = require('./lib/cli-contract')
const { assertEnvironment, git, lines, runGit, short } = require('./lib/taskGit')
const { findKeyLiterals, scanFiles } = require('./guard-env-secrets')

const NAME = 'release-queue'
const REMOTE = 'origin'
const MAIN = `refs/remotes/${REMOTE}/main`
const OWNER_REF = 'refs/release/owner'
const OWNER_TOKEN_REF = 'refs/worktree/release-owner'
const BUSY_REF = 'refs/release/busy'
const BUSY_TOKEN_REF = 'refs/worktree/release-busy'
const BUSY_WAIT_MS = 15 * 60 * 1000
const BUSY_POLL_MS = Number(process.env.RELEASE_BUSY_POLL_MS) || 20 * 1000
const HANDOFF_PREFIX = 'refs/handoff/'
// Привязку выпуска (#5353) делает только релизная сессия, последним коммитом пачки.
const RELEASE_ONLY_PATHS = ['config/granular-numeric-policy.json']
const NAME_PATTERN = /^[a-z0-9]+([._-][a-z0-9]+)*$/i
const TASK_TRAILER = 'Reviewed-Task'
// Рецензент передачи без карточки: его называет сдающий, вердикта review-gate у неё нет.
const REVIEWER_TRAILER = 'Reviewed-Role'

const USAGE = [
  'Usage: node scripts/release-queue.js <команда> [имя] [флаги]',
  '',
  '  submit <имя> --tasks <id,id> --message <текст> [--replace]',
  '  submit <имя> --no-task --paths-file <файл> --message <текст> [--reviewer <роль>] [--replace]',
  '                сдать отревьюенную работу из worktree задачи',
  '  list          владелец релиза, занятость прода и очередь передач',
  '  busy --message <что делаю> [--wait]',
  '                занять прод на время операции; --wait ждёт до 15 минут, пока освободят',
  '  idle [--takeover]',
  '                освободить прод; --takeover снимает занятость оборванной чужой операции',
  '  claim --label <метка> [--takeover]',
  '                сделать этот worktree релизным; --takeover отбирает роль у прежнего',
  '  take <имя> [--resolve]',
  '                (релизная) положить передачу коммитом поверх origin/main; --resolve',
  '                оставляет конфликт в docs/*.md, чтобы свести его руками',
  '  done <имя>    (релизная) после push: записать вердикты ревью и убрать передачу',
  '  drop <имя>    (релизная) убрать передачу без записи вердикта: карточка вернулась в todo',
  '                или правка уже есть в main',
  '  release       (релизная) снять владельца, запрет push выключается',
].join('\n')

const COMMAND_FLAGS = {
  submit: ['tasks', 'noTask', 'pathsFile', 'message', 'reviewer', 'replace'],
  list: [],
  busy: ['message', 'wait'],
  idle: ['takeover'],
  claim: ['label', 'takeover'],
  take: ['resolve'],
  done: [],
  drop: [],
  release: [],
}
const NAMED_COMMANDS = ['submit', 'take', 'done', 'drop']

const CLI_SPEC = {
  name: NAME,
  usage: USAGE,
  selection: 'none',
  positionals: { key: 'words', min: 1, valueName: 'команда' },
  flags: {
    tasks: { type: 'string', valueName: 'номера карточек через запятую' },
    'no-task': { type: 'boolean' },
    'paths-file': { type: 'string', valueName: 'файл со списком путей' },
    message: { type: 'string', valueName: 'сообщение коммита', allowLeadingDash: true },
    reviewer: { type: 'string', valueName: 'роль рецензента' },
    replace: { type: 'boolean' },
    label: { type: 'string', valueName: 'метка машины' },
    takeover: { type: 'boolean' },
    resolve: { type: 'boolean' },
    wait: { type: 'boolean' },
  },
}

const say = (text) => console.log(`${NAME}: ${text}`)
const refuse = (text) => { throw new ExpectedFailureError(text) }

/** Значение ref на origin или `''`; нет связи — отказ, а не «ref'а нет». */
const remoteRef = (top, ref) => {
  const result = runGit(top, ['ls-remote', REMOTE, ref])
  if (result.status !== 0) refuse(`${REMOTE} не ответил: ${result.stderr.trim()}`)
  const row = lines(result.stdout).map((line) => line.split('\t')).find(([, name]) => name === ref)
  return row ? row[0] : ''
}

/** Запись ref'а на origin при условии, что там всё ещё `expected`; `''` — «ref'а нет». */
const pushRef = (top, ref, sha, expected, conflict) => {
  const result = runGit(top, ['push', '--quiet', `--force-with-lease=${ref}:${expected}`, REMOTE, `${sha}:${ref}`])
  if (result.status === 0) return
  // `[remote rejected]` без гонки за ref — запрет сервера: его текст показывается как есть.
  if (/stale info|\[rejected\]|cannot lock ref|already exists/.test(result.stderr)) refuse(conflict)
  refuse(`push ${ref} не прошёл: ${result.stderr.trim()}`)
}

/** Имена файлов между двумя деревьями; `-z`, чтобы кириллица не приходила в кавычках. */
const diffNames = (top, args) => git(top, ['diff', '--name-only', '--no-renames', '-z', ...args]).split('\0').filter(Boolean)

const fetchMain = (top) => {
  const result = runGit(top, ['fetch', '--quiet', REMOTE, `+refs/heads/main:${MAIN}`])
  if (result.status !== 0) refuse(`${REMOTE} не ответил: ${result.stderr.trim()}`)
}

const gateScript = (top) => path.join(top, '.claude/hooks/review-gate.mjs')
/** Гейт ревью в дереве `top`: `CLAUDE_PROJECT_DIR` у него важнее cwd, поэтому задаётся явно. */
const reviewGate = (top, args) => spawnSync(process.execPath, [gateScript(top), ...args], {
  cwd: top,
  encoding: 'utf8',
  env: { ...process.env, CLAUDE_PROJECT_DIR: top },
  stdio: ['ignore', 'pipe', 'pipe'],
})

const parseTasks = (raw) => {
  const ids = String(raw || '').split(',').map((item) => item.trim().replace(/^#/, '')).filter(Boolean)
  if (!ids.length || ids.some((id) => !/^[1-9]\d*$/.test(id))) throw new UsageError('--tasks: номера карточек через запятую, например 5392,5395')
  return [...new Set(ids)]
}

/** Проверенные файлы карточек: `путь → blob`, как их записал вердикт `pass` в этом дереве. */
const reviewedScope = (top, tasks) => {
  const scope = {}
  const reviewers = {}
  for (const id of tasks) {
    const shown = reviewGate(top, ['show', '--task', id])
    let state = null
    try {
      state = JSON.parse(shown.stdout)
    } catch {
      refuse(`#${id}: review-gate не ответил: ${String(shown.stderr || '').trim()}`)
    }
    if (shown.status !== 0) refuse(`#${id}: ревью не пройдено (${state.code}) — ${state.detail}`)
    if (state.verdict_tree) refuse(`#${id}: вердикт записан в другом дереве (${state.verdict_tree}); сдавай оттуда`)
    const own = state.verdict && state.verdict.scope
    if (!own || typeof own !== 'object') refuse(`#${id}: вердикт без списка файлов; перезапиши его: record --paths-file <список>`)
    for (const [file, blob] of Object.entries(own)) {
      if (scope[file] && scope[file] !== blob) refuse(`#${id}: файл ${file} проверен в двух разных состояниях; повтори ревью`)
      scope[file] = blob
    }
    reviewers[id] = String(state.verdict.reviewer || 'code-review-gate').replace(/\s+/g, ' ')
  }
  return { scope, reviewers }
}

/** Текст метки или коммита публичен сразу после push. */
const requirePublicText = (text) => {
  const [found] = findKeyLiterals(text)
  if (found) refuse(`в тексте --message похоже на секрет (${found.reason}), ничего не отправлено`)
}

const readPathsFile = (top, base, file) => {
  const listed = lines(fs.readFileSync(path.resolve(file), 'utf8'))
  if (!listed.length) throw new UsageError(`--paths-file ${file}: список пуст`)
  for (const item of listed) {
    const rel = path.relative(top, path.resolve(top, item))
    if (!rel || rel.startsWith('..')) throw new UsageError(`--paths-file: ${item} вне репозитория`)
    if (fs.existsSync(path.join(top, item)) && fs.lstatSync(path.join(top, item)).isDirectory()) throw new UsageError(`--paths-file: ${item} — каталог, нужны файлы`)
    if (!fs.lstatSync(path.join(top, rel), { throwIfNoEntry: false }) && runGit(top, ['cat-file', '-e', `${base}:${rel}`]).status !== 0) throw new UsageError(`--paths-file: ${item} нет ни в дереве, ни в origin/main`)
  }
  return [...new Set(listed.map((item) => path.relative(top, path.resolve(top, item))))]
}

/** Дерево `base` + текущее содержимое `paths`, собранное во временном индексе. */
const buildTree = (top, base, paths) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metravel-handoff-'))
  try {
    const env = { GIT_INDEX_FILE: path.join(dir, 'index') }
    git(top, ['read-tree', base], { env })
    git(top, ['update-index', '--add', '--remove', '--replace', '-z', '--stdin'], { env, input: paths.map((file) => `${file}\0`).join('') })
    const blobs = {}
    for (const row of git(top, ['ls-files', '--stage', '-z', '--', ...paths.map((file) => `:(literal)${file}`)], { env }).split('\0').filter(Boolean)) {
      const [meta, file] = row.split('\t')
      blobs[file] = meta.split(' ')[1]
    }
    return { tree: git(top, ['write-tree'], { env }), blobs }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Реестры и журналы: сдаются без ревью, их конфликт релизная сессия сводит сама. */
const isDocument = (file) => file.startsWith('docs/') && file.endsWith('.md')

const isLinkedWorktree = (top) => {
  const [own, common] = lines(git(top, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']))
  return own !== common
}

function submit(top, name, args) {
  if (!args.message || !args.message.trim()) throw new UsageError('submit: нужен --message с сообщением коммита')
  if (Boolean(args.tasks) === args.noTask) throw new UsageError('submit: нужен либо --tasks, либо --no-task')
  if (args.noTask !== Boolean(args.pathsFile)) throw new UsageError('submit: --paths-file задаётся вместе с --no-task; с --tasks файлы берутся из вердикта ревью')
  if (!isLinkedWorktree(top)) {
    refuse('это общий чекаут: в нём лежат правки соседних сессий. Перенеси задачу в свой worktree (docs/RULES.md → «Delivery-owner handoff across sessions») и сдавай оттуда')
  }
  fetchMain(top)
  const base = git(top, ['merge-base', MAIN, 'HEAD'])
  const tasks = args.noTask ? [] : parseTasks(args.tasks)
  const { scope, reviewers } = reviewedScope(top, tasks)
  const paths = args.noTask ? readPathsFile(top, base, args.pathsFile) : Object.keys(scope).sort()

  const reviewer = String(args.reviewer || '').trim().replace(/\s+/g, ' ')
  if (reviewer && !args.noTask) throw new UsageError('submit: --reviewer только с --no-task; у карточки рецензент записан в вердикте')
  if (args.noTask && !reviewer && !paths.every(isDocument)) {
    refuse(`без ревью сдаются только docs/**/*.md, а здесь ${paths.filter((file) => !isDocument(file)).join(', ')}. Проведи независимое ревью и назови рецензента: --reviewer <роль>`)
  }
  requirePublicText(args.message)
  const reserved = paths.filter((file) => RELEASE_ONLY_PATHS.includes(file))
  if (reserved.length) refuse(`${reserved.join(', ')} меняет только релизная сессия; убери файл из задачи`)
  // Передача сразу публична, а pre-push для неё полного preflight не запускает.
  const secrets = scanFiles(top, paths)
  if (secrets.length) refuse(`похоже на секрет, передача не отправлена: ${secrets.map((item) => `${item.file}${item.line ? `:${item.line}` : ''} (${item.reason})`).join('; ')}`)

  const { tree, blobs } = buildTree(top, base, paths)
  const drifted = args.noTask ? [] : paths.filter((file) => (blobs[file] || 'deleted') !== scope[file])
  if (drifted.length) refuse(`содержимое отличается от проверенного на ревью: ${drifted.join(', ')}`)
  const changed = diffNames(top, [base, tree])
  if (!changed.length) refuse('передавать нечего: файлы совпадают с origin/main')

  const trailers = tasks.flatMap((id) => ['--trailer', `${TASK_TRAILER}: ${id} ${reviewers[id]}`])
  if (reviewer) trailers.push('--trailer', `${REVIEWER_TRAILER}: ${reviewer}`)
  const message = git(top, ['interpret-trailers', '--no-divider', ...trailers, '--trailer', `Handoff: ${name}`], { input: `${args.message.trim()}\n` })
  const commit = git(top, ['commit-tree', tree, '-p', base, '-F', '-'], { input: `${message}\n` })
  const identities = spawnSync(process.execPath, [path.join(__dirname, 'guard-commit-identities.js'), '--base', base, '--head', commit], { cwd: top, encoding: 'utf8' })
  if (identities.status !== 0) refuse(`автор коммита не проходит проверку: ${String(identities.stderr || identities.stdout).trim()}`)

  const ref = `${HANDOFF_PREFIX}${name}`
  const current = remoteRef(top, ref)
  if (current && !args.replace) refuse(`передача «${name}» уже в очереди (${short(current)}). Новая версия — с флагом --replace, другая работа — под другим именем`)
  pushRef(top, ref, commit, current, `передачу «${name}» только что изменила другая сессия; посмотри list и повтори`)

  say(`«${name}» в очереди: ${short(commit)}, файлов ${changed.length}${tasks.length ? `, карточки ${tasks.map((id) => `#${id}`).join(', ')}` : ''}`)
  const sent = new Set(paths)
  const left = git(top, ['status', '--porcelain', '--no-renames', '-z', '--untracked-files=all']).split('\0').filter(Boolean).map((row) => row.replace(/^.{1,2} /, ''))
    .concat(diffNames(top, [base, 'HEAD']))
    .filter((file) => !sent.has(file))
  if (left.length) say(`ВНИМАНИЕ — изменены, но не переданы: ${[...new Set(left)].join(', ')}`)
}

/** Передачи на origin; локальные `refs/handoff/*` приводятся к ним. */
const fetchHandoffs = (top) => {
  const result = runGit(top, ['fetch', '--quiet', '--prune', REMOTE, `+${HANDOFF_PREFIX}*:${HANDOFF_PREFIX}*`])
  if (result.status !== 0) refuse(`${REMOTE} не ответил: ${result.stderr.trim()}`)
}

/** Коммит в `range`, который `take` сделал из передачи `sha` (строку пишет `cherry-pick -x`). */
const pickedCommit = (top, sha, range) => lines(git(top, ['log', '--format=%H', '--fixed-strings', `--grep=(cherry picked from commit ${sha})`, range]))[0] || ''

/** Кто проверил передачу: вердикт карточек, названный рецензент или никто. */
const reviewLabel = (top, sha) => {
  const trailer = (key) => lines(git(top, ['log', '-1', `--format=%(trailers:key=${key},valueonly)`, sha]))
  const tasks = trailer(TASK_TRAILER).map((row) => `#${row.split(' ')[0]}`)
  if (tasks.length) return `ревью pass: ${tasks.join(', ')}`
  const [reviewer] = trailer(REVIEWER_TRAILER)
  return reviewer ? `ревью: ${reviewer}` : 'без ревью, только docs'
}

function list(top) {
  fetchMain(top)
  fetchHandoffs(top)
  const owner = remoteRef(top, OWNER_REF)
  if (!owner) {
    say('владельца релиза нет: запрет push выключен')
  } else {
    say(`релиз ведёт: ${describeToken(top, OWNER_REF, owner)}${ownToken(top) === owner ? ' (это дерево)' : ''}`)
  }
  const occupied = remoteRef(top, BUSY_REF)
  say(occupied ? `прод занят: ${describeToken(top, BUSY_REF, occupied)}` : 'прод свободен')
  const rows = git(top, ['for-each-ref', '--sort=committerdate', '--format=%(refname)%09%(objectname)%09%(committerdate:format:%d.%m %H:%M)%09%(subject)', HANDOFF_PREFIX]).split('\n').filter(Boolean)
  if (!rows.length) say('очередь пуста')
  for (const row of rows) {
    const [ref, sha, date, subject] = row.split('\t')
    say(`${ref.slice(HANDOFF_PREFIX.length)}  ${short(sha)}  ${date}  ${subject}  [${reviewLabel(top, sha)}]${pickedCommit(top, sha, MAIN) ? '  [в main, ждёт done]' : ''}`)
  }
}

const localRef = (top, ref) => runGit(top, ['rev-parse', '--verify', '--quiet', ref]).stdout.trim()
const ownToken = (top) => localRef(top, OWNER_TOKEN_REF)

/** Empty tree is virtual to cat-file even when no object is physically stored. */
const emptyMarkerTree = (top) => {
  const oid = git(top, ['hash-object', '-t', 'tree', '--stdin'], { input: '' })
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(oid)) refuse('invalid empty release-marker tree OID')
  const loose = git(top, ['rev-parse', '--path-format=absolute', '--git-path', `objects/${oid.slice(0, 2)}/${oid.slice(2)}`])
  let initial
  try { initial = fs.lstatSync(loose, { bigint: true }) } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  if (initial) {
    // mktree refreshes an existing loose object's timestamp, invalidating
    // immutable release evidence. Verify physical content without rewriting it.
    const expected = Buffer.from('tree 0\0')
    const same = (left, right) => ['dev', 'ino', 'mode', 'uid', 'gid', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].every(key => left[key] === right[key])
    if (!initial.isFile() || initial.isSymbolicLink() || initial.size < 1n || initial.size > 128n) refuse('invalid loose release-marker tree')
    const fd = fs.openSync(loose, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    try {
      if (!same(initial, fs.fstatSync(fd, { bigint: true }))) refuse('release-marker tree changed during read')
      const compressed = Buffer.alloc(Number(initial.size))
      for (let offset = 0; offset < compressed.length;) {
        const count = fs.readSync(fd, compressed, offset, compressed.length - offset, offset)
        if (!count) refuse('truncated loose release-marker tree')
        offset += count
      }
      const inflated = inflateSync(compressed, { maxOutputLength: expected.length, info: true })
      if (!inflated.buffer.equals(expected) || inflated.engine.bytesWritten !== compressed.length) refuse('invalid loose release-marker tree content')
      if (!same(initial, fs.fstatSync(fd, { bigint: true })) || !same(initial, fs.lstatSync(loose, { bigint: true }))) refuse('release-marker tree changed during read')
    } finally { fs.closeSync(fd) }
  } else {
    // Only the uncommon no-loose case enumerates physical packed/alternate
    // objects. An enumeration failure is not proof of absence.
    const objects = git(top, ['--no-replace-objects', 'cat-file', '--batch-all-objects', '--unordered', '--batch-check=%(objectname)'])
    if (!lines(objects).includes(oid) && git(top, ['mktree'], { input: '' }) !== oid) refuse('unexpected empty release-marker tree OID')
  }
  const content = runGit(top, ['--no-replace-objects', 'cat-file', 'tree', oid])
  if (git(top, ['--no-replace-objects', 'cat-file', '-t', oid]) !== 'tree'
    || git(top, ['--no-replace-objects', 'cat-file', '-s', oid]) !== '0'
    || content.status !== 0 || content.stdout !== '') refuse('invalid empty release-marker tree')
  return oid
}

/** Коммит-метка без дерева файлов: текст и случайный хвост, чтобы sha не повторялся. */
const createToken = (top, text) => git(top, ['commit-tree', emptyMarkerTree(top), '-F', '-'], { input: `${text}\n\n${randomUUID()}\n` })

/** «выкат web 1a2b3c4, с 23.12 12:40» для метки, которая лежит на origin. */
const describeToken = (top, ref, sha) => {
  if (runGit(top, ['cat-file', '-e', sha]).status !== 0) runGit(top, ['fetch', '--quiet', REMOTE, ref])
  const shown = runGit(top, ['log', '-1', '--format=%s, с %cd', '--date=format-local:%d.%m %H:%M', sha])
  return shown.status === 0 ? shown.stdout.trim() : short(sha)
}

function busy(top, args) {
  if (!args.message || !args.message.trim()) throw new UsageError('busy: нужен --message — чем занят прод')
  requirePublicText(args.message)
  const deadline = Date.now() + BUSY_WAIT_MS
  let announced = ''
  for (;;) {
    const current = remoteRef(top, BUSY_REF)
    if (current && current === localRef(top, BUSY_TOKEN_REF)) refuse('прод уже занят этим же деревом: сначала idle')
    if (!current) {
      const token = createToken(top, args.message.trim().replace(/\s+/g, ' '))
      // Метка пишется до push: оборванный после него процесс сможет освободить своё.
      git(top, ['update-ref', BUSY_TOKEN_REF, token])
      const pushed = runGit(top, ['push', '--quiet', `--force-with-lease=${BUSY_REF}:`, REMOTE, `${token}:${BUSY_REF}`])
      const holds = pushed.status === 0 ? token : remoteRef(top, BUSY_REF)
      // Связь могла оборваться уже после записи: решает то, что лежит на origin.
      if (holds === token) {
        // Второй `busy` того же дерева мог перезаписать метку, пока шёл push.
        git(top, ['update-ref', BUSY_TOKEN_REF, token])
        return say(`прод занят: ${args.message.trim()}`)
      }
      // Отказ при пустом ref — не гонка, а запрет (хук, права): повторять бесполезно.
      if (!holds) refuse(`${REMOTE} не принял занятость: ${pushed.stderr.trim()}`)
      continue
    }
    const holder = describeToken(top, BUSY_REF, current)
    if (!args.wait || Date.now() >= deadline) {
      refuse(`прод занят: ${holder}. Дождись (busy --wait) или, если та операция оборвалась, сними занятость: idle --takeover`)
    }
    if (announced !== current) say(`жду, прод занят: ${holder}`)
    announced = current
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, BUSY_POLL_MS)
  }
}

function idle(top, args) {
  const current = remoteRef(top, BUSY_REF)
  if (!current) {
    runGit(top, ['update-ref', '-d', BUSY_TOKEN_REF])
    return say('прод свободен')
  }
  if (current !== localRef(top, BUSY_TOKEN_REF) && !args.takeover) refuse(`прод занят другой операцией: ${describeToken(top, BUSY_REF, current)}`)
  pushRef(top, BUSY_REF, '', current, 'занятость только что сменилась; посмотри list')
  runGit(top, ['update-ref', '-d', BUSY_TOKEN_REF])
  return say('прод свободен')
}

const requireOwner = (top) => {
  const token = ownToken(top)
  const owner = remoteRef(top, OWNER_REF)
  if (!token || token !== owner) refuse(owner ? 'релиз ведёт другое рабочее дерево (list покажет кто)' : 'владельца релиза нет: сначала claim --label <метка>')
  return owner
}

function claim(top, args) {
  if (!args.label || !NAME_PATTERN.test(args.label)) throw new UsageError('claim: нужен --label, например imac или macbook')
  if (!isLinkedWorktree(top)) refuse('это общий чекаут: роль получили бы все сессии, которые в нём работают. Нужен отдельный worktree: git worktree add --detach <каталог> origin/main')
  const current = remoteRef(top, OWNER_REF)
  if (current && current === ownToken(top)) return say('это дерево уже ведёт релиз')
  if (current && !args.takeover) refuse('релиз уже ведёт другая сессия (list покажет кто). Забрать роль, если та сессия закрыта: claim --takeover')
  const token = createToken(top, args.label)
  pushRef(top, OWNER_REF, token, current, 'роль только что взяла другая сессия; посмотри list')
  git(top, ['update-ref', OWNER_TOKEN_REF, token])
  return say(`это дерево ведёт релиз (${args.label}). Остальным push в main, commit на main и выкат закрыты`)
}

function release(top) {
  const owner = requireOwner(top)
  pushRef(top, OWNER_REF, '', owner, 'роль только что забрала другая сессия')
  git(top, ['update-ref', '-d', OWNER_TOKEN_REF])
  say('владелец снят, запрет push выключен')
}

const requireClean = (top) => {
  const dirty = git(top, ['status', '--porcelain'])
  if (dirty) refuse(`релизный worktree не чистый:\n${dirty}`)
}

function take(top, name, args) {
  requireOwner(top)
  requireClean(top)
  fetchMain(top)
  if (runGit(top, ['merge-base', '--is-ancestor', MAIN, 'HEAD']).status !== 0) {
    const moved = runGit(top, ['merge', '--quiet', '--ff-only', MAIN])
    if (moved.status !== 0) refuse('origin/main ушёл вперёд пачки: node scripts/lift-task-commit.js --apply, затем повтори')
  }
  const ref = `${HANDOFF_PREFIX}${name}`
  const sha = remoteRef(top, ref)
  if (!sha) refuse(`передачи «${name}» в очереди нет`)
  git(top, ['fetch', '--quiet', REMOTE, ref])
  const already = pickedCommit(top, sha, 'HEAD')
  if (already) return say(`«${name}» уже взята: ${short(already)}`)

  const picked = runGit(top, ['cherry-pick', '-x', sha])
  if (picked.status !== 0) {
    const conflicts = diffNames(top, ['--diff-filter=U'])
    if (args.resolve && conflicts.length && conflicts.every(isDocument)) {
      return say(`конфликт в документах оставлен для сведения: ${conflicts.join(', ')}. Сохрани обе стороны, git add, затем: git -c core.editor=true cherry-pick --continue`)
    }
    if (runGit(top, ['rev-parse', '--verify', '--quiet', 'CHERRY_PICK_HEAD']).status === 0) git(top, ['cherry-pick', '--abort'])
    refuse(conflicts.length
      ? `«${name}» не ложится на текущую пачку: ${conflicts.join(', ')}. Ничего не изменено. ${conflicts.every(isDocument) ? 'Конфликт только в документах: take --resolve' : 'Верни карточку в todo с этой причиной и убери передачу: drop'}`
      : `«${name}» не взята: ${picked.stderr.trim() || 'правка уже есть в main'}`)
  }
  return say(`«${name}» → ${short(git(top, ['rev-parse', 'HEAD']))}  ${git(top, ['log', '-1', '--format=%s'])}  [${reviewLabel(top, sha)}]`)
}

function done(top, name) {
  requireOwner(top)
  requireClean(top)
  fetchMain(top)
  if (git(top, ['rev-parse', 'HEAD']) !== git(top, ['rev-parse', MAIN])) refuse('HEAD не совпадает с origin/main: сначала push пачки')
  const ref = `${HANDOFF_PREFIX}${name}`
  const sha = remoteRef(top, ref)
  if (!sha) refuse(`передачи «${name}» в очереди нет`)
  git(top, ['fetch', '--quiet', REMOTE, ref])
  const commit = pickedCommit(top, sha, 'HEAD')
  if (!commit) refuse(`текущей версии «${name}» (${short(sha)}) в main нет: её не брали или после take автор сдал новую`)

  const reviewed = lines(git(top, ['log', '-1', `--format=%(trailers:key=${TASK_TRAILER},valueonly)`, sha])).map((row) => row.split(' '))
  if (reviewed.length) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metravel-handoff-'))
    try {
      const list = path.join(dir, 'paths')
      fs.writeFileSync(list, diffNames(top, [`${commit}^`, commit]).join('\n'))
      for (const [id, ...reviewer] of reviewed) {
        const recorded = reviewGate(top, ['record', '--task', id, '--paths-file', list, '--base', git(top, ['rev-parse', `${commit}^`]),
          '--verdict', 'pass', '--findings', '0', '--reviewer', reviewer.join(' '), '--note', `передача ${name} (${short(sha)}), коммит ${short(commit)}`])
        if (recorded.status !== 0) refuse(`#${id}: вердикт не записан: ${String(recorded.stderr).trim()}`)
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
  pushRef(top, ref, '', sha, `«${name}» только что обновили; новая версия осталась в очереди`)
  runGit(top, ['update-ref', '-d', ref])
  say(`«${name}» в main: ${commit}${reviewed.length ? `; сразу переводи в testing: ${reviewed.map(([id]) => `#${id}`).join(', ')}` : ''}`)
}

function drop(top, name) {
  requireOwner(top)
  fetchMain(top)
  const ref = `${HANDOFF_PREFIX}${name}`
  const sha = remoteRef(top, ref)
  if (!sha) refuse(`передачи «${name}» в очереди нет`)
  git(top, ['fetch', '--quiet', REMOTE, ref])
  const taken = pickedCommit(top, sha, `${MAIN}..HEAD`)
  if (taken) refuse(`«${name}» уже лежит в текущей пачке (${short(taken)}): сначала убери этот коммит, иначе он уйдёт в main`)
  pushRef(top, ref, '', sha, `«${name}» только что обновили; новая версия осталась в очереди`)
  runGit(top, ['update-ref', '-d', ref])
  say(`«${name}» убрана из очереди: ${short(sha)}`)
}

const main = () => {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const [command, name, ...rest] = args.words
  const allowed = COMMAND_FLAGS[command]
  if (!allowed) throw new UsageError(`Неизвестная команда: ${command}`)
  const named = NAMED_COMMANDS.includes(command)
  if (named !== Boolean(name) || rest.length) throw new UsageError(named ? `${command}: нужно одно имя передачи` : `${command}: лишний аргумент`)
  if (named && (!NAME_PATTERN.test(name) || name.endsWith('.lock'))) throw new UsageError('имя передачи: латиница, цифры, точка, дефис или подчёркивание')
  const foreign = Object.keys(args)
    .filter((key) => !['words', 'mode'].includes(key) && args[key] && !allowed.includes(key))
  if (foreign.length) throw new UsageError(`${command}: лишний флаг ${foreign.join(', ')}`)

  // Занятость и список не трогают HEAD: выкат обязан снять свою метку, даже если
  // релизная сессия тем временем сводит конфликт следующей пачки.
  if (!['list', 'busy', 'idle'].includes(command)) assertEnvironment(process.cwd())
  const top = git(process.cwd(), ['rev-parse', '--show-toplevel'])
  return { submit, list, busy, idle, claim, take, done, drop, release }[command](top, ...(named ? [name, args] : [args]))
}

if (require.main === module) {
  runCli(main, { name: NAME, usage: USAGE })
}

module.exports = { BUSY_REF, CLI_SPEC, HANDOFF_PREFIX, OWNER_REF, OWNER_TOKEN_REF }
