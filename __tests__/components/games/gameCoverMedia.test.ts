import { gameCoverMedia } from '@/components/games/gameCoverMedia'
import { apiGame } from '../home/homeGamesFixtures'

it.each([
  ['quiz', 'belarus'], ['quiz', 'poland'], ['quiz', 'world'],
  ['deck', 'kids'], ['deck', 'adults'], ['coloring', 'belarus-poland-01'],
] as const)('uses the first-release illustration for the catalog twin %s:%s', (kind, legacyId) => {
  const cover = gameCoverMedia(apiGame('new-slug', { kind, legacyId }))
  expect(cover.generated).toBe(true)
  expect(cover.source).toBeTruthy()
})

it('preserves the published cover and origin even for first-release games', () => {
  const coverUrl = 'https://metravel.by/travel-games-media/r1/quiz.webp'
  expect(gameCoverMedia(apiGame('quiz-belarus', { legacyId: 'belarus', coverUrl, coverOrigin: 'photo' })))
    .toEqual({ src: coverUrl, source: undefined, generated: false })
})

it('does not borrow a cover from another kind or guess by slug', () => {
  for (const legacyId of ['kids', '']) {
    expect(gameCoverMedia(apiGame('quiz-belarus', { legacyId })))
      .toEqual({ src: null, source: undefined, generated: false })
  }
})
