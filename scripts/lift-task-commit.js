'use strict'

/**
 * Поднять коммит задачи на ушедший `origin/main` без stash (#3472).
 *
 *   node scripts/lift-task-commit.js --dry-run            план: что поднимется и на что
 *   node scripts/lift-task-commit.js --apply              поднять и переставить HEAD
 *   … [--onto <ref>]                                      цель, по умолчанию `origin/main`
 *   … [--json]                                            итог одним JSON
 *
 * Зачем. Между вердиктом ревью и push `origin/main` уходит вперёд. В общем
 * чекауте лежат незакоммиченные файлы соседних сессий, поэтому `git rebase` и
 * `git pull --rebase` отказываются работать, а `git stash` запрещён: он уносит
 * чужую работу. 21.11.2026 линейный коммит четыре раза собирали руками
 * (`merge-tree` + `commit-tree`, `reset --keep` + `cherry-pick`). Скрипт делает
 * то же одной командой и одним способом.
 *
 * Как. Свои коммиты — `<onto>..HEAD`, линейная цепочка без слияний. Каждый
 * переносится на новую вершину в объектной базе (`git merge-tree --write-tree`
 * + `git commit-tree`, сообщение и автор сохраняются): индекс и рабочее дерево
 * при этом не читаются и не меняются. Затем HEAD переставляется на новую
 * вершину, а рабочее дерево и индекс переводятся со старой вершины на новую
 * двухсторонним `git read-tree -m -u` — так же переключает ветку `git checkout`.
 *
 * Что гарантировано:
 *   - чужие незакоммиченные файлы (правки, `git add`, untracked) остаются как были;
 *   - конфликт переноса или чужая незакоммиченная правка в файле, который
 *     меняется при переходе, — отказ ДО любой записи: HEAD, индекс и дерево те же;
 *   - HEAD переставляется сравнением со старым значением: соседний коммит,
 *     появившийся за время работы, не затирается;
 *   - stash, rebase, reset и checkout не вызываются.
 *
 * Стражи pre-commit при переносе не запускаются: коммит их уже прошёл, а
 * содержимое после переноса проверяет pre-push. Файл задачи, в который
 * `origin/main` принёс чужие строки, скрипт называет: его blob изменился, и
 * вердикт ревью надо перезаписать с `--base` (`docs/TASK_BOARD_MCP.md` →
 * «Коммит и пуш — часть перехода `review → testing`»).
 */

const fs = require('fs')
const path = require('path')
// #2844: ввод идёт через файл, синхронный pipe на macOS может зависнуть на большом сообщении.
const { spawnSyncWithStdin } = require('./lib/runSyncWithStdin')
const { ExpectedFailureError, UsageError, parseCliArgs, runCli } = require('./lib/cli-contract')
const { REPO_LOCATION_GIT_ENV } = require('./lib/scrubRepoLocationGitEnv')
const { OWN_EXEC_PATH_ENV, findGit, describeFoundGit } = require('./lib/gitBinary')

const NAME = 'lift-task-commit'
const DEFAULT_ONTO = 'origin/main'
// `git merge-tree --write-tree --merge-base` появился в git 2.40.
const MIN_GIT = Object.freeze([2, 40])
// Соседняя сессия держит `index.lock` доли секунды (`git status`, `git add`).
const INDEX_RETRIES = 3
const INDEX_RETRY_MS = 400
const IN_PROGRESS_MARKERS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD', 'rebase-merge', 'rebase-apply']

const USAGE = [
  'Usage: node scripts/lift-task-commit.js --dry-run | --apply [--onto <ref>] [--json]',
  '',
  '  --dry-run     показать, какие коммиты поднимутся и на что; HEAD, индекс и дерево не меняются',
  '  --apply       поднять коммиты <onto>..HEAD на <onto> и переставить HEAD',
  `  --onto <ref>  новая база (по умолчанию ${DEFAULT_ONTO}); сначала выполни git fetch origin`,
  '  --json        итог одним JSON',
].join('\n')

const CLI_SPEC = {
  name: NAME,
  usage: USAGE,
  selection: 'none',
  modes: { flags: ['dry-run', 'apply'] },
  flags: {
    'dry-run': { type: 'boolean' },
    apply: { type: 'boolean' },
    onto: { type: 'string', valueName: 'a git ref' },
    json: { type: 'boolean' },
  },
}

const short = (sha) => String(sha || '').slice(0, 12)
const lines = (text) => String(text || '').split('\n').map((line) => line.trim()).filter(Boolean)

/** Первый `git` из PATH, в котором есть нужный `merge-tree`: первым в PATH бывает и старый (#4200). */
const findSuitableGit = (env = process.env) => findGit({ min: MIN_GIT, env })

let gitBin = ''
/** Бинарь git этого прогона; подходящего нет — отказ до любой команды. */
const gitBinary = () => {
  if (!gitBin) {
    const { bin, found } = findSuitableGit()
    if (!bin) {
      throw new ExpectedFailureError(`нужен git ${MIN_GIT.join('.')} или новее (merge-tree --write-tree --merge-base), в PATH такого нет: ${describeFoundGit(found)}`)
    }
    gitBin = bin
  }
  return gitBin
}

const runGit = (cwd, args, { input, env } = {}) => {
  const result = spawnSyncWithStdin(gitBinary(), args, {
    cwd,
    encoding: 'utf8',
    input,
    env: { ...process.env, ...env, ...OWN_EXEC_PATH_ENV },
    maxBuffer: 256 * 1024 * 1024,
  })
  return {
    status: result.status ?? 1,
    stdout: String(result.stdout || ''),
    stderr: String(result.stderr || (result.error ? result.error.message : '')),
  }
}

/** Команда git, которая обязана пройти: иначе это ошибка самого прогона. */
const git = (cwd, args, options) => {
  const result = runGit(cwd, args, options)
  if (result.status !== 0) {
    throw new Error(`git ${args.slice(0, 3).join(' ')} завершился с кодом ${result.status}: ${result.stderr.trim() || result.stdout.trim()}`)
  }
  return result.stdout.trim()
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

const assertEnvironment = (cwd, env = process.env) => {
  const inherited = REPO_LOCATION_GIT_ENV.filter((name) => Object.prototype.hasOwnProperty.call(env, name))
  if (inherited.length) {
    throw new ExpectedFailureError(`запуск из git-хука (${inherited.join(', ')}): скрипт переставляет HEAD и работает только из обычной оболочки`)
  }
  gitBinary()
  const gitDir = path.resolve(cwd, git(cwd, ['rev-parse', '--git-dir']))
  const busy = IN_PROGRESS_MARKERS.filter((marker) => fs.existsSync(path.join(gitDir, marker)))
  if (busy.length) {
    throw new ExpectedFailureError(`в репозитории идёт незавершённая операция (${busy.join(', ')}): сначала заверши или отмени её`)
  }
}

/** Свои коммиты `<onto>..HEAD` от старого к новому; не линейная цепочка — отказ. */
const listOwnCommits = (cwd, onto, head, mergeBase) => {
  const rows = lines(git(cwd, ['rev-list', '--reverse', '--topo-order', '--parents', `${onto}..${head}`]))
    .map((line) => line.split(' '))
  const merge = rows.find(([, ...parents]) => parents.length !== 1)
  if (merge) {
    throw new ExpectedFailureError(`в ${short(onto)}..HEAD есть слияние ${short(merge[0])}: скрипт поднимает только линейную цепочку коммитов задачи. Слитую историю пушат как есть`)
  }
  let expectedParent = mergeBase
  for (const [sha, ...parents] of rows) {
    if (parents[0] !== expectedParent) {
      throw new ExpectedFailureError(`коммиты ${short(onto)}..HEAD не образуют одну цепочку от ${short(mergeBase)} (у ${short(sha)} родитель ${short(parents[0])})`)
    }
    expectedParent = sha
  }
  return rows.map(([sha]) => sha)
}

/** Перенос одного коммита на `parent` в объектной базе; `null`, если его правка уже есть в `parent`. */
const replayCommit = (cwd, commit, parent, sign) => {
  const merged = runGit(cwd, ['merge-tree', '--write-tree', '--name-only', '--no-messages', `--merge-base=${commit}^`, parent, commit])
  const [tree, ...conflicted] = lines(merged.stdout)
  if (merged.status === 1) {
    throw new ExpectedFailureError(`коммит ${short(commit)} не ложится на ${short(parent)} без конфликта: ${conflicted.join(', ')}. Ничего не изменено. Разреши конфликт слиянием (git merge origin/main) и перезапиши вердикт ревью`)
  }
  if (merged.status !== 0 || !/^[0-9a-f]{40,64}$/.test(tree || '')) {
    throw new Error(`git merge-tree для ${short(commit)} завершился с кодом ${merged.status}: ${merged.stderr.trim()}`)
  }
  if (tree === git(cwd, ['rev-parse', `${parent}^{tree}`])) return null
  const [name, email, date] = git(cwd, ['log', '-1', '--format=%an%x00%ae%x00%aI', commit]).split('\0')
  // Сообщение берётся из самого объекта: всё после первой пустой строки, байт в байт.
  const raw = runGit(cwd, ['cat-file', 'commit', commit]).stdout
  const message = raw.slice(raw.indexOf('\n\n') + 2)
  return git(cwd, ['commit-tree', ...(sign ? ['-S'] : []), tree, '-p', parent, '-F', '-'], {
    input: message,
    env: { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date },
  })
}

/** Переход рабочего дерева и индекса со старой вершины на новую, как при `git checkout`. */
const moveWorktree = (cwd, from, to, { dryRun = false } = {}) => {
  const args = ['read-tree', ...(dryRun ? ['--dry-run'] : []), '-m', '-u', from, to]
  let result = runGit(cwd, args)
  for (let attempt = 1; result.status !== 0 && /index\.lock/.test(result.stderr) && attempt < INDEX_RETRIES; attempt += 1) {
    sleep(INDEX_RETRY_MS)
    result = runGit(cwd, args)
  }
  return result
}

function liftTaskCommits({ cwd = process.cwd(), onto: ontoRef = DEFAULT_ONTO, apply = false, env = process.env } = {}) {
  assertEnvironment(cwd, env)
  const top = git(cwd, ['rev-parse', '--show-toplevel'])
  const head = git(top, ['rev-parse', '--verify', 'HEAD^{commit}'])
  const ontoResult = runGit(top, ['rev-parse', '--verify', '--quiet', `${ontoRef}^{commit}`])
  if (ontoResult.status !== 0) throw new UsageError(`--onto ${ontoRef}: такого коммита нет (выполни git fetch origin)`)
  const onto = ontoResult.stdout.trim()
  const mergeBase = git(top, ['merge-base', head, onto])
  const report = { onto: ontoRef, ontoSha: onto, oldHead: head, newHead: head, applied: false, lifted: [], dropped: [], mergedWithUpstream: [] }

  const own = listOwnCommits(top, onto, head, mergeBase)
  if (!own.length) {
    throw new ExpectedFailureError(`своих коммитов поверх ${ontoRef} нет: поднимать нечего${head === onto ? '' : ` (HEAD отстаёт — git merge --ff-only ${ontoRef})`}`)
  }
  if (mergeBase === onto) return { ...report, alreadyOnTop: true }

  const sign = runGit(top, ['config', '--bool', '--get', 'commit.gpgsign']).stdout.trim() === 'true'
  let tip = onto
  for (const commit of own) {
    const subject = git(top, ['log', '-1', '--format=%s', commit])
    const lifted = replayCommit(top, commit, tip, sign)
    if (lifted) {
      report.lifted.push({ from: commit, to: lifted, subject })
      tip = lifted
    } else {
      report.dropped.push({ from: commit, subject })
    }
  }
  report.newHead = tip
  // Файлы задачи, чьё содержимое при переносе изменилось: в них пришли чужие строки из `onto`.
  const taskFiles = lines(git(top, ['diff', '--name-only', '--no-renames', mergeBase, head]))
  report.mergedWithUpstream = taskFiles.length
    ? lines(git(top, ['diff', '--name-only', '--no-renames', head, tip, '--', ...taskFiles]))
    : []

  const check = moveWorktree(top, head, tip, { dryRun: true })
  if (check.status !== 0) {
    throw new ExpectedFailureError(`переход рабочего дерева на новую вершину задел бы незакоммиченные правки: ${lines(check.stderr).join(' ')}. Ничего не изменено. Эти файлы меняет ${ontoRef}: их владелец коммитит или убирает правку сам, stash не используется`)
  }
  if (!apply) return report

  const moved = runGit(top, ['update-ref', '-m', `${NAME}: onto ${short(onto)}`, 'HEAD', tip, head])
  if (moved.status !== 0) {
    throw new ExpectedFailureError(`HEAD изменился за время работы (ожидался ${short(head)}): ${moved.stderr.trim()}. Ничего не изменено, запусти заново`)
  }
  const switched = moveWorktree(top, head, tip)
  if (switched.status !== 0) {
    const rollback = runGit(top, ['update-ref', '-m', `${NAME}: rollback`, 'HEAD', head, tip])
    throw new Error(`рабочее дерево не перешло на ${short(tip)}: ${switched.stderr.trim()}. ${rollback.status === 0 ? `HEAD возвращён на ${short(head)}` : `HEAD остался на ${short(tip)} — верни его: git update-ref HEAD ${head} ${tip}`}`)
  }
  return { ...report, applied: true }
}

const formatReport = (report) => {
  const out = []
  if (report.alreadyOnTop) return [`${NAME}: HEAD ${short(report.oldHead)} уже стоит поверх ${report.onto} (${short(report.ontoSha)}): поднимать нечего`]
  for (const item of report.lifted) out.push(`${NAME}: ${short(item.from)} → ${short(item.to)}  ${item.subject}`)
  for (const item of report.dropped) out.push(`${NAME}: ${short(item.from)} пропущен — его правка уже есть в ${report.onto}  ${item.subject}`)
  out.push(report.applied
    ? `${NAME}: HEAD ${short(report.oldHead)} → ${short(report.newHead)}, поверх ${report.onto} (${short(report.ontoSha)}); незакоммиченные файлы не тронуты`
    : `${NAME}: dry-run — HEAD остался на ${short(report.oldHead)}; новая вершина была бы ${short(report.newHead)} поверх ${report.onto} (${short(report.ontoSha)})`)
  if (report.mergedWithUpstream.length) {
    out.push(`${NAME}: ВНИМАНИЕ — в файлы задачи пришли чужие строки из ${report.onto} (${report.mergedWithUpstream.length}): ${report.mergedWithUpstream.join(', ')}`)
    out.push(`${NAME}: вердикт ревью по этим файлам стал stale — сверь, что приехало только чужое, и перезапиши: record … --paths-file <список> --base ${report.ontoSha}`)
  }
  return out
}

const main = () => {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const report = liftTaskCommits({ onto: args.onto || DEFAULT_ONTO, apply: args.mode === 'apply' })
  if (args.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    return
  }
  for (const line of formatReport(report)) console.log(line)
}

if (require.main === module) {
  runCli(main, { name: NAME, usage: USAGE })
}

module.exports = {
  CLI_SPEC,
  DEFAULT_ONTO,
  MIN_GIT,
  findSuitableGit,
  liftTaskCommits,
  formatReport,
}
