#!/usr/bin/env node
/**
 * Кандидаты на тег `ticket-required` (#3822) — список для ручной сверки, не гвард.
 *
 * Тег ставит пометку «Нужен билет» в каталоге и «Вход по билету» на карточке
 * старта (`utils/questTags.js` → `isTicketRequiredQuest`). Квест-кандидат —
 * опубликованный квест без тега, у которого ОБЯЗАТЕЛЬНАЯ точка (роль `required`
 * или `final`) отмечена музеем (`poi_info.is_museum: true`). Решение за
 * человеком: музей на маршруте не значит, что задание требует войти внутрь —
 * часто ответ читается с фасада или во дворе со свободным входом. Поэтому скан
 * ничего не пишет и всегда выходит с кодом 0; тег ставят после сверки точки
 * PATCH `/api/quests/<id>/` с `{tags}`.
 *
 *   node scripts/scan-quest-ticket-candidates.js                     # весь прод
 *   node scripts/scan-quest-ticket-candidates.js --quest-id=nesvizh-radziwill
 *   node scripts/scan-quest-ticket-candidates.js --source=scripts/niedzica-quest-data.js
 *   node scripts/scan-quest-ticket-candidates.js --json
 */

const { fetchQuestBundles, fetchQuestCatalog, loadLocalBundles, parseSteps } = require('./lib/questBundles')
const { expectedRoles, stepKey } = require('./lib/questPointRoles')
const { isTicketRequiredQuest } = require('../utils/questTags')
const {
  parseCliArgs,
  parseCliTokens,
  requireNonEmptySelection,
  requireNoBatchFailures,
  runCli,
} = require('./lib/cli-contract')

const DEFAULT_API = process.env.METRAVEL_API_URL || 'https://metravel.by'

const USAGE = `Кандидаты на тег ticket-required (вход по билету)

Usage:
  node scripts/scan-quest-ticket-candidates.js [--quest-id <id>] [--source <file>] [--api-url <url>] [--json]

Options:
  --quest-id <id>       один квест вместо всего корпуса
  --source <file>       локальный data-файл вместо прода
  --api-url <url>       адрес прода (по умолчанию METRAVEL_API_URL или https://metravel.by)
  --json                machine-readable результат на stdout
  --help, -h            напечатать эту справку и выйти`

const CLI_SPEC = {
  name: 'scan-quest-ticket-candidates',
  usage: USAGE,
  selection: 'quests',
  flags: {
    'api-url': { type: 'string', default: DEFAULT_API, stripTrailingSlash: true },
    'quest-id': { type: 'string' },
    source: { type: 'string' },
    json: { type: 'boolean' },
  },
}

const GATING_ROLES = new Set(['required', 'final'])

/** Роль точки: явная с прода, иначе — по тому же правилу, что у заливки. */
function stepRole(step, expected) {
  return step.point_role || step.pointRole || expected.get(stepKey(step)) || null
}

function museumStops(steps) {
  const numbered = steps.filter((step) => !step.is_intro)
  const expected = expectedRoles(numbered)
  return numbered
    .filter((step) => step.poi_info?.is_museum === true && GATING_ROLES.has(stepRole(step, expected)))
    .map((step) => ({
      step_id: step.step_id,
      title: step.title,
      role: stepRole(step, expected),
      ticket_price: step.poi_info.ticket_price ?? null,
      opening_hours: step.poi_info.opening_hours ?? null,
    }))
}

/** `quests` — `{ id, quest_id, title, tags, steps }`; теги в любом из двух форматов бэкенда. */
function scanTicketCandidates(quests) {
  const candidates = []
  const tagged = []
  for (const quest of quests) {
    const row = { quest_db_id: quest.id ?? null, quest_id: quest.quest_id, title: quest.title, stops: museumStops(quest.steps || []) }
    if (isTicketRequiredQuest(quest.tags)) tagged.push(row)
    else if (row.stops.length) candidates.push(row)
  }
  return { candidates, tagged }
}

async function loadFromApi(apiUrl, questId) {
  const tagsById = new Map((await fetchQuestCatalog(apiUrl, undefined, { pageSize: 200 }))
    .map((row) => [row.quest_id, row.tags]))
  const bundles = await fetchQuestBundles(apiUrl, questId)
  return bundles.map((bundle) => ({
    id: bundle.id, quest_id: bundle.quest_id, title: bundle.title,
    tags: tagsById.get(bundle.quest_id), steps: parseSteps(bundle),
  }))
}

function loadFromSource(source, questId) {
  return loadLocalBundles(source, questId).map((quest) => ({ ...quest, tags: quest.meta?.tags }))
}

const parseArgs = (tokens) => parseCliTokens(tokens, CLI_SPEC)

function formatRow(row) {
  const stops = row.stops.map((stop) => {
    const facts = [stop.ticket_price && `билет: ${stop.ticket_price}`, stop.opening_hours && `часы: ${stop.opening_hours}`].filter(Boolean)
    return `    - ${stop.step_id} (${stop.role}) ${stop.title}${facts.length ? ` — ${facts.join('; ')}` : ''}`
  })
  return [`  [quest ${row.quest_db_id ?? '?'}] ${row.quest_id} — ${row.title}`, ...stops].join('\n')
}

async function main() {
  const args = parseCliArgs(process.argv, CLI_SPEC)
  const source = args.source || args.apiUrl
  const quests = requireNonEmptySelection(
    args.source ? loadFromSource(args.source, args.questId) : await loadFromApi(args.apiUrl, args.questId),
    { what: 'квестов', source, hint: 'проверь --source / --quest-id / --api-url' },
  )
  const { candidates, tagged } = scanTicketCandidates(quests)
  // Квест без пронумерованных шагов — битая выгрузка, а не «нет музеев»:
  // молчаливый ноль кандидатов по нему выглядел бы как чистый результат.
  const broken = quests.filter((quest) => !(quest.steps || []).some((step) => !step.is_intro))
  if (args.json) {
    console.log(JSON.stringify({ source, quests: quests.length, candidates, tagged, broken: broken.map((q) => q.quest_id) }, null, 2))
  } else {
    console.log(`Кандидаты на ticket-required: ${source} — ${quests.length} квестов`)
    console.log(`\nУже с тегом: ${tagged.length}`)
    for (const row of tagged) console.log(formatRow(row))
    console.log(`\nБез тега, обязательная точка — музей: ${candidates.length}`)
    for (const row of candidates) console.log(formatRow(row))
  }
  requireNoBatchFailures(broken.length, {
    total: quests.length,
    message: `квестов без шагов маршрута: ${broken.length} (${broken.map((q) => q.quest_id).join(', ')})`,
  })
}

module.exports = { scanTicketCandidates, museumStops, parseArgs }

if (require.main === module) {
  runCli(main, { name: CLI_SPEC.name, usage: USAGE })
}
