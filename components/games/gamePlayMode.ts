import type { GameIconName } from './GamesUi'

/**
 * Как играют несколько человек (`games-round.md` → 2). Режим и игроки живут только в раунде
 * на этом устройстве: в события, в прогресс и на карточку результата они не попадают.
 */
export type GamePlayMode = 'together' | 'pass' | 'aloud'
export const GAME_PLAY_MODES: readonly GamePlayMode[] = ['together', 'pass', 'aloud']

export const GAME_PLAYERS_MIN = 2
export const GAME_PLAYERS_MAX = 6
/** Игрок отличается номером и фигурой, а не только цветом. */
export const GAME_PLAYER_ICONS: readonly GameIconName[] = ['circle', 'square', 'triangle', 'star', 'heart', 'hexagon']

export type GamePlaySettings = { mode: GamePlayMode; players: number }
export const DEFAULT_GAME_PLAY: GamePlaySettings = { mode: 'together', players: GAME_PLAYERS_MIN }

export function clampPlayers(value: number): number {
  return Math.min(GAME_PLAYERS_MAX, Math.max(GAME_PLAYERS_MIN, Math.round(value)))
}

/** Чей ход в режиме «Передаём телефон»: вопросы идут по кругу с первого игрока. */
export function playerForQuestion(index: number, players: number): number {
  return index % clampPlayers(players)
}

/** Очки по игрокам: `null`, пока очков нет. Победителей может быть несколько. */
export function gameLeaders(scores: readonly number[]): number[] {
  const best = Math.max(0, ...scores)
  return best === 0 ? [] : scores.flatMap((score, player) => (score === best ? [player] : []))
}
