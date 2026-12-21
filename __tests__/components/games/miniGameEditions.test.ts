import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'
import { parseMiniGameEdition, type MiniGameEdition } from '@/components/games/gameQuestionData'
import reveal from '@/data/walkGames/editorial/mini-reveal.json'
import memory from '@/data/walkGames/editorial/mini-memory.json'
import truefalse from '@/data/walkGames/editorial/mini-truefalse.json'
import estimate from '@/data/walkGames/editorial/mini-estimate.json'

function answerKey(game: MiniGameEdition) {
  switch (game.kind) {
    case 'reveal': return [[game.travelId, game.image, game.options.length, game.answer]]
    case 'memory': return game.pairs.map(({ travelId, image }) => [travelId, image])
    case 'truefalse': return game.items.map(({ travelId, isTrue }) => [travelId, isTrue])
    case 'estimate': return game.questions.map(({ travelId, min, max, step, answer }) => [travelId, min, max, step, answer])
  }
}

const packs = [reveal, memory, truefalse, estimate]

it('keeps four independent addresses for the four supported mechanics', () => {
  expect(new Set(packs.map(pack => pack.activity.slug)).size).toBe(4)
  expect(packs.map(pack => pack.activity.engine)).toEqual(['reveal', 'memory', 'truefalse', 'estimate'])
})

it.each(packs)('preserves the answer key and media for $activity.slug in every language', pack => {
  const { activity, translations, bindings } = pack
  expect(pack.format).toBe(1)
  expect(Object.keys(translations).sort()).toEqual(['be', 'en', 'pl', 'uk'])
  const keys = [activity, ...Object.values(translations)].map(copy => {
    expect(copy.title.trim()).not.toBe('')
    expect(copy.summary.trim()).not.toBe('')
    const detail = parseGameActivityDetail({ ...activity, ...copy, bindings, edition: 1 })
    expect(detail).not.toBeNull()
    const game = parseMiniGameEdition(detail!)
    expect(game).toEqual(copy.payload.game)
    const key = answerKey(game!)
    expect(new Set(key.map(row => String(row[0])))).toEqual(new Set(bindings.map(binding => binding.target_id)))
    return key
  })
  for (const key of keys.slice(1)) expect(key).toEqual(keys[0])
})
