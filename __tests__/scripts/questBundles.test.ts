// #1447: общая загрузка бандлов квестов для аудит-скриптов.
//
// Инструменты поверх этого модуля существуют ради ответа «нарушений нет».
// Если обход каталога однажды снова возьмёт только первую страницу (а
// `page_size` на этом API кламится — `/api/quest-steps/?page_size=1000`
// отдаёт 100 строк при count 1299), скан отчитается зелёным по неполной базе.
// Этот тест падает, если пагинацию потеряют.
jest.mock('@/scripts/lib/fetchJson', () => ({ fetchJson: jest.fn() }))

const { fetchJson } = require('@/scripts/lib/fetchJson')
const { fetchAllQuestIds, fetchQuestBundles, fetchQuestCatalog, loadLocalBundles, parseSteps, questBundleHasIntro } = require('@/scripts/lib/questBundles')

beforeEach(() => {
  ;(fetchJson as jest.Mock).mockReset()
})

describe('fetchQuestCatalog — строки каталога целиком', () => {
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
