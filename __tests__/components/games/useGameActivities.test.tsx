import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react-native'
import type { ReactNode } from 'react'

import { manifestToGameActivities, type GameActivity } from '@/components/games/gameActivity'
import { fetchGameActivities, fetchGameActivitiesFor, fetchGameActivity } from '@/components/games/gameActivityApi'
import { useGameActivitiesFor, useGameCatalog, useRoadQuiz, useWalkCards } from '@/components/games/useGameActivities'
import { i18n } from '@/i18n'

const mockApiGet = jest.fn()
jest.mock('@/api/client', () => ({ apiClient: { get: (...args: unknown[]) => mockApiGet(...args) } }))
const mockFetch = jest.fn()
jest.mock('@/utils/fetchWithTimeout', () => ({ fetchWithTimeout: (...args: unknown[]) => mockFetch(...args) }))

const revision = 'route-tasks-01-ac2549851e0c'
const root = `/travel-games-media/${revision}`
const manifest = {
  schemaVersion: 1, revision, coloringIndexUrl: `${root}/coloring-index.json`,
  collections: [{ id: 'belarus-poland-01', title: 'Раскраска в дорогу', pdfUrl: `${root}/book.pdf`, sheetCount: 9 }],
  decks: [{ id: 'kids', dataUrl: `${root}/kids.json`, pdfUrl: `${root}/kids.pdf` }],
  quizzes: [{ id: 'belarus', dataUrl: `${root}/belarus.json` }],
  routeTasks: [],
}
const card = {
  slug: 'quiz-belarus', legacy_id: 'belarus', kind: 'quiz', engine: '', edition: 3,
  title: 'Беларусь', summary: '', content_locale: 'ru', source_locale: 'ru', available_locales: ['ru'],
  language_neutral: false, audience: [], age_min: null, age_max: null, players_min: 1, players_max: null,
  situations: [], minutes_min: null, minutes_max: null, works_offline: false, plays_aloud: false, quiet_mode: false,
  cover_url: null, cover_origin: '', print_url: null, print_locale: null, country_codes: ['BY'],
}
const born = { ...card, slug: 'viktorina-litva', legacy_id: '', title: 'Литва', country_codes: ['LT'] }
const choices = [{ id: 'a', label: 'Первый' }, { id: 'b', label: 'Второй' }, { id: 'c', label: 'Третий' }]
const quizPayload = (id: string, title: string) => ({
  schemaVersion: 1, id, locale: 'ru', title,
  questions: [{ id: 'q-1', prompt: 'Вопрос', choices, correctChoiceId: 'b', explanation: 'Объяснение.', sourceUrl: 'https://example.com/a' }],
})
const page = (results: unknown[]) => ({ count: results.length, next: null, previous: null, results })
const json = (body: unknown) => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body })
const mediaFiles = (files: Record<string, unknown>) => mockFetch.mockImplementation(async (path: string) => {
  const pathname = new URL(path).pathname
  if (!(pathname in files)) throw new Error(`no file ${path}`)
  return json(files[pathname])
})

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient()
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
const ids = (activities: GameActivity[] | undefined) => activities?.map(activity => `${activity.origin}:${activity.id}`)

beforeEach(() => {
  mockApiGet.mockReset()
  mockFetch.mockReset()
})
afterEach(async () => {
  await i18n.changeLanguage('ru')
})

describe('game catalog from the API with the manifest as a fallback (#4267)', () => {
  it('shows the manifest games when the catalog has nothing published', async () => {
    mockApiGet.mockResolvedValue(page([]))
    mediaFiles({ '/travel-games-media/manifest.json': manifest })
    const { result } = await renderHook(() => useGameCatalog(), { wrapper })

    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.isError).toBe(false)
    expect(mockFetch).toHaveBeenCalledWith('https://metravel.by/travel-games-media/manifest.json', expect.objectContaining({ credentials: 'omit' }))
    expect(ids(result.current.data)).toEqual(['manifest:quiz-belarus', 'manifest:gorodskie-sledopyty', 'manifest:raskraska-belarus-polsha'])
    // Чтение каталога анонимное, одной страницей, на языке интерфейса.
    expect(mockApiGet).toHaveBeenCalledWith(
      '/games/activities/?lang=ru&perPage=100', 6000, expect.objectContaining({ skipAuth: true }),
    )
  })

  it('shows the manifest games when the catalog does not answer', async () => {
    mockApiGet.mockRejectedValue(new Error('timeout'))
    mediaFiles({ '/travel-games-media/manifest.json': manifest })
    const { result } = await renderHook(() => useGameCatalog(), { wrapper })

    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.isError).toBe(false)
    expect(result.current.coverage).toBe('partial')
    expect(ids(result.current.data)).toEqual(['manifest:quiz-belarus', 'manifest:gorodskie-sledopyty', 'manifest:raskraska-belarus-polsha'])
  })

  it('shows an activity of both sources once and a game added in the catalog without a rebuild', async () => {
    mockApiGet.mockResolvedValue(page([born, card]))
    mediaFiles({ '/travel-games-media/manifest.json': manifest })
    const { result } = await renderHook(() => useGameCatalog(), { wrapper })

    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(ids(result.current.data)).toEqual([
      'api:viktorina-litva', 'api:quiz-belarus', 'manifest:gorodskie-sledopyty', 'manifest:raskraska-belarus-polsha',
    ])
    // Запись каталога знает файл выпуска своего двойника: раунд играется и без детали.
    expect(result.current.data![1]).toMatchObject({ legacyId: 'belarus', payloadUrl: `${root}/belarus.json` })
  })

  it('shows the catalog activities when the manifest is unavailable', async () => {
    mockApiGet.mockResolvedValue(page([born]))
    mockFetch.mockRejectedValue(new Error('offline'))
    const { result } = await renderHook(() => useGameCatalog(), { wrapper })

    await waitFor(() => expect(result.current.isPending).toBe(false))
    expect(result.current.isError).toBe(false)
    expect(ids(result.current.data)).toEqual(['api:viktorina-litva'])
  })

  it('keeps the list on screen while the catalog of a new interface language loads', async () => {
    mockApiGet.mockResolvedValue(page([born]))
    mediaFiles({ '/travel-games-media/manifest.json': manifest })
    const { result, rerender } = await renderHook(() => useGameCatalog(), { wrapper })
    await waitFor(() => expect(result.current.data).toBeDefined())

    mockApiGet.mockReturnValue(new Promise(() => {}))
    await i18n.changeLanguage('en')
    await rerender({})

    await waitFor(() => expect(mockApiGet).toHaveBeenLastCalledWith(
      '/games/activities/?lang=en&perPage=100', 6000, expect.objectContaining({ skipAuth: true }),
    ))
    // Экран загрузки размонтировал бы открытые колоду и викторину.
    expect(result.current.isPending).toBe(false)
    expect(ids(result.current.data)).toEqual(['api:viktorina-litva', 'manifest:quiz-belarus', 'manifest:gorodskie-sledopyty', 'manifest:raskraska-belarus-polsha'])
  })

  it.each([
    ['both sources failed', () => mockApiGet.mockRejectedValue(new Error('down'))],
    ['the catalog is empty and the manifest failed', () => mockApiGet.mockResolvedValue(page([]))],
  ])('reports an error when %s, and reads both again on retry', async (_name, arrange) => {
    arrange()
    mockFetch.mockRejectedValue(new Error('offline'))
    const { result } = await renderHook(() => useGameCatalog(), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.data).toBeUndefined()

    mockApiGet.mockResolvedValue(page([]))
    mediaFiles({ '/travel-games-media/manifest.json': manifest })
    result.current.refetch()
    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current.isError).toBe(false)
    expect(ids(result.current.data)).toEqual(['manifest:quiz-belarus', 'manifest:gorodskie-sledopyty', 'manifest:raskraska-belarus-polsha'])
  })
})

// #4306: на хабе раундов нет — список манифеста виден, не дожидаясь медленного каталога.
describe('manifest first on the hub, the catalog merged when it answers (#4306)', () => {
  const slowCatalog = () => {
    let answer: (value: unknown) => void = () => undefined
    mockApiGet.mockReturnValue(new Promise(resolve => { answer = resolve }))
    return (body: unknown) => answer(body)
  }

  it('shows the manifest games before a slow catalog and keeps their addresses after it', async () => {
    const answer = slowCatalog()
    mediaFiles({ '/travel-games-media/manifest.json': manifest })
    const { result } = await renderHook(() => useGameCatalog({ manifestFirst: true }), { wrapper })

    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(result.current).toMatchObject({ isPending: false, isError: false, complete: false, coverage: 'loading' })
    expect(ids(result.current.data)).toEqual(['manifest:quiz-belarus', 'manifest:gorodskie-sledopyty', 'manifest:raskraska-belarus-polsha'])

    answer(page([born, card]))
    await waitFor(() => expect(result.current.complete).toBe(true))
    // Двойник встал на место записи манифеста под тем же адресом; новая игра каталога — следом
    // за показанными (#4402), а не перед ними, как в порядке каталога.
    expect(ids(result.current.data)).toEqual([
      'api:quiz-belarus', 'manifest:gorodskie-sledopyty', 'manifest:raskraska-belarus-polsha', 'api:viktorina-litva',
    ])
  })

  it('still waits for both sources without the flag: a page keeps its round on the final record', async () => {
    const answer = slowCatalog()
    mediaFiles({ '/travel-games-media/manifest.json': manifest })
    const { result } = await renderHook(() => useGameCatalog(), { wrapper })

    await waitFor(() => expect(mockFetch).toHaveBeenCalled())
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(result.current).toMatchObject({ data: undefined, isPending: true, complete: false })

    answer(page([card]))
    await waitFor(() => expect(result.current.complete).toBe(true))
    expect(ids(result.current.data)?.[0]).toBe('api:quiz-belarus')
  })

  it('waits for the catalog when the manifest is unavailable', async () => {
    const answer = slowCatalog()
    mockFetch.mockRejectedValue(new Error('offline'))
    const { result } = await renderHook(() => useGameCatalog({ manifestFirst: true }), { wrapper })

    await waitFor(() => expect(mockFetch).toHaveBeenCalled())
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(result.current).toMatchObject({ data: undefined, isPending: true })

    answer(page([born]))
    await waitFor(() => expect(ids(result.current.data)).toEqual(['api:viktorina-litva']))
  })
})

// #4402: на проде манифест — belarus, poland, world, а каталог отвечает позже в порядке world,
// poland, belarus. Карточки хаба не меняются местами: список держит порядок первого показа.
describe('the hub keeps the order of the games it has shown (#4402)', () => {
  const quizzes = {
    ...manifest, collections: [], decks: [],
    quizzes: ['belarus', 'poland', 'world'].map(id => ({ id, dataUrl: `${root}/${id}.json` })),
  }
  const quiz = (id: string, title: string) => ({ ...card, slug: `quiz-${id}`, legacy_id: id, title })
  const reversed = [quiz('world', 'Мир'), quiz('poland', 'Польша'), quiz('belarus', 'Беларусь')]
  const deferred = () => {
    let answer: (value: unknown) => void = () => undefined
    const promise = new Promise(resolve => { answer = resolve })
    return { promise, answer: (body: unknown) => answer(body) }
  }

  it('does not reorder the manifest games when the catalog answers later in its own order', async () => {
    const catalog = deferred()
    mockApiGet.mockReturnValue(catalog.promise)
    mediaFiles({ '/travel-games-media/manifest.json': quizzes })
    const { result } = await renderHook(() => useGameCatalog({ manifestFirst: true }), { wrapper })

    await waitFor(() => expect(ids(result.current.data)).toEqual(['manifest:quiz-belarus', 'manifest:quiz-poland', 'manifest:quiz-world']))

    catalog.answer(page([...reversed, born]))
    await waitFor(() => expect(result.current.complete).toBe(true))
    expect(ids(result.current.data)).toEqual(['api:quiz-belarus', 'api:quiz-poland', 'api:quiz-world', 'api:viktorina-litva'])
  })

  it('keeps the shown order through a change of the interface language', async () => {
    const catalog = deferred()
    mockApiGet.mockReturnValue(catalog.promise)
    mediaFiles({ '/travel-games-media/manifest.json': quizzes })
    const { result, rerender } = await renderHook(() => useGameCatalog({ manifestFirst: true }), { wrapper })
    await waitFor(() => expect(result.current.data).toHaveLength(3))
    catalog.answer(page(reversed))
    await waitFor(() => expect(result.current.complete).toBe(true))

    mockApiGet.mockResolvedValue(page([quiz('poland', 'Poland'), born, quiz('world', 'World'), quiz('belarus', 'Belarus')]))
    await i18n.changeLanguage('en')
    await rerender({})

    await waitFor(() => expect(result.current.data?.map(activity => activity.title)).toEqual(['Belarus', 'Poland', 'World', 'Литва']))
  })

  it('shows the catalog order when the full list is the first one shown', async () => {
    const manifestFile = deferred()
    mockApiGet.mockResolvedValue(page(reversed))
    mockFetch.mockImplementation(async (path: string) => {
      if (path !== 'https://metravel.by/travel-games-media/manifest.json') throw new Error(`no file ${path}`)
      return json(await manifestFile.promise)
    })
    const { result } = await renderHook(() => useGameCatalog({ manifestFirst: true }), { wrapper })

    await waitFor(() => expect(mockApiGet).toHaveBeenCalled())
    // Каталог ответил, манифест ещё в пути: предварительного списка без манифеста нет.
    expect(result.current.data).toBeUndefined()
    manifestFile.answer(quizzes)
    await waitFor(() => expect(result.current.complete).toBe(true))
    expect(ids(result.current.data)).toEqual(['api:quiz-world', 'api:quiz-poland', 'api:quiz-belarus'])
  })
})

describe('content of a game activity (#4267)', () => {
  const [manifestQuiz, manifestDeck] = manifestToGameActivities({
    revision, coloringIndexUrl: `${root}/coloring-index.json`, collections: [], routeTasks: [],
    quizzes: [{ id: 'belarus', dataUrl: `${root}/belarus.json`, meta: {} }],
    decks: [{ id: 'kids', dataUrl: `${root}/kids.json`, pdfUrl: `${root}/kids.pdf`, meta: {} }],
  })
  const catalogQuiz: GameActivity = { ...manifestQuiz, id: 'quiz-belarus', origin: 'api', edition: 3 }

  it('plays a manifest game from its edition file without asking the catalog', async () => {
    mediaFiles({ [`${root}/belarus.json`]: quizPayload('belarus', 'Беларусь') })
    const { result } = await renderHook(() => useRoadQuiz(manifestQuiz), { wrapper })

    await waitFor(() => expect(result.current.data?.title).toBe('Беларусь'))
    expect(mockApiGet).not.toHaveBeenCalled()
  })

  it('does not read the edition file of a manifest game again when the interface language changes', async () => {
    mediaFiles({ [`${root}/belarus.json`]: quizPayload('belarus', 'Беларусь') })
    const { result, rerender } = await renderHook(() => useRoadQuiz(manifestQuiz), { wrapper })
    await waitFor(() => expect(result.current.data?.title).toBe('Беларусь'))

    await i18n.changeLanguage('pl')
    await rerender({})

    expect(result.current.data?.title).toBe('Беларусь')
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it('refuses an edition file published under another identifier', async () => {
    mediaFiles({ [`${root}/belarus.json`]: quizPayload('poland', 'Польша') })
    const { result } = await renderHook(() => useRoadQuiz(manifestQuiz), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('plays a catalog game from the content of its detail', async () => {
    mockApiGet.mockResolvedValue({ ...card, payload: quizPayload('belarus', 'Беларусь из каталога'), bindings: [] })
    const { result } = await renderHook(() => useRoadQuiz(catalogQuiz), { wrapper })

    await waitFor(() => expect(result.current.data?.title).toBe('Беларусь из каталога'))
    expect(mockApiGet).toHaveBeenCalledWith(
      '/games/activities/quiz-belarus/?lang=ru', 6000, expect.objectContaining({ skipAuth: true }),
    )
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('falls back to the edition file of the first release when the detail does not answer', async () => {
    mockApiGet.mockRejectedValue(new Error('down'))
    mediaFiles({ [`${root}/belarus.json`]: quizPayload('belarus', 'Беларусь') })
    const { result } = await renderHook(() => useRoadQuiz(catalogQuiz), { wrapper })

    await waitFor(() => expect(result.current.data?.title).toBe('Беларусь'))
  })

  it('reports an error for a catalog game that has neither a detail nor an edition file', async () => {
    mockApiGet.mockRejectedValue(new Error('down'))
    const { result } = await renderHook(() => useRoadQuiz({ ...catalogQuiz, legacyId: '', payloadUrl: null }), { wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('reads the cards of a deck the same way', async () => {
    const cards = Array.from({ length: 4 }, (_, index) => ({ title: `Карточка ${index + 1}`, body: 'Задание' }))
    mediaFiles({ [`${root}/kids.json`]: { schemaVersion: 1, id: 'kids', cards } })
    const { result } = await renderHook(() => useWalkCards(manifestDeck), { wrapper })

    await waitFor(() => expect(result.current.data).toHaveLength(4))
  })
})

describe('catalog requests (#4267)', () => {
  it('reads the activities of a context anonymously and of a trip with the user session', async () => {
    mockApiGet.mockResolvedValue({ count: 1, quiet: true, results: [{ ...card, match_level: 'travel', match_target_id: '201' }] })

    const forTravel = await fetchGameActivitiesFor({ type: 'travel', id: '201' }, { lang: 'be', universal: true, limit: 3 })
    expect(mockApiGet).toHaveBeenLastCalledWith(
      '/games/activities/for/?travel=201&lang=be&universal=1&limit=3', 6000, expect.objectContaining({ skipAuth: true }),
    )
    expect(forTravel).toMatchObject({ count: 1, quiet: true })
    expect(forTravel.activities[0].match).toEqual({ level: 'travel', targetId: '201' })

    await fetchGameActivitiesFor({ type: 'trip', id: '15' }, { lang: 'ru' })
    expect(mockApiGet).toHaveBeenLastCalledWith(
      '/games/activities/for/?trip=15&lang=ru', 6000, expect.objectContaining({ skipAuth: false }),
    )
  })

  it('does not put anything but a slug into the address of an activity', async () => {
    await expect(fetchGameActivity('../admin', 'ru')).rejects.toThrow('Invalid game activity slug')
    await expect(fetchGameActivity('Quiz Belarus', 'ru')).rejects.toThrow('Invalid game activity slug')
    expect(mockApiGet).not.toHaveBeenCalled()
  })

  it('accepts bingo and drops catalog records this build cannot play', async () => {
    mockApiGet.mockResolvedValue(page([card, { ...card, slug: 'bingo-doroga', kind: 'bingo' }, { ...card, slug: 'mini', engine: 'memory' }]))
    expect((await fetchGameActivities('ru')).map(activity => activity.id)).toEqual(['quiz-belarus', 'bingo-doroga'])
  })

  it('restarts the entire catalog after a duplicate boundary, preserving order and unsupported raw rows', async () => {
    const first = Array.from({ length: 100 }, (_, index) => ({ ...card, slug: `game-${index}` }))
    mockApiGet.mockResolvedValueOnce({ count: 103, results: [...first.slice(0, 99), { ...first[99], kind: 'mini-game', engine: 'unknown-engine' }] })
      .mockResolvedValueOnce({ count: 103, results: [first[98], { ...card, slug: 'road-bingo', kind: 'bingo' }, { ...card, slug: 'game-102' }] })
      .mockResolvedValueOnce({ count: 103, results: [...first.slice(0, 99), { ...first[99], kind: 'mini-game', engine: 'unknown-engine' }] })
      .mockResolvedValueOnce({ count: 103, results: [{ ...card, slug: 'game-100' }, { ...card, slug: 'road-bingo', kind: 'bingo' }, { ...card, slug: 'game-102' }] })
    const signal = new AbortController().signal
    const result = await fetchGameActivities('pl', signal)
    expect(result.map(item => item.id)).toEqual([...first.slice(0, 99).map(item => item.slug), 'game-100', 'road-bingo', 'game-102'])
    expect(mockApiGet.mock.calls).toEqual([
      ['/games/activities/?lang=pl&perPage=100', 6000, expect.objectContaining({ signal, skipAuth: true })],
      ['/games/activities/?lang=pl&perPage=100&page=2', 6000, expect.objectContaining({ signal, skipAuth: true })],
      ['/games/activities/?lang=pl&perPage=100', 6000, expect.objectContaining({ signal, skipAuth: true })],
      ['/games/activities/?lang=pl&perPage=100&page=2', 6000, expect.objectContaining({ signal, skipAuth: true })],
    ])
  })

  it('uses 100 raw rows, not 75 supported rows, to fetch exactly two pages of a 155-item catalog', async () => {
    const first = Array.from({ length: 100 }, (_, index) => ({
      ...card, slug: `game-${index}`, ...(index >= 75 ? { kind: 'mini-game', engine: 'unavailable' } : {}),
    }))
    const second = Array.from({ length: 55 }, (_, index) => ({ ...card, slug: `game-${index + 100}` }))
    second[54] = { ...card, slug: 'published-tail-sentinel' }
    mockApiGet.mockResolvedValueOnce({ count: 155, results: first })
      .mockResolvedValueOnce({ count: 155, results: second })
      .mockRejectedValueOnce(new Error('404 page 3 does not exist'))
    const actual = await fetchGameActivities('ru')
    expect(actual).toHaveLength(130)
    expect(actual.at(-1)?.id).toBe('published-tail-sentinel')
    expect(mockApiGet.mock.calls.map(([path]) => path)).toEqual([
      '/games/activities/?lang=ru&perPage=100',
      '/games/activities/?lang=ru&perPage=100&page=2',
    ])
  })

  it('rejects a failed or incomplete subsequent page instead of returning a truncated successful catalog', async () => {
    const first = Array.from({ length: 100 }, (_, index) => ({ ...card, slug: `game-${index}` }))
    mockApiGet.mockResolvedValueOnce({ count: 101, results: first }).mockRejectedValueOnce(new Error('offline'))
    await expect(fetchGameActivities('ru')).rejects.toThrow('offline')
    mockApiGet.mockResolvedValueOnce({ count: 101, results: first }).mockResolvedValueOnce({ count: 101, results: [] })
      .mockResolvedValueOnce({ count: 101, results: first }).mockResolvedValueOnce({ count: 101, results: [] })
    await expect(fetchGameActivities('ru')).rejects.toThrow('Games catalog changed during pagination')
    expect(mockApiGet.mock.calls.map(([path]) => path)).toEqual([1, 2, 1, 2, 1, 2].map(number =>
      `/games/activities/?lang=ru&perPage=100${number === 2 ? '&page=2' : ''}`))
  })

  it('asks for the activities of a context only when the context is known', async () => {
    mockApiGet.mockResolvedValue({ count: 0, quiet: false, results: [] })
    const { result } = await renderHook(() => useGameActivitiesFor(null), { wrapper })
    expect(result.current.fetchStatus).toBe('idle')
    expect(mockApiGet).not.toHaveBeenCalled()

    const known = await renderHook(() => useGameActivitiesFor({ type: 'quest', id: '42' }), { wrapper })
    await waitFor(() => expect(known.result.current.data).toEqual({ count: 0, quiet: false, activities: [] }))
    expect(mockApiGet).toHaveBeenCalledWith('/games/activities/for/?quest=42&lang=ru', 6000, expect.objectContaining({ skipAuth: true }))
  })
})
