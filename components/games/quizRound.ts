import { QUIZ_ROUND_SIZE, type QuizLevel, type QuizQuestion } from './gamesMedia'
import { asGameRecord } from '@/utils/games/gameProgressMerge'

export const initialQuizRound = { index: 0, score: 0, answer: null } as {
  index: number
  score: number
  answer: string | null
}

export function answerQuizQuestion(
  round: QuizRoundState,
  question: QuizQuestion,
  choiceId: string,
) {
  if (round.answer !== null || !question.choices.some(choice => choice.id === choiceId)) return round
  return { ...round, answer: choiceId, score: round.score + Number(choiceId === question.correctChoiceId) }
}

export function advanceQuizRound(round: QuizRoundState) {
  if (round.answer === null) return round
  return { ...round, index: round.index + 1, answer: null }
}

// Saved progress is mutable, so validate the saved state against the loaded edition.
export function restoreQuizRound(value: unknown, questions: readonly QuizQuestion[]): typeof initialQuizRound | null {
  const stored = asGameRecord(value)
  if (!stored) return null
  const { index, score, answer } = stored
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index > questions.length ||
      typeof score !== 'number' || !Number.isInteger(score) || score < 0) return null
  const question = questions[index]
  if (answer !== null && (typeof answer !== 'string' || !question?.choices.some(choice => choice.id === answer))) return null
  const point = Number(answer !== null && question?.correctChoiceId === answer)
  if (score < point || score > index + point) return null
  return { index, score, answer }
}

export type QuizOrder = { level: QuizLevel; seed: number }
export type QuizRoundState = typeof initialQuizRound & { order?: QuizOrder }

export function newQuizOrder(level: QuizLevel, random = Math.random): QuizOrder {
  return { level, seed: Math.floor(random() * 2 ** 32) }
}

export function readQuizOrder(value: unknown, levels: readonly QuizLevel[]): QuizOrder | null {
  const order = asGameRecord(asGameRecord(value)?.order)
  const level = levels.find(item => item === order?.level)
  const seed = order?.seed
  return level && typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32
    ? { level, seed }
    : null
}

// The edition key pins the content; storing the seed pins both permutations across reloads.
export function orderedQuizQuestions(pool: readonly QuizQuestion[], order: QuizOrder): QuizQuestion[] {
  let seed = order.seed
  function shuffle<T>(values: readonly T[]): T[] {
    const result = [...values]
    for (let index = result.length - 1; index > 0; index--) {
      // A local PRNG for deterministic gameplay only, never security-sensitive.
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const next = Math.floor(seed / 2 ** 32 * (index + 1))
      const value = result[index]
      result[index] = result[next]
      result[next] = value
    }
    return result
  }
  return shuffle(pool.filter(question => question.level === order.level))
    .slice(0, QUIZ_ROUND_SIZE)
    .map(question => ({ ...question, choices: shuffle(question.choices) }))
}
