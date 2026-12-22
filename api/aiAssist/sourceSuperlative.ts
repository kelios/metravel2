/**
 * Превосходная степень вопроса («самый короткий», «где меньше точек») — решается сортировкой по фактам
 * каталога до модели (#3287, #3369).
 *
 * Вынесено из `sourceFacts.ts` (#4262): запись и строку фактов собирает и экран (карточка страницы,
 * `sourceCard.ts`), а порядок карточек по превосходной степени — только служба `/ai/ask`
 * (`sourceSelection.ts`). Правило читает вид материала (`detectIntent`) и в сборку сайта попадать не должно —
 * страж `__tests__/api/aiAssist/clientGraph.test.ts`.
 *
 * Модуль без `@/`-импортов: службу грузит `node --experimental-strip-types`.
 */

import { detectIntent } from './retrievalQuery.ts'
import type { QuestDifficulty, QuestFacts } from './sourceFacts.ts'

export type SuperlativeField = 'duration_min' | 'points' | 'difficulty'
export type Superlative = { field: SuperlativeField; order: 'asc' | 'desc' }

// `\b` не знает кириллицы: граница слова — по букве. Диакритика польского необязательна («najkrotszy»).
const phrase = (...alternatives: string[]): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}])`, 'iu')

const VERY_RU = 'сам(?:ый|ая|ое|ые|ого|ую|ым|ой|ых)'
const VERY_BE = 'сам(?:ы|ая|ае|ыя|ага|ую|ым|ай|ых)'
const POINTS = '(?:точ(?:ек|ки|ках)|кроп(?:ак|кі|ках)|точок|punkt(?:[óo]w|y|ach)|points|stops)'
// «не больше пяти точек» — условие, а не превосходная степень: число между словами не допускается.
const COUNT_FILLER = '(?:\\s+(?:всего|число|количество|усяго|за\\s+[ўу]с[ёе]|колькасць|всього|за\\s+все|кількість|liczb[aęe]|number\\s+of))?\\s+'
const NOT_NEGATED = '(?<!(?:не|ня|nie|not|no)\\s+)'

const SUPERLATIVES: ReadonlyArray<[Superlative, RegExp]> = [
  [
    { field: 'points', order: 'asc' },
    phrase(`${NOT_NEGATED}(?:меньше|менее|наименьш\\p{L}*|минимум|менш|найменш\\p{L}*|мінімум|менше|mniej|najmniej|fewe(?:r|st)|least|less)${COUNT_FILLER}${POINTS}`),
  ],
  [
    { field: 'points', order: 'desc' },
    phrase(`${NOT_NEGATED}(?:больше|наибольш\\p{L}*|максимум|больш|найбольш\\p{L}*|більше|найбільш\\p{L}*|wi[ęe]cej|najwi[ęe]cej|most|more)${COUNT_FILLER}${POINTS}`),
  ],
  [
    { field: 'duration_min', order: 'asc' },
    phrase(
      `${VERY_RU}\\s+(?:коротк|быстр)\\p{L}*`, 'покороче', 'короче\\s+(?:всех|всего|других|остальных)', '(?:какой|который|что)\\s+(?:из\\s+них\\s+)?короче',
      'быстрее\\s+всего', 'меньше\\s+всего\\s+времени',
      `${VERY_BE}\\s+(?:каротк|хутк)\\p{L}*`, 'найкарацейш\\p{L}*', 'найкоротш\\p{L}*', 'найшвидш\\p{L}*',
      'najkr[óo]tsz\\p{L}*', 'najszybsz\\p{L}*', 'shortest', 'quickest', 'fastest', 'least\\s+time',
    ),
  ],
  [
    { field: 'duration_min', order: 'desc' },
    phrase(
      `${VERY_RU}\\s+(?:длинн|долг|продолжительн)\\p{L}*`, 'дольше\\s+всего', `${VERY_BE}\\s+(?:доўг|працягл)\\p{L}*`, 'найдаўжэйш\\p{L}*',
      'найдовш\\p{L}*', 'najd[łl]u[żz]sz\\p{L}*', 'longest',
    ),
  ],
  [
    { field: 'difficulty', order: 'asc' },
    phrase(
      `${VERY_RU}\\s+(?:л[её]гк|прост)\\p{L}*`, '(?:легче|проще)\\s+(?:всех|всего)', 'полегче', 'попроще',
      `${VERY_BE}\\s+(?:л[её]гк|прост)\\p{L}*`, 'найлягчэйш\\p{L}*', 'найпрасцейш\\p{L}*', 'найлегш\\p{L}*', 'найпростіш\\p{L}*',
      'naj[łl]atwiejsz\\p{L}*', 'najprostsz\\p{L}*', 'easiest', 'simplest',
    ),
  ],
  [
    { field: 'difficulty', order: 'desc' },
    phrase(
      `${VERY_RU}\\s+(?:сложн|трудн|тяж[её]л)\\p{L}*`, `${VERY_BE}\\s+(?:складан|цяжк)\\p{L}*`, 'найскладанейш\\p{L}*', 'найскладніш\\p{L}*', 'найважч\\p{L}*',
      'najtrudniejsz\\p{L}*', 'hardest', 'toughest', 'most\\s+(?:difficult|challenging)',
    ),
  ],
]

/**
 * Превосходная степень в запросе подбора — на RU/BE/UK/PL/EN. Число точек есть только у квеста;
 * «самый короткий» и «самый лёгкий» считаются вопросом о квесте, когда запрос называет квест
 * (`detectIntent`): «самый короткий путь из Минска в Гродно» карточки не переставляет.
 */
export const detectSuperlative = (query: string): Superlative | null => {
  const text = String(query ?? '')
  const found = SUPERLATIVES.find(([, pattern]) => pattern.test(text))?.[0]
  if (!found) return null
  return found.field === 'points' || detectIntent(text) === 'quest' ? found : null
}

/**
 * Сравнительная степень (#5281, п.8): «Which is shorter — the Lisbon quest or the Porto one?», «Który quest jest
 * krótszy?». Служба ставит названные квесты по факту, как на превосходную степень, но только те, что нашёл
 * подбор: вопрос сравнивает названное, а не ищет крайний квест каталога. Отдельно от `SUPERLATIVES`: оценщик
 * сверяет превосходную степень по первой названной карточке (`findWrongSuperlative`), а в сравнении первой
 * законно стоит любая из двух — его вердикт читает `comparison.mjs`. Русское «короче» одним словом — ещё и вводное.
 * С отрицанием («nie dłuższy niż 2 godziny», «no longer») это граница или наречие, а не сравнение.
 */
const WHICH_RU = '(?:как(?:ой|ая|ое|ие)|который|что)\\s+(?:(?:из\\s+)?\\p{L}+\\s+){0,2}?'
const COMPARATIVES: ReadonlyArray<[Superlative, RegExp]> = [
  [{ field: 'duration_min', order: 'asc' }, phrase(`${WHICH_RU}(?:короче|быстрее)`, `${NOT_NEGATED}(?:shorter|quicker|карацейш\\p{L}*|коротш\\p{L}*|kr[óo]tsz\\p{L}*)`)],
  [{ field: 'duration_min', order: 'desc' }, phrase(`${WHICH_RU}(?:длиннее|дольше)`, `${NOT_NEGATED}(?:longer|даўжэйш\\p{L}*|довш\\p{L}*|d[łl]u[żz]sz\\p{L}*)`)],
  [{ field: 'difficulty', order: 'asc' }, phrase(`${WHICH_RU}(?:проще|легче)`, `${NOT_NEGATED}(?:easier|[łl]atwiejsz\\p{L}*)`)],
  [{ field: 'difficulty', order: 'desc' }, phrase(`${WHICH_RU}(?:сложнее|труднее)`, `${NOT_NEGATED}(?:harder|more\\s+(?:difficult|challenging)|trudniejsz\\p{L}*)`)],
]

export const detectComparative = (query: string): Superlative | null => {
  const text = String(query ?? '')
  const found = COMPARATIVES.find(([, pattern]) => pattern.test(text))?.[0]
  return found && detectIntent(text) === 'quest' ? found : null
}

const DIFFICULTY_RANK: Record<QuestDifficulty, number> = { easy: 1, medium: 2, hard: 3 }

const superlativeValue = (facts: QuestFacts, field: SuperlativeField): number | null => {
  if (field === 'difficulty') return facts.difficulty ? DIFFICULTY_RANK[facts.difficulty] : null
  return facts[field] ?? null
}

/**
 * Квесты с известным фактом по порядку ответа: первым — «самый короткий» (или длинный, с
 * наименьшим числом точек…). Без факта квест ответом быть не может и в список не входит. При
 * равной сложности впереди более короткий («самый лёгкий») или длинный («самый сложный»);
 * остальные равные сохраняют исходный порядок.
 */
export const rankBySuperlative = <T>(ask: Superlative, items: readonly T[], factsOf: (item: T) => QuestFacts | null | undefined): T[] => {
  const direction = ask.order === 'asc' ? 1 : -1
  const ranked: { item: T; index: number; value: number; tie: number }[] = []
  items.forEach((item, index) => {
    const facts = factsOf(item)
    const value = facts ? superlativeValue(facts, ask.field) : null
    if (!facts || value === null) return
    ranked.push({ item, index, value, tie: ask.field === 'difficulty' ? (facts.duration_min ?? Number.MAX_SAFE_INTEGER * (direction === 1 ? 1 : -1)) : 0 })
  })
  return ranked.sort((a, b) => direction * (a.value - b.value) || direction * (a.tie - b.tie) || a.index - b.index).map((entry) => entry.item)
}

const SUPERLATIVE_RU: Record<SuperlativeField, Record<Superlative['order'], string>> = {
  duration_min: { asc: 'самый короткий', desc: 'самый длинный' },
  points: { asc: 'меньше всего точек', desc: 'больше всего точек' },
  difficulty: { asc: 'самый лёгкий', desc: 'самый сложный' },
}

/**
 * Строка «почему подходит» карточки-ответа на превосходную степень (#3369): «самый длинный: 300 мин»,
 * «меньше всего точек: 6», «самый лёгкий». Слова русские, как вся карточка; `null` — у квеста нет факта.
 */
export const superlativeReason = (ask: Superlative, facts: QuestFacts): string | null => {
  const label = SUPERLATIVE_RU[ask.field][ask.order]
  if (ask.field === 'difficulty') return facts.difficulty ? label : null
  const value = facts[ask.field]
  if (!value) return null
  return ask.field === 'duration_min' ? `${label}: ${value} мин` : `${label}: ${value}`
}
