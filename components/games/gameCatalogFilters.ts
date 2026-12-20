import type { QuestAgeCategoryId } from '@/utils/questAudience'

import type { GameActivity } from './gameActivity'

export const GAME_CATALOG_SITUATIONS = ['car', 'walk', 'museum', 'waiting', 'print'] as const
const AGE_GROUPS = ['age-5-7', 'age-8-10', 'age-11-14'] as const satisfies readonly QuestAgeCategoryId[]
export const GAME_CATALOG_AUDIENCES = [...AGE_GROUPS, 'couple', 'friends'] as const
export const GAME_CATALOG_OPTIONS = ['offline', 'aloud', 'short'] as const

export type GameCatalogSituation = (typeof GAME_CATALOG_SITUATIONS)[number]
export type GameCatalogAudience = (typeof GAME_CATALOG_AUDIENCES)[number]
export type GameCatalogOption = (typeof GAME_CATALOG_OPTIONS)[number]

export type GameCatalogFilters = {
  situation?: GameCatalogSituation
  audience?: GameCatalogAudience
  options?: readonly GameCatalogOption[]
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

export function filterGameCatalog(games: readonly GameActivity[], filters: GameCatalogFilters): GameActivity[] {
  return games.filter(game => (
    (filters.situation === undefined || matchesGameCatalogSituation(game, filters.situation)) &&
    (filters.audience === undefined || matchesGameCatalogAudience(game, filters.audience)) &&
    (!filters.options || filters.options.every(option => matchesOption(game, option)))
  ))
}

export function visibleGameCatalogOptions(games: readonly GameActivity[], filters: GameCatalogFilters): GameCatalogOption[] {
  // Compare each optional filter against the situation/audience slice. Secondary selections
  // don't make another selected control disappear, even when their intersection is empty.
  const candidates = filterGameCatalog(games, { situation: filters.situation, audience: filters.audience })
  return GAME_CATALOG_OPTIONS.filter(option =>
    candidates.some(game => matchesOption(game, option)) && candidates.some(game => !matchesOption(game, option)),
  )
}
