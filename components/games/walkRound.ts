import { asGameRecord } from '@/utils/games/gameProgressMerge'

export type WalkRound = {
  order: number[]
  cursor: number
  completed: number
  phase: 'cards' | 'finale' | 'done'
}

export function startWalkRound(cardCount: number): WalkRound {
  const order = Array.from({ length: cardCount }, (_, index) => index)
  for (let index = order.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[order[index], order[other]] = [order[other], order[index]]
  }
  return { order, cursor: 0, completed: 0, phase: 'cards' }
}

export function canResumeWalkRound(round: WalkRound, goal: number): boolean {
  return round.phase === 'finale' && round.completed < goal && round.cursor < round.order.length
}

export function advanceWalkRound(
  round: WalkRound,
  action: 'complete' | 'skip' | 'finish' | 'resume',
  goal: number,
): WalkRound {
  if (action === 'resume') return canResumeWalkRound(round, goal) ? { ...round, phase: 'cards' } : round
  if (round.phase === 'done') return round
  if (round.phase === 'finale') {
    return action === 'finish' ? { ...round, phase: 'done' } : round
  }
  if (action === 'finish') return { ...round, phase: 'finale' }

  const completed = round.completed + Number(action === 'complete')
  const cursor = round.cursor + 1
  const phase = completed >= goal || cursor >= round.order.length ? 'finale' : 'cards'
  return { ...round, completed, cursor, phase }
}

export function restoreWalkRound(value: unknown, cardCount: number, goal: number): WalkRound | null {
  const stored = asGameRecord(value)
  if (!stored) return null
  const { order, cursor, completed, phase } = stored
  if (!Array.isArray(order) || order.length !== cardCount || new Set(order).size !== cardCount ||
      !order.every(index => Number.isInteger(index) && index >= 0 && index < cardCount) ||
      typeof cursor !== 'number' || !Number.isInteger(cursor) || cursor < 0 || cursor > order.length ||
      typeof completed !== 'number' || !Number.isInteger(completed) || completed < 0 || completed > Math.min(cursor, goal) ||
      (phase !== 'cards' && phase !== 'finale' && phase !== 'done') ||
      (phase === 'cards' && (cursor === order.length || completed === goal))) {
    return null
  }
  return { order, cursor, completed, phase }
}
