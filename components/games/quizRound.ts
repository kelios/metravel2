import type { QuizQuestion } from './gamesMedia'
import { asGameRecord } from '@/utils/games/gameProgressMerge'

export const initialQuizRound = { index: 0, score: 0, answer: null } as {
  index: number
  score: number
  answer: string | null
}

export function answerQuizQuestion(
  round: typeof initialQuizRound,
  question: QuizQuestion,
  choiceId: string,
) {
  if (round.answer !== null || !question.choices.some(choice => choice.id === choiceId)) return round
  return { ...round, answer: choiceId, score: round.score + Number(choiceId === question.correctChoiceId) }
}

export function advanceQuizRound(round: typeof initialQuizRound) {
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
