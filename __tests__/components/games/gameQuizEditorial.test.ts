import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { parseRoadQuiz, QUIZ_LEVELS, QUIZ_ROUND_SIZE } from '@/components/games/gamesMedia'
import { orderedQuizQuestions } from '@/components/games/quizRound'
import { ROAD_QUIZ_TITLES } from '@/data/walkGames/quizTitles'

it.each(['belarus', 'poland'] as const)('plays the Russian %s catalog file with 30 questions per level', (id) => {
  const path = resolve(__dirname, '../../../data/walkGames/editorial', `quiz-${id}.ru.json`)
  const file = JSON.parse(readFileSync(path, 'utf8'))
  const title = ROAD_QUIZ_TITLES[id]
  expect(file).toMatchObject({
    format: 1,
    activity: {
      slug: `quiz-${id}`, legacy_id: id, kind: 'quiz', title,
      payload: { schemaVersion: 2, locale: 'ru', title },
    },
  })
  const { questions } = parseRoadQuiz(file.activity.payload, id)
  expect(new Set(questions.map(q => q.prompt.trim().toLowerCase())).size).toBe(questions.length)
  for (const question of questions) {
    expect(question.followUp).toEqual({ kind: 'travel', href: expect.stringMatching(/^\/travels\/[a-z0-9-]+$/) })
    expect(new URL(question.sourceUrl).protocol).toBe('https:')
    expect(question.explanation).toMatch(/[.!?] +[^.!?]+[.!?]$/u)
  }
  for (const level of QUIZ_LEVELS) {
    expect(questions.filter(q => q.level === level)).toHaveLength(30)
    for (const seed of [0, 4292]) {
      const round = orderedQuizQuestions(questions, { level, seed })
      expect(round).toHaveLength(QUIZ_ROUND_SIZE)
      expect(new Set(round.map(q => q.id)).size).toBe(QUIZ_ROUND_SIZE)
      expect(round.every(q => q.level === level)).toBe(true)
    }
  }
})
