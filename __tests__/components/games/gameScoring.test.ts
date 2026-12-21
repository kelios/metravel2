import { gameLeaders } from '@/components/games/gamePlayMode'
import { initialMiniGameScore, updateMiniGameScore as update } from '@/components/games/gameScoring'

describe('mini-game confidence stakes', () => {
  it('settles independent simultaneous bets and carries negative totals into the next attempt', () => {
    const start = initialMiniGameScore()
    const first = update(start, { type: 'bet', team: 1, attempt: 0, stake: 3 })
    const both = update(first, { type: 'bet', team: 2, attempt: 0, stake: 2 })
    const missed = update(both, { type: 'answer', team: 1, attempt: 0, correct: false })
    expect(missed[2]).toEqual({ points: 0, stake: 2, attempt: 0 })
    const result = update(missed, { type: 'answer', team: 2, attempt: 0, correct: true })
    expect(result).toEqual({
      1: { points: -3, stake: null, attempt: 1 },
      2: { points: 2, stake: null, attempt: 1 },
    })
    const next = update(result, { type: 'bet', team: 1, attempt: 1, stake: 1 })
    expect(update(next, { type: 'answer', team: 1, attempt: 1, correct: true })[1].points).toBe(-2)
    expect(start[1]).toEqual({ points: 0, stake: null, attempt: 0 })
  })

  it.each([-1, 0, 1.5, 4, NaN, Infinity])('rejects stake %s', stake => {
    const score = initialMiniGameScore()
    expect(update(score, { type: 'bet', team: 1, attempt: 0, stake })).toBe(score)
  })

  it('locks stakes and ignores repeated, stale and premature actions', () => {
    const score = initialMiniGameScore()
    const bet = { type: 'bet', team: 2, attempt: 0, stake: 1 } as const
    const answer = { type: 'answer', team: 2, attempt: 0, correct: true } as const
    expect(update(score, answer)).toBe(score)
    expect(update(score, { ...bet, attempt: 1 })).toBe(score)
    const pending = update(score, bet)
    expect(update(pending, { ...bet, stake: 3 })).toBe(pending)
    expect(update(pending, { ...answer, team: 1 })).toBe(pending)
    const done = update(pending, answer)
    expect(update(done, answer)).toBe(done)
    expect(update(done, bet)).toBe(done)
    const next = update(done, { ...bet, attempt: 1 })
    expect(update(next, answer)).toBe(next)
    expect(next[2]).toEqual({ points: 1, attempt: 1, stake: 1 })
  })
})

it.each([
  { scores: [], leaders: [] },
  { scores: [0, 0], leaders: [] },
  { scores: [2, 1, 2], leaders: [0, 2] },
  { scores: [-3, -1], leaders: [1] },
  { scores: [0, -1], leaders: [0] },
  { scores: [-2, -2], leaders: [0, 1] },
])('finds leaders for $scores', ({ scores, leaders }) => {
  expect(gameLeaders(scores)).toEqual(leaders)
})
