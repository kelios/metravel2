// Единый гейт data-файла квеста (`npm run quest:gates -- --source=…`).
//
// До него конвейером волн был gitignored `.codex-temp/quests-plan/gates.sh`,
// а самоутечку в story, долю проверяемых шагов, короткие ответы-подстроки и
// alias нового города не проверял ни один трекаемый инструмент (ревью
// контент-агентов 11.10.2026). Тест держит именно эти четыре проверки и состав
// внешних гейтов: новый `scan-quest-*.js` входит сам, сетевой скан с
// `--offline` пропускается явно, а не зеленеет.
const fs = require('fs')
const path = require('path')

const {
  PROD_ONLY_SCANS,
  answerVariants,
  buildCommands,
  checkCheckableShare,
  checkCityAlias,
  checkSelfLeak,
  checkShortSubstring,
  describeShare,
  evaluateRoute,
  createDistanceRouter, runDistanceAudit,
  loadRouteAllow,
  loadShareAllow,
  parseArgs,
  sitemapQuestAliases,
} = require('@/scripts/quest-gates')
const {
  extractRouteDistanceClaims, distanceRoutePoints, distanceExceptionFingerprint,
  readRoutedDistance, checkRouteTextDistance, auditDistanceQuest,
} = require('@/scripts/lib/questDistance')
const { runNodeCli } = require('./cli-test-utils')
const { UsageError } = require('@/scripts/lib/cli-contract')

type Step = Record<string, unknown>

const exactAny = (list: string[]) => ({ type: 'exact_any', value: JSON.stringify(list) })
const free = { type: 'any_text', value: JSON.stringify({ min_length: 4 }) }

const step = (id: string, over: Step = {}): Step => ({
  step_id: id,
  title: '',
  location: '',
  story: '',
  task: '',
  hint: '',
  answer_pattern: exactAny([`ответ${id}`]),
  ...over,
})

const quest = (steps: Step[], over: Record<string, unknown> = {}) => ({
  quest_id: 'minsk-test',
  title: 'Минск: тест',
  city: { name: 'Минск' },
  meta: { tags: ['citywalk'] },
  intro: { title: 'Интро', story: '', task: '', location: '' },
  steps,
  ...over,
})

const eightCheckable = () => Array.from({ length: 8 }, (_, i) => step(`s${i + 1}`))

describe('answerVariants', () => {
  it('разбирает exact_any строкой JSON и массивом, exact — одной строкой', () => {
    expect(answerVariants(exactAny(['лев', 'львы']))).toEqual(['лев', 'львы'])
    expect(answerVariants({ type: 'exact_any', value: ['лев'] })).toEqual(['лев'])
    expect(answerVariants({ type: 'exact', value: '1848' })).toEqual(['1848'])
    expect(answerVariants(free)).toEqual([])
  })
})

describe('checkSelfLeak — ответ целым словом в тексте своего шага или в story соседа', () => {
  it('ловит ответ в story своего шага (кейс «силуэты»)', () => {
    const q = quest([step('a', { story: 'Различимы два природных силуэта: силуэты гор.', answer_pattern: exactAny(['силуэты']) })])
    expect(checkSelfLeak(q)).toEqual([{ step_id: 'a', where: 'story', answer: 'силуэты' }])
  })

  it('ловит ответ в задании и в story соседнего шага', () => {
    const q = quest([
      step('a', { story: 'Здесь стоял лев.' }),
      step('b', { task: 'Кто держит щит — лев?', answer_pattern: exactAny(['лев']) }),
    ])
    expect(checkSelfLeak(q).map((f: { where: string }) => f.where).sort()).toEqual(['story шага a', 'task'])
  })

  it('сравнивает с нормализацией рантайма: і/и и дефис против пробела', () => {
    const q = quest([
      step('a', { story: 'Вежа над Санкт-Петербургской дорогой, побач — ліс.', answer_pattern: exactAny(['лис']) }),
      step('b', { story: 'Дорога ведёт в Санкт-Петербург.', answer_pattern: exactAny(['санкт петербург']) }),
    ])
    expect(checkSelfLeak(q).map((f: { step_id: string; where: string }) => `${f.step_id}:${f.where}`)).toEqual(['a:story', 'b:story'])
  })

  it('не путает ответ с подстрокой чужого слова: «лев» в «слева» — не утечка', () => {
    const q = quest([step('a', { story: 'Слева — ратуша, справа — костёл.', answer_pattern: exactAny(['лев']) })])
    expect(checkSelfLeak(q)).toEqual([])
  })

  it('range: число из диапазона в тексте своего шага — утечка, за диапазоном — нет', () => {
    const range = { type: 'range', value: JSON.stringify({ min: 7, max: 9 }) }
    expect(checkSelfLeak(quest([step('a', { story: 'На фасаде 8 колонн.', answer_pattern: range })]))).toHaveLength(1)
    expect(checkSelfLeak(quest([step('a', { story: 'Построено в 1880 году.', answer_pattern: range })]))).toEqual([])
    expect(checkSelfLeak(quest([step('a', { story: 'Колонн 8-9 по фасаду.', answer_pattern: range })]))).toHaveLength(2)
  })
})

describe('checkCheckableShare — урок зимней волны', () => {
  it('8 точек и 8 проверяемых — зелёный', () => {
    expect(checkCheckableShare(quest(eightCheckable())).problems).toEqual([])
  })

  it('меньше 6 проверяемых и больше 3 any_text среди обязательных — красный', () => {
    const steps = eightCheckable().map((s, i) => (i < 4 ? { ...s, answer_pattern: free } : s))
    const share = checkCheckableShare(quest(steps))
    expect(share.checkable).toBe(4)
    expect(share.problems.join(' ')).toMatch(/проверяемых обязательных шагов 4 < 6/)
    expect(share.problems.join(' ')).toMatch(/any_text среди обязательных 4 > 3/)
  })

  it('привал «по желанию» не входит в обязательные, но считается точкой', () => {
    const steps = [...eightCheckable().slice(0, 7), step('cafe', { point_role: 'optional', answer_pattern: free })]
    const share = checkCheckableShare(quest(steps))
    expect(share.steps).toBe(8)
    expect(share.required).toBe(7)
    expect(share.problems).toEqual([])
  })

  it('меньше 8 точек у взрослого — «статья, не квест»; детский 5-7 — пол 6 и без доли', () => {
    expect(checkCheckableShare(quest(eightCheckable().slice(0, 7))).problems.join(' ')).toMatch(/статья, не квест/)
    const kids = quest(eightCheckable().slice(0, 6).map((s) => ({ ...s, answer_pattern: free })), {
      meta: { tags: ['kids', 'age-5-7'] },
    })
    expect(checkCheckableShare(kids).problems).toEqual([])
  })
})

/**
 * #3787 — решения владельца по доле записаны в `scripts/quest-share-allow.json`:
 * квест из файла с нарушением не хуже замера — «исключение владельца», хуже —
 * снова FAIL, квест вне файла — красный, как и был.
 */
describe('checkCheckableShare — исключения владельца #3787', () => {
  // 9 точек: 3 проверяемых и 3 any_text среди обязательных, 3 привала.
  const recorded = () => [
    ...eightCheckable().slice(0, 3),
    ...['f1', 'f2', 'f3'].map((id) => step(id, { answer_pattern: free })),
    ...['o1', 'o2', 'o3'].map((id) => step(id, { point_role: 'optional', answer_pattern: free })),
  ]
  const allow = {
    'minsk-test': {
      verdict: 'exception', card: '#9999', decided: '2026-12-09',
      measured: { steps: 9, checkable: 3, freeText: 3 }, reason: 'тест',
    },
  }

  it('квест из файла с нарушением не хуже замера — исключение, гейт зелёный', () => {
    const share = checkCheckableShare(quest(recorded()), allow)
    expect(share.problems).toEqual(['проверяемых обязательных шагов 3 < 6'])
    expect(share.exception).toEqual(expect.objectContaining({ card: '#9999' }))
    expect(describeShare(share)).toEqual({
      ok: true,
      detail: 'исключение владельца (#9999, 2026-12-09): проверяемых обязательных шагов 3 < 6',
    })
  })

  it('доля хуже замера — снова FAIL с причиной', () => {
    const fewerCheckable = recorded().map((s, i) => (i === 0 ? { ...s, answer_pattern: free } : s))
    const share = checkCheckableShare(quest(fewerCheckable), allow)
    expect(share.exception).toBeNull()
    expect(share.worse).toEqual(['проверяемых 2 < замера 3', 'any_text 4 > замера 3'])
    expect(describeShare(share).ok).toBe(false)
    expect(describeShare(share).detail).toMatch(/^хуже замера исключения: проверяемых 2 < замера 3/)
  })

  it('точек меньше пола и меньше замера — FAIL; меньше замера без нарушения пола — нет', () => {
    const fewerPoints = recorded().slice(0, 7)
    expect(describeShare(checkCheckableShare(quest(fewerPoints), allow)).detail).toMatch(/точек 7 < замера 9/)
    const droppedOptional = recorded().slice(0, 8)
    expect(checkCheckableShare(quest(droppedOptional), allow).exception).not.toBeNull()
  })

  it('квест вне файла по-прежнему красный, запись без замера не спасает', () => {
    expect(describeShare(checkCheckableShare(quest(recorded(), { quest_id: 'other' }), allow)).ok).toBe(false)
    const noMeasure = { 'minsk-test': { ...allow['minsk-test'], measured: undefined } }
    expect(checkCheckableShare(quest(recorded()), noMeasure).worse).toEqual([expect.stringContaining('нет замера')])
  })

  it('снятый владельцем квест подписан «снят владельцем»', () => {
    const unpublished = { 'minsk-test': { ...allow['minsk-test'], verdict: 'unpublished' } }
    expect(describeShare(checkCheckableShare(quest(recorded()), unpublished)).detail).toMatch(/^снят владельцем \(#9999/)
  })

  it('нет файла или он битый — предупреждение и гейт без исключений', () => {
    const warnings: string[] = []
    expect(loadShareAllow('scripts/no-such-share-allow.json', (m: string) => warnings.push(m))).toEqual({})
    expect(warnings).toEqual([expect.stringMatching(/исключения доли не прочитаны .*без исключений/)])
  })

  it('scripts/quest-share-allow.json: каждая запись — вердикт с карточкой, датой и замером', () => {
    const warnings: string[] = []
    const known = loadShareAllow(undefined, (m: string) => warnings.push(m))
    expect(warnings).toEqual([])
    expect(Object.keys(known).length).toBeGreaterThanOrEqual(25)
    expect(known['ozero-glubokoe-crystal'].verdict).toBe('unpublished')
    for (const [questId, entry] of Object.entries(known) as Array<[string, any]>) {
      expect(questId).toMatch(/^[a-z0-9-]+$/)
      expect(['exception', 'unpublished', 'history']).toContain(entry.verdict)
      expect(entry.card).toMatch(/^#\d+$/)
      expect(entry.decided).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      for (const field of ['steps', 'checkable', 'freeText']) expect(Number.isInteger(entry.measured[field])).toBe(true)
      expect(String(entry.reason).length).toBeGreaterThan(20)
    }
  })
})

describe('checkShortSubstring — короткий ответ внутри чужого слова', () => {
  it('ловит «три» внутри «осмотрись» в интро и «лев» внутри «слева» в location своего шага', () => {
    const q = quest(
      [step('a', { answer_pattern: exactAny(['три', '3']) }), step('b', { location: 'Слева от ратуши', answer_pattern: exactAny(['лев', 'львы']) })],
      { intro: { title: 'Интро', story: 'Осмотрись у фонтана.', task: '', location: '' } },
    )
    const hits = checkShortSubstring(q).map((f: { answer: string; host: string }) => `${f.answer}:${f.host}`)
    expect(hits).toEqual(['три:осмотрись', 'лев:слева'])
  })

  it('не трогает числа короче 3 цифр, словоформы и длинные ответы', () => {
    const q = quest(
      [step('a', { location: 'ул. Ленина, 25', hint: 'Перед валом', answer_pattern: exactAny(['2', 'вал', 'якорь']) })],
      { intro: { title: 'Интро', story: 'Сбор 25 декабря у вала.', task: '', location: '' } },
    )
    expect(checkShortSubstring(q)).toEqual([])
  })

  it('число из 3 цифр внутри чужого числа — мина: скан сравнивает словарь подстрокой и для чисел', () => {
    const q = quest(
      [step('a', { hint: 'Отсчитай 1200 м от ворот', answer_pattern: exactAny(['120']) })],
      { intro: { title: 'Интро', story: 'В 120 шагах от ворот.', task: '', location: '' } },
    )
    expect(checkShortSubstring(q).map((f: { answer: string; host: string }) => `${f.answer}:${f.host}`)).toEqual(['120:1200'])
  })

  it('нормализует текст как скан и рантайм: «эра» внутри «Сфера» (э → е)', () => {
    const q = quest([step('a', { answer_pattern: exactAny(['эра']) })], {
      intro: { title: 'Интро', story: 'Сфера над входом.', task: '', location: '' },
    })
    expect(checkShortSubstring(q)).toEqual([expect.objectContaining({ answer: 'эра', host: 'сфера' })])
  })
})

describe('checkCityAlias — #2209', () => {
  const catalog = [
    { quest_id: 'minsk-cipher', city_id: '4', city_name: 'Минск', city_alias: 'minsk' },
    { quest_id: 'veliky-novgorod-sadko', city_id: '184', city_name: 'Великий Новгород', city_alias: 'veliky-novgorod' },
  ]
  const sitemap = new Set(['minsk', 'veliky-novgorod'])

  it('новый квест существующего города сохраняет его alias', () => {
    const result = checkCityAlias({ quest_id: 'minsk-winter-star', city: { name: 'Минск' } }, catalog, sitemap)
    expect(result).toMatchObject({ predicted: 'minsk', existing: true, problems: [] })
  })

  it('квест, перебивающий alias многословного города, — красный', () => {
    const result = checkCityAlias({ quest_id: 'veliky-legends', city: { name: 'Великий Новгород' } }, catalog, sitemap)
    expect(result.problems.join(' ')).toMatch(/меняет alias/)
  })

  it('новый многословный город с quest_id из одного слова имени — красный', () => {
    const result = checkCityAlias({ quest_id: 'nizhny-chkalov', city: { name: 'Нижний Новгород' } }, catalog, sitemap)
    expect(result.problems.join(' ')).toMatch(/многословный город/)
    const ok = checkCityAlias({ quest_id: 'nizhny-novgorod-chkalov', city: { name: 'Нижний Новгород' } }, catalog, sitemap)
    expect(ok).toMatchObject({ predicted: 'nizhny-novgorod', problems: [] })
  })

  it('новый город не занимает чужой alias из sitemap; offline проверяет только форму', () => {
    const taken = checkCityAlias({ quest_id: 'minsk-region-lakes', city: { name: 'Минский район' } }, catalog, sitemap)
    expect(taken.problems.join(' ')).toMatch(/уже занят/)
    expect(checkCityAlias({ quest_id: 'minsk-winter', city: { name: 'Минск' } }, null, null).problems).toEqual([])
  })

  it('sitemapQuestAliases берёт только посадочные городов', () => {
    const xml = '<loc>https://metravel.by/quests/minsk</loc><loc>https://metravel.by/quests/minsk/minsk-cipher</loc><loc>https://metravel.by/travels/x</loc>'
    expect([...sitemapQuestAliases(xml)]).toEqual(['minsk'])
  })
})

describe('evaluateRoute', () => {
  const report = (route: Record<string, unknown>) => ({ reports: [{ quest_id: 'q', route }] })
  const len = (over: Record<string, unknown> = {}) => ({ total_m: 5200, max_route_m: 4000, max_leg_m: 1200, max_leg: { m: 900 }, over_route: true, over_leg: false, ...over })
  const withTags = (tags: string[]) => [{ quest_id: 'q', meta: { tags } }]
  const detour = { backtracks: [{ gain_m: 400 }], suggested_order: ['a', 'c', 'b'], length: len({ over_route: false }) }

  it('крюк и превышение бюджета — красный, roadtrip/bike бюджет не меряют', () => {
    expect(evaluateRoute(report(detour), [{ quest_id: 'q' }], {})).toEqual(['q: крюков 1 (порядок a→c→b короче на ~400 м по прямым)'])
    expect(evaluateRoute(report({ backtracks: [], length: len() }), withTags([]), {})).toHaveLength(1)
    expect(evaluateRoute(report({ backtracks: [], length: len() }), withTags(['roadtrip']), {})).toEqual([])
    expect(evaluateRoute(report({ backtracks: [], length: len() }), withTags(['bike']), {})).toEqual([])
  })

  it('тропа (hiking/mountain) меряется своим бюджетом, а не городским (#2426)', () => {
    const hike = len({ total_m: 8100, max_leg: { m: 4600 }, over_leg: true })
    expect(evaluateRoute(report({ backtracks: [], length: hike }), withTags(['mountain']), {})).toEqual([])
    expect(evaluateRoute(report({ backtracks: [], length: hike }), withTags(['citywalk']), {})).toHaveLength(1)
    const tooLong = len({ total_m: 10500, max_leg: { m: 2000 } })
    expect(evaluateRoute(report({ backtracks: [], length: tooLong }), withTags(['hiking']), {})).toEqual([
      'q: тропа маршрут 10500 м (≤10000), max leg 2000 м (≤5000)',
    ])
  })

  it('allow-файл снимает только свою находку: order — крюк, budget — длину', () => {
    const both = report({ ...detour, length: len() })
    expect(evaluateRoute(both, withTags([]), { 'q|order': 'проверено пешком' })).toEqual([expect.stringContaining('маршрут 5200 м')])
    expect(evaluateRoute(both, withTags([]), { 'q|budget': 'длина в интро' })).toEqual([expect.stringContaining('крюков 1')])
  })

  it('scripts/quest-route-allow.json: каждая запись — вердикт с причиной', () => {
    const allow = loadRouteAllow()
    for (const [key, reason] of Object.entries(allow)) {
      expect(key).toMatch(/^[a-z0-9-]+\|(order|budget|distance)$/)
      expect(String(reason).length).toBeGreaterThan(40)
    }
  })
})

describe('#5335 server route length vs explicit whole-walk claim', () => {
  const walking = (story: string, tags: string[] | Record<string, boolean> = []) => quest([
    step('a', { lat: 53.9, lng: 27.5 }), step('b', { lat: 53.91, lng: 27.51 }),
    step('c', { lat: 53.92, lng: 27.52, point_role: 'optional' }),
  ], { intro: { story }, meta: { tags }, content_locale: 'ru', source_locale: 'ru' });
  const route = (distance: number) => ({ provider: 'ors', is_optimal: true, warnings: [], distance_m: distance,
    geometry: [[27.5, 53.9], [27.51, 53.91], [27.52, 53.92]] });

  it.each([
    ['Маршрут около трёх километров.', 3000, 3000], ['Путь — около двух километров.', 2000, 2000],
    ['Маршрут 2,5–3 км.', 2500, 3000], ['Маршрут от двух до трех километров.', 2000, 3000],
    ['Пройдём около двух с половиной километров.', 2500, 2500], ['Маршрут ~1.5 км.', 1500, 1500],
    ['Маршрут — около полутора километров пешком по Старому городу, без транспорта; с чтением и остановками он займёт около двух часов.', 1500, 1500],
    ['Маршрут менее 2 км.', null, 2000], ['Идти около полутора километров.', 1500, 1500],
    ['Это около километра с остановками.', 1000, 1000], ['Идти чуть больше километра.', 1000, 1000],
    ['Около 1,7 километра с севера на юг.', 1700, 1700], ['Идти почти три километра.', 3000, 3000],
    ['Пройдём около четырёх километров от Гаяне до Рипсиме.', 4000, 4000],
    ['Маршрут пешком 900 м.', 900, 900], ['Маршрут 1 200 м.', 1200, 1200],
    ['Маршрут 800 м – 1,2 км.', 800, 1200], ['Маршрут 1 200 метров.', 1200, 1200],
  ])('extracts declared whole route: %s', (text, minM, maxM) => {
    expect(extractRouteDistanceClaims(text)).toEqual([expect.objectContaining({ minM, maxM })]);
  });
  it.each(['Идти 1 км до ратуши.', 'На маршруте набор высоты 200 м.', 'Город стоит в 5 км от озера.', 'Маршрут начинается в 2 км от вокзала.', 'Фонтан находится в 2 километрах от ратуши.'])
  ('ignores non-total distance: %s', (text) => expect(extractRouteDistanceClaims(text)).toEqual([]));

  it.each([
    ['sandomierz', []], ['visegrad', []], ['krakow-kazimierz', [2300]], ['krakow-black-ladies', [3400]],
    ['kaliningrad-kant-bridges', [1500]], ['almaty-verny-shadows', [3000]], ['krakow-nowahuta', [3500]],
    ['vlora', [4000]], ['szklarska-poreba', [4300]],
  ] as const)('reads only explicit walking totals from the %s introduction', (file, totals) => {
    const data = require(`../../scripts/${file}-quest-data.js`)
    const source = Array.isArray(data) ? data[0] : data
    expect(extractRouteDistanceClaims(source.intro.story).map((claim: { minM: number }) => claim.minM)).toEqual(totals)
  })
  it.each([
    ['Маршрут не больше трёх километров.', null, 3000],
    ['Маршрут не меньше трёх километров.', 3000, null],
    ['Маршрут не более 3км.', null, 3000], ['Маршрут не менее 3 км.', 3000, null],
    ['Идти 2,3 км, с остановками выйдет часа два, и ещё 200 м останется в конце до фонтана.', 2300, 2300],
    ['Маршрут 1,5км.', 1500, 1500], ['Идти 900м.', 900, 900],
    ['Маршрут 3,1 км по прямым и примерно 4,2 км по улицам.', 4200, 4200],
    ['Маршрут по прямой 3 км, пешком 4 км.', 4000, 4000],
    ['Маршрут по прямой около 3 км и около 4 км по улицам.', 4000, 4000],
  ])('binds the comparison and unit in %s', (text, minM, maxM) => {
    expect(extractRouteDistanceClaims(text)).toEqual([expect.objectContaining({ minM, maxM })])
  })
  it.each([
    'Идти 1 км, затем пройти 2 км.', 'Пешком 1 км, потом ещё 500 м.',
    'Пройдёшь по четырём холмам.', 'Маршрут ближе к четырём–четырём с половиной.',
    'Маршрут двакилометра.', 'Маршрут 4 м2.', 'Маршрут 2 км по прямой.',
    'По прямой от первой точки до последней — около 3 км.',
    'Маршрут по прямой составляет 3 км.', 'Маршрут по прямой между точками — 3 км.',
    'От стоянки до объекта не больше 300 метров пешком.', 'На маршруте подъём 500 метров.',
  ])('skips non-claims and individual legs in %s', text => {
    expect(extractRouteDistanceClaims(text)).toEqual([])
  })
  it.each([
    ['Пойдём по следу денег: рынок, тюремная башня, замок, фонтаны, ратуша и та самая площадь, всего около 1,3 километра. ' +
      'С коляской держись улицы без лестниц, и выйдет около 1,5 километра.', 1300],
    ['Пойдём через центр: площадь, парк и сад — всего 2 км.', 2000],
    ['Пройди от городских ворот до её монастыря, это 1,2 километра и минут семьдесят с остановками.', 1200],
    ['Пройди от реки до ратуши, это 2 км и полтора часа с остановками.', 2000],
    ['Пройди от старта до финиша, это 2 км и полтора часа.', 2000],
    ['Пройди от вокзала до моста, это 500 м и пять минут. Дальше маршрут займёт около трёх километров.', 3000],
  ])('binds a summary after an itinerary or a timed walk: %s', (text, meters) => {
    expect(extractRouteDistanceClaims(text)).toEqual([expect.objectContaining({ minM: meters, maxM: meters })])
  })
  it.each([
    'Пройди от вокзала до старта, это 500 м.',
    'Пройди от метро до первой точки, это 500 м и пять минут.',
    'Пройди от метро пешком до первой точки, это 500 м и пять минут.',
    'Пройди от вокзала до начала маршрута, это 500 м и пять минут.',
    'Пройди от вокзала до моста, это 500 м и пять минут. Затем ещё 2 км до ворот.',
    'Пройди от остановки до площади, это 500 м и пять минут.',
    'Пройди от башни до следующей точки, это 200 м и три минуты.',
    'Пройди от вокзала до площади, это 500 м и пять минут, затем иди через парк.',
    'Пройди от вокзала до площади, это 500 м и пять минут, потом ещё 2 км до ворот.',
    'Пойдём по рынку: лавки, ряды, всего 100 м до площади.',
    'Пойдём по следу: до ратуши, всего 200 м.',
    'От парковки до ворот, это 300 м и пять минут.',
    'На площади три фонтана, всего около 300 м до вокзала.',
  ])('does not turn a single transfer or an unrelated list into a total: %s', text => {
    expect(extractRouteDistanceClaims(text)).toEqual([])
  })
  it.each([
    'От парковки до первой точки пешком 300 метров. Маршрут около 3 км.',
    'От станции до ворот 500 м пешком. Маршрут около 3 км.',
    'До старта от станции идти 500 м, а сам маршрут около 3 км.',
    'От метро идти 300 метров до начала маршрута. Прогулка около 3 км.',
    'Маршрут около 3 км, до старта от станции идти 500 м.',
    'Вся прогулка от станции до моста — 3 км.',
    'Маршрут от вокзала до ратуши — около 3 км.',
    'Маршрут от метро до старого города — около трёх километров.',
    'Маршрут от вокзала до первой точки — 500 м. Вся прогулка около 3 км.',
  ])('keeps approach distance out of the server comparison: %s', async text => {
    const result = await checkRouteTextDistance(walking(text), { routeDistance: async () => 3012 })
    expect(result.ok).toBe(true)
    expect(result.claims).toEqual([expect.objectContaining({ minM: 3000, maxM: 3000 })])
  })
  it.each([
    'Весь маршрут от первой точки до последней — около 3 км.',
    'Вся прогулка от первой точки до последней — около трёх километров.',
    'Весь маршрут от первой точки до последней около 3 км.',
    'От первой точки до последней — около трёх километров.',
  ])('checks the full walk starting at the first point, excluding the approach: %s', async total => {
    for (const prefix of ['', 'До первой точки пешком 300 метров. ']) {
      for (const [distance, expected] of [[6287, false], [3012, true]] as const) {
        const routeDistance = jest.fn(async () => distance)
        const result = await checkRouteTextDistance(walking(prefix + total), { routeDistance })
        expect(result.ok).toBe(expected)
        expect(result.claims).toEqual([expect.objectContaining({ minM: 3000, maxM: 3000 })])
        expect(routeDistance).toHaveBeenCalledTimes(1)
      }
    }
  })
  it.each([
    'До первой точки пешком 300 метров.', 'К первой точке идти 300 метров.',
    'От первой точки до следующей точки идти 300 метров.',
    'От первой точки до второй пешком 300 метров.', 'От первой точки до следующей идти 300 метров.',
  ])('does not route an approach or a single leg: %s', async text => {
    const routeDistance = jest.fn()
    expect(await checkRouteTextDistance(walking(text), { routeDistance })).toMatchObject({ ok: null, reason: 'no-claim' })
    expect(routeDistance).not.toHaveBeenCalled()
  })
  it.each([
    ['chisinau', 2800], ['luxor-sphinx-avenue', 1500], ['odense', 1000], ['quebec', 1000],
    ['yekaterinburg-plotinka-bazhov', 2000], ['stockholm-gamla-stan', 1960], ['swiety-krzyz', 3500], ['spb-vasilievsky-sphinxes', 2000],
  ] as const)('rejects a long detour for an explicit full walk in %s', async (file, expected) => {
    const data = require(`../../scripts/${file}-quest-data.js`)
    const q = Array.isArray(data) ? data[0] : data
    const result = await checkRouteTextDistance(q, { routeDistance: async () => 6287 })
    expect(result.ok).toBe(false)
    expect(result.claims).toEqual([expect.objectContaining({ minM: expected, maxM: expected })])
    expect(result.detail).toContain('6287 м')
  })
  it('reports unresolved length separately from transfers and absent claims', async () => {
    const routeDistance = jest.fn()
    const stories = ['По прямой между точками это около 4 км.', 'Начинай у ворот.', 'До старта от станции идти 500 м.']
    const catalog = stories.map((_, i) => ({ quest_id: String(i), tags: [] }))
    const report = jest.fn()
    const stats = await runDistanceAudit(catalog, {
      verify: true, limit: 3, routeDistance, report,
      loadBundle: async (id: string) => ({ ...walking(stories[Number(id)]), quest_id: id }),
    })
    expect(stats).toMatchObject({ manual: 1, 'no-claim': 2, requested: 0, matched: 0 })
    expect(report).toHaveBeenCalledWith(expect.stringMatching(/SKIP :: 0 :: .*ручн/))
    expect(routeDistance).not.toHaveBeenCalled()
  })
  it('defers only the exact current Vagharshapat walk until #5334, without asserting access', async () => {
    const [source] = require('../../scripts/vagharshapat-boy-who-sang-quest-data.js')
    const allow = loadRouteAllow()
    const key = source.quest_id + '|distance'
    expect(Object.keys(allow).filter(k => k.endsWith('|distance'))).toEqual([key])
    const tags = Object.fromEntries([...source.meta.tags].reverse().map(tag => [tag, true]))
    const routeDistance = jest.fn()
    const options = { routeDistance, allow }
    expect(await checkRouteTextDistance(source, options)).toMatchObject({ ok: null, reason: 'allow', detail: expect.stringContaining('#5334') })
    const reviewed = await auditDistanceQuest({ quest_id: source.quest_id, tags }, {
      ...options, verify: true, loadBundle: async () => ({ ...source, meta: undefined, source_locale: 'ru', content_locale: 'ru' }),
    })
    expect(reviewed).toMatchObject({ ok: null, reason: 'allow' })
    for (const change of [
      { intro: { story: source.intro.story + '!' } }, { meta: { tags: { ...tags, bike: true } } },
      { steps: source.steps.slice().reverse() }, { steps: [{ ...source.steps[0], lat: 40.1 }, ...source.steps.slice(1)] },
      { steps: [{ ...source.steps[0], point_role: 'optional' }, ...source.steps.slice(1)] },
    ]) {
      expect(await checkRouteTextDistance({ ...source, ...change }, options)).toMatchObject({ ok: false })
    }
    expect(await auditDistanceQuest({ quest_id: source.quest_id, tags: { ...tags, bike: true } }, {
      ...options, verify: true, loadBundle: async () => ({ ...source, source_locale: 'ru', content_locale: 'ru' }),
    })).toMatchObject({ ok: false })
    expect(routeDistance).not.toHaveBeenCalled()
  })
  it('rejects a distance above the negated upper bound', async () => {
    const result = await checkRouteTextDistance(walking('Маршрут не больше трёх километров.'), {
      routeDistance: async () => 6287,
    })
    expect(result.ok).toBe(false)
    expect(result.detail).toContain('не больше трех километров')
    expect(result.detail).toContain('6287 м')
  })

  it('does not misread chained legs as total length, or a later leg after an explicit total', () => {
    expect(extractRouteDistanceClaims('От станции пройдём 1 км до ратуши, затем ещё 2 км до финиша')).toEqual([]);
    expect(extractRouteDistanceClaims('Весь маршрут — около трех км, от ратуши до парка 1 км')).toEqual([
      expect.objectContaining({ minM: 3000, maxM: 3000 }),
    ]);
  });
  it('detects recorded Gori/Vagharshapat drift and Telavi control without straight-line substitute', async () => {
    for (const [story, distance, expected] of [['Маршрут около одного километра.', 1472, false],
      ['Маршрут около трёх километров.', 6287, false], ['Маршрут около трёх километров.', 3012, true]] as const) {
      const routeDistance = jest.fn(async () => readRoutedDistance(walking(story), 200, route(distance)));
      const result = await checkRouteTextDistance(walking(story), { routeDistance });
      expect(result.ok).toBe(expected); expect(result.detail).toContain(`${distance} м`);
      expect(routeDistance).toHaveBeenCalledTimes(1);
    }
  });
  it('skip is explicit for offline, other transport, no claim or reviewed exception', async () => {
    const routeDistance = jest.fn(async () => 3012);
    const q = walking('Маршрут около трёх километров.');
    expect(await checkRouteTextDistance(q, { offline: true, routeDistance })).toMatchObject({ ok: null, reason: 'offline' });
    expect(await checkRouteTextDistance(walking('Маршрут 3 км.', { velo: true }), { routeDistance })).toMatchObject({ ok: null, reason: 'transport' });
    expect(await checkRouteTextDistance(walking('Город в 3 км от моря.'), { routeDistance })).toMatchObject({ ok: null, reason: 'no-claim' });
    expect(await checkRouteTextDistance(q, { routeDistance, allow: { [`${q.quest_id}|distance`]: `sha256:${distanceExceptionFingerprint(q)} #5334 reviewed exception` } })).toMatchObject({ ok: null, reason: 'allow' });
    expect(await checkRouteTextDistance(walking('Маршрут 3 км.', { roadtrip: true }), { routeDistance })).toMatchObject({ ok: null, reason: 'ambiguous-mode' });
    expect(await checkRouteTextDistance({ ...q, quest_id: 'hel-jurata-amber' }, { routeDistance })).toMatchObject({ ok: null, reason: 'transport' });
    const allow = { [`${q.quest_id}|distance`]: `sha256:${distanceExceptionFingerprint(q)} #5334 reviewed exception` };
    expect(await checkRouteTextDistance({ ...q, intro: { story: 'Маршрут около четырёх километров.' } }, { routeDistance, allow })).toMatchObject({ ok: false, detail: expect.stringContaining('устарело') });
    expect(await checkRouteTextDistance({ ...q, steps: [...q.steps.slice(0, 2), step('changed', { lat: 54, lng: 28 })] }, { routeDistance, allow })).toMatchObject({ ok: false, detail: expect.stringContaining('устарело') });
    expect(routeDistance).not.toHaveBeenCalled();
  });
  it('keeps source point order, optional stops and explicit loop; rejects invalid coordinates', () => {
    const line = walking('Маршрут 3 км.');
    expect(distanceRoutePoints(line)).toEqual([{ lat: 53.9, lng: 27.5 }, { lat: 53.91, lng: 27.51 }, { lat: 53.92, lng: 27.52 }]);
    const loop = walking('Маршрут 3 км.', ['circular']);
    expect(distanceRoutePoints(loop)).toEqual([...distanceRoutePoints(line), { lat: 53.9, lng: 27.5 }]);
    expect(() => distanceRoutePoints({ ...line, steps: [...line.steps, step('invalid', { lat: 0, lng: 0 })] })).toThrow(/некорректные точки/);
  });
  it.each([{ provider: 'direct' }, { provider: 'other' }, { fallback_reason: 'direct' },
    { geometry: [[27.5, 53.9], [27.52, 53.92]] }, { geometry: [[27.52, 53.92], [27.51, 53.91], [27.5, 53.9]] }, { is_optimal: false }, { warnings: ['unverified'] }, { distance_m: 0 }, { geometry: [[0, 91], [0, 0]] }])
  ('refuses degraded or malformed routing evidence %j', (delta) => expect(() => readRoutedDistance(walking('Маршрут 3 км.'), 200, { ...route(3000), ...delta })).toThrow(/не подтвердил/));
  it.each([{ source_locale: undefined }, { content_locale: null }, { content_locale: 'pl' }, { source_locale: '' }])
  ('refuses unverifiable Russian text before routing %j', async delta => {
    const bundle = walking('Маршрут 3 км.')
    const routeDistance = jest.fn()
    await expect(auditDistanceQuest({ quest_id: bundle.quest_id, tags: [] }, {
      loadBundle: async () => ({ ...bundle, ...delta }), verify: true, routeDistance,
    })).rejects.toThrow(/русского источника/)
    expect(routeDistance).not.toHaveBeenCalled()
  })
  it('published census uses authoritative catalog tags despite guest bundle missing tags; no route unless explicitly requested', async () => {
    const bundle = walking('Маршрут 3 км.');
    const loadBundle = jest.fn(async () => ({ ...bundle, meta: undefined }));
    const routeDistance = jest.fn(async (q: ReturnType<typeof walking>) => { expect(distanceRoutePoints(q)).toHaveLength(4); return 3000 });
    const row = { quest_id: bundle.quest_id, tags: { loop: true } };
    await expect(auditDistanceQuest({ ...row, tags: { bike: true } }, { loadBundle, routeDistance, verify: true }))
      .resolves.toMatchObject({ ok: null, reason: 'transport' });
    expect(loadBundle).not.toHaveBeenCalled();
    await expect(auditDistanceQuest(row, { loadBundle, routeDistance })).resolves.toMatchObject({ ok: null, reason: 'offline' });
    expect(routeDistance).not.toHaveBeenCalled();
    await expect(auditDistanceQuest(row, { loadBundle, routeDistance, verify: true })).resolves.toMatchObject({ ok: true, requested: true });
    expect(routeDistance).toHaveBeenCalledTimes(1);
    await expect(auditDistanceQuest({ quest_id: row.quest_id }, { loadBundle, routeDistance, verify: true })).rejects.toThrow(/теги каталога/);
    expect(routeDistance).toHaveBeenCalledTimes(1);
  });
  it.each([429, 503, 'network', 'budget'])('stops entire verification wave at %s without more bundle GETs, but not on an ordinary mismatch', async (failure) => {
    const catalog = [{ quest_id: 'a', tags: [] }, { quest_id: 'b', tags: [] }, { quest_id: 'c', tags: [] }];
    const loadBundle = jest.fn(async (id: string) => {
      if (failure === 'budget' && id === 'b') throw Object.assign(new Error('budget refused'), { code: 'PROD_BUDGET_REFUSED' });
      return { ...walking('Маршрут 3 км.'), quest_id: id };
    });
    const fetchImpl = jest.fn(async () => {
      if (fetchImpl.mock.calls.length === 1) return { ok: true, status: 200, body: [Buffer.from(JSON.stringify(route(1000)))] };
      if (failure === 'network') throw new TypeError('network unavailable');
      return { ok: false, status: failure };
    });
    const routeDistance = createDistanceRouter('https://routing.invalid', { limit: 3, fetchImpl, now: () => 0, wait: async () => {} });
    const counters = await runDistanceAudit(catalog, { loadBundle, routeDistance, allow: {}, verify: true, report: () => {} });
    expect(counters).toMatchObject({ stopped: true, failed: 2, requested: failure === 'budget' ? 1 : 2 });
    expect(counters).toMatchObject(failure === 'budget'
      ? { processed: 1, unprocessed: 2, resume: expect.stringMatching(/^1\./) }
      : { processed: 2, unprocessed: 1 });
    expect(loadBundle.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    expect(fetchImpl).toHaveBeenCalledTimes(failure === 'budget' ? 1 : 2);
  });

  it.each(['ftp://routing.invalid', 'https://user:fixture@routing.invalid'])('refuses non-HTTP or credential-bearing route URLs without sending a request (%s)', async (apiUrl) => {
    const fetchImpl = jest.fn()
    const router = createDistanceRouter(apiUrl, { limit: 3, fetchImpl, now: () => 0, wait: async () => {} })
    const q = walking('Маршрут около трёх километров.')
    await expect(router(q)).rejects.toThrow('недопустимый адрес маршрутизатора')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it.each([
    { source_locale: null },
    { steps: [step('a', { lat: 53.9, lng: 27.5 }), step('b', { lat: 53.9, lng: 27.5 })] },
  ])('reports a fully read invalid row once and resumes at its successor %j', async invalid => {
    const catalog = [{ quest_id: 'a', tags: [] }, { quest_id: 'b', tags: [] }]
    const loadBundle = jest.fn(async (id: string) => ({
      ...walking('Маршрут 3 км.'), quest_id: id, ...(id === 'a' ? invalid : {}),
    }))
    const options = { loadBundle, verify: true, limit: 1, routeDistance: jest.fn(async () => 3012), report: jest.fn() }
    const first = await runDistanceAudit(catalog, options)
    expect(first).toMatchObject({ stopped: true, failed: 1, processed: 1, unprocessed: 1, requested: 0, resume: expect.stringMatching(/^1\./) })
    expect(options.report).toHaveBeenCalledWith(expect.stringMatching(/^FAIL :: a :: /))
    expect(options.routeDistance).not.toHaveBeenCalled()
    await expect(runDistanceAudit(catalog, { ...options, resume: first.resume })).resolves.toMatchObject({ start: 1, matched: 1, unprocessed: 0 })
    expect(loadBundle.mock.calls.map(([id]) => id)).toEqual(['a', 'b'])
  })

  it('resumes without repeating earlier rows and rejects a changed catalog before any detail GET', async () => {
    const catalog = [{ quest_id: 'a', tags: [] }, { quest_id: 'b', tags: [] }]
    const loadBundle = jest.fn(async (id: string) => ({ ...walking('Маршрут 3 км.'), quest_id: id }))
    const options = { loadBundle, verify: true, limit: 1, routeDistance: async () => 3012, report: () => {} }
    const first = await runDistanceAudit(catalog, options)
    expect(first).toMatchObject({ start: 0, processed: 1, matched: 1, unprocessed: 1 })
    const resumed = { ...options, resume: first.resume }
    await expect(runDistanceAudit([...catalog].reverse(), resumed)).rejects.toThrow(/курсор/)
    await expect(runDistanceAudit(catalog, resumed)).resolves.toMatchObject({ start: 1, matched: 1, unprocessed: 0 })
    expect(loadBundle.mock.calls.map(([id]) => id)).toEqual(['a', 'b'])
  })

  it('stops without retrying degraded geometry and oversized bodies', async () => {
    for (const body of [Buffer.from(JSON.stringify({ ...route(3012), provider: 'direct' })), Buffer.alloc(524289)]) {
      const fetchImpl = jest.fn(async () => ({ status: 200, body: [body] }))
      const router = createDistanceRouter('https://routing.invalid', { limit: 2, fetchImpl })
      const q = walking('Маршрут 3 км.')
      await expect(router(q)).rejects.toThrow(/подтвердил|слишком большой/)
      await expect(router(q)).rejects.toThrow(/лимит/)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
  })

  it('does not exceed the hard dispatch bound, including a failed response', async () => {
    const fetchImpl = jest.fn(async () => ({ status: 200, ok: true, body: [Buffer.from(JSON.stringify(route(3012)))] }))
    const router = createDistanceRouter('https://routing.invalid', { limit: 1, fetchImpl })
    const q = walking('Маршрут 3 км.')
    await expect(router(q)).resolves.toBe(3012)
    await expect(router(q)).rejects.toThrow(/лимит/)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
  it('uses the exact internal routing path regardless of caller API prefix', async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, status: 200, body: [Buffer.from(JSON.stringify(route(3012)))] }))
    const router = createDistanceRouter('https://routing.invalid/api/other?x=1', { limit: 3, fetchImpl, now: () => 0, wait: async () => {} })
    expect(await router(walking('Маршрут около трёх километров.'))).toBe(3012)
    expect(fetchImpl).toHaveBeenCalledWith('https://routing.invalid/api/routing/route/', expect.objectContaining({ redirect: 'error', credentials: 'omit' }))
  })

  it('uses exact foot POST shape, serial 6.1s spacing and stops without retries on429', async () => {
    let now = 0;
    const starts: number[] = [];
    const fetchImpl = jest.fn(async () => { starts.push(now); return starts.length === 3 ? { ok: false, status: 429 } : { ok: true, status: 200, body: [Buffer.from(JSON.stringify(route(3012)))] }; });
    const wait = jest.fn(async (ms: number) => { now += ms });
    const routed = createDistanceRouter('https://routing.invalid', { limit: 3, fetchImpl, now: () => now, wait });
    const q = walking('Маршрут около трёх километров.');
    expect(await routed(q)).toBe(3012); expect(await routed(q)).toBe(3012);
    expect(await checkRouteTextDistance(q, { routeDistance: routed })).toMatchObject({ ok: false, detail: expect.stringContaining('429') });
    expect(await checkRouteTextDistance(q, { routeDistance: routed })).toMatchObject({ ok: false, detail: expect.stringContaining('лимит') });
    expect(starts).toEqual([0, 6100, 12200]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(fetchImpl).toHaveBeenNthCalledWith(1, 'https://routing.invalid/api/routing/route/', expect.objectContaining({ method: 'POST', body: JSON.stringify({ points: distanceRoutePoints(q), transport_mode: 'foot' }), redirect: 'error', credentials: 'omit', headers: { 'Content-Type': 'application/json', 'User-Agent': expect.any(String) } }));
  });
});

describe('buildCommands — состав внешних гейтов', () => {
  const src = '.codex-temp/quests-plan/x/x-quest-data.js'

  it('каждый scan-quest-*.js с диска идёт с --source и тем же baseline, что у check:fast', () => {
    const scriptsDir = path.join(process.cwd(), 'scripts')
    const scans = fs.readdirSync(scriptsDir).filter((f: string) => /^scan-quest-.+\.js$/.test(f))
    const commands = buildCommands(src)
    // Объявление флага в CLI_SPEC (`source: { type: 'string' }`), а не любое слово
    // `source:` / `--source`: у media-gaps есть `source: args.apiUrl` в JSON-выводе.
    const declaresSource = (file: string) =>
      /['"]?source['"]?\s*:\s*\{\s*type\s*:/.test(fs.readFileSync(path.join(scriptsDir, file), 'utf8'))
    for (const file of scans) {
      const cmd = commands.find((c: { name: string }) => c.name === file.replace(/\.js$/, ''))
      if (PROD_ONLY_SCANS.has(file)) {
        expect(cmd).toBeUndefined()
        // Научился `--source` — запись в карте устарела и прячет скан от гейта.
        expect({ file, declaresSource: declaresSource(file) }).toEqual({ file, declaresSource: false })
        continue
      }
      expect(cmd?.args).toContain(`--source=${src}`)
      // Гейт передаёт флаг — скан обязан его объявить, иначе exit 2 у каждого черновика (#3186).
      expect({ file, declaresSource: declaresSource(file) }).toEqual({ file, declaresSource: true })
    }
    for (const file of PROD_ONLY_SCANS.keys()) expect(scans).toContain(file)
    const hint = commands.find((c: { name: string }) => c.name === 'scan-quest-hint-leak')
    expect(hint.args).toContain('--baseline=scripts/quest-hint-leak-baseline.json')
    const names = commands.map((c: { name: string }) => c.name)
    expect(names[0]).toBe('migrate --dry-run')
    expect(names).toEqual(expect.arrayContaining(['scan-content-sources', 'geocheck --route-only']))
  })

  it('--offline пропускает сетевой prod-drift явно, а не выбрасывает его', () => {
    const drift = buildCommands(src, { offline: true }).find((c: { name: string }) => c.name === 'scan-quest-prod-drift')
    expect(drift).toMatchObject({ skip: expect.any(String) })
  })
})

describe('parseArgs', () => {
  it.each([
    ['--source=x', '--verify-routes'], ['--source=x', '--verify-routes', '--route-check-limit=51'],
    ['--source=x', '--route-check-limit=1'], ['--source=x', '--offline', '--verify-routes', '--route-check-limit=1'],
    ['--audit-published-distance', '--verify-routes'], ['--audit-published-distance', '--offline'],
    ['--source=x', '--audit-published-distance'], ['--source=x', '--route-offset=2'],
    ['--source=x', '--api-url=https://a:b@example.invalid/'],
  ])('refuses bad options before any child or network operation %s', (...args) => {
    expect(() => parseArgs(args)).toThrow(UsageError)
  })
  it('requires explicit routing while retaining local checks', () => {
    expect(parseArgs(['--source=x.js']).verifyRoutes).toBeFalsy()
    expect(parseArgs(['--source=x.js', '--verify-routes', '--route-check-limit=50'])).toMatchObject({
      source: 'x.js', verifyRoutes: true, routeCheckLimit: 50,
    })
  })
  it.each([[6287, 1], [3012, 0]])('compares server distance %i in the actual CLI and exits %i', (distance, expectedExit) => {
    const script = `
      const points = [{ step_id: 'a', lat: 53.9, lng: 27.5 }, { step_id: 'b', lat: 53.91, lng: 27.51 }]
      const bundle = { quest_id: 'walk', source_locale: 'ru', content_locale: 'ru', intro: { story: 'Маршрут около трёх километров.' }, steps: points }
      global.fetch = async (url, opts) => {
        if (opts.redirect !== 'error' || opts.credentials !== 'omit') throw Error('unsafe options')
        const path = new URL(url).pathname
        if (path === '/api/quests/' && new URL(url).search === '?page_size=200') return Response.json({ count: 1, results: [{ quest_id: 'walk', tags: [] }] })
        if (path === '/api/quests/by-quest-id/walk/' && opts.headers['X-MeTravel-Quest-Protocol'] === '2') return Response.json(bundle)
        if (path !== '/api/routing/route/' || opts.method !== 'POST') throw Error('unexpected request')
        return Response.json({ provider: 'ors', is_optimal: true, distance_m: ${distance}, warnings: [],
          geometry: points.map(p => [p.lng, p.lat]) })
      }
      require('node:module').runMain()
    `
    const result = runNodeCli(['-e', script, path.resolve('scripts/quest-gates.js'), '--audit-published-distance',
      '--api-url=https://routing.invalid', '--verify-routes', '--route-check-limit=1'])
    expect(result.stdout + result.stderr).toContain(`пеший сервер ${distance} м`)
    expect(result.stdout).toContain('около трех километров')
    expect(result.status).toBe(expectedExit)
  })
  it('does not give a requested verification a green exit on a manual-only distance', () => {
    const script = `
      global.fetch = async (url, opts) => {
        if (opts.method === 'POST') throw Error('unexpected route request')
        return Response.json(new URL(url).pathname === '/api/quests/'
          ? { count: 1, results: [{ quest_id: 'walk', tags: [] }] }
          : { quest_id: 'walk', source_locale: 'ru', content_locale: 'ru', intro: { story: 'Маршрут по прямой 3 км.' } })
      }
      require('node:module').runMain()
    `
    const result = runNodeCli(['-e', script, path.resolve('scripts/quest-gates.js'), '--audit-published-distance',
      '--api-url=https://routing.invalid', '--verify-routes', '--route-check-limit=1'])
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('"manual":1')
    expect(result.stdout).toContain('"requested":0')
  })
  it('fails with usage exit before opening the source', () => {
    const result = runNodeCli(['scripts/quest-gates.js', '--source=missing.js', '--verify-routes'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('--route-check-limit')
  })
  it('без --source и с опечаткой во флаге — UsageError', () => {
    expect(() => parseArgs([])).toThrow(UsageError)
    expect(() => parseArgs(['--source=x.js', '--ofline'])).toThrow(UsageError)
    expect(parseArgs(['--source=x.js', '--max-route-m=3500'])).toMatchObject({ source: 'x.js', maxRouteM: 3500 })
  })
})
