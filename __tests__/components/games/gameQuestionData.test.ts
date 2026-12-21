import { parseMiniGameEdition } from '@/components/games/gameQuestionData'

const root = '/travel-games-media/demo'
const first = { travelId: 1, image: root + '/a.webp', label: 'A' }
const second = { travelId: 2, image: root + '/b.webp', label: 'B' }
const reveal = { kind: 'reveal', travelId: 1, image: first.image, alt: 'Photo', options: ['A', 'B'], answer: 0 }
const item = { travelId: 2, statement: 'S', isTrue: false, explain: 'E' }
const estimate = { travelId: 1, question: 'Q', min: -5, max: 15, step: 5, answer: 0, unit: 'm', fact: 'F' }

function detail<T extends { kind: string }>(game: T) {
  return {
    kind: 'mini-game', engine: game.kind,
    bindings: ['1', '2'].map(targetId => ({ targetType: 'travel' as const, targetId })),
    payload: { schemaVersion: 1, game },
  }
}

it.each([
  reveal,
  { kind: 'memory', pairs: [first, second] },
  { kind: 'truefalse', items: [item, { ...item, travelId: 1, isTrue: true, statement: 'T' }] },
  { kind: 'estimate', questions: [estimate, { ...estimate, answer: 15 }] },
])('accepts a complete $kind edition', game => {
  expect(parseMiniGameEdition(detail(game))).toEqual(game)
})

it('normalizes first-party photos and labels and does not forward arbitrary links', () => {
  const pair = { ...first, image: 'https://metravel.by' + first.image, label: ' A ', link: 'https://other.test' }
  const game = { kind: 'memory', pairs: [pair, second] }
  expect(parseMiniGameEdition(detail(game))).toEqual({ kind: 'memory', pairs: [first, second] })
})

it('rejects a missing, mismatched or unsupported edition', () => {
  const valid = detail(reveal)
  expect(parseMiniGameEdition({ ...valid, kind: 'quiz' })).toBeNull()
  expect(parseMiniGameEdition({ ...valid, engine: 'estimate' })).toBeNull()
  expect(parseMiniGameEdition({ ...valid, payload: null })).toBeNull()
  expect(parseMiniGameEdition({ ...valid, payload: { schemaVersion: 2, game: reveal } })).toBeNull()
  expect(parseMiniGameEdition(detail({ kind: 'other' }))).toBeNull()
})

it('requires travel bindings for every photo and fact, including later entries', () => {
  const valid = detail(reveal)
  expect(parseMiniGameEdition({ ...valid, bindings: null })).toBeNull()
  expect(parseMiniGameEdition({ ...valid, bindings: [{ targetType: 'point', targetId: '1' }] })).toBeNull()
  const unbound = { ...item, travelId: 3 }
  const game = { kind: 'truefalse', items: [item, unbound] }
  expect(parseMiniGameEdition(detail(game))).toBeNull()
})

it.each([
  'https://other.test' + first.image, 'https://metravel.by.other.test' + first.image,
  '//metravel.by' + first.image, 'https://user@metravel.by' + first.image,
  first.image + '?x', first.image + '#a', root + '/../a.webp', root + '/a.jpg', '/uploads/a.webp',
])('rejects photo %s for both formats', image => {
  expect(parseMiniGameEdition(detail({ ...reveal, image }))).toBeNull()
  const game = { kind: 'memory', pairs: [first, { ...second, image }] }
  expect(parseMiniGameEdition(detail(game))).toBeNull()
})

it.each([
  { ...reveal, answer: 2 }, { ...reveal, answer: -1 }, { ...reveal, answer: 0.5 },
  { ...reveal, alt: ' ' }, { ...reveal, options: ['A'] }, { ...reveal, options: ['A', ' A'] },
  { ...reveal, options: ['Gdańsk', 'Gdan\u0301sk'] },
  { ...reveal, options: ['A', null] }, { ...reveal, travelId: 0 },
  { kind: 'memory', pairs: [first] },
  { kind: 'memory', pairs: [first, { ...second, label: ' A' }] },
  { kind: 'memory', pairs: [{ ...first, label: 'Gdańsk' }, { ...second, label: 'Gdan\u0301sk' }] },
  { kind: 'memory', pairs: [first, { ...second, image: 'https://metravel.by' + first.image }] },
  { kind: 'truefalse', items: [] }, { kind: 'truefalse', items: [item, null] },
  { kind: 'truefalse', items: [{ ...item, isTrue: 'false' }] },
  { kind: 'truefalse', items: [{ ...item, explain: ' ' }] },
  { kind: 'estimate', questions: [] },
])('rejects malformed or ambiguous $kind data (#%#)', game => {
  expect(parseMiniGameEdition(detail(game))).toBeNull()
})

it.each([
  { max: -5 }, { step: 0 }, { step: -1 }, { step: 3 }, { answer: 1 },
  { answer: 20 }, { answer: -10 }, { answer: NaN }, { min: -Infinity }, { unit: '' },
  { min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER, step: 1 },
])('rejects unusable number scales (%j)', fields => {
  const game = { kind: 'estimate', questions: [estimate, { ...estimate, ...fields }] }
  expect(parseMiniGameEdition(detail(game))).toBeNull()
})
