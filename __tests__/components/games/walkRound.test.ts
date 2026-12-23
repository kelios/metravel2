import { advanceWalkRound, startWalkRound, restoreWalkRound } from '@/components/games/walkRound'

describe('walk round', () => {
  it.each([5, 6])('presents the finale once players complete %i ordinary cards', goal => {
    let round = startWalkRound(11)
    for (let i = 0; i < goal; i++) {
      expect(round.phase).toBe('cards')
      round = advanceWalkRound(round, 'complete', goal)
    }
    expect(round).toMatchObject({ phase: 'finale', completed: goal })
  })

  it('serves every ordinary card once and ends on exhaustion even with no completions', () => {
    let round = startWalkRound(11)
    const seen = []
    while (round.phase === 'cards') {
      seen.push(round.order[round.cursor])
      round = advanceWalkRound(round, 'skip', 5)
    }
    expect(seen.sort((a, b) => a - b)).toEqual(Array.from({ length: 11 }, (_, i) => i))
    expect(round).toMatchObject({ phase: 'finale', completed: 0 })
  })

  it('allows an early finale, then finishes without changing the completed count', () => {
    const round = advanceWalkRound(startWalkRound(11), 'complete', 5)
    const finale = advanceWalkRound(round, 'finish', 5)
    expect(finale).toMatchObject({ phase: 'finale', completed: 1 })
    expect(advanceWalkRound(finale, 'skip', 5)).toBe(finale)
    const finished = advanceWalkRound(finale, 'finish', 5)
    expect(finished).toMatchObject({ phase: 'done', completed: 1 })
    expect(advanceWalkRound(finished, 'complete', 5)).toBe(finished)
    expect(startWalkRound(11)).toMatchObject({ phase: 'cards', completed: 0, cursor: 0 })
  })
})

it('restores the shuffle and cursor, without replaying completed or skipped cards', () => {
  const first = startWalkRound(11)
  const progressed = advanceWalkRound(advanceWalkRound(first, 'complete', 5), 'skip', 5)
  const restored = restoreWalkRound(JSON.parse(JSON.stringify(progressed)), 11, 5)
  expect(restored).toEqual(progressed)
  const seen = first.order.slice(0, 2)
  expect(seen).not.toContain(restored?.order[restored.cursor])
  expect(restored?.completed).toBe(1)
  expect(restoreWalkRound({ ...progressed, order: [...progressed.order.slice(1), progressed.order[1]] }, 11, 5)).toBeNull()
  expect(restoreWalkRound({ ...progressed, completed: 3 }, 11, 5)).toBeNull()
  expect(restoreWalkRound({ ...progressed, cursor: 11 }, 11, 5)).toBeNull()
  expect(restoreWalkRound({ ...progressed, phase: 'finale' }, 11, 5)).toMatchObject({ phase: 'finale', completed: 1 })
})

it('resumes an early finale without changing the order, cursor or score', () => {
  for (const original of [startWalkRound(11), advanceWalkRound(startWalkRound(11), 'complete', 5)]) {
    const finale = advanceWalkRound(original, 'finish', 5)
    expect(advanceWalkRound(finale, 'resume', 5)).toEqual(original)
    const done = advanceWalkRound(finale, 'finish', 5)
    expect(advanceWalkRound(done, 'resume', 5)).toBe(done)
  }
  const shortRound = startWalkRound(1)
  const exhausted = advanceWalkRound(shortRound, 'skip', 5)
  const reachedGoal = advanceWalkRound(startWalkRound(11), 'complete', 1)
  expect(advanceWalkRound(exhausted, 'resume', 5)).toBe(exhausted)
  expect(advanceWalkRound(reachedGoal, 'resume', 1)).toBe(reachedGoal)
})


it('undoes only the last skipped card and completes it once without changing the order or score prematurely', () => {
  const initial = startWalkRound(5)
  const skipped = advanceWalkRound(initial, 'skip', 5)
  expect(skipped.completed).toBe(0)
  const restored = restoreWalkRound(JSON.parse(JSON.stringify(skipped)), 5, 5)!
  const back = advanceWalkRound(restored, 'undoSkip', 5)
  expect(back).toEqual(initial)
  expect(advanceWalkRound(back, 'undoSkip', 5)).toBe(back)
  const completed = advanceWalkRound(back, 'complete', 5)
  expect(completed.completed).toBe(1)
  const next = advanceWalkRound(completed, 'skip', 5)
  const undoneNext = advanceWalkRound(next, 'undoSkip', 5)
  expect(undoneNext.completed).toBe(1)
  expect(undoneNext.order).toEqual(initial.order)
  expect(advanceWalkRound(undoneNext, 'complete', 5).completed).toBe(2)
})
it('allows undo after exhausting the deck but never infers a skip from a legacy or invalid snapshot', () => {
  const skipped = advanceWalkRound(startWalkRound(1), 'skip', 5)
  expect(skipped.phase).toBe('finale')
  expect(advanceWalkRound(skipped, 'undoSkip', 5)).toMatchObject({ phase: 'cards', cursor: 0, completed: 0 })
  const { undoableSkip: _legacyOmitted, ...legacy } = skipped
  const restored = restoreWalkRound(legacy, 1, 5)!
  expect(advanceWalkRound(restored, 'undoSkip', 5)).toBe(restored)
  expect(restoreWalkRound({ ...skipped, completed: 1 }, 1, 5)).toBeNull()
})
