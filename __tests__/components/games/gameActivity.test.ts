import { verifiedPrintPilots } from '@/__tests__/fixtures/gamePrintVerifiedPilots'
import { fetchGameCatalogPages } from '@/components/games/gameCatalogPages'
import {
  gameEditionKey, gameProgressKey, gameSessionId, keepShownGameOrder, manifestToGameActivities, mergeGameActivities,
  parseGameActivitiesFor, isWorksheetPdf,
  parseGameActivityCard, parseGameActivityList, walkDeckGoal,
} from '@/components/games/gameActivity'
import { parseGameActivityDetail } from '@/components/games/gameActivityDetail'
import { parseGamesMediaManifest } from '@/components/games/gamesMedia'

const revision = 'route-tasks-01-ac2549851e0c'
const root = `/travel-games-media/${revision}`
const media = `https://metravel.by${root}`

// Запись каталога в том виде, в каком её отдаёт `GET /api/games/activities/` (бэкенд #4277).
const card = {
  slug: 'quiz-belarus', legacy_id: 'belarus', kind: 'quiz', engine: '', edition: 3,
  title: 'Беларусь', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: ['BY'],
  published_at: '2026-12-17T13:06:23.076262Z', updated_at: '2026-12-17T13:06:23.076313Z',
}
const sheet = {
  ...card, slug: 'raskraska-nesvizh', legacy_id: 'nesvizh', kind: 'coloring', edition: 1, title: 'Несвижский замок',
  situations: ['print'], cover_url: `${media}/nesvizh.webp`, cover_origin: 'generated',
  print_url: `${media}/nesvizh-a4.pdf`, print_locale: 'ru', country_codes: [],
}
const born = {
  ...card, slug: 'viktorina-litva', legacy_id: '', title: 'Литва', audience: ['kids', 'family'], age_min: 8, age_max: 12,
  players_min: 2, players_max: 6, situations: ['car', 'waiting'], minutes_min: 10, minutes_max: 15,
  works_offline: true, plays_aloud: true, country_codes: ['lt'],
}
const manifest = parseGamesMediaManifest({
  schemaVersion: 1, revision, coloringIndexUrl: `${root}/coloring-index.json`,
  collections: [{ id: 'belarus-poland-01', title: 'Раскраска в дорогу', pdfUrl: `${root}/book.pdf`, sheetCount: 9 }],
  decks: [
    { id: 'kids', dataUrl: `${root}/kids.json`, pdfUrl: `${root}/kids.pdf` },
    { id: 'adults', dataUrl: `${root}/adults.json`, pdfUrl: `${root}/adults.pdf` },
  ],
  quizzes: ['belarus', 'poland', 'world'].map(id => ({ id, dataUrl: `${root}/${id}.json` })),
  routeTasks: [{
    id: 'nesvizh-mir-observations', travelId: 201, travelSlug: 'nesvizh-i-mir', title: 'Несвиж и Мир',
    locale: 'ru', dataUrl: `${root}/route.json`,
  }],
})

describe('game activity from the catalog API (#4267)', () => {
  it('builds the client entity from a catalog card', () => {
    expect(parseGameActivityCard(born)).toEqual({
      id: 'viktorina-litva', legacyId: '', kind: 'quiz', edition: 3, title: 'Литва', summary: '',
      contentLocale: 'ru', availableLocales: ['ru'], languageNeutral: false,
      audience: ['kids', 'family'], ageMin: 8, ageMax: 12, players: { min: 2, max: 6 },
      situations: ['car', 'waiting'], minutes: { min: 10, max: 15 },
      worksOffline: true, playsAloud: true, quietMode: false,
      coverUrl: null, coverOrigin: '', printUrl: null, printLocale: null, countryCodes: ['LT'],
      origin: 'api', payloadUrl: null, payload: null, bindings: null, sheetCount: null, match: null,
    })
  })

  it('keeps null as "unknown or unlimited" instead of inventing a value', () => {
    expect(parseGameActivityCard({ ...born, age_max: null, players_max: null, minutes_min: null, minutes_max: null }))
      .toMatchObject({ ageMin: 8, ageMax: null, players: { min: 2, max: null }, minutes: { min: null, max: null } })
    // Диапазон «от большего к меньшему» — ошибка данных, а не условие занятия.
    expect(parseGameActivityCard({ ...born, age_min: 12, age_max: 8 })).toMatchObject({ ageMin: null, ageMax: null })
  })

  it.each([
    ['a kind this build cannot play', { kind: 'mini-game' }],
    ['a kind outside the contract', { kind: 'puzzle' }],
    ['a mechanic of a mini-game', { engine: 'memory' }],
    ['a slug that is not an address', { slug: 'Quiz Belarus' }],
    ['a missing title', { title: ' ' }],
    ['a broken edition', { edition: 0 }],
  ])('skips an activity with %s', (_name, change) => {
    expect(parseGameActivityCard({ ...card, ...change })).toBeNull()
  })

  it('ignores fields and enumeration values a newer server may add', () => {
    expect(parseGameActivityCard({ ...born, difficulty: 'hard', audience: ['kids', 'seniors'], situations: ['car', 'plane'] }))
      .toMatchObject({ audience: ['kids'], situations: ['car'] })
  })

  it.each([
    'https://other.example/travel-games-media/r/file.pdf',
    'http://metravel.by/travel-games-media/r/file.pdf',
    'https://metravel.by/uploads/file.pdf',
    'https://metravel.by/travel-games-media/r/../../secret.pdf',
    'https://metravel.by/travel-games-media/r/file.pdf?redirect=https://other.example',
    'https://user:pass@metravel.by/travel-games-media/r/file.pdf',
    '/travel-games-media/r/file.pdf',
  ])('does not offer a download outside the site media family: %s', print_url => {
    expect(parseGameActivityCard({ ...sheet, print_url })).toMatchObject({ printUrl: null, printLocale: null })
  })

  it('keeps the cover with its origin and the printable file with its language', () => {
    expect(parseGameActivityCard(sheet)).toMatchObject({
      coverUrl: `${media}/nesvizh.webp`, coverOrigin: 'generated',
      printUrl: `${media}/nesvizh-a4.pdf`, printLocale: 'ru', situations: ['print'],
    })
    expect(parseGameActivityCard({ ...sheet, cover_url: null })).toMatchObject({ coverUrl: null, coverOrigin: '' })
  })

  it('does not let one broken record hide the rest of the list', () => {
    const { count, activities } = parseGameActivityList({
      count: 4, next: null, previous: null, results: [card, { ...card, kind: 'mini-game', slug: 'unknown-game' }, null, sheet],
    })
    expect(count).toBe(4)
    expect(activities.map(activity => activity.id)).toEqual(['quiz-belarus', 'raskraska-nesvizh'])
    expect(() => parseGameActivityList({ detail: 'Not found.' })).toThrow()
  })

  it('reads the match level of the context read and the quiet flag', () => {
    const result = parseGameActivitiesFor({
      count: 2, quiet: true,
      results: [{ ...card, match_level: 'point', match_target_id: '5246' }, { ...sheet, match_level: 'universal', match_target_id: '' }],
    })
    expect(result).toMatchObject({ count: 2, quiet: true })
    expect(result.activities.map(activity => activity.match)).toEqual([
      { level: 'point', targetId: '5246' }, { level: 'universal', targetId: '' },
    ])
  })

  it('reads the content and bindings of an opened activity', () => {
    const payload = { schemaVersion: 1, id: 'belarus', title: 'Беларусь', locale: 'ru', questions: [] }
    const detail = parseGameActivityDetail({
      ...card, payload,
      bindings: [
        { target_type: 'country', target_id: 'BY', label: 'Беларусь', travel_slug: null, quest_city_id: null },
        { target_type: 'travel', target_id: '201', label: 'Несвиж и Мир', travel_slug: 'nesvizh-i-mir', quest_city_id: null },
        { target_type: 'quest', target_id: 'minsk-cmok', label: null, travel_slug: null, quest_city_id: 7 },
        { target_type: 'theme', target_id: 'castles', label: 'Замки', travel_slug: null, quest_city_id: null },
      ],
    })
    expect(detail?.payload).toEqual(payload)
    expect(detail?.bindings).toEqual([
      { targetType: 'country', targetId: 'BY', label: 'Беларусь', travelSlug: null, questCityId: null },
      { targetType: 'travel', targetId: '201', label: 'Несвиж и Мир', travelSlug: 'nesvizh-i-mir', questCityId: null },
      { targetType: 'quest', targetId: 'minsk-cmok', label: null, travelSlug: null, questCityId: 7 },
    ])
  })

  it('treats an activity with content of an unknown version as unavailable', () => {
    expect(parseGameActivityDetail({ ...card, payload: { schemaVersion: 3 }, bindings: [] })).toBeNull()
    expect(parseGameActivityDetail({ ...card, payload: { questions: [] }, bindings: [] })).toBeNull()
    // Викторина без содержания не играется; лист раскраски целиком состоит из файла.
    expect(parseGameActivityDetail({ ...card, payload: null, bindings: [] })).toBeNull()
    expect(parseGameActivityDetail({ ...sheet, payload: null, bindings: [] })).toMatchObject({ payload: null, sheetCount: null })
    expect(parseGameActivityDetail({ ...sheet, payload: { schemaVersion: 1, sheets: ['a', 'b', 'c'] }, bindings: [] }))
      .toMatchObject({ sheetCount: 3 })
  })
})

describe('game activity from the first-release manifest (#4267)', () => {
  const activities = manifestToGameActivities(manifest)
  const byId = (id: string) => activities.find(activity => activity.id === id)

  it('turns every published game into the same entity', () => {
    expect(activities.map(activity => `${activity.kind}:${activity.id}`)).toEqual([
      'quiz:quiz-belarus', 'quiz:quiz-poland', 'quiz:quiz-world', 'deck:gorodskie-sledopyty', 'deck:gorod-na-dvoih',
      'route-tasks:nesvizh-mir-observations', 'coloring:raskraska-belarus-polsha',
    ])
    // #4272: адрес — slug импорта каталога; идентификатор манифеста остаётся ключом прогресса.
    expect(activities.map(activity => activity.legacyId)).toEqual([
      'belarus', 'poland', 'world', 'kids', 'adults', 'nesvizh-mir-observations', 'belarus-poland-01',
    ])
    expect(activities.every(activity => activity.origin === 'manifest')).toBe(true)
  })

  it('carries the conditions that used to be interface text as data', () => {
    expect(byId('gorodskie-sledopyty')).toMatchObject({
      title: 'Городские следопыты', audience: ['kids'], ageMin: 6, ageMax: null, players: { min: 2, max: 2 },
      minutes: { min: 25, max: 45 }, situations: ['walk', 'print'],
      payloadUrl: `${root}/kids.json`, printUrl: `${root}/kids.pdf`, printLocale: 'ru',
    })
    expect(byId('gorod-na-dvoih')).toMatchObject({
      title: 'Город на двоих', audience: ['couple', 'friends'], ageMin: null, players: { min: 2, max: 2 },
      minutes: { min: 35, max: 60 },
    })
    expect(byId('quiz-belarus')).toMatchObject({ title: 'Беларусь', worksOffline: true, countryCodes: ['BY'], situations: ['car'] })
  })

  it('binds route tasks to their article and counts the sheets of a book', () => {
    expect(byId('nesvizh-mir-observations')?.bindings).toEqual([
      { targetType: 'travel', targetId: '201', label: 'Несвиж и Мир', travelSlug: 'nesvizh-i-mir', questCityId: null },
    ])
    expect(byId('raskraska-belarus-polsha')).toMatchObject({ sheetCount: 9, printUrl: `${root}/book.pdf`, situations: ['print'] })
  })

  it('adds coloring sheets as activities of their articles when the sheet index is loaded', () => {
    const sheets = manifestToGameActivities(manifest, [{
      id: 'nesvizh', travelId: 201, placeTitle: 'Несвижский замок',
      previewUrl: `${root}/nesvizh.webp`, pdfUrl: `${root}/nesvizh-a4.pdf`,
    }])
    expect(sheets.at(-1)).toMatchObject({
      id: 'raskraska-nesvizh', legacyId: 'nesvizh', kind: 'coloring', title: 'Несвижский замок', coverUrl: `${root}/nesvizh.webp`, coverOrigin: 'generated',
      bindings: [{ targetType: 'travel', targetId: '201', label: 'Несвижский замок', travelSlug: null, questCityId: null }],
    })
  })

  it('shows a quiz or deck added to the manifest without a code change', () => {
    const added = manifestToGameActivities(parseGamesMediaManifest({
      schemaVersion: 1, revision, coloringIndexUrl: `${root}/coloring-index.json`, collections: [],
      quizzes: [{ id: 'belarus', dataUrl: `${root}/belarus.json` }, { id: 'lithuania', dataUrl: `${root}/lithuania.json`, title: 'Литва' }],
      decks: [{
        id: 'family-walk', dataUrl: `${root}/family-walk.json`, pdfUrl: `${root}/family-walk.pdf`,
        title: 'Семейная прогулка', audience: ['family'], ageMin: 4, playersMin: 2, playersMax: 6, minutesMin: 20, minutesMax: 40,
      }],
    }))
    expect(added.map(activity => activity.id)).toEqual(['quiz-belarus', 'lithuania', 'family-walk'])
    expect(added[1]).toMatchObject({ kind: 'quiz', title: 'Литва', payloadUrl: `${root}/lithuania.json`, worksOffline: false })
    expect(added[2]).toMatchObject({
      title: 'Семейная прогулка', audience: ['family'], ageMin: 4, players: { min: 2, max: 6 }, minutes: { min: 20, max: 40 },
    })
  })

  it('skips a nameless record and keeps the others', () => {
    const partial = manifestToGameActivities(parseGamesMediaManifest({
      schemaVersion: 1, revision, coloringIndexUrl: `${root}/coloring-index.json`, collections: [],
      quizzes: [{ id: 'nameless', dataUrl: `${root}/nameless.json` }, { id: 'world', dataUrl: `${root}/world.json` }],
    }))
    expect(partial.map(activity => activity.id)).toEqual(['quiz-world'])
  })
})

describe('one list from the catalog and the manifest (#4267)', () => {
  const fromManifest = manifestToGameActivities(manifest)
  const catalog = (...cards: unknown[]) => parseGameActivityList({ count: cards.length, results: cards }).activities

  it('keeps the manifest games when the catalog has nothing published', () => {
    expect(mergeGameActivities(fromManifest, [])).toEqual(fromManifest)
  })

  it('shows an activity present in both sources once, under its catalog record', () => {
    const merged = mergeGameActivities(fromManifest, catalog(card))
    expect(merged.filter(activity => activity.kind === 'quiz').map(activity => activity.id))
      .toEqual(['quiz-belarus', 'quiz-poland', 'quiz-world'])
    expect(merged).toHaveLength(fromManifest.length)
    // Запись каталога — источник истины; файл выпуска манифеста остаётся запасным.
    expect(merged[0]).toMatchObject({
      id: 'quiz-belarus', legacyId: 'belarus', origin: 'api', edition: 3, payloadUrl: `${root}/belarus.json`,
    })
  })

  it('puts catalog records first and appends the manifest games the catalog does not have', () => {
    const merged = mergeGameActivities(fromManifest, catalog(born, { ...card, slug: 'quiz-world', legacy_id: 'world', title: 'Мир' }))
    expect(merged.map(activity => activity.id).slice(0, 4)).toEqual(['viktorina-litva', 'quiz-world', 'quiz-belarus', 'quiz-poland'])
  })

  it('matches by kind and manifest identifier together: the identifier is unique only inside a kind', () => {
    // Колода «kids» и лист раскраски с тем же идентификатором манифеста — разные занятия.
    const merged = mergeGameActivities(fromManifest, catalog({ ...sheet, slug: 'raskraska-kids', legacy_id: 'kids' }))
    expect(merged).toHaveLength(fromManifest.length + 1)
    expect(merged.find(activity => activity.legacyId === 'kids' && activity.origin === 'manifest')?.kind).toBe('deck')
  })

  it('fills what an imported catalog record does not know yet from the first release', () => {
    const deck = { ...card, slug: 'gorodskie-sledopyty', legacy_id: 'kids', kind: 'deck', title: 'Городские следопыты', country_codes: [] }
    const [merged] = mergeGameActivities(fromManifest, catalog(deck))
    expect(merged).toMatchObject({
      id: 'gorodskie-sledopyty', ageMin: 6, players: { min: 2, max: 2 }, minutes: { min: 25, max: 45 }, audience: ['kids'],
      printUrl: `${root}/kids.pdf`, payloadUrl: `${root}/kids.json`,
    })
    // Заполненное редактором поле остаётся как есть.
    const [edited] = mergeGameActivities(fromManifest, catalog({ ...deck, age_min: 8, minutes_min: 30, minutes_max: 50, players_max: 4 }))
    expect(edited).toMatchObject({ ageMin: 8, players: { min: 1, max: 4 }, minutes: { min: 30, max: 50 } })
    // И без манифеста запись каталога знает условия своего первого выпуска.
    expect(parseGameActivityCard(deck)).toMatchObject({ ageMin: 6, minutes: { min: 25, max: 45 }, payloadUrl: null })
  })

  it('carries the article of route tasks and the sheet count of a book into the catalog record', () => {
    const merged = mergeGameActivities(fromManifest, catalog(
      { ...card, slug: 'nesvizh-mir-observations', legacy_id: 'nesvizh-mir-observations', kind: 'route-tasks', country_codes: [] },
      { ...sheet, slug: 'raskraska-belarus-polsha', legacy_id: 'belarus-poland-01', cover_url: null, print_url: `${media}/book.pdf` },
    ))
    expect(merged[0].bindings?.[0]).toMatchObject({ targetType: 'travel', travelSlug: 'nesvizh-i-mir' })
    expect(merged[1]).toMatchObject({ sheetCount: 9, printUrl: `${media}/book.pdf` })
  })
})

// #4402: каталог отвечает позже манифеста и в своём порядке — показанные карточки не переставляются.
describe('a list already on screen keeps its order (#4402)', () => {
  const fromManifest = manifestToGameActivities(manifest)
  const catalog = (...cards: unknown[]) => parseGameActivityList({ count: cards.length, results: cards }).activities
  const quiz = (id: string, title: string) => ({ ...card, slug: `quiz-${id}`, legacy_id: id, title })
  const reversed = catalog(quiz('world', 'Мир'), quiz('poland', 'Польша'), quiz('belarus', 'Беларусь'))
  const shown = fromManifest.map(gameProgressKey)
  const keys = (list: { kind: string; id: string; origin: string }[]) => list.map(activity => `${activity.origin}:${activity.id}`)

  it('keeps manifest positions when the catalog answers in the reverse order, its twins in their places', () => {
    const kept = keepShownGameOrder(mergeGameActivities(fromManifest, reversed), shown)
    expect(keys(kept)).toEqual([
      'api:quiz-belarus', 'api:quiz-poland', 'api:quiz-world', 'manifest:gorodskie-sledopyty', 'manifest:gorod-na-dvoih',
      'manifest:nesvizh-mir-observations', 'manifest:raskraska-belarus-polsha',
    ])
  })

  it('appends a new catalog game after the games already shown, without moving them', () => {
    const kept = keepShownGameOrder(mergeGameActivities(fromManifest, [...catalog(born), ...reversed]), shown)
    expect(kept.slice(0, fromManifest.length).map(gameProgressKey)).toEqual(shown)
    expect(keys(kept.slice(fromManifest.length))).toEqual(['api:viktorina-litva'])
  })

  it('leaves the catalog order when nothing has been shown yet', () => {
    const merged = mergeGameActivities(fromManifest, reversed)
    expect(keepShownGameOrder(merged, [])).toEqual(merged)
    expect(keys(merged).slice(0, 3)).toEqual(['api:quiz-world', 'api:quiz-poland', 'api:quiz-belarus'])
  })

  it('drops a shown game the catalog no longer has and keeps the rest in place', () => {
    const kept = keepShownGameOrder(catalog(quiz('world', 'Мир'), quiz('belarus', 'Беларусь')), shown)
    expect(keys(kept)).toEqual(['api:quiz-belarus', 'api:quiz-world'])
  })
})

describe('round identity across the two sources (#4267)', () => {
  const [fromManifest] = manifestToGameActivities(manifest)
  const [fromCatalog] = mergeGameActivities([fromManifest], [parseGameActivityCard(card)!])

  it('keeps the tab round and the page anchor on the manifest identifier', () => {
    expect(gameSessionId(fromManifest)).toBe('belarus')
    expect(gameSessionId(fromCatalog)).toBe('belarus')
    expect(gameSessionId(parseGameActivityCard(born)!)).toBe('viktorina-litva')
  })

  it('marks the edition by the immutable file for the manifest and by the edition number for the catalog', () => {
    expect(gameEditionKey(fromManifest)).toBe(`${root}/belarus.json`)
    expect(gameEditionKey(fromCatalog)).toBe('3')
  })

  it('keeps the goals of the first-release decks and never asks for more tasks than a deck has', () => {
    expect(walkDeckGoal({ kind: 'deck', legacyId: 'kids' }, 11)).toBe(5)
    expect(walkDeckGoal({ kind: 'deck', legacyId: 'adults' }, 11)).toBe(6)
    expect(walkDeckGoal({ kind: 'deck', legacyId: '' }, 11)).toBe(6)
    expect(walkDeckGoal({ kind: 'deck', legacyId: '' }, 3)).toBe(3)
  })
})

describe('catalog pagination drift (#4656)', () => {
  const poland = { ...card, slug: 'quiz-poland' }
  const world = { ...card, slug: 'quiz-world' }
  const future = { ...card, slug: 'future-game', kind: 'future-kind' }
  const page = (results: unknown[], count = 4) => ({ count, results })

  it('accepts a complete ordered snapshot even with unsupported kinds', async () => {
    const read = jest.fn(async (n: number) => n === 1 ? page([card, future]) : page([poland, world]))
    expect((await fetchGameCatalogPages(read)).map(x => x.id)).toEqual([card.slug, poland.slug, world.slug])
    expect(read.mock.calls).toEqual([[1], [2]])
  })

  it('restarts the entire collection once when raw slugs overlap', async () => {
    const read = jest.fn(async (n: number) => n === 1 ? page([card, future]) : page([poland, world]))
      .mockResolvedValueOnce(page([card, future])).mockResolvedValueOnce(page([future, poland]))
    expect((await fetchGameCatalogPages(read)).map(x => x.id)).toEqual([card.slug, poland.slug, world.slug])
    expect(read.mock.calls).toEqual([[1], [2], [1], [2]])
  })

  it('rejects repeated overlap rather than returning a successful partial catalog', async () => {
    const read = jest.fn(async (n: number) => n === 1 ? page([card, poland]) : page([poland, world]))
    await expect(fetchGameCatalogPages(read)).rejects.toThrow('changed during pagination')
    expect(read.mock.calls).toEqual([[1], [2], [1], [2]])
  })

  it('rejects inconsistent count even when all raw identities differ', async () => {
    const read = jest.fn(async (n: number) => n === 1 ? page([card, poland]) : page([future, world], 5))
    await expect(fetchGameCatalogPages(read)).rejects.toThrow('changed during pagination')
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('does not retry unrelated network or abort errors', async () => {
    const error = new Error('aborted')
    const read = jest.fn(async (n: number) => {
      if (n === 1) return page([card, poland])
      throw error
    })
    await expect(fetchGameCatalogPages(read)).rejects.toBe(error)
    expect(read.mock.calls).toEqual([[1], [2]])
  })
})

describe('optional public place search labels (#5312)', () => {
  it('only admits bounded labels for a public-context mechanic', () => {
    const labels = ['Величка', ' Krakow ', 'Величка', null, 'x'.repeat(256), '', 4, 'Polska', 'ignored']
    expect(parseGameActivityCard({ ...sheet, search_place_labels: labels })?.searchPlaceLabels)
      .toEqual(['Величка', 'Krakow', 'Polska'])
    expect(parseGameActivityCard({ ...card, search_place_labels: ['hidden'] })?.searchPlaceLabels).toBeUndefined()
    expect(parseGameActivityCard(sheet)?.searchPlaceLabels).toBeUndefined()
  })
})

describe('exact optional PDF metadata (#4593/#4553)', () => {
  it('parses only complete bounded metadata bound to an admitted PDF', () => {
    const verified = { ...sheet, print_bytes: 2048, print_pages: 3 }
    expect(parseGameActivityCard(verified)).toMatchObject({ printBytes: 2048, printPages: 3 })
    for (const change of [{ print_pages: null }, { print_bytes: 0 }, { print_url: null }, { print_bytes: 2 ** 30 }]) {
      const row = parseGameActivityCard({ ...verified, ...change })
      expect(row?.printBytes).toBeUndefined()
      expect(row?.printPages).toBeUndefined()
    }
  })
})

describe('verified print v2 exact public pilot contract (#5314)', () => {
  it('accepts known A4 and exact current PDF/preview pair with selected language, keeping border country unknown', () => {
    const [mir, babia] = verifiedPrintPilots.map(parseGameActivityCard)
    expect(mir).toMatchObject({ countryCodes: ['BY'], printBytes: 103404, printPages: 1, printPaper: 'A4',
      printPreview: { pdfUrl: verifiedPrintPilots[0].print_url, coverUrl: verifiedPrintPilots[0].cover_url, locale: 'ru' } })
    expect(babia).toMatchObject({ countryCodes: [], printBytes: 29246, printPages: 1, printPaper: 'A4' })
    const localized = parseGameActivityCard({ ...verifiedPrintPilots[0], content_locale: 'pl' })!
    expect(localized.printPreview?.locale).toBe('ru') // legitimate base-file fallback, not a Polish receipt
  })
  it('defaults unknown paper/preview and rejects unbound, unverified or malformed receipt fields', () => {
    const row = verifiedPrintPilots[0]
    for (const change of [{print_locale: null}, {print_pages: null}, {print_url:'https://metravel.by:443/travel-games-media/r/file.pdf?x=1'}, {print_bytes: 0}]) {
      const parsed = parseGameActivityCard({...row,...change})!
      expect(parsed.printBytes).toBeUndefined()
      expect(parsed.printPaper).toBeUndefined()
      expect(parsed.printPreview).toBeUndefined()
    }
    const old = parseGameActivityCard({...row, print_paper: 'letter', print_preview_verified: 'true'})!
    expect(old.printPaper).toBeUndefined()
    expect(old.printPreview).toBeUndefined()
    expect(old.printBytes).toBe(103404)
    expect(parseGameActivityCard({...row,cover_url:'https://metravel.by:444/travel-games-media/r/file.webp'})?.printPreview).toBeUndefined()
    expect(parseGameActivityCard({...row, print_paper:'A5', print_preview_verified: false})?.printPaper).toBe('A5')
  })
  it('does not fill an API printable unknown country or proof from an older manifest twin', () => {
    const row = verifiedPrintPilots[1]
    const published = parseGameActivityCard({...row, print_paper: null, print_bytes: null, print_pages: null, print_preview_verified: false})!
    const twin = {...published, origin:'manifest' as const, countryCodes:['PL'], printPaper:'A4' as const, printBytes:123, printPages:1}
    const [merged] = mergeGameActivities([twin],[published])
    expect(merged.countryCodes).toEqual([])
    expect(merged.printPaper).toBeUndefined()
    expect(merged.printBytes).toBeUndefined()
  })
})

it('retains the exact raw immutable worksheet URL spelling (no normalized aliases)', () => {
  const valid = `${media}/sheet-1.pdf`
  expect(isWorksheetPdf(valid)).toBe(true)
  for (const value of [
    `${valid}?`, `${valid}#`, `${valid}\n`, `${media}/sheet-1.webp`,
    valid.replace('https://', 'http://'), valid.replace('metravel.by', 'metravel.by:443'),
    valid.replace('metravel.by', 'user:pass@metravel.by'), valid.replace('metravel.by', 'metravel.by.evil'),
    valid.replace('sheet-1', 'Sheet-1'), valid.replace('sheet-1', '%73heet-1'),
    valid.replace('sheet-1', 'nested/sheet-1'), `${root}/sheet-1.pdf`,
    null, undefined, {},
  ]) expect(isWorksheetPdf(value)).toBe(false)
})
