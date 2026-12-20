import { manifestToGameActivities, type GameActivity, type GameActivityBinding } from '@/components/games/gameActivity'
import { pickGameNextStep } from '@/components/games/gameNextStep'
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
