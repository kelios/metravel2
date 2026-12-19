import {
  gameRecordForEdition,
  isGameProgressEmpty,
  mergeGameProgress,
  parseGameOwnerProgress,
  type GameOwnerProgress,
  type GameProgressRecord,
} from '@/utils/games/gameProgressMerge'

const record = (patch: Partial<GameProgressRecord>): GameProgressRecord =>
  ({ edition: 'e1', status: 'started', bestScore: null, firstCompletedAt: null, ...patch })

describe('mergeGameProgress (#4274)', () => {
  it('unites activities: earliest first completion, best score, completion wins', () => {
    const account: GameOwnerProgress = {
      activities: {
        'quiz:poland': record({ status: 'completed', bestScore: 6, firstCompletedAt: '2026-12-10T10:00:00.000Z' }),
        'deck:kids': record({ round: { cursor: 2 } }),
      },
      routeTasks: { '1:one': 'skipped' },
    }
    const guest: GameOwnerProgress = {
      activities: {
        'quiz:poland': record({ status: 'completed', bestScore: 9, firstCompletedAt: '2026-12-01T10:00:00.000Z' }),
        'quiz:world': record({ round: { index: 3, score: 2, answer: null } }),
        'deck:kids': record({ round: { cursor: 5 } }),
      },
      routeTasks: { '1:one': 'done', '1:two': 'skipped' },
    }
    const merged = mergeGameProgress(account, guest)
    expect(merged.activities['quiz:poland']).toEqual(record({ status: 'completed', bestScore: 9, firstCompletedAt: '2026-12-01T10:00:00.000Z' }))
    expect(merged.activities['quiz:world'].round).toEqual({ index: 3, score: 2, answer: null })
    // Незавершённый раунд не склеивается: остаётся раунд аккаунта.
    expect(merged.activities['deck:kids'].round).toEqual({ cursor: 2 })
    expect(merged.routeTasks).toEqual({ '1:one': 'done', '1:two': 'skipped' })
  })

  it('takes the round from the source only when the target has none', () => {
    const merged = mergeGameProgress(
      { activities: { 'deck:kids': record({ edition: 'e2', status: 'completed', bestScore: 4, firstCompletedAt: '2026-12-02' }) }, routeTasks: {} },
      { activities: { 'deck:kids': record({ edition: 'e1', round: { cursor: 1 }, view: 'round' }) }, routeTasks: {} },
    )
    expect(merged.activities['deck:kids']).toEqual(record({
      edition: 'e1', status: 'completed', bestScore: 4, firstCompletedAt: '2026-12-02', round: { cursor: 1 }, view: 'round',
    }))
  })

  it('is idempotent: merging the same guest twice duplicates nothing', () => {
    const account: GameOwnerProgress = { activities: { a: record({ bestScore: 1 }) }, routeTasks: {} }
    const guest: GameOwnerProgress = {
      activities: { a: record({ status: 'completed', bestScore: 3, firstCompletedAt: '2026-12-05' }), b: record({ round: [1] }) },
      routeTasks: { '7:x': 'done' },
    }
    const once = mergeGameProgress(account, guest)
    expect(mergeGameProgress(once, guest)).toEqual(once)
    expect(mergeGameProgress(once, once)).toEqual(once)
  })

  it('resets an unfinished round on a new edition and keeps the completion', () => {
    const done = record({ status: 'completed', bestScore: 7, firstCompletedAt: '2026-12-03', round: { index: 10 }, view: 'round' })
    expect(gameRecordForEdition(done, 'e1')).toBe(done)
    expect(gameRecordForEdition(done, 'e2')).toEqual(record({ edition: 'e2', status: 'completed', bestScore: 7, firstCompletedAt: '2026-12-03' }))
    expect(gameRecordForEdition(undefined, 'e3')).toEqual(record({ edition: 'e3' }))
  })

  it('drops malformed persisted entries and keeps valid ones', () => {
    const parsed = parseGameOwnerProgress({
      activities: {
        ok: { edition: 'e', status: 'completed', bestScore: 2, firstCompletedAt: '2026-12-01', view: 'description' },
        badStatus: { edition: 'e', status: 'won' },
        noEdition: { status: 'started' },
        oddFields: { edition: 'e', status: 'started', bestScore: 'x', view: 'sideways' },
      },
      routeTasks: { '1:a': 'done', '1:b': 'maybe' },
    })
    expect(parsed.activities).toEqual({
      ok: record({ edition: 'e', status: 'completed', bestScore: 2, firstCompletedAt: '2026-12-01', view: 'description' }),
      oddFields: record({ edition: 'e' }),
    })
    expect(parsed.routeTasks).toEqual({ '1:a': 'done' })
    expect(isGameProgressEmpty(parseGameOwnerProgress(null))).toBe(true)
  })
})
