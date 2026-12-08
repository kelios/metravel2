import { readGameSession, writeGameSession, type GameSessionScope } from '@/components/games/gameSessionStorage'

const scope = { kind: 'quiz', id: 'poland', edition: '/travel-games-media/v1/poland.json' } satisfies GameSessionScope

afterEach(() => window.sessionStorage.clear())

it('isolates editions, rounds, and deck/topic state in this tab only', () => {
  const deck = { ...scope, kind: 'deck-round', id: 'kids' } satisfies GameSessionScope
  const view = { ...deck, kind: 'deck-view' } satisfies GameSessionScope
  const original = window.localStorage.length
  writeGameSession(scope, { index: 1, score: 1, answer: null })
  writeGameSession(deck, { cursor: 2 })
  writeGameSession(view, 'description')
  expect(readGameSession(scope)).toEqual({ index: 1, score: 1, answer: null })
  expect(readGameSession(deck)).toEqual({ cursor: 2 })
  expect(readGameSession(view)).toBe('description')
  expect(readGameSession({ ...scope, edition: 'new-edition' })).toBeUndefined()
  expect(readGameSession({ ...scope, id: 'world' })).toBeUndefined()
  expect(window.localStorage.length).toBe(original)
})

it('allows sessions when browser storage is blocked and ignores malformed data', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'sessionStorage')
  window.sessionStorage.setItem('metravel:games:v1:quiz:poland', '{ broken')
  expect(readGameSession(scope)).toBeUndefined()
  try {
    Object.defineProperty(window, 'sessionStorage', {
      configurable: true, get: () => { throw new Error('Storage disabled') },
    })
    expect(readGameSession(scope)).toBeUndefined()
    expect(() => writeGameSession(scope, { index: 2 })).not.toThrow()
  } finally {
    if (original) Object.defineProperty(window, 'sessionStorage', original)
  }
})
