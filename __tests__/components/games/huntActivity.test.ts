import { parseHunt } from '@/components/games/huntActivity'

const detail = {
  id: 'kolozha-wall',
  questStepId: 125,
  prompt: 'Найди деталь стены.',
  imageUrl: 'https://metravel.by/travel-games-media/hunt-01/kolozha.webp',
}
const wrap = (...details: unknown[]) => ({ schemaVersion: 1, details })

it('accepts a precise public quest step and immutable same-origin contour', () => {
  expect(parseHunt(wrap(detail))).toEqual([detail])
})

it.each([
  null, {}, wrap(), wrap(detail, detail), wrap({ ...detail, questStepId: 0 }),
  wrap({ ...detail, questStepId: '125' }), wrap({ ...detail, prompt: ' ' }),
  wrap({ ...detail, imageUrl: 'http://metravel.by/travel-games-media/hunt-01/kolozha.webp' }),
  wrap({ ...detail, imageUrl: 'https://other.example/travel-games-media/hunt-01/kolozha.webp' }),
  wrap({ ...detail, imageUrl: detail.imageUrl + '?token=private' }),
  wrap({ ...detail, correctAnswer: 'secret' }),
])('rejects unusable or answer-leaking pack %j', payload => expect(parseHunt(payload)).toBeNull())

it('counts trimmed Unicode code points exactly like the publishing validator', () => {
  const prompt = '𐍈'.repeat(1200)
  expect(parseHunt(wrap({ ...detail, prompt: '  ' + prompt + '  ' }))).toEqual([{ ...detail, prompt }])
  expect(parseHunt(wrap({ ...detail, prompt: prompt + 'а' }))).toBeNull()
})
