import type { GameActivity } from '@/components/games/gameActivity'

/** Formats whose native package contents have an actual offline reader and validator. */
export function isPersistableGame(game: GameActivity): boolean {
  return game.kind === 'quiz' || game.kind === 'deck' || game.kind === 'coloring' || game.kind === 'route-tasks'
}
