type Team = 1 | 2
type Stake = 1 | 2 | 3
type TeamScore = Readonly<{ points: number; attempt: number; stake: Stake | null }>
export type MiniGameScore = Readonly<Record<Team, TeamScore>>

export function initialMiniGameScore(): MiniGameScore {
  return {
    1: { points: 0, attempt: 0, stake: null },
    2: { points: 0, attempt: 0, stake: null },
  }
}

type ScoreAction = { team: Team; attempt: number } & (
  | { type: 'bet'; stake: number }
  | { type: 'revise'; stake: number }
  | { type: 'answer'; correct: boolean }
)

/** Номер попытки берётся при показе задания. Поздний ответ не тратит следующую ставку. */
export function updateMiniGameScore(score: MiniGameScore, action: ScoreAction): MiniGameScore {
  const { team, attempt } = action
  if (team !== 1 && team !== 2) return score
  const current = score[team]
  if (current.attempt !== attempt) return score

  if (action.type === 'bet' || action.type === 'revise') {
    const { stake } = action
    if ((action.type === 'bet' ? current.stake !== null : current.stake === null) || (stake !== 1 && stake !== 2 && stake !== 3)) return score
    return { ...score, [team]: { ...current, stake } }
  }

  if (action.type !== 'answer' || current.stake === null || typeof action.correct !== 'boolean') return score
  const points = current.points + (action.correct ? current.stake : -current.stake)
  return { ...score, [team]: { points, attempt: attempt + 1, stake: null } }
}

/** Индексы лидеров для таблицы игроков. При всех нулях никого не выделяем. */
export function gameLeaders(scores: readonly number[]): number[] {
  if (scores.every(score => score === 0)) return []
  const best = Math.max(...scores)
  return scores.flatMap((score, player) => (score === best ? [player] : []))
}
