// #1447: общая загрузка бандлов квестов для аудит-скриптов.
//
// Инструменты поверх этого модуля существуют ради ответа «нарушений нет».
// Если обход каталога однажды снова возьмёт только первую страницу (а
// `page_size` на этом API кламится — `/api/quest-steps/?page_size=1000`
// отдаёт 100 строк при count 1299), скан отчитается зелёным по неполной базе.
// Этот тест падает, если пагинацию потеряют.
jest.mock('@/scripts/lib/fetchJson', () => ({ fetchJson: jest.fn() }))

const { fetchJson } = require('@/scripts/lib/fetchJson')
const { fetchAllQuestIds, fetchQuestBundles, fetchQuestCatalog, fetchPublishedRouteCatalog, loadLocalBundles, parseSteps, questBundleHasIntro } = require('@/scripts/lib/questBundles')

beforeEach(() => {
  ;(fetchJson as jest.Mock).mockReset()
})

describe('fetchQuestCatalog — строки каталога целиком', () => {
  const origin = 'https://example.invalid'
  const page = (offset: number, size = 200) =>
    Array.from({ length: size }, (_, i) => ({ quest_id: 'q-' + (offset + i), tags: [] }))
  const link = (n: number) => '/api/quests/?page=' + n + '&page_size=200'

  it.each([undefined, null, '1', 1.5, -1, 1601])('requires a bounded numeric count (%s)', async count => {
    const readJson = jest.fn(async () => ({ count, results: page(0, 1) }))
    await expect(fetchQuestCatalog(origin, 'test', { strict: true, readJson })).rejects.toThrow()
    expect(readJson).toHaveBeenCalledTimes(1)
  })

  it.each([
    null, link(1), link(3), 'https://other.invalid' + link(2), 'https://user@example.invalid' + link(2),
    '/other' + link(2), '//example.invalid' + link(2), '/api/quests/?page=2&page_size=100',
    link(2) + '&page=2', link(2) + '&extra=1', link(2) + '#bad', '/api/quests/?page=2',
  ])('never follows a malformed next link %s', async next => {
    const readJson = jest.fn().mockResolvedValueOnce({ count: 201, results: page(0), next })
      .mockResolvedValueOnce({ count: 201, results: page(200, 1) })
    await expect(fetchQuestCatalog(origin, 'test', { strict: true, readJson })).rejects.toThrow()
    expect(readJson).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('accepts 8 full pages for both strict catalog consumers (%s)', async published => {
    const readJson = jest.fn(async (url: string) => {
      const n = Number(new URL(url).searchParams.get('page') || 1)
      const next = n % 2 ? link(n + 1) : origin + '/api/quests/?page_size=200&page=' + (n + 1)
      return { results: page((n - 1) * 200), count: 1600, next: n === 8 ? null : next }
    })
    const rows = published ? (await fetchPublishedRouteCatalog(origin, 'test', readJson)).catalog
      : await fetchQuestCatalog(origin, 'test', { strict: true, readJson })
    expect(rows).toEqual(page(0, 1600))
    expect(readJson.mock.calls[0][0]).toBe(origin + '/api/quests/?page_size=200')
    expect(readJson).toHaveBeenCalledTimes(8)
  })

  it.each([
    { count: 201, results: page(0, 1) }, { count: 202, results: page(200, 2) },
    { count: 201, results: [] }, { count: 201, results: [{ quest_id: ' ' }] },
    { count: 201, results: [{ quest_id: '..' }] }, { count: 201, results: page(200, 1), next: link(3) },
  ])('fails closed on inconsistent rows, counts and identities', async last => {
    const readJson = jest.fn().mockResolvedValueOnce({ count: 201, results: page(0), next: link(2) })
      .mockResolvedValueOnce(last)
    await expect(fetchQuestCatalog(origin, 'test', { strict: true, readJson })).rejects.toThrow()
    expect(readJson).toHaveBeenCalledTimes(2)
  })

  it('blocks incomplete and cyclic pagination in a strict route audit', async () => {
    const strict = { strict: true, readJson: jest.fn(async () => ({ count: 2, results: [{ quest_id: 'q' }] })) }
    await expect(fetchQuestCatalog('https://example.invalid', 'test', strict)).rejects.toThrow(/неполный/)
    const cycle = { strict: true, readJson: jest.fn(async () => ({ count: 0, next: '/api/quests/', results: [] })) }
    await expect(fetchQuestCatalog('https://example.invalid', 'test', cycle)).rejects.toThrow(/неполный/)
    expect(cycle.readJson).toHaveBeenCalledTimes(1)
    expect(fetchJson).not.toHaveBeenCalled()
  })
  it('отдаёт строки всех страниц как есть и срезает хвостовой слэш базы', async () => {
    ;(fetchJson as jest.Mock)
      .mockResolvedValueOnce({ results: [{ quest_id: 'a', city: 'Минск' }, { title: 'без id' }], next: '/api/quests/?page=2' })
      .mockResolvedValueOnce([{ quest_id: 'b', city: 'Гродно' }])

    await expect(fetchQuestCatalog('https://metravel.by/', 'ua-test')).resolves.toEqual([
      { quest_id: 'a', city: 'Минск' },
      { title: 'без id' },
      { quest_id: 'b', city: 'Гродно' },
    ])
    expect((fetchJson as jest.Mock).mock.calls).toEqual([
      ['https://metravel.by/api/quests/', { userAgent: 'ua-test' }],
      ['https://metravel.by/api/quests/?page=2', { userAgent: 'ua-test' }],
    ])
  })
})

describe('fetchPublishedRouteCatalog — только открытые поля маршрута', () => {
  const base = 'https://example.invalid'
  const extra = { task: 'Задание', hint: 'Подсказка', answer_pattern: { type: 'exact', value: 'ключ' } }

  it.each([null, false, { step_id: 'b', is_intro: 'false' }])('не подтверждает маршрут с пропущенной точкой %j', async middle => {
    const { runDistanceAudit } = require('@/scripts/quest-gates')
    const results = ['walk', 'next'].map(quest_id => ({ quest_id, tags: [] }))
    const steps = [{ step_id: 'a', lat: 53.9, lng: 27.5 }, middle, { step_id: 'c', lat: 53.91, lng: 27.51 }]
    const readJson = jest.fn()
      .mockResolvedValueOnce({ count: 2, results })
      .mockResolvedValueOnce({ quest_id: 'walk', source_locale: 'ru', content_locale: 'ru',
        intro: { story: 'Маршрут 3 км.' }, steps: middle === false ? JSON.stringify(steps) : steps })
    const { catalog, loadBundle } = await fetchPublishedRouteCatalog(base, 'audit', readJson)
    const routeDistance = jest.fn(async () => 3000)
    const wave = await runDistanceAudit(catalog, { loadBundle, report: jest.fn(), routeDistance, verify: true, limit: 1 })
    expect(wave).toMatchObject({ failed: 1, matched: 0, processed: 1, unprocessed: 1, resume: expect.stringMatching(/^1\./) })
    expect(routeDistance).not.toHaveBeenCalled()
    expect(readJson).toHaveBeenCalledTimes(2)
  })

  it.each(['object', 'string', 'http', 'timeout'])('возобновляет аудит на границе чтения и разбора (%s)', async mode => {
    const { runDistanceAudit } = require('@/scripts/quest-gates')
    const results = ['a', 'b', 'c'].map(quest_id => ({ quest_id, tags: [] }))
    const calls: string[] = []
    const retry = mode === 'http' || mode === 'timeout'
    const readJson = async (url: string) => {
      if (url.includes('?page_size=')) return { count: 3, results }
      const id = url.split('/').at(-2)!
      const firstB = id === 'b' && !calls.includes('b')
      calls.push(id)
      if (firstB && retry) throw new Error(mode === 'http' ? 'HTTP 503' : 'GET timeout')
      const steps = firstB ? (mode === 'object' ? {} : 'not-json-private') : []
      return { quest_id: id, steps, source_locale: 'ru', content_locale: 'ru', intro: { story: 'Прогулка по городу.' } }
    }
    const { catalog, loadBundle } = await fetchPublishedRouteCatalog(base, 'audit', readJson)
    const options = { loadBundle, report: jest.fn(), routeDistance: jest.fn(), verify: true, limit: 3 }
    const first = await runDistanceAudit(catalog, options)
    expect(first).toMatchObject({ failed: 1, stopped: true, processed: retry ? 1 : 2, unprocessed: retry ? 2 : 1 })
    expect(first.resume).toMatch(retry ? /^1\./ : /^2\./)
    expect(calls).toEqual(['a', 'b'])
    expect(JSON.stringify(options.report.mock.calls)).not.toContain('not-json-private')
    const next = await runDistanceAudit(catalog, { ...options, resume: first.resume })
    expect(next).toMatchObject({ failed: 0, unprocessed: 0, stopped: false })
    expect(calls).toEqual(retry ? ['a', 'b', 'b', 'c'] : ['a', 'b', 'c'])
    expect(options.routeDistance).not.toHaveBeenCalled()
  })

  it('читает один запрошенный маршрут и отделяет правила и задания от точек и вступления', async () => {
    const walk = { quest_id: 'a', tags: ['loop'] }
    const bike = { quest_id: 'b', tags: ['bike'] }
    const points = [
      { step_id: 'z', point_role: 'optional', lat: 51, lng: 21 },
      { step_id: 'a', point_role: 'final', lat: 52, lng: 22 },
    ]
    const readJson = jest.fn()
      .mockResolvedValueOnce({ count: 2, results: [{ ...walk, ...extra }, bike] })
      .mockResolvedValueOnce({
        ...extra, quest_id: 'a', tags: ['bike'], source_locale: 'ru', content_locale: 'ru',
        intro: { ...extra, story: 'Весь маршрут 3 км.' },
        steps: JSON.stringify(points.map(point => ({ ...point, ...extra, story: 'Текст у точки' }))),
      })
    const { catalog, loadBundle } = await fetchPublishedRouteCatalog(base, 'audit', readJson)
    expect(catalog).toStrictEqual([walk, bike])
    expect(readJson).toHaveBeenCalledTimes(1)
    await expect(loadBundle('a')).resolves.toStrictEqual({
      quest_id: 'a', source_locale: 'ru', content_locale: 'ru', intro: { story: 'Весь маршрут 3 км.' }, steps: points,
    })
    expect(readJson.mock.calls).toEqual([
      [base + '/api/quests/?page_size=200', { userAgent: 'audit' }],
      [base + '/api/quests/by-quest-id/a/?lang=ru', { userAgent: 'audit', headers: { 'X-MeTravel-Quest-Protocol': '2' } }],
    ])
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it('оставляет фактический идентификатор, локали и вступление из шагов для проверки источника', async () => {
    const intro = { step_id: 'start', is_intro: true, story: 'Около 3 км' }
    const readJson = jest.fn()
      .mockResolvedValueOnce({ count: 1, results: [{ quest_id: 'a', tags: [] }] })
      .mockResolvedValueOnce({ quest_id: 'other', source_locale: 'ru', content_locale: 'pl', steps: [{ ...intro, ...extra }] })
    const { loadBundle } = await fetchPublishedRouteCatalog(base, 'audit', readJson)
    await expect(loadBundle('')).rejects.toThrow(/идентификатора/)
    await expect(loadBundle('a')).resolves.toStrictEqual({
      quest_id: 'other', source_locale: 'ru', content_locale: 'pl', intro: null, steps: [intro],
    })
    expect(readJson).toHaveBeenCalledTimes(2)
    expect(fetchJson).not.toHaveBeenCalled()
  })

  it('не использует сетевой загрузчик по умолчанию и отклоняет неполный каталог', async () => {
    await expect(fetchPublishedRouteCatalog(base, 'audit')).rejects.toThrow(/загрузчик/)
    const readJson = jest.fn(async () => ({ count: 2, results: [{ quest_id: 'a', tags: [] }] }))
    await expect(fetchPublishedRouteCatalog(base, 'audit', readJson)).rejects.toThrow(/неполный/)
    expect(fetchJson).not.toHaveBeenCalled()
  })
})

describe('fetchAllQuestIds — обход страниц каталога', () => {
  it('идёт по next до конца, а не читает первую страницу', async () => {
    ;(fetchJson as jest.Mock)
      .mockResolvedValueOnce({ results: [{ quest_id: 'a' }, { quest_id: 'b' }], next: '/api/quests/?page=2' })
      .mockResolvedValueOnce({ results: [{ quest_id: 'c' }], next: null })

    await expect(fetchAllQuestIds('https://metravel.by')).resolves.toEqual(['a', 'b', 'c'])
    expect((fetchJson as jest.Mock).mock.calls.map((c: string[]) => c[0])).toEqual([
      'https://metravel.by/api/quests/',
      'https://metravel.by/api/quests/?page=2',
    ])
  })

  it('понимает и второй конверт списка — data/next_page_url с абсолютной ссылкой', async () => {
    ;(fetchJson as jest.Mock)
      .mockResolvedValueOnce({ data: [{ quest_id: 'a' }], next_page_url: 'https://metravel.by/api/quests/?page=2' })
      .mockResolvedValueOnce({ data: [{ quest_id: 'b' }] })

    await expect(fetchAllQuestIds('https://metravel.by')).resolves.toEqual(['a', 'b'])
  })

  it('зацикленный next не уводит обход в бесконечность', async () => {
    ;(fetchJson as jest.Mock).mockResolvedValue({ results: [{ quest_id: 'a' }], next: '/api/quests/' })

    await expect(fetchAllQuestIds('https://metravel.by')).resolves.toEqual(['a'])
    expect(fetchJson).toHaveBeenCalledTimes(1)
  })
})

describe('fetchQuestBundles', () => {
  it('один quest_id не тянет весь каталог', async () => {
    ;(fetchJson as jest.Mock).mockResolvedValueOnce({ id: 126, quest_id: 'krakow-bike-pradnik', steps: [] })

    const bundles = await fetchQuestBundles('https://metravel.by/', 'krakow-bike-pradnik')
    expect(bundles).toHaveLength(1)
    expect(fetchJson).toHaveBeenCalledTimes(1)
    expect((fetchJson as jest.Mock).mock.calls[0][0]).toBe(
      'https://metravel.by/api/quests/by-quest-id/krakow-bike-pradnik/',
    )
  })
})

describe('parseSteps', () => {
  it('принимает и массив, и JSON-строку, и не фильтрует intro сам', () => {
    expect(parseSteps({ steps: [{ step_id: 'a' }] })).toEqual([{ step_id: 'a' }])
    expect(parseSteps({ steps: '[{"step_id":"a","is_intro":true}]' })).toEqual([{ step_id: 'a', is_intro: true }])
    expect(parseSteps({ steps: '' })).toEqual([])
  })
})

describe('loadLocalBundles', () => {
  it('несуществующий quest_id — это ошибка, а не пустой (зелёный) результат', () => {
    expect(() => loadLocalBundles('scripts/sofia-quest-data.js', 'нет-такого')).toThrow(/нет-такого/)
  })

  it('отдаёт ту же форму, что и API-ветка', () => {
    const [bundle] = loadLocalBundles('scripts/sofia-quest-data.js', 'sofia-serdica-underfoot')
    expect(bundle.quest_id).toBe('sofia-serdica-underfoot')
    expect(Array.isArray(bundle.steps)).toBe(true)
    expect(bundle.steps.length).toBeGreaterThan(0)
  })
})

// #3314: бандл `by-quest-id` отдаёт вступление полем `intro`, а `steps` — без него.
// Миграции искали вступление только среди шагов и слали его повторно.
describe('questBundleHasIntro — вступление существующего квеста', () => {
  it('видит вступление в отдельном поле бандла, как его отдаёт API', () => {
    expect(questBundleHasIntro({ intro: { step_id: 'intro', is_intro: true }, steps: [{ step_id: 'p1', is_intro: false }] })).toBe(true)
  })

  it('читает и список шагов, где вступление — строка с is_intro или step_id intro', () => {
    expect(questBundleHasIntro({ steps: [{ step_id: 'start', is_intro: true }] })).toBe(true)
    expect(questBundleHasIntro({ steps: [{ step_id: 'intro' }] })).toBe(true)
  })

  it('не находит вступление там, где его нет: новый квест, пробный прогон, пустое поле', () => {
    for (const bundle of [null, undefined, {}, { data: [] }, { intro: null, steps: [{ step_id: 'p1', is_intro: false }] }]) {
      expect(questBundleHasIntro(bundle)).toBe(false)
    }
  })

  it('используется каждой миграцией квеста, которая решает, слать ли вступление', () => {
    const fs = require('node:fs')
    const path = require('node:path')
    const dir = path.resolve(__dirname, '../../scripts')
    const deciding = fs.readdirSync(dir)
      .filter((name: string) => /^migrate-.*quests?(?:-from-file)?\.js$/.test(name))
      .filter((name: string) => /\bhasIntro\b/.test(fs.readFileSync(path.join(dir, name), 'utf8')))
    expect(deciding.length).toBeGreaterThan(50)
    const ownReading = deciding.filter((name: string) =>
      !/const hasIntro = (?:require\('\.\/lib\/questBundles'\)\.)?questBundleHasIntro\(existingBundle\);/.test(
        fs.readFileSync(path.join(dir, name), 'utf8')))
    expect(ownReading).toEqual([])
  })
})

// #5265: публичный загрузчик — только мета. Ключи, которые сервер ещё отдаёт до
// переключения #4318, вырезаются: скан не должен незаметно на них опереться.
describe('fetchQuestBundles — публичная мета без правил ответа', () => {
  it('вырезает ключи из шагов и вступления и называет протокол клиента', async () => {
    ;(fetchJson as jest.Mock).mockResolvedValueOnce({
      quest_id: 'a',
      intro: { step_id: 'intro', answer_pattern: { type: 'any' } },
      steps: JSON.stringify([{ step_id: 's', task: 'Задание', answer_pattern: { type: 'exact', value: 'ключ' } }]),
    })

    await expect(fetchQuestBundles('https://metravel.by', 'a')).resolves.toEqual([
      { quest_id: 'a', intro: { step_id: 'intro' }, steps: [{ step_id: 's', task: 'Задание' }] },
    ])
    expect((fetchJson as jest.Mock).mock.calls[0][1].headers).toEqual({ 'X-MeTravel-Quest-Protocol': '2' })
  })
})
