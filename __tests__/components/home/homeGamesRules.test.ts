import { HOME_GAMES_MAX, selectHomeGames } from '@/components/home/homeGamesRules'
import { apiGame, manifestGames } from './homeGamesFixtures'

const ids = (items: readonly { id: string }[]) => items.map(item => item.id)

describe('home «Игры в дорогу» selection (#4283)', () => {
  it('shows at most three playable activities, one of each kind first, in catalog order', () => {
    const picked = selectHomeGames(manifestGames, 'ru')
    expect(picked).toHaveLength(HOME_GAMES_MAX)
    expect(picked.map(item => item.kind)).toEqual(['quiz', 'deck', 'coloring'])
    expect(ids(picked)).toEqual(['quiz-belarus', 'gorodskie-sledopyty', 'raskraska-belarus-polsha'])
  })

  it('never shows route tasks: they are read only inside their article', () => {
    expect(selectHomeGames(manifestGames, 'ru', 10).some(item => item.kind === 'route-tasks')).toBe(false)
  })

  it('fills the rest in catalog order once every kind is represented', () => {
    const catalog = [apiGame('quiz-a'), apiGame('quiz-b'), apiGame('quiz-c'), apiGame('deck-a', { kind: 'deck' })]
    expect(ids(selectHomeGames(catalog, 'ru'))).toEqual(['quiz-a', 'quiz-b', 'deck-a'])
  })

  it('keeps text activities in another language out, language-neutral ones and colorings in', () => {
    const catalog = [
      apiGame('quiz-ru'),
      apiGame('quiz-en', { contentLocale: 'en', availableLocales: ['en'] }),
      apiGame('mini-neutral', { languageNeutral: true }),
      apiGame('raskraska-mir', { kind: 'coloring' }),
    ]
    expect(ids(selectHomeGames(catalog, 'en'))).toEqual(['quiz-en', 'mini-neutral', 'raskraska-mir'])
    expect(ids(selectHomeGames(manifestGames, 'en'))).toEqual(['raskraska-belarus-polsha'])
  })

  it('skips activities without an own address and duplicates', () => {
    const catalog = [apiGame('Not A Slug'), apiGame('walk'), apiGame('quiz-a'), apiGame('quiz-a')]
    expect(ids(selectHomeGames(catalog, 'ru'))).toEqual(['quiz-a'])
  })

  it('an empty catalog gives nothing to show', () => {
    expect(selectHomeGames([], 'ru')).toEqual([])
    expect(selectHomeGames(manifestGames, 'ru', 0)).toEqual([])
  })
})
