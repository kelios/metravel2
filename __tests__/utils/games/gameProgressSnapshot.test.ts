// #4404: что из прогресса игр уходит на сервер и как читается ответ (#4279).

import {
  gameProgressSnapshotSignature,
  hasUnsyncedGameProgress,
  parseGameProgressServerState,
  toGameProgressSnapshot,
} from '@/utils/games/gameProgressSnapshot'
import type { GameProgressRecord } from '@/utils/games/gameProgressMerge'

const completed = (overrides: Partial<GameProgressRecord> = {}): GameProgressRecord => ({
  edition: '3', status: 'completed', bestScore: 5, firstCompletedAt: '2026-12-10T10:00:00.000Z', ...overrides,
})

describe('toGameProgressSnapshot', () => {
  it('sends only the facts of an activity: no round, no deck view, no route tasks', () => {
    const snapshot = toGameProgressSnapshot({
      'quiz:poland': completed({ round: { index: 2, players: ['Аня', 'Миша'] }, view: 'round' }),
      'deck:kids': { edition: '/kids-v1.json', status: 'started', bestScore: null, firstCompletedAt: null, view: 'description' },
    })

    expect(snapshot).toEqual({
      activities: {
        'deck:kids': { edition: '/kids-v1.json', status: 'started', bestScore: null, firstCompletedAt: null },
        'quiz:poland': { edition: '3', status: 'completed', bestScore: 5, firstCompletedAt: '2026-12-10T10:00:00.000Z' },
      },
    })
    expect(JSON.stringify(snapshot)).not.toMatch(/round|view|routeTasks|Аня/)
  })

  it('skips records the caller parks and orders keys for a stable signature', () => {
    const a = toGameProgressSnapshot({ 'quiz:b': completed(), 'quiz:a': completed() })
    const b = toGameProgressSnapshot({ 'quiz:a': completed(), 'quiz:b': completed() })
    expect(Object.keys(a.activities)).toEqual(['quiz:a', 'quiz:b'])
    expect(gameProgressSnapshotSignature(a)).toBe(gameProgressSnapshotSignature(b))

    const skipped = toGameProgressSnapshot({ 'quiz:a': completed(), 'quiz:b': completed() }, (key) => key === 'quiz:b')
    expect(Object.keys(skipped.activities)).toEqual(['quiz:a'])
  })

  it('a move inside the round does not change the signature, a completion does', () => {
    const before = gameProgressSnapshotSignature(toGameProgressSnapshot({ 'quiz:a': { ...completed(), round: { index: 1 } } }))
    const move = gameProgressSnapshotSignature(toGameProgressSnapshot({ 'quiz:a': { ...completed(), round: { index: 2 } } }))
    const better = gameProgressSnapshotSignature(toGameProgressSnapshot({ 'quiz:a': completed({ bestScore: 6 }) }))
    expect(move).toBe(before)
    expect(better).not.toBe(before)
  })
})

describe('hasUnsyncedGameProgress', () => {
  const local = (record: GameProgressRecord) => toGameProgressSnapshot({ 'quiz:a': record })

  it('sees a record, a completion, a better score and an earlier first completion the server lacks', () => {
    expect(hasUnsyncedGameProgress(local(completed()), {})).toBe(true)
    expect(hasUnsyncedGameProgress(local(completed()), {
      'quiz:a': { edition: '3', status: 'started', bestScore: null, firstCompletedAt: null },
    })).toBe(true)
    expect(hasUnsyncedGameProgress(local(completed({ bestScore: 7 })), { 'quiz:a': completed() })).toBe(true)
    expect(hasUnsyncedGameProgress(local(completed({ firstCompletedAt: '2026-12-01T10:00:00.000Z' })), {
      'quiz:a': completed(),
    })).toBe(true)
  })

  it('a record the server already knows (even under another edition label) is in sync', () => {
    expect(hasUnsyncedGameProgress(local(completed({ edition: '/poland-v2.json' })), { 'quiz:a': completed() })).toBe(false)
    expect(hasUnsyncedGameProgress(local(completed({ bestScore: 3 })), { 'quiz:a': completed() })).toBe(false)
    expect(hasUnsyncedGameProgress(
      local({ edition: '3', status: 'started', bestScore: null, firstCompletedAt: null }),
      { 'quiz:a': completed() },
    )).toBe(false)
  })
})

describe('parseGameProgressServerState', () => {
  it('reads the merged PUT answer in the store shape and keeps unknown and rejected keys', () => {
    const state = parseGameProgressServerState({
      activities: {
        'quiz:a': completed(),
        'quiz:broken': { status: 'done' },
      },
      unknown: ['deck:draft', 7],
      rejected: [{ key: 'quiz:future', reason: 'future_completion' }, { key: 1 }],
    })

    expect(state.progress).toEqual({ activities: { 'quiz:a': completed() }, routeTasks: {} })
    expect(state.unknown).toEqual(['deck:draft'])
    expect(state.rejected).toEqual([{ key: 'quiz:future', reason: 'future_completion' }])
  })

  it('a GET answer has no unknown and rejected; a foreign shape is an empty progress', () => {
    expect(parseGameProgressServerState({ activities: {} })).toEqual({
      progress: { activities: {}, routeTasks: {} }, unknown: [], rejected: [],
    })
    expect(parseGameProgressServerState(null).progress.activities).toEqual({})
  })
})


it('syncs account route-task marks without weakening done to skipped', () => {
  const snapshot = toGameProgressSnapshot({}, undefined, { '201:mir': 'done' })
  expect(snapshot.routeTasks).toEqual({ '201:mir': 'done' })
  expect(hasUnsyncedGameProgress(snapshot, {}, { '201:mir': 'skipped' })).toBe(true)
  expect(hasUnsyncedGameProgress(snapshot, {}, { '201:mir': 'done' })).toBe(false)
  expect(parseGameProgressServerState({ routeTasks: { '201:mir': 'done', invalid: 'bad' }, unknownRouteTasks: ['201:x'] }).progress.routeTasks).toEqual({ '201:mir': 'done' })
})
