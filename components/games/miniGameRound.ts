import type { MiniGameEdition } from './gameQuestionData'
import { initialMiniGameScore, updateMiniGameScore } from './gameScoring'
import type { GamePlaySettings } from './gamePlayMode'

export type MiniPlay = GamePlaySettings | { mode: 'teams'; players: 2 } | {mode:'kids';players:2}

export function newMiniRound(play: MiniPlay) {
  return {
    moves: 0,
    hits: 0,
    points: Array<number>(play.players).fill(0),
    bets: initialMiniGameScore(),
    phase: 'playing' as 'playing' | 'mark' | 'feedback',
    marked: [] as number[],
    memoryOpened:false,
    ready: play.mode !== 'pass',
    done: false,
  }
}

type Round = ReturnType<typeof newMiniRound>
type Event =
  | { type: 'bet'; team: 1 | 2; stake: number }
  | { type: 'revise'; team: 1 | 2; stake: number; attempt: number }
  | { type: 'answer'; correct: boolean }
  | { type: 'mark'; player: number }
  | { type: 'ready' | 'settle' | 'next' | 'complete' | 'memory-opened' }

export function miniTurn(round: Round, play: MiniPlay, kind: MiniGameEdition['kind']) {
  const player = round.moves % play.players
  const host = kind !== 'memory' && (play.mode === 'aloud' || play.mode === 'teams')
  const teams: (1 | 2)[] = play.mode !== 'teams' ? [] : host ? [1, 2] : [player === 0 ? 1 : 2]
  const needsStake = round.phase === 'playing' && teams.some(team => round.bets[team].stake === null)
  return { player, host, teams, locked: !round.ready || needsStake || round.phase === 'mark' }
}

/** Ведущий отмечает ответы до перехода к следующей карточке. Мемори оценивает каждую пару сразу. */
export function miniRoundStep(
  round: Round, play: MiniPlay, kind: MiniGameEdition['kind'], event: Event,
): Round {
  const { player, host, teams, locked } = miniTurn(round, play, kind)
  if (event.type === 'complete') return { ...round, done: true, ready: true }
  if (round.phase === 'mark') {
    if (event.type === 'mark' && host && Number.isSafeInteger(event.player) && event.player>=0 && event.player<play.players) {
      const marked = round.marked.includes(event.player)
        ? round.marked.filter(index => index !== event.player) : [...round.marked, event.player]
      return { ...round, marked }
    }
    if (event.type !== 'settle') return round
  } else {
    if (round.done) return round
    if (event.type === 'next' && round.phase === 'feedback') {
      return { ...round, phase: 'playing', ready: play.mode !== 'pass' }
    }
    if (round.phase !== 'playing') return round
    if (event.type === 'ready') return { ...round, ready: true }
    if(event.type==='memory-opened') return kind==='memory'&&!locked?{...round,memoryOpened:true}:round
    if (event.type === 'bet' && !round.memoryOpened && teams.includes(event.team)) {
      const bets = updateMiniGameScore(round.bets, { ...event, attempt: round.bets[event.team].attempt })
      return { ...round, bets }
    }
    if (event.type === 'revise' && !round.memoryOpened && teams.includes(event.team)) {
      return { ...round,bets:updateMiniGameScore(round.bets,event) }
    }
    if (event.type !== 'answer' || locked) return round
    if (host) return { ...round, phase: 'mark' }
  }

  const winners = host ? round.marked : event.type === 'answer' && event.correct ? [player] : []
  let bets = round.bets
  for (const team of teams) {
    bets = updateMiniGameScore(bets, {
      type: 'answer', team, correct: winners.includes(team - 1), attempt: bets[team].attempt,
    })
  }
  const points = play.mode === 'teams' ? [bets[1].points, bets[2].points]
    : round.points.map((value, index) => value + Number(winners.includes(index)))
  // При промахе обе карты должны оставаться видны до их закрытия движком.
  const feedback = kind === 'estimate' || kind === 'truefalse' || (kind === 'memory' && !winners.length)
  return {
    ...round, moves: round.moves + 1, hits: round.hits + Number(winners.length > 0),
    points, bets, marked: [], memoryOpened:false, phase: feedback ? 'feedback' : 'playing',
    ready: round.done || feedback || play.mode !== 'pass',
  }
}
