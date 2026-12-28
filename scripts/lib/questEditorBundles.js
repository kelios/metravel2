/**
 * scripts/lib/questEditorBundles.js
 * Бандлы квестов с правилами ответа — для сканов и синхронизации (#5265).
 *
 * Пара к `lib/questBundles.js`: там публичная мета без ключей, здесь — она же
 * плюс `answer_pattern` из staff-списка шагов под сессией QA104. Скрипту, который
 * читает `answer_pattern` с сервера, нужен этот модуль: публичный бандл ключей не
 * даёт, и скан по нему отчитался бы «нарушений нет», ничего не проверив.
 * Отказ доступа, негодное правило или разошедшийся состав шагов — исключение на
 * первом же квесте. Проверки источника — `lib/questTranslation/editorSource.js`.
 */

const { ExpectedFailureError } = require('./cli-contract')
const { createApi, resolveToken } = require('./questTranslation/api')
const { targetPolicy } = require('./metravel-token')

/** Флаг `--token` для CLI-спеки: на проде сессию берёт resolver QA104, локальному стеку токен передают явно. */
const EDITOR_TOKEN_FLAG = Object.freeze({ token: { type: 'string', valueName: 'a token' } })
const EDITOR_TOKEN_USAGE = '  --token <token>       токен QA104 для правил ответа; на проде не нужен (сессия: node scripts/get-quest-token.js)'

// Один клиент на прогон: иначе проверка личности токена повторялась бы на каждом квесте.
const clients = new Map()
function editorApi(apiUrl, { token = null, testFixture } = {}) {
  // Тест без фикстуры ушёл бы на прод с настоящим staff-токеном этой машины.
  if (process.env.JEST_WORKER_ID && !testFixture) throw new ExpectedFailureError('редакторский источник в тестах работает только с testFixture')
  const key = `${apiUrl}\n${token || ''}`
  if (testFixture || !clients.has(key)) {
    const target = targetPolicy(apiUrl, testFixture)
    const resolved = target.local || testFixture ? token : resolveToken(token)
    clients.set(key, createApi({ apiUrl: target.origin, token: resolved, testFixture }))
  }
  return clients.get(key)
}

/**
 * Один квест или весь каталог. `confirm: true` — перед записью по этим данным:
 * источник читается дважды и сверяется (см. `readEditorQuestSource`).
 */
async function fetchEditorQuestBundles(apiUrl, questId, { confirm = false, ...access } = {}) {
  const api = editorApi(apiUrl, access)
  const ids = questId ? [questId] : (await api.getCatalog()).map((quest) => quest.quest_id).filter(Boolean)
  const bundles = []
  for (const id of ids) bundles.push(await api.getEditorBundle(id, { confirm }))
  return bundles
}

const HIDDEN_RULE_VALUE = '[скрыто]'

/** Копии находок без текста принятых ответов: отчёт по staff-источнику называет шаг, а не ключ. */
function hideRuleValues(findings, fields) {
  return findings.map((finding) => ({
    ...finding,
    ...Object.fromEntries(fields.filter((field) => finding[field] != null).map((field) => [field, HIDDEN_RULE_VALUE])),
  }))
}

module.exports = { EDITOR_TOKEN_FLAG, EDITOR_TOKEN_USAGE, HIDDEN_RULE_VALUE, fetchEditorQuestBundles, hideRuleValues }
