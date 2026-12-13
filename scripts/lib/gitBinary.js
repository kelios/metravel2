'use strict'

/**
 * Выбор `git` нужной версии из PATH (#4200).
 *
 * Первый `git` в PATH не обязан быть новым: на рабочей машине `/usr/local/bin/git`
 * 2.33.0 (установщик 2023 года) стоит раньше системного 2.54.0. Инструмент,
 * которому нужна команда из свежего git, называет минимальную версию и получает
 * первый подходящий бинарь, а не отказ из-за порядка каталогов.
 *
 * Запускают выбранный бинарь с `OWN_EXEC_PATH_ENV`: процесс мог стартовать из
 * другого git и унаследовать его каталог подкоманд.
 */

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const PROBE_TIMEOUT_MS = 5000
/**
 * Поверх окружения для выбранного бинаря. Git передаёт дочерним процессам
 * (хукам, алиасам) `GIT_EXEC_PATH` со своим каталогом подкоманд: другой git с
 * этой переменной запускает чужие `rev-list`, `maintenance`, `upload-pack`.
 * Из pre-push старого git новый отвечал `unknown option 'detach'` и
 * `did not send all necessary objects`. Пустое значение git не учитывает и
 * берёт свой каталог.
 */
const OWN_EXEC_PATH_ENV = Object.freeze({ GIT_EXEC_PATH: '' })
const BINARY_NAME = process.platform === 'win32' ? 'git.exe' : 'git'

/** `git version 2.54.0 (Apple Git-157)` → `[2, 54]`; не версия — `null`. */
const parseGitVersion = (text) => {
  const match = /\bgit version (\d+)\.(\d+)/.exec(String(text || ''))
  return match ? [Number(match[1]), Number(match[2])] : null
}

const isAtLeast = (version, min) => version[0] > min[0] || (version[0] === min[0] && version[1] >= min[1])

/** Исполняемые `git` из PATH по порядку; один и тот же файл под двумя именами — один раз. */
const listGitBinaries = (env = process.env) => {
  const seen = new Set()
  const binaries = []
  for (const dir of String(env.PATH || '').split(path.delimiter).filter(Boolean)) {
    const file = path.resolve(dir, BINARY_NAME)
    let real
    try {
      fs.accessSync(file, fs.constants.X_OK)
      real = fs.realpathSync(file)
    } catch {
      continue
    }
    if (seen.has(real)) continue
    seen.add(real)
    binaries.push(file)
  }
  return binaries
}

const probeVersion = (bin) => {
  const result = spawnSync(bin, ['--version'], { encoding: 'utf8', timeout: PROBE_TIMEOUT_MS, stdio: ['ignore', 'pipe', 'ignore'] })
  const line = result.status === 0 ? String(result.stdout || '').trim().split('\n')[0] : ''
  return parseGitVersion(line) ? line : ''
}

/**
 * Первый `git` из PATH версии не ниже `min` (`[major, minor]`).
 * `bin` — путь или `null`; `found` — все найденные `git` с их версиями, для сообщения об отказе.
 */
const findGit = ({ min, env = process.env } = {}) => {
  const found = []
  for (const bin of listGitBinaries(env)) {
    const version = probeVersion(bin)
    if (!version) continue
    found.push({ bin, version })
    if (isAtLeast(parseGitVersion(version), min)) return { bin, version, found }
  }
  return { bin: null, version: '', found }
}

/** «/usr/local/bin/git — git version 2.33.0»; пустой PATH — «git в PATH не найден». */
const describeFoundGit = (found) => (found.length
  ? found.map((item) => `${item.bin} — ${item.version}`).join('; ')
  : 'git в PATH не найден')

module.exports = {
  OWN_EXEC_PATH_ENV,
  parseGitVersion,
  isAtLeast,
  listGitBinaries,
  findGit,
  describeFoundGit,
}
