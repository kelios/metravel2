import { parseGameActivityCard, parseGameActivityList } from '@/components/games/gameActivity'
import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'
import { parseMiniGameEdition } from '@/components/games/gameQuestionData'
import { keepGameContent, resolveGameActivityPage } from '@/components/games/useGameActivityPage'

const card = { kind: 'mini-game', engine: 'truefalse', slug: 'short-game', title: 'Short game', edition: 1 }
const bindings = [{ target_type: 'travel', target_id: '201' }]
const source = { travelId: 201 }
const image = '/travel-games-media/demo/a.webp'
const statement = { ...source, statement: 'S', explain: 'E', isTrue: false }
const payload = { schemaVersion: 1, game: { kind: card.engine, items: [statement] } }
const detail = { ...card, bindings, payload }

describe('published mini-games', () => {
  it.each([
    { kind: 'truefalse', items: [statement] },
    { kind: 'estimate', questions: [{ ...source, question: 'Q', min: 0, max: 10, step: 1, answer: 0, unit: 'm' }] },
    { kind: 'reveal', ...source, image, alt: 'Photo', options: ['A', 'B'], answer: 0 },
    { kind: 'memory', pairs: [{ ...source, image, label: 'A' }, { ...source, image: '/travel-games-media/demo/b.webp', label: 'B' }] },
  ])('supports $kind through list and detail', game => {
    const listed = { ...card, engine: game.kind }
    expect(parseGameActivityCard(listed)).toMatchObject({ engine: game.kind, payload: null })
    expect(parseGameActivityDetail(listed)).toBeNull()
    const activity = parseGameActivityDetail({ ...listed, bindings, payload: { schemaVersion: 1, game } })
    expect(activity && parseMiniGameEdition(activity)).toEqual(game)
  })

  it('excludes unsupported cards and explicitly invalid editions without dropping other cards', () => {
    const invalid = [
      { ...card, engine: '' }, { ...card, engine: 'unknown' }, { ...card, kind: 'deck' }, { ...card, slug: 'kids' },
      { ...detail, payload: null }, { ...detail, bindings: [] }, { ...detail, engine: 'memory' },
      { ...detail, payload: { ...payload, schemaVersion: 2 } },
      { ...detail, payload: { ...payload, game: { ...payload.game, items: [] } } },
    ]
    expect(parseGameActivityList({ results: [...invalid, card] }).activities).toEqual([parseGameActivityCard(card)])
    for (const dto of invalid) expect(parseGameActivityDetail(dto)).toBeNull()
  })

  const first = parseGameActivityDetail(detail)!
  const later = { ...card, title: 'Later', edition: 2 }
  const page = { slug: card.slug, loader: null, catalog: { data: [parseGameActivityCard(later)!], isPending: false, isError: false } }
  const pending = { data: undefined, isPending: true }
  it('requires playable content, distinguishing an unavailable edition from a failed request', () => {
    expect(resolveGameActivityPage({ ...page, detail: pending })).toEqual({ status: 'loading' })
    expect(resolveGameActivityPage({ ...page, detail: { data: null, isPending: false } })).toEqual({ status: 'not_found' })
    expect(resolveGameActivityPage({ ...page, detail: { data: { ...first, engine: 'estimate' }, isPending: false } })).toEqual({ status: 'not_found' })
    expect(resolveGameActivityPage({ ...page, detail: { data: { ...first, id: 'wrong-game' }, isPending: false } })).toEqual({ status: 'not_found' })
    expect(resolveGameActivityPage({ ...page, detail: { data: undefined, isPending: false, error: new Error('offline') } })).toEqual({ status: 'error' })
  })

  it('keeps content, title, engine and bindings together when list, loader and detail race', () => {
    const loader = { kind: 'activity' as const, activity: first }
    const found = { status: 'found', activity: first }
    expect(resolveGameActivityPage({ ...page, loader, detail: pending })).toEqual(found)
    expect(resolveGameActivityPage({ ...page, detail: { data: first, isPending: false } })).toEqual(found)
    expect(resolveGameActivityPage({ ...page, loader, detail: { data: null, isPending: false } })).toEqual({ status: 'not_found' })
    for (const status of [404, 410]) {
      expect(resolveGameActivityPage({ ...page, loader, detail: { data: first, isPending: false, error: { status } } })).toEqual({ status: 'not_found' })
    }
    expect(keepGameContent(first, { ...first, title: later.title, edition: 2, engine: 'estimate', bindings: [] })).toBe(first)
  })
})
