#!/usr/bin/env node
/**
 * Все гейты data-файла квеста одним прогоном и одним кодом выхода.
 *
 *   npm run quest:gates -- --source=.codex-temp/quests-plan/<city>/<quest_id>-quest-data.js
 *   npm run quest:gates -- --source=scripts/<city>-quest-data.js --max-route-m=3500 --max-leg-m=1000
 *   npm run quest:gates -- --source=<file> --offline     # без сети: без prod-drift и alias против прода
 *
 * Выход 0 — все гейты зелёные, 1 — хотя бы один красный, 2 — неверный вызов.
 *
 * Зачем отдельный скрипт. До него фактическим конвейером волн был
 * `.codex-temp/quests-plan/gates.sh` — gitignored, о нём не знал скилл, а
 * половина `scripts/scan-quest-*.js` не была подключена никуда, кроме
 * `check:fast` по уже изменённому файлу в `scripts/` (ревью контент-агентов
 * 11.10.2026). Черновик квеста живёт в `.codex-temp/quests-plan/` (#2228:
 * недописанный файл в `scripts/` роняет общий pre-commit), поэтому до переноса
 * в `scripts/` его не проверял ни один трекаемый гейт.
 *
 * Состав:
 *   1. dry-run миграции (`migrate-quest-from-file.js --dry-run`);
 *   2. КАЖДЫЙ `scripts/scan-quest-*.js` с `--source=` и теми же baseline, что
 *      у `check:fast` (список берётся с диска: новый скан входит сам и падает
 *      красным, если не умеет `--source`); сканы прода из `PROD_ONLY_SCANS`
 *      сюда не входят — их запускают после публикации;
 *   3. геометрия маршрута `quest-geocheck.js --route-only`: крюки (другой
 *      порядок точек между стартом и финалом короче) и бюджет длины по типу
 *      маршрута — пеший ≤4 км суммой перегонов, перегон ≤1,2 км; тропа
 *      (`hiking`/`mountain`) ≤10 км и ≤5 км; `roadtrip`/`bike` — без бюджета.
 *      Проверенное пешей маршрутизацией исключение (крюк по прямым, которого
 *      нет на улицах из-за реки) — строка в `scripts/quest-route-allow.json`;
 *   4. запрещённые по Беларуси источники (`scan-content-sources.js`);
 *   5. проверки этого файла:
 *      - самоутечка: вариант ответа целым словом стоит в title/location/task/
 *        hint/story своего шага или в story соседних (scan-quest-hint-leak
 *        story не читает — кейс «силуэты», хорватская серия 31.08.2026);
 *      - доля проверяемых: ≥6 обязательных шагов с проверяемым ответом и ≤3
 *        `any_text` среди обязательных; пол точек 8 (детские 6/7) — урок
 *        зимней волны 11.10.2026, где авторы без порога сдавали 2–4 проверяемых.
 *        Решение владельца оставить квест исключением — строка в
 *        `scripts/quest-share-allow.json` с замером (#3787);
 *      - короткий ответ-подстрока: словарный вариант из 3–4 букв сидит внутри
 *        чужого слова (не его словоформы) в тексте, который скан утечек читает
 *        подстрокой («лев» в «слева», «две» в «Медвешчак»), и число из 3–4
 *        цифр внутри чужого числа («120» в «1200 м»): словарный вариант скан
 *        сравнивает подстрокой и для чисел;
 *      - alias города (#2209, #2211): новый квест не меняет alias уже
 *        опубликованного города, новый город не занимает чужой alias из
 *        sitemap, многословный город получает alias из всех слов имени.
 */

const fs = require('fs')
const { createHash } = require('node:crypto')
const path = require('path')
const { spawnSync } = require('child_process')

const { fetchQuestCatalog, fetchQuestBundles } = require('./lib/questBundles')
const { fetchJson } = require('./lib/fetchJson')
const { getQuestIntro, getQuestSteps } = require('../utils/questStoryText')
const { enabledQuestTags, normalizeQuestTags } = require('../utils/questTags')
const { haversineMeters } = require('./quest-geocheck')
require('./lib/prodLoadGate')
const {
  parseCliArgs,
  UsageError,
  parseCliTokens,
  requireNoBatchFailures,
  requireNonEmptySelection,
  runCli,
} = require('./lib/cli-contract')
const { normalizeAnswer } = require('./lib/questAnswerNormalize')
const { loadBaseline } = require('./lib/scanBaseline')
const { buildQuestCityAliasMap } = require('../utils/questCityAlias')

const SCRIPTS_DIR = __dirname
const DEFAULT_API = process.env.METRAVEL_API_URL || 'https://metravel.by'
const USER_AGENT = 'metravel-quest-gates/1.0 (+https://metravel.by)'

const MIN_CHECKABLE = 6
const MAX_FREE_TEXT = 3
// Скан утечек сравнивает словарь подстрокой от 3 знаков (`MIN_VALUE_LENGTH` в
// scan-quest-hint-leak.js); чем короче слово, тем чаще оно сидит в чужих словах.
const SHORT_VARIANT_MIN = 3
const SHORT_VARIANT_MAX = 4
const CHECKABLE_TYPES = new Set(['exact', 'exact_any', 'range', 'approx'])

/** Пол точек по тиру: взрослые и подростки 8, детские 5-7 — 6, 8-10 — 7. */
function pointFloor(tags) {
  if (tags.includes('age-5-7')) return 6
  if (tags.includes('age-8-10')) return 7
  return 8
}

/** Дополнительные аргументы сканов — те же baseline и allow-файлы, что у `check:fast`. */
function scanExtraArgs() {
  return {
    'scan-quest-answer-reachability.js': [`--baseline=${require('./scan-quest-answer-reachability').BASELINE_PATH}`],
    'scan-quest-compound-spelling-gap.js': [`--baseline=${require('./scan-quest-compound-spelling-gap').BASELINE_PATH}`],
    'scan-quest-hint-leak.js': [`--baseline=${require('./scan-quest-hint-leak').BASELINE_PATH}`],
    'scan-quest-surface-answer.js': [`--baseline=${require('./scan-quest-surface-answer').BASELINE_PATH}`],
    'scan-quest-point-roles.js': [`--baseline=${require('./scan-quest-point-roles').BASELINE_PATH}`],
    'scan-quest-anytext-minlen.js': [`--allow-file=${require('./scan-quest-anytext-minlen').ALLOW_PATH}`],
    'scan-quest-city-walk.js': [`--baseline=${require('./scan-quest-city-walk').BASELINE_PATH}`],
    'scan-quest-story-thread.js': [`--baseline=${require('./scan-quest-story-thread').BASELINE_PATH}`],
    'scan-quest-step-numbering.js': [`--allow-file=${require('./scan-quest-step-numbering').ALLOW_PATH}`],
  }
}

/** Сканы, которым нужна сеть: с `--offline` они пропускаются, а не зеленеют молча. */
const NETWORK_SCANS = new Set(['scan-quest-prod-drift.js'])

/**
 * Сканы опубликованного каталога, а не data-файла: читают прод, `--source` не
 * принимают и в гейты черновика не входят — до публикации им проверять нечего.
 * Значение — их место в конвейере. Скан попадает сюда только осознанно: без
 * записи он идёт с `--source` и красит `quest:gates` у каждого черновика
 * (так #3186 остановил заливку волн F3 и R3).
 */
const PROD_ONLY_SCANS = new Map([
  ['scan-quest-media-gaps.js', 'после публикации партии: npm run quest:scan-media-gaps -- --quest-id=<ids>'],
])

/** Команды внешних гейтов в порядке прогона. */
function buildCommands(source, { offline = false, routeArgs = [], scanFiles } = {}) {
  const files = (scanFiles || fs.readdirSync(SCRIPTS_DIR).filter((f) => /^scan-quest-.+\.js$/.test(f)).sort())
    .filter((f) => !PROD_ONLY_SCANS.has(f))
  const extra = scanExtraArgs()
  const commands = [
    { name: 'migrate --dry-run', args: ['scripts/migrate-quest-from-file.js', `--source-file=${source}`, '--dry-run'] },
  ]
  for (const file of files) {
    const name = file.replace(/\.js$/, '')
    if (offline && NETWORK_SCANS.has(file)) {
      commands.push({ name, skip: 'нужна сеть (--offline)' })
      continue
    }
    commands.push({ name, args: [`scripts/${file}`, `--source=${source}`, ...(extra[file] || [])] })
  }
  commands.push({ name: 'scan-content-sources', args: ['scripts/scan-content-sources.js', source] })
  commands.push({
    name: 'geocheck --route-only',
    args: ['scripts/quest-geocheck.js', `--source-file=${source}`, '--route-only', '--json', ...routeArgs],
    parse: 'route',
  })
  return commands
}

// ===================== Проверки по тексту квеста =====================

// Нормализация та же, по которой засчитывает ответ рантайм и сравнивает скан
// утечек (ё/і/э, пунктуация); дефис и тире — граница слова, а не склейка, чтобы
// «Санкт-Петербург» в тексте совпал с вариантом «санкт петербург».
const normText = (text) =>
  normalizeAnswer(String(text ?? '').replace(/[-–—]/g, ' '))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

function parsePatternValue(value) {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

/** Варианты ответа как строки; для `range`/`approx` — пусто (их ловит `rangeBounds`). */
function answerVariants(pattern) {
  if (!pattern) return []
  if (pattern.type === 'exact') return [String(pattern.value ?? '')].filter(Boolean)
  if (pattern.type === 'exact_any') {
    const list = parsePatternValue(pattern.value)
    return (Array.isArray(list) ? list : [list]).map(String).filter(Boolean)
  }
  return []
}

function rangeBounds(pattern) {
  if (!pattern || pattern.type !== 'range') return null
  const v = parsePatternValue(pattern.value)
  const min = Number(v?.min)
  const max = Number(v?.max)
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
}

const tagsOf = (quest) => (Array.isArray(quest?.meta?.tags) ? quest.meta.tags.map(String) : [])
const isOptional = (step) => step.point_role === 'optional' || step.answer_pattern?.type === 'any'
const numberedSteps = (quest) => (quest.steps || []).filter((s) => s && !s.is_intro)

const OWN_FIELDS = ['title', 'location', 'task', 'hint', 'story']

/**
 * Самоутечка: вариант ответа целым словом (не подстрокой) в тексте своего шага
 * или в story соседнего. Целое слово, а не подстрока — иначе «лев» в «слева»
 * давал бы ложную находку, и гейт выключили бы первым же прогоном.
 */
function checkSelfLeak(quest) {
  const steps = numberedSteps(quest)
  const findings = []
  steps.forEach((step, index) => {
    const pattern = step.answer_pattern
    // В отчёт — вариант как он записан в data-файле, сравнение — по нормализованному.
    const variants = answerVariants(pattern).map((raw) => ({ raw, norm: normText(raw) })).filter((v) => v.norm)
    const bounds = rangeBounds(pattern)
    if (!variants.length && !bounds) return
    const surfaces = OWN_FIELDS.map((field) => ({ where: field, text: step[field] }))
    for (const neighbour of [steps[index - 1], steps[index + 1]]) {
      if (neighbour) surfaces.push({ where: `story шага ${neighbour.step_id}`, text: neighbour.story })
    }
    for (const { where, text } of surfaces) {
      const hay = ` ${normText(text)} `
      if (hay.trim() === '') continue
      for (const v of variants) {
        if (hay.includes(` ${v.norm} `)) findings.push({ step_id: step.step_id, where, answer: v.raw })
      }
      if (bounds && OWN_FIELDS.includes(where)) {
        // Числа — по сырому тексту и границе цифр, как в скане: нормализация
        // склеила бы «8-9» в «89».
        for (const token of String(text ?? '').match(/\d+/g) || []) {
          if (Number(token) >= bounds.min && Number(token) <= bounds.max) {
            findings.push({ step_id: step.step_id, where, answer: token })
          }
        }
      }
    }
  })
  return findings
}

const SHARE_ALLOW_PATH = 'scripts/quest-share-allow.json'
const SHARE_ALLOW_CONTRACT_VERSION = 1
const SHARE_VERDICT_LABELS = { exception: 'исключение владельца', unpublished: 'снят владельцем', history: 'запись для истории' }

/**
 * Решения владельца по доле (#3787): `quest_id` → вердикт с карточкой, датой и
 * замером на момент решения. Нет файла или он битый — гейт работает без
 * исключений, как до #3787, и говорит об этом, а не молчит.
 */
function loadShareAllow(allowPath = SHARE_ALLOW_PATH, warn = console.warn) {
  try {
    return loadBaseline(path.resolve(process.cwd(), allowPath), SHARE_ALLOW_CONTRACT_VERSION).known || {}
  } catch (error) {
    warn(`quest-gates: исключения доли не прочитаны (${error.message}) — доля проверяется без исключений`)
    return {}
  }
}

/** Чем квест хуже замера из записи — по тем нарушениям, что есть сейчас. */
function shareRegressions(now, measured) {
  const fields = ['steps', 'checkable', 'freeText']
  if (!measured || fields.some((field) => !Number.isFinite(measured[field]))) return ['в записи исключения нет замера steps/checkable/freeText']
  const worse = []
  if (now.belowFloor && now.steps < measured.steps) worse.push(`точек ${now.steps} < замера ${measured.steps}`)
  if (now.lowCheckable && now.checkable < measured.checkable) worse.push(`проверяемых ${now.checkable} < замера ${measured.checkable}`)
  if (now.highFreeText && now.freeText > measured.freeText) worse.push(`any_text ${now.freeText} > замера ${measured.freeText}`)
  return worse
}

/**
 * Доля проверяемых и пол точек (урок зимней волны 11.10.2026). Квест из
 * `allow` с нарушением не хуже записанного замера получает `exception` —
 * решение владельца, а не долг; хуже замера — `worse`, и гейт снова красный.
 */
function checkCheckableShare(quest, allow = {}) {
  const tags = tagsOf(quest)
  const steps = numberedSteps(quest)
  const required = steps.filter((s) => !isOptional(s))
  const checkable = required.filter((s) => CHECKABLE_TYPES.has(s.answer_pattern?.type)).length
  const freeText = required.filter((s) => s.answer_pattern?.type === 'any_text').length
  const floor = pointFloor(tags)
  const kids = tags.includes('kids')
  const belowFloor = steps.length < floor
  const lowCheckable = !kids && checkable < MIN_CHECKABLE
  const highFreeText = !kids && freeText > MAX_FREE_TEXT
  const problems = []
  if (belowFloor) problems.push(`точек ${steps.length} < ${floor}: запас якорей меньше пола — это статья, не квест`)
  if (lowCheckable) problems.push(`проверяемых обязательных шагов ${checkable} < ${MIN_CHECKABLE}`)
  if (highFreeText) problems.push(`any_text среди обязательных ${freeText} > ${MAX_FREE_TEXT}`)
  const entry = problems.length ? allow[quest.quest_id] : undefined
  const worse = entry
    ? shareRegressions({ steps: steps.length, checkable, freeText, belowFloor, lowCheckable, highFreeText }, entry.measured)
    : []
  const exception = entry && worse.length === 0 ? entry : null
  return { steps: steps.length, required: required.length, checkable, freeText, floor, kids, problems, exception, worse }
}

/** Строка отчёта гейта доли: зелёный, исключение владельца или FAIL. */
function describeShare(share) {
  if (share.problems.length === 0) {
    return { ok: true, detail: `точек ${share.steps}, проверяемых ${share.checkable}, any_text ${share.freeText}${share.kids ? ' (детский: доля не меряется)' : ''}` }
  }
  if (share.exception) {
    const { verdict, card, decided } = share.exception
    const label = SHARE_VERDICT_LABELS[verdict] || 'исключение владельца'
    return { ok: true, detail: `${label} (${card}, ${decided}): ${share.problems.join('; ')}` }
  }
  const regression = share.worse.length ? `хуже замера исключения: ${share.worse.join('; ')}; ` : ''
  return { ok: false, detail: `${regression}${share.problems.join('; ')}` }
}

/**
 * Короткий вариант ответа внутри чужого слова — мина для скана утечек, который
 * матчит словарь подстрокой. Поверхности те же, что у `scan-quest-hint-leak`:
 * интро и заголовок квеста — против ответов всех шагов, hint/location/title
 * шага — против его собственного ответа. Слово, которое НАЧИНАЕТСЯ с варианта
 * («вал» → «валом»), — настоящая словоформа ответа и настоящая утечка: её ловит
 * сам скан, здесь она не дублируется. У числа словоформ нет: «120» внутри
 * «1200» — мина, а не утечка, хотя скан её находит.
 */
function checkShortSubstring(quest) {
  const tokensOf = (text) => normText(text).split(' ').filter(Boolean)
  const shared = [{ where: 'quest.title', tokens: tokensOf(quest.title) }]
  if (quest.intro) for (const f of ['title', 'location', 'story', 'task']) shared.push({ where: `intro.${f}`, tokens: tokensOf(quest.intro[f]) })
  const findings = []
  for (const step of numberedSteps(quest)) {
    const own = ['hint', 'location', 'title'].map((f) => ({ where: `${step.step_id}.${f}`, tokens: tokensOf(step[f]) }))
    for (const raw of answerVariants(step.answer_pattern)) {
      const v = normText(raw)
      if (v.includes(' ') || v.length < SHORT_VARIANT_MIN || v.length > SHORT_VARIANT_MAX) continue
      const numeric = /^\d+$/.test(v)
      for (const { where, tokens } of [...shared, ...own]) {
        const host = tokens.find((t) => t !== v && (numeric || !t.startsWith(v)) && t.includes(v))
        if (host) findings.push({ step_id: step.step_id, answer: raw, where, host })
      }
    }
  }
  return findings
}

/** Сегменты `/quests/<alias>` из sitemap: только посадочные городов (один сегмент). */
function sitemapQuestAliases(xml) {
  const aliases = new Set()
  for (const m of String(xml).matchAll(/<loc>https?:\/\/[^<]*?\/quests\/([a-z0-9-]+)\/?<\/loc>/g)) aliases.add(m[1])
  return aliases
}

/**
 * Alias города (#2209). Фронт и бэк считают его одной эвристикой по quest_id
 * (`utils/questCityAlias.js` ↔ `quests/services/city_alias.py`), поэтому
 * прогноз для каталога «прод + этот квест» совпадает с тем, что опубликует
 * sitemap после заливки.
 */
function checkCityAlias(quest, catalog, sitemapAliases) {
  const cityName = String(quest?.city?.name || '').trim()
  const words = cityName.includes('(') ? [] : cityName.split(/[\s.\-–—_/,]+/).filter(Boolean)
  const problems = []
  const cityRows = catalog ? catalog.filter((q) => String(q.city_name || '').trim() === cityName) : []
  const cityId = cityRows[0]?.city_id != null ? String(cityRows[0].city_id) : '__new__'
  const rows = cityRows
    .filter((q) => q.quest_id !== quest.quest_id)
    .map((q) => ({ quest_id: q.quest_id, city_id: cityId, city_name: cityName }))
  rows.push({ quest_id: quest.quest_id, city_id: cityId, city_name: cityName })
  const predicted = buildQuestCityAliasMap(rows).get(cityId) || null

  if (!predicted) problems.push(`quest_id «${quest.quest_id}» не даёт alias городу «${cityName}»`)
  else if (cityRows.length) {
    const current = String(cityRows[0].city_alias || '').trim().toLowerCase()
    if (current && current !== predicted) problems.push(`квест меняет alias города «${cityName}»: /quests/${current} → /quests/${predicted}`)
    if (sitemapAliases && current && !sitemapAliases.has(current)) problems.push(`alias /quests/${current} города «${cityName}» нет в sitemap.xml`)
  } else {
    if (words.length >= 2 && !predicted.includes('-')) {
      problems.push(`многословный город «${cityName}» получит alias /quests/${predicted}: quest_id пишет каждое слово имени латиницей (veliky-novgorod-…, не veliky-…)`)
    }
    if (sitemapAliases && sitemapAliases.has(predicted)) problems.push(`alias /quests/${predicted} уже занят другим городом в sitemap.xml`)
  }
  return { cityName, predicted, existing: cityRows.length > 0, problems }
}

async function fetchSitemapAliases(apiUrl) {
  const response = await fetch(`${apiUrl.replace(/\/+$/, '')}/sitemap.xml`, { headers: { 'User-Agent': USER_AGENT } })
  if (!response.ok) throw new Error(`sitemap.xml: HTTP ${response.status}`)
  return sitemapQuestAliases(await response.text())
}

const ROUTE_ALLOW_PATH = 'scripts/quest-route-allow.json'
const ROUTE_ALLOW_CONTRACT_VERSION = 1
// Транспорт заявлен тегом — пешего бюджета у маршрута нет.
const TRANSPORT_TAGS = ['roadtrip', 'bike']
// Тропа — дневной поход: ≤10 км по прямым ≈ 12 км тропой, перегон до вершины
// или по ущелью ≤5 км. Городской бюджет 4 км / 1,2 км на тропе меряет не то.
const TRAIL_TAGS = ['hiking', 'mountain']
const TRAIL_BUDGET = { route_m: 10000, leg_m: 5000 }

/** Ключ `quest_id|order`, `quest_id|budget` или `quest_id|distance` → обоснование (вердикт пешей сверки). */
function loadRouteAllow(allowPath = ROUTE_ALLOW_PATH) {
  return loadBaseline(path.resolve(process.cwd(), allowPath), ROUTE_ALLOW_CONTRACT_VERSION).known || {}
}

function routeBudgetOf(quest, len) {
  const tags = tagsOf(quest)
  if (tags.some((t) => TRANSPORT_TAGS.includes(t))) return null
  if (tags.some((t) => TRAIL_TAGS.includes(t))) {
    const over = len.total_m > TRAIL_BUDGET.route_m || (len.max_leg?.m || 0) > TRAIL_BUDGET.leg_m
    return { over, route_m: TRAIL_BUDGET.route_m, leg_m: TRAIL_BUDGET.leg_m, kind: 'тропа' }
  }
  return { over: !!(len.over_route || len.over_leg), route_m: len.max_route_m, leg_m: len.max_leg_m, kind: 'пеший' }
}

/** Вердикт геометрии из JSON `quest-geocheck --route-only`: крюки и бюджет по типу маршрута. */
function evaluateRoute(report, quests, allow = loadRouteAllow()) {
  const problems = []
  for (const r of report.reports || []) {
    const quest = quests.find((q) => q.quest_id === r.quest_id)
    const route = r.route || {}
    if (route.backtracks?.length && !allow[`${r.quest_id}|order`]) {
      const gain = route.backtracks.reduce((sum, b) => sum + (b.gain_m || 0), 0)
      problems.push(`${r.quest_id}: крюков ${route.backtracks.length} (порядок ${(route.suggested_order || []).join('→')} короче на ~${gain} м по прямым)`)
    }
    const len = route.length
    const budget = len && routeBudgetOf(quest, len)
    if (budget?.over && !allow[`${r.quest_id}|budget`]) {
      problems.push(`${r.quest_id}: ${budget.kind} маршрут ${len.total_m} м (≤${budget.route_m}), max leg ${len.max_leg?.m} м (≤${budget.leg_m})`)
    }
  }
  return problems
}

// #5335: only explicit whole-route claims in the introductory text. Distances
// to a landmark or in a game task are not the length of the player's walk.
const DISTANCE_WORDS = {
  один: 1, одного: 1, одна: 1, одной: 1, два: 2, двух: 2, две: 2, три: 3, трех: 3,
  четыре: 4, четырех: 4, пять: 5, пяти: 5, шесть: 6, шести: 6, семь: 7, семи: 7,
  восемь: 8, восьми: 8, девять: 9, девяти: 9, десять: 10, десяти: 10, полтора: 1.5, полутора: 1.5,
  сто: 100, ста: 100, двести: 200, трехсот: 300, триста: 300, четыреста: 400,
  пятьсот: 500, шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900, тысяча: 1000, тысячи: 1000,
}
const DISTANCE_NUMBER = `(?:(?:[0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+|[0-9]+)(?:[.,][0-9]+)?|(?:${Object.keys(DISTANCE_WORDS).sort((a, b) => b.length - a.length).join('|')})(?:\\s+с\\s+половиной)?)`
const DISTANCE_UNIT = '(?:км|километр(?:а|ов)?|метр(?:а|ов)?|м)'
const DISTANCE_PATTERN = new RegExp(`(?<![\\p{L}\\p{N}.,])(?:(около|примерно|приблизительно|порядка|почти|чуть\\s+(?:больше|меньше)|больше|меньше|более|менее|не\\s+(?:более|менее)|до|~|≈|≤|≥)\\s*)?(?:от\\s+)?(${DISTANCE_NUMBER})(?:\\s*(${DISTANCE_UNIT})?\\s*(?:[-–—]|до)\\s*(${DISTANCE_NUMBER}))?\\s*(${DISTANCE_UNIT})(?![\\p{L}])`, 'giu')
const ROUTE_CONTEXT = /(?<![\p{L}])(?:маршрут[а-я]*|прогулк[а-я]*|путь|пути|длина\s+(?:пешком|маршрута)|пройд[её](?:м|шь)|пройти\s+нужно|пешком)(?![\p{L}])/giu
const ONWARD_LEG = /(?<![\p{L}])(?:затем|потом|далее|после этого|еще)(?![\p{L}])/u

function distanceNumber(raw, unit) {
  const value = raw.toLowerCase().replace(/ё/g, 'е')
  const numeric = value.replace(/[ \u00a0\u202f]/g, '')
  let amount
  if (/^\d+(?:[.,]\d+)?$/.test(numeric)) amount = Number(numeric.replace(',', '.'))
  else {
    const half = /\s+с\s+половиной$/.test(value)
    const word = DISTANCE_WORDS[value.replace(/\s+с\s+половиной$/, '')]
    amount = word == null ? NaN : word + (half ? 0.5 : 0)
  }
  return amount * (unit === 'км' || unit.startsWith('километр') ? 1000 : 1)
}

function extractRouteDistanceClaims(text) {
  const claims = []
  // Periods inside decimal numbers belong to the same sentence.
  for (const sentence of String(text || '').toLowerCase().replace(/ё/g, 'е').split(/[\n!?;]+|(?<!\d)\.|\.(?!\d)/u)) {
    let usedContext = -1
    for (const match of sentence.matchAll(DISTANCE_PATTERN)) {
      const before = sentence.slice(0, match.index), after = sentence.slice(match.index + match[0].length)
      const context = [...before.matchAll(ROUTE_CONTEXT)].at(-1)
      if (!context || context.index <= usedContext || before.length - (context.index + context[0].length) > 120) continue
      const lead = before.slice(context.index + context[0].length)
      // A sequence of leg directions is not an explicit total. A consumed
      // route context may not be reused to turn the next leg into a total.
      if (ONWARD_LEG.test(lead) || (/^пройд|^пройти/u.test(context[0]) && ONWARD_LEG.test(after))) continue
      if (/^\s*от\s+[\p{L}]/u.test(after) && !/^\s*от.{1,120}\sдо\s/u.test(after)) continue
      if (/(?<![\p{L}])(?:перегон|участок)(?![\p{L}])/u.test(lead) || /(?:^|\s)в\s*$/u.test(before) && /^\s*от/u.test(after)) continue
      const first = distanceNumber(match[2], match[3] || match[5]), second = match[4] ? distanceNumber(match[4], match[5]) : first
      if (!Number.isFinite(first) || !Number.isFinite(second) || first <= 0 || second < first) continue
      const qualifier = match[1] || ''
      const upperOnly = /^(?:меньше|менее|чуть\s+меньше|не\s+более|до|≤)$/.test(qualifier)
      const lowerOnly = /^(?:больше|более|чуть\s+больше|не\s+менее|≥)$/.test(qualifier)
      const approximate = /^(?:около|примерно|приблизительно|порядка|почти|~|≈|чуть)/.test(qualifier)
      claims.push({ text: match[0], minM: upperOnly ? null : first, maxM: lowerOnly ? null : second,
        toleranceM: Math.max(approximate ? 200 : 100, Math.round(second * (approximate ? 0.15 : 0.1))) })
      usedContext = context.index
    }
  }
  return claims
}

function introDistanceStory(quest) {
  const intro = getQuestIntro(quest) || getQuestSteps(quest).find((step) => step.is_intro)
  return String(intro?.story || '')
}

function distanceClaimsOf(quest) {
  return extractRouteDistanceClaims(introDistanceStory(quest))
}

function distanceRouteTags(quest) {
  return enabledQuestTags(quest.meta?.tags ?? quest.tags).map((tag) => tag.trim().toLowerCase())
}

function distanceQuestMode(quest) {
  const tags = distanceRouteTags(quest)
  if (quest.quest_id === 'hel-jurata-amber' || tags.some((tag) => tag === 'bike' || tag === 'velo')) return 'transport'
  // A roadtrip tag can be thematic rather than a drive. Do not duplicate the
  // runtime presentation heuristic or silently classify it as a non-walk.
  if (tags.includes('roadtrip')) return 'ambiguous-mode'
  return 'foot'
}

function distanceRoutePoints(quest) {
  const points = getQuestSteps(quest).filter((step) => !step.is_intro).map(({ lat, lng }) => ({ lat, lng }))
  if (points.length < 2 || points.some(({ lat, lng }) => !Number.isFinite(lat) || !Number.isFinite(lng) ||
      Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0))) throw new Error('некорректные точки маршрута')
  if (points.length >= 3 && distanceRouteTags(quest).some((tag) => tag === 'loop' || tag === 'circular')) {
    const first = points[0], last = points.at(-1)
    if (haversineMeters(first.lat, first.lng, last.lat, last.lng) > 50) points.push({ ...first })
  }
  return points
}

function distanceExceptionFingerprint(quest) {
  return createHash('sha256').update(JSON.stringify({ questId: quest.quest_id, story: introDistanceStory(quest),
    points: distanceRoutePoints(quest) })).digest('hex')
}

function readRoutedDistance(data) {
  if (!data || typeof data.provider !== 'string' || !data.provider || data.provider === 'direct' || data.is_optimal !== true ||
      !Array.isArray(data.warnings) || data.warnings.length || !Number.isFinite(data.distance_m) || data.distance_m <= 0 ||
      !Array.isArray(data.geometry) || data.geometry.length < 2 || data.geometry.some((point) => !Array.isArray(point) || point.length !== 2 ||
        !Number.isFinite(point[0]) || !Number.isFinite(point[1]) || Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90)) {
    throw new Error('сервер не подтвердил проложенный пеший маршрут')
  }
  return data.distance_m
}

class DistanceAuditStopped extends Error {
  constructor(message) { super(message); this.code = 'DISTANCE_AUDIT_STOP' }
}

function shouldStopDistanceAudit(error) {
  return error?.code === 'DISTANCE_AUDIT_STOP' || error?.code === 'PROD_BUDGET_REFUSED' ||
    error?.statusCode === 429 || Number(error?.statusCode) >= 500 || error?.retryable === true
}

/** One route request per 6.1 sec, sequential; under 10/min leaves half the anonymous budget free. */
function createDistanceRouter(apiUrl, { fetchImpl = fetch, now = Date.now, wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  let next = 0
  let stopped = false
  return async (quest) => {
    if (stopped) throw new DistanceAuditStopped('лимит или недоступность маршрутизатора: дальнейшие запросы прекращены')
    const points = distanceRoutePoints(quest)
    await wait(Math.max(0, next - now()))
    next = now() + 6100
    let response
    try {
      response = await fetchImpl(`${apiUrl.replace(/\/+$/, '')}/api/routing/route/`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
        body: JSON.stringify({ points, transport_mode: 'foot' }), signal: AbortSignal.timeout(30000),
      })
    } catch (error) {
      stopped = true
      throw new DistanceAuditStopped(`маршрутизатор недоступен: ${error.message}`)
    }
    if (response.status === 429 || response.status >= 500) {
      stopped = true
      throw new DistanceAuditStopped(`маршрутизатор HTTP ${response.status}`)
    }
    if (!response.ok) throw new Error(`маршрутизатор HTTP ${response.status}`)
    let data
    try { data = await response.json() } catch (error) {
      stopped = true
      throw new DistanceAuditStopped(`маршрутизатор не вернул JSON: ${error.message}`)
    }
    return readRoutedDistance(data)
  }
}

async function checkRouteTextDistance(quest, { offline = false, routeDistance, allow = {} } = {}) {
  const mode = distanceQuestMode(quest)
  if (mode !== 'foot') return { ok: null, reason: mode, detail: mode === 'transport' ? 'не пеший маршрут целиком' : 'roadtrip: требуется ручная сверка пешего режима карты' }
  const claims = distanceClaimsOf(quest)
  const exception = allow[`${quest.quest_id}|distance`]
  if (exception !== undefined) {
    const expected = typeof exception === 'string' && /^sha256:([a-f0-9]{64})\s+/.exec(exception)?.[1]
    try {
      if (!expected || expected !== distanceExceptionFingerprint(quest)) throw new Error('вступление или маршрут изменились')
      return { ok: null, reason: 'allow', claims, detail: `исключение: ${exception.slice(72)}` }
    } catch {
      return { ok: false, detail: 'исключение длины устарело или не подтверждено; нужна новая сверка' }
    }
  }
  if (!claims.length) return { ok: null, reason: 'no-claim', detail: 'нет однозначного обещания общей длины во вступлении' }
  if (offline) return { ok: null, reason: 'offline', claims, detail: `текст «${claims.map((c) => c.text).join('»; «')}»; нужен серверный пеший маршрут (без сети/scan-only)` }
  try {
    const distance = await routeDistance(quest)
    if (!Number.isFinite(distance) || distance <= 0) throw new Error('сервер не подтвердил проложенный пеший маршрут')
    const drift = claims.filter(({ minM, maxM, toleranceM }) =>
      (minM !== null && distance < minM - toleranceM) || (maxM !== null && distance > maxM + toleranceM))
    const detail = `текст «${claims.map((c) => c.text).join('»; «')}»; пеший сервер ${Math.round(distance)} м; допуск ${claims.map((c) => c.toleranceM).join('/')} м`
    return { ok: drift.length === 0, detail, distance, claims }
  } catch (error) {
    return { ok: false, stopAudit: shouldStopDistanceAudit(error), detail: `сверка длины не выполнена: ${error.message}` }
  }
}

/** The catalog—not guest detail—is authoritative for transport/loop tags. */
async function auditDistanceQuest(row, { loadBundle, routeDistance, allow, verify = false }) {
  const id = row.quest_id
  if (!Object.prototype.hasOwnProperty.call(row, 'tags') || normalizeQuestTags(row.tags) === null) throw new Error('теги каталога недоступны')
  const mode = distanceQuestMode({ quest_id: id, tags: row.tags })
  if (mode !== 'foot') return { ok: null, reason: mode, detail: mode === 'transport' ? 'не пеший маршрут целиком' : 'roadtrip: требуется ручная сверка пешего режима карты' }
  const bundle = await loadBundle(id)
  if (bundle?.quest_id !== id) throw new Error('идентификатор бандла не совпал')
  const quest = { ...bundle, tags: row.tags, meta: { ...bundle.meta, tags: row.tags } }
  const census = await checkRouteTextDistance(quest, { offline: true, allow })
  if (verify && census.reason === 'offline') return { ...await checkRouteTextDistance(quest, { routeDistance, allow }), requested: true }
  return census
}

async function runDistanceAudit(catalog, { loadBundle, routeDistance, allow, verify = false, limit = 10, report = console.log }) {
  const ids = catalog.map((row) => row.quest_id)
  if (ids.some((id) => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) throw new Error('неполный или неоднозначный каталог квестов')
  const counters = { matched: 0, failed: 0, transport: 0, 'ambiguous-mode': 0, 'no-claim': 0, allow: 0, offline: 0, requested: 0,
    processed: 0, unprocessed: ids.length, stopped: false }
  for (const row of catalog) {
    const id = row.quest_id
    counters.processed++
    counters.unprocessed--
    try {
      const result = await auditDistanceQuest(row, { loadBundle, routeDistance, allow, verify: verify && counters.requested < limit })
      if (result.requested) counters.requested++
      if (result.ok === false) counters.failed++; else if (result.ok === null) counters[result.reason]++; else counters.matched++
      report(`${result.ok === null ? 'SKIP' : result.ok ? 'ok' : 'FAIL'} :: ${id} :: ${result.detail}`)
      if (result.stopAudit) { counters.stopped = true; break }
    } catch (error) {
      counters.failed++
      report(`FAIL :: ${id} :: бандл недоступен: ${error.message}`)
      if (verify && shouldStopDistanceAudit(error)) { counters.stopped = true; break }
    }
  }
  return counters
}

// ===================== CLI =====================

const USAGE = `Все гейты data-файла квеста одним прогоном

Usage:
  node scripts/quest-gates.js --audit-published-distance [--verify-routes --route-check-limit <N>] [--api-url <url>]
  node scripts/quest-gates.js --source <file> [--offline] [--max-route-m <m>] [--max-leg-m <m>] [--backtrack-m <m>] [--api-url <url>]

Options:
  --source <file>       data-файл квеста (scripts/ или .codex-temp/quests-plan/)
  --audit-published-distance  census всех опубликованных пеших квестов, без маршрутизатора по умолчанию
  --verify-routes       явно сверить найденные обещания с сервером (не более 10/min)
  --route-check-limit <N>  предел запросов текущей серии (по умолчанию 10)
  --offline             без сети: пропустить prod-drift, сверку alias и серверную длину
  --max-route-m <m>     бюджет суммы перегонов (по умолчанию 4000; зима 3500, детские по сетке)
  --max-leg-m <m>       бюджет одного перегона (по умолчанию 1200)
  --backtrack-m <m>     порог возврата для quest-geocheck (по умолчанию 150)
  --api-url <url>       адрес прода (по умолчанию METRAVEL_API_URL или https://metravel.by)
  --help, -h            напечатать эту справку и выйти

Exit: 0 — все гейты зелёные, 1 — хотя бы один красный, 2 — неверный вызов.`

const CLI_SPEC = {
  name: 'quest-gates',
  usage: USAGE,
  selection: 'quests',
  modes: { flags: ['source', 'audit-published-distance'] },
  flags: {
    source: { type: 'string', valueName: 'a data file' },
    'audit-published-distance': { type: 'boolean' },
    'verify-routes': { type: 'boolean', requiresMode: 'audit-published-distance' },
    'route-check-limit': { type: 'int', min: 1, requiresMode: 'audit-published-distance' },
    offline: { type: 'boolean', requiresMode: 'source' },
    'max-route-m': { type: 'int', min: 1, requiresMode: 'source' },
    'max-leg-m': { type: 'int', min: 1, requiresMode: 'source' },
    'backtrack-m': { type: 'int', min: 1, requiresMode: 'source' },
    'api-url': { type: 'string', default: DEFAULT_API, stripTrailingSlash: true },
  },
}

const parseArgs = (tokens) => parseCliTokens(tokens, CLI_SPEC)

/** Квесты data-файла целиком: проверкам нужны `meta.tags`, `city`, `point_role`, которых бандл скана не несёт. */
function loadQuests(source) {
  const data = require(path.resolve(process.cwd(), source))
  return (Array.isArray(data) ? data : [data]).filter((q) => q && q.quest_id)
}

function tail(text, lines) {
  return String(text || '').split('\n').filter((l) => l.trim()).slice(-lines).join('\n')
}

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  if (args.auditPublishedDistance) {
    if (args.routeCheckLimit && !args.verifyRoutes) throw new UsageError('--route-check-limit requires --verify-routes')
    const catalog = await fetchQuestCatalog(args.apiUrl, USER_AGENT, { pageSize: 200 })
    requireNonEmptySelection(catalog, { what: 'опубликованных квестов' })
    const routeDistance = createDistanceRouter(args.apiUrl), allow = loadRouteAllow()
    const counters = await runDistanceAudit(catalog, {
      // Verification is a single guarded request for each bundle, without the
      // inventory helper's normal transient HTTP retries. Stop an unhealthy wave.
      loadBundle: args.verifyRoutes
        ? (id) => fetchJson(`${args.apiUrl}/api/quests/by-quest-id/${encodeURIComponent(id)}/`, { userAgent: USER_AGENT, attempts: 1 })
        : async (id) => (await fetchQuestBundles(args.apiUrl, id, USER_AGENT))[0],
      routeDistance, allow, verify: args.verifyRoutes, limit: args.routeCheckLimit || 10,
    })
    console.log(`distance-audit: каталог ${catalog.length}; ${JSON.stringify(counters)}`)
    // Census is an explicit read-only inventory; a requested verification that
    // leaves promised distances unchecked must never report successful completion.
    const failed = counters.failed + (args.verifyRoutes ? counters.offline + counters['ambiguous-mode'] + counters.unprocessed : 0)
    requireNoBatchFailures(failed, { total: catalog.length, message: `расхождений/непроверенных ${failed}` })
    return
  }
  const source = args.source
  if (!fs.existsSync(path.resolve(source))) throw new Error(`нет файла ${source}`)
  const quests = requireNonEmptySelection(loadQuests(source), {
    what: 'квестов',
    source,
    hint: 'module.exports = [ { quest } ]',
  })

  const routeArgs = []
  if (args.maxRouteM) routeArgs.push(`--max-route-m=${args.maxRouteM}`)
  if (args.maxLegM) routeArgs.push(`--max-leg-m=${args.maxLegM}`)
  if (args.backtrackM) routeArgs.push(`--backtrack-m=${args.backtrackM}`)

  const results = []
  const report = (name, ok, detail) => {
    results.push({ name, ok })
    console.log(`${ok === null ? 'SKIP' : ok ? 'ok  ' : 'FAIL'} :: ${name}${detail ? ` :: ${detail}` : ''}`)
  }

  for (const cmd of buildCommands(source, { offline: args.offline, routeArgs })) {
    if (cmd.skip) {
      report(cmd.name, null, cmd.skip)
      continue
    }
    const run = spawnSync(process.execPath, cmd.args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    const out = `${run.stdout || ''}${run.stderr || ''}`
    if (cmd.parse === 'route') {
      let problems
      try {
        problems = evaluateRoute(JSON.parse(run.stdout), quests)
      } catch (error) {
        problems = [`не разобран вывод geocheck: ${error.message}; ${tail(out, 3)}`]
      }
      report(cmd.name, problems.length === 0, problems.join(' | '))
      continue
    }
    const ok = run.status === 0
    report(cmd.name, ok, ok ? tail(out, 1).slice(0, 160) : `exit=${run.status}`)
    if (!ok) console.log(tail(out, 40).replace(/^/gm, '      '))
  }

  let catalog = null
  let sitemapAliases = null
  let networkError = null
  if (!args.offline) {
    // Недоступный прод краснит гейт alias, но не отменяет проверки текста ниже.
    try {
      catalog = await fetchQuestCatalog(args.apiUrl, USER_AGENT)
      sitemapAliases = await fetchSitemapAliases(args.apiUrl)
    } catch (error) {
      networkError = `прод недоступен (${error.message}); повтори или запусти с --offline`
    }
  }

  const shareAllow = loadShareAllow()
  const routeDistance = createDistanceRouter(args.apiUrl), distanceAllow = loadRouteAllow()
  for (const quest of quests) {
    const distance = await checkRouteTextDistance(quest, { offline: args.offline, routeDistance, allow: distanceAllow })
    report(`${quest.quest_id}: длина во вступлении`, distance.ok, distance.detail)
    const leaks = checkSelfLeak(quest)
    report(`${quest.quest_id}: самоутечка в story/task`, leaks.length === 0,
      leaks.map((f) => `${f.step_id} «${f.answer}» в ${f.where}`).join('; '))

    const share = describeShare(checkCheckableShare(quest, shareAllow))
    report(`${quest.quest_id}: доля проверяемых`, share.ok, share.detail)

    const shorts = checkShortSubstring(quest)
    report(`${quest.quest_id}: короткие ответы-подстроки`, shorts.length === 0,
      shorts.map((f) => `${f.step_id} «${f.answer}» внутри «${f.host}» (${f.where})`).join('; '))

    if (networkError) {
      report(`${quest.quest_id}: alias города`, false, networkError)
      continue
    }
    const alias = checkCityAlias(quest, catalog, sitemapAliases)
    report(`${quest.quest_id}: alias города`, alias.problems.length === 0,
      alias.problems.length ? alias.problems.join('; ') : `/quests/${alias.predicted}${args.offline ? ' (offline: прод и sitemap не сверены)' : alias.existing ? '' : ' (новый город)'}`)
  }

  const failed = results.filter((r) => r.ok === false).length
  const skipped = results.filter((r) => r.ok === null).length
  console.log(`\nquest-gates: ${results.length - failed - skipped} из ${results.length} зелёные${failed ? `, красных ${failed}` : ''}${skipped ? `, пропущено ${skipped}` : ''}.`)
  requireNoBatchFailures(failed, { total: results.length, message: `красных гейтов: ${failed}` })
}

module.exports = {
  CLI_SPEC,
  MIN_CHECKABLE,
  MAX_FREE_TEXT,
  PROD_ONLY_SCANS,
  answerVariants,
  buildCommands,
  checkCheckableShare,
  checkCityAlias,
  checkSelfLeak,
  checkShortSubstring,
  describeShare,
  evaluateRoute,
  extractRouteDistanceClaims,
  distanceRoutePoints,
  distanceExceptionFingerprint,
  readRoutedDistance,
  createDistanceRouter,
  checkRouteTextDistance,
  auditDistanceQuest,
  runDistanceAudit,
  loadRouteAllow,
  loadShareAllow,
  parseArgs,
  sitemapQuestAliases,
}

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}
