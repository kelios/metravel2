import { KIT_KINDS } from '@/components/gameKit/types'
import { isKitGame } from '@/components/gameKit/rules'
import type { AdventGame, AdventTask } from '@/types/advent'

export {
  gameSelfcheckTier as adventSelfcheckTier,
  type PickVerdict as AdventPickVerdict,
  gamePickVerdict as adventPickVerdict,
  gameMatchOrder as adventMatchOrder,
  BRACKET_SIZES as ADVENT_BRACKET_SIZES,
  seededIndex as adventFortuneIndex,
  REVEAL_TILES as ADVENT_REVEAL_TILES,
  REVEAL_ORDER as ADVENT_REVEAL_ORDER,
  gameRevealPenalty as adventRevealPenalty,
  gameRevealStars as adventRevealStars,
  type BracketState as AdventBracketState,
  gameBracketStart as adventBracketStart,
  gameBracketPair as adventBracketPair,
  gameBracketPick as adventBracketPick,
  gameBracketChampion as adventBracketChampion,
  gameStoryScene as adventStoryScene,
  gameStoryIsEnding as adventStoryIsEnding,
  gameEstimateClamp as adventEstimateClamp,
  gameEstimateStars as adventEstimateStars,
  gameMemoryLayout as adventMemoryLayout,
  gameMemoryPairOf as adventMemoryPairOf,
  gameOrderShuffle as adventOrderShuffle,
  SCRATCH_COLUMNS as ADVENT_SCRATCH_COLUMNS,
  SCRATCH_ROWS as ADVENT_SCRATCH_ROWS,
  SCRATCH_REVEAL_SHARE as ADVENT_SCRATCH_REVEAL_SHARE,
  gameScratchCells as adventScratchCells,
} from '@/components/gameKit/rules'

export const ADVENT_SUPPORTED_GAMES: ReadonlySet<AdventGame['kind']> = new Set([
  ...KIT_KINDS, 'selfcheck', 'wishlist', 'fortune', 'yearcard', 'yearshare',
])

const nonEmptyArray = (value: unknown): boolean => Array.isArray(value) && value.length > 0

const isRenderableGame = (game: AdventGame): boolean => {
  switch (game.kind) {
    case 'selfcheck':
      return nonEmptyArray(game.items) && nonEmptyArray(game.tiers)
    case 'wishlist':
      return nonEmptyArray(game.places) && Number.isInteger(game.goal) && game.goal > 0
    case 'fortune':
      return nonEmptyArray(game.items)
    case 'yearcard':
      return typeof game.title === 'string' && nonEmptyArray(game.prompts) && game.prompts.every((prompt) => Array.isArray(prompt.options) && prompt.options.length >= 2)
    case 'yearshare':
      return true
    default:
      return isKitGame(game)
  }
}

/** Игра задания, если клиент её знает; иначе задание идёт по `type`, как в старых сборках. */
export const adventTaskGame = (task: AdventTask): AdventGame | null =>
  task.game && ADVENT_SUPPORTED_GAMES.has(task.game.kind) && isRenderableGame(task.game) ? task.game : null

/**
 * Засчитывается ли задание самим открытием дверцы. `open` с игрой — нет:
 * `open` там лишь запасной путь для сборок, которые игру не знают.
 */
export const adventTaskCreditsOnOpen = (task: AdventTask): boolean => task.type === 'open' && !adventTaskGame(task)
