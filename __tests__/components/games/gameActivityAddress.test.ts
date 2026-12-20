import {
  GAME_CATEGORY_SLUGS, GAME_RESERVED_SLUGS, legacyQuizAddress, manifestActivitySlug, parseGameActivitySlug, parseGameEntry,
} from '@/components/games/gameActivityAddress'
import { manifestToGameActivities } from '@/components/games/gameActivity'

describe('activity address (#4272)', () => {
  it('keeps the thirteen reserved words of the backend, the six categories among them', () => {
    // metravel/games/constants.py → RESERVED_SLUGS, CATEGORY_SLUGS
    expect([...GAME_RESERVED_SLUGS].sort()).toEqual([
      'car', 'couple', 'couples', 'family', 'for', 'friends', 'home', 'kids', 'museum', 'print', 'solo', 'waiting', 'walk',
    ])
    expect(GAME_CATEGORY_SLUGS.every(word => GAME_RESERVED_SLUGS.has(word))).toBe(true)
  })

  it('never resolves a reserved word to an activity', () => {
    for (const word of GAME_RESERVED_SLUGS) expect(parseGameActivitySlug(word)).toBeNull()
  })

  it('accepts a catalog slug and refuses other forms', () => {
    expect(parseGameActivitySlug('quiz-poland')).toBe('quiz-poland')
    expect(parseGameActivitySlug(['gorod-na-dvoih', 'x'])).toBe('gorod-na-dvoih')
    for (const value of ['', 'Quiz', 'quiz--poland', '-quiz', 'quiz_poland', 'a/b', 'a'.repeat(101), undefined, 7]) {
      expect(parseGameActivitySlug(value)).toBeNull()
    }
  })

  it('gives manifest activities the addresses of the catalog import, so the deck `kids` is not a category page', () => {
    expect(manifestActivitySlug('quiz', 'belarus')).toBe('quiz-belarus')
    expect(manifestActivitySlug('deck', 'kids')).toBe('gorodskie-sledopyty')
    expect(manifestActivitySlug('deck', 'adults')).toBe('gorod-na-dvoih')
    expect(manifestActivitySlug('coloring', 'belarus-poland-01')).toBe('raskraska-belarus-polsha')
    expect(manifestActivitySlug('coloring', 'nesvizh', { sheet: true })).toBe('raskraska-nesvizh')
    expect(manifestActivitySlug('route-tasks', 'nesvizh-mir-observations')).toBe('nesvizh-mir-observations')
    expect(manifestActivitySlug('quiz', 'lithuania')).toBe('lithuania')

    const activities = manifestToGameActivities({
      revision: 'r', coloringIndexUrl: '/c.json', collections: [], routeTasks: [],
      quizzes: [{ id: 'poland', dataUrl: '/p.json', meta: {} }],
      decks: [{ id: 'kids', dataUrl: '/k.json', pdfUrl: '/k.pdf', meta: {} }],
    })
    // Адрес меняется, ключ прогресса — нет: он остаётся на идентификаторе манифеста.
    expect(activities.map(activity => [activity.id, activity.legacyId])).toEqual([['quiz-poland', 'poland'], ['gorodskie-sledopyty', 'kids']])
    expect(activities.every(activity => parseGameActivitySlug(activity.id) === activity.id)).toBe(true)
  })

  it('leads the old quiz address to the quiz page and anything else to the catalog', () => {
    expect(legacyQuizAddress('poland')).toBe('/games/quiz-poland')
    expect(legacyQuizAddress(['belarus'])).toBe('/games/quiz-belarus')
    expect(legacyQuizAddress('quiz-world')).toBe('/games/quiz-world')
    expect(legacyQuizAddress('kids')).toBe('/games')
    expect(legacyQuizAddress('../admin')).toBe('/games')
    expect(legacyQuizAddress(undefined)).toBe('/games')
  })

  it('reads the entry source from the address', () => {
    expect(parseGameEntry('catalog')).toEqual({ source: 'catalog' })
    expect(parseGameEntry('article', 'nesvizh-mir')).toEqual({ source: 'article', travelSlug: 'nesvizh-mir' })
    expect(parseGameEntry('article', '<script>')).toEqual({ source: 'article', travelSlug: null })
    // Блок занятий квеста, города квестов, места и планировщика (#4278, #4281, #4282).
    expect(parseGameEntry('slot')).toEqual({ source: 'slot' })
    expect(parseGameEntry(['slot', 'catalog'])).toEqual({ source: 'slot' })
    expect(parseGameEntry('qr')).toBeNull()
    expect(parseGameEntry(undefined)).toBeNull()
  })
})
