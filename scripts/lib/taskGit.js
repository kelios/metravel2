'use strict'

/**
 * Общий запуск git для скриптов, которые двигают коммиты задач
 * (`lift-task-commit.js`, `release-queue.js`), и канала агентов (`agent-channel.js`): один выбор бинаря, один разбор
 * ошибок, один отказ при незавершённой операции или запуске из хука.
 */

const fs = require('fs')
const path = require('path')
// #2844: ввод идёт через файл, синхронный pipe на macOS может зависнуть на большом сообщении.
const { spawnSyncWithStdin } = require('./runSyncWithStdin')
const { ExpectedFailureError } = require('./cli-contract')
const { REPO_LOCATION_GIT_ENV } = require('./scrubRepoLocationGitEnv')
const { OWN_EXEC_PATH_ENV, findGit, describeFoundGit } = require('./gitBinary')

// `git merge-tree --write-tree --merge-base` появился в git 2.40.
const MIN_GIT = Object.freeze([2, 40])
const IN_PROGRESS_MARKERS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD', 'rebase-merge', 'rebase-apply']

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

const runGit = (cwd, args, { input, env, timeout } = {}) => {
  const result = spawnSyncWithStdin(gitBinary(), args, {
    cwd,
    encoding: 'utf8',
    input,
    timeout,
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

module.exports = { MIN_GIT, assertEnvironment, findSuitableGit, git, lines, runGit, short }
