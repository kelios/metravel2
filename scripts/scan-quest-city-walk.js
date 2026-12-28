#!/usr/bin/env node
/**
 * Скан глубины историй квеста ДО публикации — класс
 * QUEST-CITY-LANDING-VALUE-001 (`docs/PROBLEM_MEMORY.md`, #1998).
 *
 * Две страницы квеста собираются из одного поля `steps[].story`, и публикация прода
 * меряет обе тем же кодом, что и этот скан:
 *
 * - детальная `/quests/<город>/<quest_id>` публикует ДАЙДЖЕСТ каждой точки —
 *   первые предложения рассказа (`utils/questStoryText.js`: 2 предложения /
 *   60 слов) — и обязана нести не меньше `MIN_QUEST_PAGE_WORDS` слов прозы
 *   (#1930);
 * - посадочная города `/quests/<город>` публикует ХВОСТ рассказа после
 *   дайджеста (`utils/questCityWalk.js`) — ровно то, чего на детальной нет.
 *   Нет хвоста — нет заметок о местах (#1569); одна-две заметки страницу тоже
 *   не спасают: тот же порог #1930 снимает с выдачи и такой город.
 *
 * Партия 19.09.2026 писалась историями в 1–2 предложения (6–42 слова):
 * дайджест забирал их целиком, хвост оставался пустым, и 20.09.2026
 * `./build-prod.sh prod` упал на 15 городах, а после хотфикса #1569 20
 * посадочных и 2 детальные ушли под `noindex, follow`. Ни один скан семейства
 * `scan-quest-*` объём story не мерил, поэтому партия дошла до сборки прода —
 * первого места, где это стало видно. Этот скан закрывает разрыв на этапе
 * публикации: без сети, без 15-минутной сборки, по одному data-файлу. Тот же
 * скан гоняет `check:fast` (`scripts/run-fast-scope-checks.js`) по каждому
 * изменённому `scripts/*-quest-data.js` с baseline ниже.
 *
 * Что меряется по одному квесту — слова прозы ОБЕИХ страниц, собранных той же
 * SSR-проекцией публикации (`scripts/lib/questWebProjection.js`), которая
 * рендерит их на проде, для города, где этот квест единственный (ровно случай
 * новой партии; в городе с другими квестами посадочная считается по всем им и
 * порог берёт легче):
 * - `cityWords` — посадочная города, где собственный текст города — это заметки
 *   о местах (`places`, они же хвосты историй);
 * - `detailWords` — детальная страница.
 * Слова считаются так же, как их считает гейт индексации проекции
 * (`publicPageText` → `countWords`): подписи ссылок не в счёт.
 *
 * Обе цифры заведомо НЕ ВЫШЕ публикационных, и это осознанный перекос гейта в
 * сторону «допиши»: до заливки каталога ещё нет, поэтому в замер не входят факт
 * «Время: примерно …» (длительность знает карточка каталога,
 * `QuestBundleSerializer` её не отдаёт), соседние квесты и города, страна и
 * статьи путешественников. Ни одна из этих строк не зависит от `story`, автором
 * квеста не пишется и на проде только прибавляет слов.
 * Чего скан НЕ меряет вовсе: долю собственной лексики уровня (#1930, ≥ 30%) —
 * она относительна набору страниц и считается только по всему каталогу на
 * сборке.
 *
 * Квест не проходит, когда любая из двух страниц ниже `MIN_QUEST_PAGE_WORDS`.
 * Лечится не порогом, а текстом: не меньше четырёх предложений на точку —
 * первые два (до 60 слов) описывают объект для детальной, следующие — факты о
 * месте для города: без обращения к игроку, без вопроса и без слов ответа своей
 * и соседних точек, иначе хвост их отфильтрует и заметки не будет.
 *
 *   node scripts/scan-quest-city-walk.js --source=scripts/<city>-quest-data.js
 *   node scripts/scan-quest-city-walk.js --source=… --baseline=scripts/quest-city-walk-baseline.json
 *   node scripts/scan-quest-city-walk.js --quest-id=tartu-bridge-wish
 *   node scripts/scan-quest-city-walk.js                     # весь прод
 *   node scripts/scan-quest-city-walk.js --update-baseline   # переписать baseline
 *   node scripts/scan-quest-city-walk.js --json
 *
 * Exit code 1, если хотя бы один квест выборки вне baseline не берёт порог.
 */

const path = require('path')

const { loadLocalBundles } = require('./lib/questBundles')
const { EDITOR_TOKEN_FLAG, EDITOR_TOKEN_USAGE, fetchEditorQuestBundles } = require('./lib/questEditorBundles')
const { MIN_QUEST_PAGE_WORDS, countWords } = require('./lib/questPageDepth')
const { getQuestSteps } = require('../utils/questStoryText')
const { buildQuestCityWalkModel } = require('../utils/questCityWalk')
// Baseline — общий с другими аудит-сканами квестов механизм (#1450, #1488).
const { loadBaseline, localQuestDataFiles, splitByBaseline, writeBaseline } = require('./lib/scanBaseline')
const { QUEST_DATA_FILE_PATTERN } = require('./scan-quest-answer-reachability')
const {
  parseCliArgs,
  parseCliTokens,
  requireNonEmptySelection,
  requireNoBatchFailures,
  runCli,
} = require('./lib/cli-contract')

const DEFAULT_API = process.env.METRAVEL_API_URL || 'https://metravel.by'

/**
 * SSR-проекция тянет за собой каталоги i18n и весь свой граф модулей, а этот
 * файл читает и `run-fast-scope-checks.js` — ради одного пути к baseline.
 * Поэтому проекция подключается при первом замере, а не при загрузке модуля.
 */
let projectionModules = null
function projection() {
  if (!projectionModules) {
    const { buildQuestWebProjection, publicPageText } = require('./lib/questWebProjection')
    const { loadSsgCatalogs } = require('../i18n/babel-inline-plugin')
    projectionModules = {
      buildQuestWebProjection,
      publicPageText,
      catalogs: loadSsgCatalogs(path.resolve(__dirname, '..')).catalogs,
    }
  }
  return projectionModules
}

/**
 * Числовой `city_id` выдаёт бэкенд при заливке, а группировка каталога без него
 * посадочную не построит вовсе. В текст страницы идентификатор не попадает — он
 * адресует её (`/quests/<id>`), — поэтому для замера берётся заглушка.
 */
const CITY_ID_PLACEHOLDER = '1'

/**
 * Проекция публикации fail-closed: уровень (детальные, посадочные городов), где
 * ни одна страница не берёт порог, она не публикует вовсе, а не меряет. Замер же
 * нужен именно для тонкого квеста, поэтому рядом с ним в каталоге стоит
 * заведомо полный квест-компаньон в другом городе, далеко от измеряемого
 * (соседним городом он не станет) и без страны. На страницы измеряемого квеста он не
 * попадает, а слова считаются по каждой странице отдельно.
 */
const COMPANION_CITY_ID = '2'
const COMPANION_QUEST_ID = 'scan-quest-city-walk-companion'

function companionProse(seed) {
  let state = seed
  return Array.from({ length: 5 }, () => Array.from({ length: 18 }, () => {
    let word = ''
    for (let character = 0; character < 8; character += 1) {
      state = (state * 48271) % 2147483647
      word += String.fromCharCode(97 + (state % 26))
    }
    return word
  }).join(' ') + '.').join(' ')
}

function companionBundle() {
  return {
    quest_id: COMPANION_QUEST_ID,
    title: 'Компаньон замера',
    city: { name: 'Компаньон' },
    intro: { story: 'Приглашение на прогулку по старому городу.', location: 'Площадь' },
    steps: Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      title: `Место ${index + 1}`,
      location: `Улица ${index + 1}`,
      story: companionProse(100003 + index * 7103),
      task: 'Посчитайте необычные резные листья на боковой стороне скамейки.',
      hint: 'Подсказка скрывается на обратной стороне старого городского знака.',
      answer_pattern: { type: 'text', value: 'секретная последовательность' },
      order: index,
      point_role: 'required',
    })),
  }
}

/** Приватный снимок публикации из одного измеряемого квеста и компаньона, только RU. */
function scanSnapshot(quest, bundle) {
  // Координаты нужны строке витрины проекции; компаньон стоит на другом конце
  // света, дальше радиуса «соседних городов».
  const companion = { id: 2, quest_id: COMPANION_QUEST_ID, city_id: COMPANION_CITY_ID, city_name: 'Компаньон',
    title: 'Компаньон замера', points: 10, duration_min: null, lat: -60, lng: 170 }
  const record = (cityId, questId) => ({ city_id: Number(cityId), quest_slug: questId, source_revision: 'scan',
    locales: { ru: { content_revision: 'scan', published: true, complete: true } } })
  return {
    schema_version: 2,
    source_snapshot: { quests: [record(quest.city_id, quest.quest_id), record(COMPANION_CITY_ID, COMPANION_QUEST_ID)] },
    catalog: [quest, companion],
    bundles: { ru: {
      [`${quest.city_id}/${quest.quest_id}`]: bundle,
      [`${COMPANION_CITY_ID}/${COMPANION_QUEST_ID}`]: companionBundle(),
    } },
    travel_links: [],
  }
}

/**
 * Baseline — квесты, лежавшие в репозитории тоньше порога до появления гейта
 * (замер 21.09.2026: 11 квестов в 11 локальных data-файлах, в основном детские
 * с короткими историями). Их истории — редакционная
 * работа своих карточек, и `check:fast` не должен краснеть тому, кто правит в
 * таком файле одну строку. Новый тонкий квест baseline не покрывает и валит
 * гейт сразу. Ключ — `quest_id`: правка текста историю не «теряет».
 */
const BASELINE_PATH = 'scripts/quest-city-walk-baseline.json'
const BASELINE_CONTRACT_VERSION = 1
const findingKeys = (finding) => [finding.quest_id]

// ===================== Замер =====================

/** Карточка каталога, какой её видит публикация, — собранная из бандла. */
function catalogQuestOf(bundle, steps) {
  return {
    quest_id: String(bundle?.quest_id || '').trim(),
    title: String(bundle?.title || '').trim(),
    city_name: String(bundle?.city?.name || bundle?.city_name || '').trim(),
    points: steps.length,
    // Длительность живёт в карточке каталога: бандл её не отдаёт ни с прода
    // (`QuestBundleSerializer`), ни из data-файла (`loadLocalBundles` держит
    // форму API), поэтому замер идёт без неё — см. перекос гейта в шапке файла.
    // Поле читается тем же выражением, что и у проекции: начнёт приходить —
    // подтянется само, а расходиться двум меркам тут нельзя.
    duration_min: bundle?.duration_min ?? null,
  }
}

/**
 * Обе страницы квеста — тем же путём, каким их публикует и меряет SSR-проекция
 * (`scripts/lib/questWebProjection.js` → `questPageDepth.js`), для города из
 * одного этого квеста: слова прозы посадочной и детальной в той мере, в какой
 * их считает гейт индексации (подписи ссылок не в счёт).
 */
function projectedPageWords(quest, bundle) {
  const { buildQuestWebProjection, publicPageText, catalogs } = projection()
  const catalogQuest = { ...quest, id: 1, city_id: CITY_ID_PLACEHOLDER, lat: 0, lng: 0 }
  // Форма API отдаёт шаги строкой JSON; проекция принимает уже разобранный массив.
  const projectedBundle = { ...bundle, steps: getQuestSteps(bundle) }
  const { pages } = buildQuestWebProjection(scanSnapshot(catalogQuest, projectedBundle), catalogs)
  const words = (kind) => {
    const page = pages.find((entry) => entry.kind === kind && entry.locale === 'ru'
      && (kind === 'city' ? entry.city_ids.includes(CITY_ID_PLACEHOLDER) : entry.quest_slug === quest.quest_id))
    return page ? countWords(publicPageText(page.page)) : 0
  }
  return { cityWords: words('city'), detailWords: words('detail') }
}

/** Почему посадочной города не хватило слов — объём лечится только текстом точек. */
function cityGapReason(places, steps) {
  if (steps === 0) return 'у квеста нет точек'
  if (places === 0) {
    return `ни одна из ${steps} точек не оставляет хвоста после дайджеста — публиковать сверх шаблона нечего`
  }
  return `заметок о местах ${places} из ${steps} точек`
}

function inspectQuest(bundle) {
  const steps = getQuestSteps(bundle)
  const quest = catalogQuestOf(bundle, steps)
  const walk = buildQuestCityWalkModel([{ ...quest, city_id: CITY_ID_PLACEHOLDER }], new Map([[quest.quest_id, bundle]]))
  const walkSentences = walk.places.reduce((sum, place) => sum + place.sentences.length, 0)

  const issues = []
  let cityWords = 0
  let detailWords = 0
  if (quest.quest_id) {
    try {
      ({ cityWords, detailWords } = projectedPageWords(quest, bundle))
    } catch (error) {
      // Проекция отказывает целиком (например, раскрытое задание в прозе) —
      // это дефект квеста, а не тонкая история: называем причину как есть.
      issues.push(`SSR-проекция отказала: ${error instanceof Error ? error.message : error}`)
    }
  }
  if (!quest.quest_id) {
    // Без `quest_id` каталог не строит группу города вовсе (`questRouteKey`), и
    // нулевая посадочная здесь — не про истории: автора нельзя слать
    // переписывать точки, когда не хватает идентификатора.
    issues.push('у квеста нет quest_id — посадочная города без него не собирается')
  } else if (cityWords < MIN_QUEST_PAGE_WORDS) {
    issues.push(
      `${cityWords} слов прозы на посадочной города, порог ${MIN_QUEST_PAGE_WORDS}` +
        ` — ${cityGapReason(walk.places.length, steps.length)}`,
    )
  }
  if (quest.quest_id && detailWords < MIN_QUEST_PAGE_WORDS) {
    issues.push(`${detailWords} слов прозы на детальной странице, порог ${MIN_QUEST_PAGE_WORDS}`)
  }

  return {
    quest_id: quest.quest_id,
    quest_db_id: bundle?.id ?? null,
    title: quest.title,
    steps: steps.length,
    places: walk.places.length,
    otherPlaces: walk.otherPlaces.length,
    walkSentences,
    cityWords,
    detailWords,
    minWords: MIN_QUEST_PAGE_WORDS,
    issues,
  }
}

function scanQuests(bundles) {
  const results = (Array.isArray(bundles) ? bundles : []).map((bundle) => inspectQuest(bundle))
  return { results, findings: results.filter((result) => result.issues.length > 0) }
}

/**
 * Перезапись baseline по всем локальным данным квестов — единственный способ его
 * пополнить. Снимается по файлам в РАБОЧЕМ ДЕРЕВЕ, поэтому обновлять его надо на
 * дереве без чужих незавершённых правок: иначе чужой тонкий квест уедет в файл
 * как принятое исключение и перестанет ронять гейт молча.
 */
function updateBaseline(rootDir) {
  const known = {}
  let total = 0
  for (const file of localQuestDataFiles(rootDir, QUEST_DATA_FILE_PATTERN)) {
    const { findings } = scanQuests(loadLocalBundles(file, null))
    if (!findings.length) continue
    known[file] = findings.map((finding) => finding.quest_id).sort()
    total += findings.length
  }
  const baselinePath = path.join(rootDir, BASELINE_PATH)
  writeBaseline(baselinePath, {
    contractVersion: BASELINE_CONTRACT_VERSION,
    note: 'Квесты, лежавшие в репозитории тоньше порога глубины историй (посадочная города из одного '
      + 'квеста или детальная < 300 слов прозы) до появления гейта #1998. Их истории — редакционная '
      + 'работа своих карточек; новый тонкий квест baseline не покрывает. Снимается по файлам данных '
      + 'в РАБОЧЕМ ДЕРЕВЕ, поэтому обновлять надо на дереве без чужих незавершённых правок. '
      + 'Обновлять: npm run quest:scan-city-walk:baseline',
    known,
  })
  return { baselinePath, files: Object.keys(known).length, total }
}

// ===================== CLI =====================

const USAGE = `Скан глубины историй квеста: слова посадочной города и детальной — QUEST-CITY-LANDING-VALUE-001

Usage:
  node scripts/scan-quest-city-walk.js [--quest-id <id>] [--source <file>] [--baseline <file>] [--update-baseline] [--api-url <url>] [--token <token>] [--json]

Options:
  --quest-id <id>       один квест вместо всего корпуса
  --source <file>       локальный data-файл вместо прода
  --baseline <file>     вычесть квесты, тонкие до появления гейта (только с --source)
  --update-baseline     переписать ${BASELINE_PATH} по всем локальным данным
  --api-url <url>       адрес прода (по умолчанию METRAVEL_API_URL или https://metravel.by)
${EDITOR_TOKEN_USAGE}
  --json                machine-readable результат на stdout
  --help, -h            напечатать эту справку и выйти`

const CLI_SPEC = {
  name: 'scan-quest-city-walk',
  usage: USAGE,
  selection: 'quests',
  flags: {
    'api-url': { type: 'string', default: DEFAULT_API, stripTrailingSlash: true },
    ...EDITOR_TOKEN_FLAG,
    'quest-id': { type: 'string' },
    source: { type: 'string' },
    baseline: { type: 'string' },
    'update-baseline': { type: 'boolean' },
    json: { type: 'boolean' },
  },
}

const parseArgs = (tokens) => parseCliTokens(tokens, CLI_SPEC)

function formatResult(result) {
  const mark = result.issues.length ? '❌' : '✅'
  const lines = [
    `  ${mark} ${result.quest_id} — точек ${result.steps}, заметок для города ${result.places}` +
      ` (${result.walkSentences} предл.), посадочная ${result.cityWords} слов,` +
      ` детальная ${result.detailWords} слов (порог ${result.minWords})`,
  ]
  for (const issue of result.issues) lines.push(`       - ${issue}`)
  return lines.join('\n')
}

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)

  if (args.updateBaseline) {
    const result = updateBaseline(process.cwd())
    console.log(`Baseline перезаписан: ${BASELINE_PATH} — ${result.total} квестов в ${result.files} файлах.`)
    return
  }

  const bundles = requireNonEmptySelection(
    args.source
      ? loadLocalBundles(args.source, args.questId)
      : await fetchEditorQuestBundles(args.apiUrl, args.questId, { token: args.token }),
    {
      what: 'квестов',
      source: args.source || args.apiUrl,
      hint: 'проверь --source / --quest-id / --api-url',
    },
  )

  const source = args.source || args.apiUrl
  const { results, findings: scanned } = scanQuests(bundles)
  // Baseline применим только к локальному файлу: на проде исключений нет — там
  // тонкий квест это тонкая страница в выдаче, а не решение автора.
  const { fresh: findings, known: knownFindings } = args.source && args.baseline
    ? splitByBaseline(
        scanned,
        loadBaseline(path.resolve(process.cwd(), args.baseline), BASELINE_CONTRACT_VERSION).known?.[args.source],
        findingKeys,
      )
    : { fresh: scanned, known: [] }

  if (args.json) {
    console.log(JSON.stringify(
      { source, quests: results.length, minWords: MIN_QUEST_PAGE_WORDS, findings, knownFindings, results },
      null,
      2,
    ))
  } else {
    console.log(`Скан глубины историй квестов: ${source} — ${results.length} квестов`)
    for (const result of results) console.log(formatResult(result))
    if (knownFindings.length) {
      console.log(`\nУчтено baseline (тонкие до появления гейта): ${knownFindings.map((f) => f.quest_id).join(', ')}`)
    }
    if (findings.length) {
      console.log(`\nКвестов ниже порога: ${findings.length} из ${results.length} — дописать story точек (≥ 4 предложения: два для дайджеста, дальше факты о месте без обращения к игроку и без слов ответа).`)
    } else if (knownFindings.length) {
      console.log('\nНовых квестов ниже порога нет; тонкие до появления гейта учтены baseline.')
    } else {
      console.log('\nВсе квесты выборки берут порог: и посадочная города, и детальная не тоньше порога.')
    }
  }

  requireNoBatchFailures(findings.length, {
    total: results.length,
    message: `квестов, чья посадочная города или детальная тоньше порога: ${findings.length}`,
  })
}

module.exports = {
  main,
  BASELINE_CONTRACT_VERSION,
  BASELINE_PATH,
  CITY_ID_PLACEHOLDER,
  CLI_SPEC,
  USAGE,
  catalogQuestOf,
  projectedPageWords,
  findingKeys,
  inspectQuest,
  parseArgs,
  scanQuests,
  updateBaseline,
}

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}
