'use strict'

// Git-хук запускает Jest с переменными, которые прибивают git к рабочему
// репозиторию. Любой git, запущенный тестом или проверяемым скриптом, наследует
// их и пишет config, индекс и коммиты фикстуры в настоящий репозиторий вместо
// временного: 22.11.2026 так в main ушли коммиты «Cleanup Fixture» (#3859).
// Без этих переменных git находит репозиторий по своему cwd, как при ручном запуске.
const REPO_LOCATION_GIT_ENV = Object.freeze([
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
])

function scrubRepoLocationGitEnv(env = process.env) {
  const removed = []
  for (const name of REPO_LOCATION_GIT_ENV) {
    if (Object.prototype.hasOwnProperty.call(env, name)) {
      delete env[name]
      removed.push(name)
    }
  }
  return removed
}

module.exports = { REPO_LOCATION_GIT_ENV, scrubRepoLocationGitEnv }
