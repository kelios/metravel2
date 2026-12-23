import { gameQueryKeys } from '@/components/games/gameQueryKeys'
import { parseColoringSheets, parseGamesMediaManifest, parseRoadQuiz, parseRouteTasks, parseWalkCards } from '@/components/games/gamesMedia'
import { matchRouteTaskStops, countRouteTaskStops } from '@/components/games/routeTaskStops'

const revision = 'belarus-poland-01-059f92c4b3de'
const root = `/travel-games-media/${revision}`
const manifest = {
  schemaVersion: 1,
  revision,
  coloringIndexUrl: `${root}/coloring-index.json`,
  collections: [{ id: 'belarus-poland-01', title: 'Беларусь и Польша', pdfUrl: `${root}/book.pdf`, sheetCount: 9 }],
  decks: [],
  quizzes: [],
}
const sheet = {
  id: 'nesvizh', travelId: 201, placeTitle: 'Несвижский замок',
  previewUrl: `${root}/nesvizh.webp`, pdfUrl: `${root}/nesvizh-a4.pdf`,
}
const kids = { id: 'kids', dataUrl: `${root}/kids.json`, pdfUrl: `${root}/kids.pdf`, meta: {} }
const adults = { id: 'adults', dataUrl: `${root}/adults.json`, pdfUrl: `${root}/adults.pdf`, meta: {} }
const cards = Array.from({ length: 12 }, (_, i) => ({ title: `Card ${i + 1}`, body: `Task ${i + 1}` }))
const belarus = { id: 'belarus', dataUrl: `${root}/belarus.json`, meta: {} }
const poland = { id: 'poland', dataUrl: `${root}/poland.json`, meta: {} }
const world = { id: 'world', dataUrl: `${root}/world.json`, meta: {} }
const choices = [
  { id: 'a', label: 'Первый' },
  { id: 'b', label: 'Второй' },
  { id: 'c', label: 'Третий' },
]
const questions = Array.from({ length: 10 }, (_, index) => ({
  id: `q-${index + 1}`, prompt: `Вопрос ${index + 1}`, choices, correctChoiceId: 'b',
  explanation: 'Короткое объяснение.', sourceUrl: 'https://example.com/reference',
}))
const edition = { schemaVersion: 1, id: 'belarus', locale: 'ru', title: 'Беларусь', questions }
const route = {
  id: 'pilot', travelId: 201, travelSlug: 'nesvizh-and-mir', title: 'Несвиж и Мир',
  locale: 'ru', dataUrl: `${root}/route-pilot.json`,
} as const
const routeTasks = [5246, 5247, 5250].map(pointId => ({
  id: `stop-${pointId}`, pointId, title: 'Осмотритесь', instruction: 'Сравните детали.',
}))
const routePack = { schemaVersion: 1, id: route.id, travelId: route.travelId, tasks: routeTasks }

describe('games media publication contract', () => {
  it('reads the published revision and associates a sheet with its stable travel ID', () => {
    expect(parseGamesMediaManifest(manifest)).toEqual({
      revision, coloringIndexUrl: manifest.coloringIndexUrl, collections: manifest.collections,
      decks: [], quizzes: [], routeTasks: [],
    })
    expect(parseColoringSheets({ schemaVersion: 1, sheets: [sheet] }, revision)).toEqual([sheet])
  })

  it.each([
    'https://metravel.by/travel-games-media/belarus-poland-01-059f92c4b3de/book.pdf',
    '//other.example/book.pdf',
    `${root}/../book.pdf`,
    `${root}/%2e%2e/book.pdf`,
    `${root}/book.pdf?redirect=other`,
    '/travel-games-media/old-revision/book.pdf',
  ])('rejects a download outside the versioned media family: %s', pdfUrl => {
    expect(() => parseGamesMediaManifest({
      ...manifest, collections: [{ ...manifest.collections[0], pdfUrl }],
    })).toThrow('Invalid coloring collection')
  })

  it('rejects duplicate sheet identifiers, malformed IDs and unsupported schema revisions', () => {
    expect(() => parseColoringSheets({ schemaVersion: 1, sheets: [sheet, sheet] }, revision)).toThrow()
    expect(() => parseColoringSheets({ schemaVersion: 1, sheets: [{ ...sheet, travelId: '201' }] }, revision)).toThrow()
    expect(() => parseGamesMediaManifest({ ...manifest, schemaVersion: 2 })).toThrow()
  })

  it('keeps the coloring-only manifest compatible and exposes both published decks', () => {
    expect(parseGamesMediaManifest({ ...manifest, decks: undefined }).decks).toEqual([])
    expect(parseGamesMediaManifest({ ...manifest, decks: [kids, adults] }).decks).toEqual([kids, adults])
  })

  it('drops invalid deck entries without breaking the coloring catalog', () => {
    const parsed = parseGamesMediaManifest({
      ...manifest,
      decks: [kids, { ...kids, pdfUrl: `${root}/duplicate.pdf` }, { ...adults, dataUrl: '/travel-games-media/old/adults.json' }],
    })
    expect(parsed.decks).toEqual([kids])
    expect(parsed.collections).toEqual(manifest.collections)
    expect(parsed.coloringIndexUrl).toBe(manifest.coloringIndexUrl)
  })

  it('reads a deck of any size for the requested edition and preserves the finale position (#4267)', () => {
    const deck = { schemaVersion: 1, id: 'kids', cards }
    expect(parseWalkCards(deck, 'kids')).toEqual(cards)
    expect(parseWalkCards({ ...deck, cards: cards.slice(4) }, 'kids')).toEqual(cards.slice(4))
    // Занятие каталога не имеет идентификатора выпуска: содержание пришло по его адресу.
    expect(parseWalkCards({ ...deck, id: 'any-deck' })).toEqual(cards)
    expect(() => parseWalkCards(deck, 'adults')).toThrow()
    // Последняя карточка — финал: одной карточки для раунда мало.
    expect(() => parseWalkCards({ ...deck, cards: cards.slice(-1) }, 'kids')).toThrow()
    expect(() => parseWalkCards({ ...deck, cards: [...cards.slice(1), { title: 'Final', body: '  ' }] }, 'kids')).toThrow()
  })

  it('does not share validated content between activities, editions or languages', () => {
    const key = gameQueryKeys.payload('deck', 'kids', kids.dataUrl, 'ru')
    expect(key).not.toEqual(gameQueryKeys.payload('deck', 'adults', kids.dataUrl, 'ru'))
    expect(key).not.toEqual(gameQueryKeys.payload('quiz', 'kids', kids.dataUrl, 'ru'))
    expect(key).not.toEqual(gameQueryKeys.payload('deck', 'kids', '2', 'ru'))
    expect(key).not.toEqual(gameQueryKeys.payload('deck', 'kids', kids.dataUrl, 'pl'))
  })

  it('accepts a deck or quiz the code has never seen and reads its optional conditions as data (#4267)', () => {
    const lithuania = { id: 'lithuania', dataUrl: `${root}/lithuania.json`, title: ' Литва ' }
    const family = {
      id: 'family-walk', dataUrl: `${root}/family-walk.json`, pdfUrl: `${root}/family-walk.pdf`,
      title: 'Семейная прогулка', summary: 'Ищите детали вместе.', audience: ['family', 7],
      ageMin: 4, playersMin: 2, playersMax: 6, minutesMin: 20, minutesMax: 'сорок',
    }
    const parsed = parseGamesMediaManifest({ ...manifest, decks: [kids, family], quizzes: [belarus, lithuania] })
    expect(parsed.quizzes).toEqual([belarus, { id: 'lithuania', dataUrl: lithuania.dataUrl, meta: { title: 'Литва' } }])
    expect(parsed.decks).toEqual([kids, {
      id: 'family-walk', dataUrl: family.dataUrl, pdfUrl: family.pdfUrl,
      // Неверное значение отбрасывает только своё поле: длительность без верхней границы.
      meta: {
        title: 'Семейная прогулка', summary: 'Ищите детали вместе.', audience: ['family'],
        ageMin: 4, playersMin: 2, playersMax: 6, minutesMin: 20,
      },
    }])
  })

  it('exposes published quizzes and preserves compatibility with manifests without quizzes', () => {
    expect(parseGamesMediaManifest({ ...manifest, quizzes: undefined }).quizzes).toEqual([])
    expect(parseGamesMediaManifest({ ...manifest, quizzes: [belarus, poland, world] }).quizzes)
      .toEqual([belarus, poland, world])
  })

  it('drops invalid quiz entries without breaking walks or coloring', () => {
    const parsed = parseGamesMediaManifest({
      ...manifest,
      decks: [kids, adults],
      quizzes: [
        belarus, belarus, { ...poland, dataUrl: '/travel-games-media/old/poland.json' },
        { ...world, dataUrl: `${root}/world.json?extra=true` }, { ...world, id: 'Not A Slug' },
      ],
    })
    expect(parsed.quizzes).toEqual([belarus])
    expect(parsed.decks).toEqual([kids, adults])
    expect(parsed.collections).toEqual(manifest.collections)
  })

  it('reads a quiz of any length in the language it is published in (#4267)', () => {
    expect(parseRoadQuiz(edition, 'belarus')).toEqual({ title: 'Беларусь', locale: 'ru', questions })
    expect(parseRoadQuiz({ ...edition, questions: questions.slice(3) }, 'belarus').questions).toHaveLength(7)
    expect(parseRoadQuiz({ ...edition, id: 'born-in-catalog', locale: 'pl' })).toMatchObject({ locale: 'pl' })
  })

  it('requires unique questions for the requested edition', () => {
    expect(() => parseRoadQuiz(edition, 'poland')).toThrow()
    expect(() => parseRoadQuiz({ ...edition, questions: [] }, 'belarus')).toThrow()
    expect(() => parseRoadQuiz({ ...edition, locale: 'russian' }, 'belarus')).toThrow()
    expect(() => parseRoadQuiz({ ...edition, questions: [...questions.slice(1), questions[1]] }, 'belarus')).toThrow()
  })

  it.each([
    { choices: choices.slice(1) },
    { choices: [choices[0], choices[0], choices[2]] },
    { choices: [choices[0], { ...choices[1], label: ` ${choices[0].label} ` }, choices[2]] },
    { correctChoiceId: 'missing' },
    { explanation: ' ' },
    { sourceUrl: 'javascript:alert(1)' },
  ])('rejects malformed quiz answers and provenance: %j', change => {
    expect(() => parseRoadQuiz({
      ...edition, questions: [{ ...questions[0], ...change }, ...questions.slice(1)],
    }, 'belarus')).toThrow()
  })

  it('ignores malformed or duplicate route descriptors without suppressing other formats', () => {
    const parsed = parseGamesMediaManifest({
      ...manifest, decks: [kids], quizzes: [belarus],
      routeTasks: [
        { ...route, travelId: '201' },
        { ...route, travelSlug: '../other' },
        { ...route, travelSlug: 'undefined' },
        { ...route, travelSlug: '201' },
        { ...route, dataUrl: '/travel-games-media/old/route-pilot.json' },
        route,
        { ...route, id: 'second' },
        { ...route, travelId: 147 },
        { ...route, id: 'different-article', travelId: 147 },
      ],
    })
    expect(parsed.routeTasks).toEqual([{ ...route, travelPath: `/travels/${route.travelSlug}` }])
    expect(parsed.decks).toEqual([kids])
    expect(parsed.quizzes).toEqual([belarus])
    expect(parsed.collections).toEqual(manifest.collections)
  })

  it.each([
    { schemaVersion: 2 },
    { travelId: 147 },
    { id: 'another-edition' },
    { tasks: [] },
    { tasks: [...routeTasks.slice(1), routeTasks[1]] },
    { tasks: [{ ...routeTasks[0], pointId: routeTasks[1].pointId }, ...routeTasks.slice(1)] },
    { tasks: [{ ...routeTasks[0], pointId: '5246' }, ...routeTasks.slice(1)] },
    { tasks: [{ ...routeTasks[0], instruction: ' ' }, ...routeTasks.slice(1)] },
  ])('rejects a malformed or mismatched route pack: %j', change => {
    expect(() => parseRouteTasks({ ...routePack, ...change }, route)).toThrow()
  })

  it('reads a route pack of any size: the number of stops is a publication rule (#4267)', () => {
    expect(parseRouteTasks({ ...routePack, tasks: routeTasks.slice(1) }, route)).toEqual(routeTasks.slice(1))
  })

  it('matches published IDs in edition order, without coordinates or positional fallback', () => {
    const tasks = parseRouteTasks(routePack, route)
    const mir = { id: 5247, name: '', address: ' Мирский замок ' }
    expect(matchRouteTaskStops(tasks, [
      mir, 'Old string-only point', { id: 999, name: 'Несвижский замок' },
      { id: 5246, name: ' Несвижский замок ' },
    ])).toEqual([
      { ...routeTasks[0], stopName: 'Несвижский замок' },
      { ...routeTasks[1], stopName: 'Мирский замок' },
    ])
    expect(matchRouteTaskStops(tasks, [])).toEqual([])
  })

  it('retains exact article coordinate pairs and refuses malformed or ambiguous map targets (#4570)', () => {
    const tasks = parseRouteTasks(routePack, route)
    const points = [
      { id: 5247, name: '', address: 'Synthetic Mir', coord: '53.45,26.47' },
      { id: 5246, name: 'Synthetic Nesvizh', coord: '53.22,26.69' },
      { id: 999, name: 'Synthetic Nesvizh', coord: '0,0' },
    ]
    const valid = matchRouteTaskStops(tasks, points)
    expect(valid.map(stop => stop.coordinate)).toEqual(['53.22,26.69','53.45,26.47'])
    for (const coord of ['', ',26.69', '53.22,', '91,26.69', '53.22,181', '53.22,26.69,3', '53x,26.69', '0,0']) {
      const invalid = matchRouteTaskStops(tasks, [{...points[1], coord}, points[0]])
      expect(invalid[0].coordinate).toBeUndefined()
      expect(invalid[1].coordinate).toBe('53.45,26.47')
    }
    expect(matchRouteTaskStops(tasks,[...points,{...points[1],coord:'53.3,26.8'}])[0].coordinate).toBeUndefined()
  })

  it('summarizes only the matched unique task IDs for the current article and current owner (#4569)', () => {
    const tasks = parseRouteTasks(routePack, route)
    const stops = matchRouteTaskStops(tasks, [{id:5246,name:'Synthetic Nesvizh'},{id:5247,name:'Synthetic Mir'}])
    expect(countRouteTaskStops(stops, 201, {['201:'+tasks[0].id]:'done', ['202:'+tasks[1].id]:'skipped'})).toEqual({done:1,skipped:0,remaining:1})
  })

  it('separates route task cache keys by edition URL, ID and article ID', () => {
    const key = gameQueryKeys.routeTasks(route.dataUrl, route.id, route.travelId)
    expect(key).not.toEqual(gameQueryKeys.routeTasks(kids.dataUrl, route.id, route.travelId))
    expect(key).not.toEqual(gameQueryKeys.routeTasks(route.dataUrl, 'other', route.travelId))
    expect(key).not.toEqual(gameQueryKeys.routeTasks(route.dataUrl, route.id, 147))
  })
})

describe('game query keys (#4267)', () => {
  it('keeps every game query under one root and gives each read its own segment', () => {
    const keys: readonly (readonly unknown[])[] = [
      gameQueryKeys.mediaManifest(),
      gameQueryKeys.coloringSheetIndex('/index.json'),
      gameQueryKeys.routeTasks('/route.json', 'route', 201),
      gameQueryKeys.activities('ru'),
      gameQueryKeys.activity('quiz-belarus', 'ru'),
      gameQueryKeys.activitiesFor('travel', '201', 'ru', false),
      gameQueryKeys.payload('quiz', 'quiz-belarus', '1', 'ru'),
    ]
    expect(keys).toHaveLength(Object.keys(gameQueryKeys).length)
    // Один корень: реестр блокировок в стартовом бандле знает игры одной строкой.
    expect(new Set(keys.map(key => key[0]))).toEqual(new Set(['games']))
    // Свой второй сегмент: инвалидация или чтение одного запроса не задевает соседний.
    expect(new Set(keys.map(key => key[1])).size).toBe(keys.length)
  })
})
