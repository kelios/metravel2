import { parseRoadQuiz, QUIZ_LEVELS, QUIZ_ROUND_SIZE } from '@/components/games/gamesMedia'
import { answerQuizQuestion, initialQuizRound, orderedQuizQuestions, readQuizOrder, restoreQuizRound } from '@/components/games/quizRound'

const questionPool = QUIZ_LEVELS.flatMap(level => Array.from({ length: 12 }, (_, index) => ({
  id: `${level}-${index}`, level, prompt: `Question ${index}`, explanation: 'Explanation',
  choices: ['a', 'b', 'c', 'd'].map(id => ({ id, label: id.toUpperCase() })), correctChoiceId: 'b',
  sourceUrl: 'https://example.test/source',
})))
const payload = { schemaVersion: 2, id: 'quiz-v2', title: 'Quiz v2', locale: 'en', questions: questionPool }

it('samples ten questions of the selected level and shuffles choices without changing their identities', () => {
  const { questions } = parseRoadQuiz(payload, 'quiz-v2')
  const adult = orderedQuizQuestions(questions, { level: 'adult', seed: 56 })
  const younger = orderedQuizQuestions(questions, { level: 'age-8-10', seed: 56 })
  const replay = orderedQuizQuestions(questions, { level: 'adult', seed: 24 })
  expect(adult).toHaveLength(QUIZ_ROUND_SIZE)
  expect(new Set(adult.map(q => q.id)).size).toBe(QUIZ_ROUND_SIZE)
  expect(younger.every(q => q.level === 'age-8-10')).toBe(true)
  expect(replay.map(q => q.id)).not.toEqual(adult.map(q => q.id))
  const common = replay.filter(q => adult.some(previous => q.id === previous.id))
  expect(common.some(q => q.choices.map(choice => choice.id).join() !==
    adult.find(previous => previous.id === q.id)?.choices.map(choice => choice.id).join())).toBe(true)
  expect(replay.every(q => q.correctChoiceId === 'b')).toBe(true)
  expect(questions[0].choices.map(choice => choice.id)).toEqual(['a', 'b', 'c', 'd'])
})

it('pins the sample and reordered choices to the saved level and seed', () => {
  const { questions } = parseRoadQuiz(payload)
  const order = { level: 'adult', seed: 56 } as const
  const started = orderedQuizQuestions(questions, order)
  const saved = JSON.parse(JSON.stringify(answerQuizQuestion({ ...initialQuizRound, order }, started[0], 'b')))
  const restored = readQuizOrder(saved, QUIZ_LEVELS)
  expect(restored).toEqual(order)
  const resumed = orderedQuizQuestions(questions, restored!)
  expect(resumed).toEqual(started)
  expect(restoreQuizRound(saved, resumed)).toEqual({ index: 0, score: 1, answer: 'b' })
  expect(readQuizOrder({ order: { level: 'adult', seed: -1 } }, QUIZ_LEVELS)).toBeNull()
})

it('honours optional first-party photos and structured links while discarding malformed fields', () => {
  const questions = [
    { ...questionPool[0], photo: { url: '/travel-games-media/v2/castle.webp', alt: 'Castle' },
      followUp: { kind: 'travel', slug: 'castle-walk' } },
    { ...questionPool[1], photo: { url: 'https://elsewhere.test/photo.webp', alt: 'Other' },
      followUp: { kind: 'quest', city: 'wawel', quest: 'dragon' } },
    { ...questionPool[2], followUp: { kind: 'travel', slug: 'https://elsewhere.test/path' } },
    ...questionPool.slice(3),
  ]
  const parsed = parseRoadQuiz({ ...payload, questions }).questions
  expect(parsed[0]).toMatchObject({
    photo: { url: 'https://metravel.by/travel-games-media/v2/castle.webp', alt: 'Castle' },
    followUp: { kind: 'travel', href: '/travels/castle-walk' },
  })
  expect(parsed[1].photo).toBeUndefined()
  expect(parsed[1].followUp).toEqual({ kind: 'quest', href: '/quests/wawel/dragon' })
  expect(parsed[2].followUp).toBeUndefined()
})

it('does not expose a level whose authored pool cannot vary across rounds', () => {
  expect(() => parseRoadQuiz({ ...payload, questions: questionPool.slice(0, -2) })).toThrow(/pool/)
  expect(() => parseRoadQuiz({ ...payload, questions: [{ ...questionPool[0], level: 'unknown' }, ...questionPool.slice(1)] })).toThrow(/level/)
})
