import type { QuestAgeCategoryId } from '@/utils/questAudience'
import { normalizeSiteSearchText } from '@/utils/siteSearchQuestCity'
import { getActiveLocale, translate } from '@/i18n'
import { gameActivityTitle } from './gameActivityText'

import { searchableGamePlaceLabels, type GameActivity } from './gameActivity'

export const GAME_CATALOG_SITUATIONS = ['car', 'walk', 'museum', 'waiting', 'print'] as const
const AGE_GROUPS = ['age-5-7', 'age-8-10', 'age-11-14'] as const satisfies readonly QuestAgeCategoryId[]
export const GAME_CATALOG_AUDIENCES = [...AGE_GROUPS, 'couple', 'friends'] as const
export const GAME_CATALOG_OPTIONS = ['offline', 'aloud', 'short'] as const
export const GAME_CATALOG_MECHANICS = ['quiz', 'deck', 'coloring', 'bingo', 'hunt', 'route-tasks',
  'worksheet', 'memory', 'reveal', 'truefalse', 'estimate'] as const
export type GameCatalogMechanic = (typeof GAME_CATALOG_MECHANICS)[number]
export const GAME_CATALOG_MECHANIC_LABELS = {
  quiz: 'gamesStatic:catalogMechanicQuiz', deck: 'gamesStatic:catalogMechanicDeck',
  coloring: 'gamesStatic:catalogMechanicColoring', bingo: 'gamesStatic:bingoKind',
  hunt: 'gamesStatic:huntKind', 'route-tasks': 'gamesStatic:routeTasksTitle',
  worksheet: 'gamesStatic:worksheetKind', memory: 'gamesStatic:catalogMechanicMemory',
  reveal: 'gamesStatic:catalogMechanicReveal', truefalse: 'gamesStatic:catalogMechanicTrueFalse',
  estimate: 'gamesStatic:catalogMechanicEstimate',
} as const satisfies Record<GameCatalogMechanic, string>

export type GameCatalogSituation = (typeof GAME_CATALOG_SITUATIONS)[number]
export type GameCatalogAudience = (typeof GAME_CATALOG_AUDIENCES)[number]
export type GameCatalogOption = (typeof GAME_CATALOG_OPTIONS)[number]

export type GameCatalogFilters = {
  situation?: GameCatalogSituation
  audience?: GameCatalogAudience
  options?: readonly GameCatalogOption[]
  query?: string
  mechanic?: GameCatalogMechanic
  sort?: 'duration'
}

export function matchesGameCatalogSituation(game: GameActivity, situation: GameCatalogSituation): boolean {
  if (situation === 'print') return game.printUrl !== null
  return game.situations.includes(situation) || (situation === 'waiting' && game.situations.includes('home'))
}

const AGE_RANGES = {
  'age-5-7': [3, 7],
  'age-8-10': [8, 10],
  'age-11-14': [11, 14],
} as const

export function matchesGameCatalogAudience(game: GameActivity, audience: GameCatalogAudience): boolean {
  if (audience === 'couple' || audience === 'friends') return game.audience.includes(audience)
  const [min, max] = AGE_RANGES[audience]
  return (game.audience.includes('kids') || game.audience.includes('family')) &&
    (game.ageMin ?? 0) <= max && (game.ageMax ?? Infinity) >= min
}

function matchesOption(game: GameActivity, option: GameCatalogOption): boolean {
  switch (option) {
    case 'offline': return game.worksOffline
    case 'aloud': return game.playsAloud
    case 'short': return game.minutes.max !== null && game.minutes.max <= 10
  }
}

const translit: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
  й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y',
  ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g', ў: 'u',
}
const normalizeSearch = (value: string) => normalizeSiteSearchText(value).replace(/ł/g, 'l')
const latin = (value: string) => [...value].map(character => translit[character] ?? character).join('')

export const MAX_GAME_CATALOG_QUERY = 120
export function normalizeGameCatalogQuery(value: unknown): string {
  return typeof value === 'string'
    ? [...value].filter(character => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
      .slice(0, MAX_GAME_CATALOG_QUERY).join('')
    : ''
}

const countryNamesCache = new Map<string, string[]>()
function countryNames(code: string): string[] {
  const key = `${getActiveLocale()}:${code}`
  const cached = countryNamesCache.get(key)
  if (cached) return cached
  try {
    if (typeof Intl.DisplayNames !== 'function') return [code]
    // The catalog contains games in several languages. Index country names
    // in the active locale and the common Latin/Cyrillic aliases.
    const names = [...new Set([getActiveLocale(), 'en', 'ru', 'pl', 'be', 'uk'])]
      .flatMap(locale => {
        try { return new Intl.DisplayNames(locale, { type: 'region' }).of(code) ?? [] }
        catch { return [] }
      })
    countryNamesCache.set(key, names)
    return names
  } catch { return [code] }
}

export function gameCatalogMechanic(game: GameActivity): GameCatalogMechanic | undefined {
  return game.kind === 'mini-game' ? game.engine : game.kind
}

export function visibleGameCatalogMechanics(games: readonly GameActivity[], selected?: GameCatalogMechanic) {
  return GAME_CATALOG_MECHANICS.filter(mechanic => mechanic === selected || games.some(game => gameCatalogMechanic(game) === mechanic))
}

// Detail bindings can reveal the target of a hidden-answer game. Only known
// non-spoiler mechanics may index contextual place/source article labels. Point
// or quest bindings can still identify a challenge target, even on a route.
function searchableBindingLabels(game: GameActivity): (string | null)[] {
  const publicContext = game.kind === 'coloring' || game.kind === 'worksheet'
    || game.kind === 'route-tasks' || (game.kind === 'mini-game' && game.engine === 'memory')
  if (!publicContext) return []
  return (game.bindings ?? [])
    .filter(binding => binding.targetType === 'travel' || (game.kind !== 'route-tasks'
      && (binding.targetType === 'place' || binding.targetType === 'city' || binding.targetType === 'country')))
    .flatMap(binding => [binding.label, binding.travelSlug])
}

function matchesSearch(game: GameActivity, query: string): boolean {
  const tokens = normalizeSearch(query).split(' ').filter(Boolean)
  if (!tokens.length) return true
  const mechanic = gameCatalogMechanic(game)
  const searchable = normalizeSearch([
    game.title, gameActivityTitle(game).text, game.summary, game.kind, game.engine,
    mechanic && translate(GAME_CATALOG_MECHANIC_LABELS[mechanic]),
    ...game.countryCodes.flatMap(code => [code, ...countryNames(code)]),
    ...searchableGamePlaceLabels(game),
    ...searchableBindingLabels(game),
  ].filter(Boolean).join(' '))
  const latinSearchable = latin(searchable)
  return tokens.every(token => {
    const alias = latin(token)
    return searchable.includes(token) || (alias.length > 0 && latinSearchable.includes(alias))
  })
}

function durationEstimate(game: GameActivity): number {
  const min = game.minutes.min
  const max = game.minutes.max
  return min !== null && Number.isFinite(min) && min > 0 ? min
    : max !== null && Number.isFinite(max) && max > 0 ? max : Infinity
}

export function sortGameCatalog(games: readonly GameActivity[], sort?: GameCatalogFilters['sort']): GameActivity[] {
  return sort === 'duration'
    ? [...games].sort((a, b) => durationEstimate(a) - durationEstimate(b))
    : [...games]
}

export function hasGameCatalogFilters(filters: GameCatalogFilters): boolean {
  return Boolean(filters.situation || filters.audience || filters.mechanic || filters.options?.length || filters.query?.trim() || filters.sort)
}

function oneOf<T extends string>(choices: readonly T[], value: unknown): T | undefined {
  return typeof value === 'string' ? choices.find(choice => choice === value) : undefined
}

export function parseGameCatalogUrl(params: Record<string, unknown>): GameCatalogFilters {
  const options = typeof params.options === 'string' ? params.options.split(',') : []
  return {
    query: normalizeGameCatalogQuery(params.q) || undefined,
    mechanic: oneOf(GAME_CATALOG_MECHANICS, params.mechanic),
    situation: oneOf(GAME_CATALOG_SITUATIONS, params.situation),
    audience: oneOf(GAME_CATALOG_AUDIENCES, params.audience),
    options: GAME_CATALOG_OPTIONS.filter(option => options.includes(option)),
    sort: params.sort === 'duration' ? 'duration' : undefined,
  }
}

/** Only public catalog state, never replay, account or game progress. */
export function gameCatalogUrlParams(filters: GameCatalogFilters) {
  return {
    q: normalizeGameCatalogQuery(filters.query) || undefined,
    mechanic: oneOf(GAME_CATALOG_MECHANICS, filters.mechanic),
    situation: oneOf(GAME_CATALOG_SITUATIONS, filters.situation),
    audience: oneOf(GAME_CATALOG_AUDIENCES, filters.audience),
    options: GAME_CATALOG_OPTIONS.filter(option => filters.options?.includes(option)).join(',') || undefined,
    sort: filters.sort === 'duration' ? 'duration' : undefined,
  }
}

export function gameCatalogHref(filters: GameCatalogFilters): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(gameCatalogUrlParams(filters))) {
    if (value?.trim()) params.set(key, value.trim())
  }
  const query = params.toString()
  return query ? `/games?${query}` : '/games'
}

export function filterGameCatalog(games: readonly GameActivity[], filters: GameCatalogFilters): GameActivity[] {
  return sortGameCatalog(games.filter(game => (
    (!filters.query || matchesSearch(game, filters.query)) &&
    (!filters.mechanic || gameCatalogMechanic(game) === filters.mechanic) &&
    (filters.situation === undefined || matchesGameCatalogSituation(game, filters.situation)) &&
    (filters.audience === undefined || matchesGameCatalogAudience(game, filters.audience)) &&
    (!filters.options || filters.options.every(option => matchesOption(game, option)))
  )), filters.sort)
}

export function visibleGameCatalogOptions(games: readonly GameActivity[], filters: GameCatalogFilters): GameCatalogOption[] {
  // Unselected refinements must split the actual results; selected chips stay visible to undo.
  const selected = filters.options ?? []
  const candidates = filterGameCatalog(games, filters)
  return GAME_CATALOG_OPTIONS.filter(option => selected.includes(option) ||
    (candidates.some(game => matchesOption(game, option)) && candidates.some(game => !matchesOption(game, option))),
  )
}
