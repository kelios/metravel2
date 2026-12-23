import { manifestToGameActivities, type GameActivity, type GameActivityBinding } from '@/components/games/gameActivity'
import { nextStepPublicContext, pickGameNextStep } from '@/components/games/gameNextStep'
import { pinnedColoringContext } from '@/components/games/gameColoringNextStep'
import { resolveGameActivityPage } from '@/components/games/useGameActivityPage'

const catalog = manifestToGameActivities({
  revision: 'test', coloringIndexUrl: '/coloring.json', routeTasks: [],
  quizzes: [{ id: 'belarus', dataUrl: '/belarus.json', meta: {} }, { id: 'poland', dataUrl: '/poland.json', meta: {} }],
  decks: [{ id: 'kids', dataUrl: '/kids.json', pdfUrl: '/kids.pdf', meta: {} }],
  collections: [{ id: 'belarus-poland-01', title: 'Раскраска', sheetCount: 4, pdfUrl: '/book.pdf' }],
})
const [belarus, poland, deck, book] = catalog
const binding = (patch: Partial<GameActivityBinding>): GameActivityBinding => ({
  targetType: 'travel', targetId: '201', label: 'Несвиж и Мир', travelSlug: 'nesvizh-i-mir', questCityId: null, ...patch,
})
const bound = (activity: GameActivity, bindings: GameActivityBinding[]): GameActivity => ({ ...activity, bindings })

describe('one next step in the finale (#4272)', () => {
  it('returns to the article the player came from', () => {
    expect(pickGameNextStep(poland, { source: 'article', travelSlug: 'krakow' }, catalog))
      .toEqual({ kind: 'article', href: '/travels/krakow', label: null })
  })

  it('returns to the bound article only from an article; otherwise leads to the quest', () => {
    const both = bound(belarus, [binding({ targetType: 'quest', targetId: 'minsk-cmok', label: 'Цмок', travelSlug: null, questCityId: 7 }), binding({})])
    // Из статьи без её адреса в ссылке — к статье, к которой привязано занятие.
    expect(pickGameNextStep(both, { source: 'article', travelSlug: null }, catalog))
      .toEqual({ kind: 'article', href: '/travels/nesvizh-i-mir', label: 'Несвиж и Мир' })
    // Привязка к статье не делает «Вернуться к статье» тому, кто пришёл из каталога или напрямую.
    expect(pickGameNextStep(both, { source: 'catalog' }, catalog)).toMatchObject({ kind: 'quest', label: 'Цмок' })
    expect(pickGameNextStep(bound(belarus, [binding({})]), null, catalog)).toMatchObject({ kind: 'game', activity: poland })
  })

  it('offers the next game of the same situation in catalog order, wrapping around', () => {
    expect(pickGameNextStep(belarus, { source: 'catalog' }, catalog))
      .toEqual({ kind: 'game', href: '/games/quiz-poland?from=catalog', activity: poland })
    expect(pickGameNextStep(poland, null, catalog)).toMatchObject({ kind: 'game', activity: belarus })
  })

  it('does not pair games by the print file alone', () => {
    // У колоды есть PDF (`print`) и прогулка; книжка раскраски — только `print`.
    expect(pickGameNextStep(deck, null, catalog)).toBeNull()
    expect(pickGameNextStep(book, null, [book, deck])).toMatchObject({ kind: 'game', activity: deck })
  })

  it('has no step when nothing fits: the finale keeps only «All games»', () => {
    expect(pickGameNextStep(belarus, null, [belarus])).toBeNull()
    expect(pickGameNextStep(belarus, null, undefined)).toBeNull()
  })
})

describe('what the activity page shows (#4272)', () => {
  const idle = { data: undefined, isPending: false }
  const listed = { data: catalog, isPending: false, isError: false }

  it('trusts the not-found marker of the loader at once', () => {
    expect(resolveGameActivityPage({ slug: 'quiz-poland', loader: { kind: 'not_found', slug: 'quiz-poland' }, catalog: listed, detail: idle }))
      .toEqual({ status: 'not_found' })
    expect(resolveGameActivityPage({ slug: null, loader: null, catalog: listed, detail: idle })).toEqual({ status: 'not_found' })
  })

  it('shows the loader activity until the client sources answer, then the catalog record with the detail payload', () => {
    const pending = { data: undefined, isPending: true, isError: false }
    expect(resolveGameActivityPage({ slug: 'quiz-poland', loader: { kind: 'activity', activity: poland }, catalog: pending, detail: { data: undefined, isPending: true } }))
      .toEqual({ status: 'found', activity: poland })
    expect(resolveGameActivityPage({ slug: 'quiz-poland', loader: null, catalog: pending, detail: idle })).toEqual({ status: 'loading' })

    const payload = { schemaVersion: 1, title: 'Польша', questions: [] }
    const state = resolveGameActivityPage({
      slug: 'quiz-poland', loader: null, catalog: listed, detail: { data: { ...poland, payload, bindings: [binding({})] }, isPending: false },
    })
    expect(state).toMatchObject({ status: 'found', activity: { id: 'quiz-poland', payload, bindings: [binding({})] } })
  })

  it('tells a failed catalog from a missing game', () => {
    expect(resolveGameActivityPage({ slug: 'no-such-game', loader: null, catalog: { data: undefined, isPending: false, isError: true }, detail: idle }))
      .toEqual({ status: 'error' })
    expect(resolveGameActivityPage({ slug: 'no-such-game', loader: null, catalog: listed, detail: { data: null, isPending: false } }))
      .toEqual({ status: 'not_found' })
  })
})

describe('coloring recommendation by verified public context and whole age band (#4567)', () => {
  const placeId = '0ca158ba-db48-5f30-8a17-cea8ab3ec29c'
  const source = { ...book, id: 'raskraska-mir-courtyard-well-6-10', sheetCount: null, ageMin: 6, ageMax: 10,
    bindings: [binding({ targetType: 'place', targetId: placeId, travelSlug: null }), binding({ targetType: 'point', targetId: '5247' }), binding({})] }
  const game = (id: string, patch: Partial<GameActivity> = {}): GameActivity => ({ ...source, id, bindings: null, ...patch })
  const exactPlace = { level: 'place' as const, targetId: placeId }
  const young = game('raskraska-mir-3-5', { ageMin: 3, ageMax: 5, match: exactPlace })
  const tenPlus = game('raskraska-mir-10-plus', { ageMin: 10, ageMax: null, match: exactPlace })
  const unknown = game('raskraska-mir-half', { ageMin: null, ageMax: null, match: exactPlace })
  const other = game('raskraska-other-6-10')
  const same = game('raskraska-mir-other-6-10', { match: exactPlace })
  it('uses the strongest public context and ranks a verified same place above catalog order', () => {
    expect(nextStepPublicContext(source, null)).toEqual({ type: 'place', id: placeId })
    expect(pickGameNextStep(source, null, [other, source], [young, tenPlus, unknown, same])).toMatchObject({ kind: 'game', activity: same, reason: 'samePlace' })
  })
  it('rejects disjoint, partially overlapping, unknown ages and the current sheet, honestly falls back by age only', () => {
    expect(pickGameNextStep(source, null, [young, source, tenPlus, unknown, other], [young, tenPlus, unknown])).toMatchObject({ kind: 'game', activity: other, reason: 'compatibleAge' })
    expect(pickGameNextStep(source, null, [source, young, tenPlus, unknown], [young, tenPlus, unknown])).toEqual({ kind: 'catalog', href: '/games' })
  })
  it('discards a stale catalog twin even if the authoritative context row is age-ineligible or has a different match', () => {
    const stale = game('raskraska-stale', { match: exactPlace })
    const revisedAge = { ...stale, ageMin: 10, ageMax: null }
    expect(pickGameNextStep(source, null, [stale, other], [revisedAge])).toMatchObject({ kind: 'game', activity: other, reason: 'compatibleAge' })
    expect(pickGameNextStep(source, null, [stale], [revisedAge])).toEqual({ kind: 'catalog', href: '/games' })
    const revisedPlace = { ...stale, match: { level: 'place' as const, targetId: 'another-place' } }
    expect(pickGameNextStep(source, null, [stale, other], [revisedPlace])).toMatchObject({ kind: 'game', activity: other, reason: 'compatibleAge' })
  })
  it('does not use a hidden-answer binding or mismatched context to claim same place', () => {
    const reveal = game('game-reveal', { kind: 'mini-game', engine: 'reveal', match: exactPlace })
    const wrong = game('raskraska-other-place', { match: { level: 'place', targetId: 'not-mir' } })
    expect(pickGameNextStep(source, null, [other], [reveal, wrong])).toMatchObject({ kind: 'game', activity: other, reason: 'compatibleAge' })
  })
  it('uses the same route with a separate reason, not a same-place claim', () => {
    const route = game('raskraska-other-route', { match: { level: 'travel', targetId: '201' } })
    expect(pickGameNextStep(source, null, [other], [route])).toMatchObject({ kind: 'game', activity: route, reason: 'sameRoute' })
  })
  it('keeps article/quest precedence and does not request related rows during those routes or non-coloring flow', () => {
    expect(nextStepPublicContext(source, { source: 'article', travelSlug: 'nesvizh-i-mir' })).toBeNull()
    expect(nextStepPublicContext(poland, null)).toBeNull()
    expect(pickGameNextStep(source, { source: 'article', travelSlug: 'nesvizh-i-mir' }, [other])).toMatchObject({ kind: 'article' })
    const questBound = bound(source, [binding({ targetType: 'quest', targetId: 'krakow-dragon', questCityId: 1 }), binding({ targetType: 'place', targetId: placeId })])
    expect(nextStepPublicContext(questBound, null)).toBeNull()
    expect(pickGameNextStep(questBound, null, [other])).toMatchObject({ kind: 'quest' })
  })
  it('does not show unrelated recommendation while the place query is pending', () => {
    expect(pickGameNextStep(source, null, [other], undefined, true)).toBeNull()
  })
})

it('does not request a second public context when the same coloring page receives different metadata', () => {
  const first = { type: 'travel', id: '201' } as const
  const later = { type: 'point', id: '5247' } as const
  expect(pinnedColoringContext(first, null)).toEqual(first)
  expect(pinnedColoringContext(first, first)).toEqual(first)
  expect(pinnedColoringContext(null, first)).toBeNull()
  expect(pinnedColoringContext(later, first)).toBeNull()
});
