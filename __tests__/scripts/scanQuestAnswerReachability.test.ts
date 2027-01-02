// #1450: скан достижимости вариантов ответа в закрытых словарях `exact_any`.
//
// Скан существует ради ответа «недостижимых вариантов нет», поэтому его главный
// риск — тихо разойтись с рантаймом: `utils/questAdapters.normalize` получает
// новое правило, копия в `scripts/lib/questAnswerNormalize.js` — нет, и скан
// продолжает рапортовать зелёным о словаре, который игроку недоступен. Блок
// «паритет с рантаймом» падает ровно в этом случае.
const fs = require('fs')
const path = require('path')

const { normalizeRuntime, normalizeAnswer, normalizeProse } = require('@/scripts/lib/questAnswerNormalize')
const punctuation = require('@/__tests__/fixtures/questAnswerPunctuationCases.json')
const {
  parseDictionary,
  mixedScriptWords,
  hasCaseFormGap,
  scanStep,
  scanQuests,
  findingKey,
  splitByBaseline,
} = require('@/scripts/scan-quest-answer-reachability')

import { buildAnswerChecker, normalize as runtimeNormalize } from '@/utils/questAdapters'

const dict = (variants: string[]) => ({ type: 'exact_any', value: JSON.stringify(variants) })
const step = (variants: string[], over: Record<string, unknown> = {}) => ({
  id: 1,
  step_id: 'x',
  answer_pattern: dict(variants),
  ...over,
})
const kinds = (variants: string[]) => scanStep(step(variants)).map((f: { kind: string }) => f.kind)

describe('паритет нормализации со средой выполнения', () => {
  // Корпус закрывает каждое правило рантайма плюс сами символы класса
  // пунктуации: если из класса выпадет символ, поведение разойдётся здесь.
  const corpus = [
    'Орёл',
    'ОРЕЛ',
    '  меч,   щит  ',
    'меч щит',
    'flеur de lis',
    'дом-музей',
    '«Пагоня»',
    '50\'',
    'что?!',
    'а.б,в;г:д!е?ж\'з„и"к"л–м—н-о',
    'ёжик',
    'кафэ і магазіны',
    'ад куль',
    '',
    '   ',
    '-',
    // Подменыши в слове смешанного алфавита (#3191)
    'вiнцэнт',
    'ВIНЦЭНТ',
    'Bитебск',
    'flеur',
    'zwykłы',
    'SPA-центр',
    'XIX-го',
    'cat pizza',
    'TİYATRO',
    'TI\u0307YATRO',
    'ZİYAFET',
    'KİTAP',
    'doğduk',
    'ÇİÇEK',
    'ışık',
    'ŻÓŁĆ',
    'cafe\u0301',
    'Straße',
    'chuyến',
    'Café Й Ё Ў Ї',
    'flеur café',
    // Все виды апострофа (#5560): набор в двух копиях обязан совпадать.
    "а'б’в‘гʼд`е´ж",
    'king´s',
    // Вся пунктуация общего набора (#5561).
    `а${punctuation.marks.join('б')}в`,
    ...punctuation.marks,
    // Вся таблица двойников в обе стороны: правка таблицы в одной копии
    // цепочку не меняет, и сверка вызовов ниже её не заметит.
    `${'ж'.repeat(30)}aceiopxyABCEHIKMOPTXY`,
    `${'q'.repeat(30)}асеіорхуАВСЕНІКМОРТХУ`,
  ]

  it.each(corpus)('даёт тот же результат, что utils/questAdapters.normalize: %j', (value) => {
    expect(normalizeRuntime(value)).toBe(runtimeNormalize(value))
  })

  // Корпус проверяет то, о чём мы догадались. Новое правило в рантайме
  // («ў»→«у», скажем) корпус может не заметить, а эта сверка — заметит.
  const extractChain = (source: string, signature: string) => {
    const start = source.indexOf(signature)
    expect(start).toBeGreaterThan(-1)
    const body = source.slice(start + signature.length)
    const end = body.indexOf('\n}')
    // Любой вызов в цепочке, а не перечень известных имён: правило вида
    // `.normalize('NFKC')` или `.replaceAll(...)` тоже обязано разводить
    // рантайм и скан, иначе сверка зелёная при разошедшейся нормализации.
    // Точка с запятой — разница TS и CJS, а не правила нормализации.
    return (body.slice(0, end).match(/\.\w+\([^\n]*?\);?$/gm) || [])
      .map((call: string) => call.trim().replace(/;$/, ''))
  }

  const read = (file: string) => fs.readFileSync(path.resolve(process.cwd(), file), 'utf8')

  it('сверяет сам список преобразований, а не только выборку значений', () => {
    const runtimeChain = extractChain(read('utils/questAnswerNormalization.ts'), 'export function normalize(s: string): string {')
    const scanChain = extractChain(read('scripts/lib/questAnswerNormalize.js'), 'function normalizeRuntime(s) {')

    expect(runtimeChain.length).toBeGreaterThanOrEqual(7)
    expect(scanChain).toEqual(runtimeChain)
  })

  it('видит правило любой формы, а не только известные имена методов', () => {
    // Белый список из `replace|toLowerCase|trim` пропустил бы `.normalize()` и
    // `.replaceAll()`, и сверка осталась бы зелёной при разошедшемся правиле.
    const synthetic = [
      'function normalizeRuntime(s) {',
      '  return s',
      "    .toLowerCase()",
      "    .normalize('NFKC')",
      "    .replaceAll('ў', 'у')",
      '    .trim()',
      '}',
    ].join('\n')

    expect(extractChain(synthetic, 'function normalizeRuntime(s) {')).toEqual([
      '.toLowerCase()',
      ".normalize('NFKC')",
      ".replaceAll('ў', 'у')",
      '.trim()',
    ])
  })

  it('в прозе скобка, косая черта и многоточие разделяют слова, в ответе — нет (#5561)', () => {
    expect(normalizeProse('Мост/арка…«вал»(ров)')).toBe('мост арка вал ров')
    expect(normalizeProse(null)).toBe('')
    expect(normalizeAnswer('мост/арка')).toBe('мостарка')
  })

  it('терпит пустые поля бандла, которых у рантайма не бывает', () => {
    expect(normalizeAnswer(null)).toBe('')
    expect(normalizeAnswer(undefined)).toBe('')
    expect(normalizeAnswer(50)).toBe('50')
  })
})

describe('parseDictionary', () => {
  it('разбирает словарь из API (строка) и из локального *-quest-data.js (массив)', () => {
    expect(parseDictionary(dict(['мост', 'арка']))).toEqual(['мост', 'арка'])
    expect(parseDictionary({ type: 'exact_any', value: ['мост'] })).toEqual(['мост'])
  })

  it('битый или не-массивный словарь отдаёт null, а не падает', () => {
    expect(parseDictionary({ type: 'exact_any', value: '[не json' })).toBeNull()
    expect(parseDictionary({ type: 'exact_any', value: '"мост"' })).toBeNull()
  })

  it('нeсловарные типы не сканируются', () => {
    expect(parseDictionary({ type: 'any_text', value: '{"min_length":5}' })).toBeNull()
    expect(parseDictionary(null)).toBeNull()
  })
})

describe('scanStep — классы находок', () => {
  it('чистый словарь не даёт находок', () => {
    expect(scanStep(step(['мост', 'арка', 'переход']))).toEqual([])
  })

  it('вариант, пустой после нормализации, — рантайм его молча выбрасывает', () => {
    const findings = scanStep(step(['мост', '-']))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ kind: 'empty_after_normalize', value: '-' })
  })

  it('дословный повтор и повтор после нормализации — разные классы', () => {
    expect(kinds(['орел', 'орел'])).toEqual(['duplicate_raw'])
    expect(kinds(['орел', 'орёл'])).toEqual(['duplicate_normalized'])
    expect(kinds(['меч, щит', 'меч щит'])).toEqual(['duplicate_normalized'])
    expect(kinds(['Замок', 'замок'])).toEqual(['duplicate_normalized'])
  })

  it('подменыш, который рантайм сводит к алфавиту слова, достижим — кейс шага 130 grodno-royal (#3191)', () => {
    // Прод отдавал «гадзiннiк» с латинской i (U+0069) вместо белорусской і (U+0456).
    // Нормализация сводит его к «гадзинник», blocker'а нет — остаётся повтор.
    expect(kinds(['часы', 'гадзiннiк'])).toEqual([])
    expect(kinds(['часы', 'гадзiннiк', 'гадзинник'])).toEqual(['duplicate_normalized'])
    expect(kinds(['вiнцэнт'])).toEqual([])
  })

  it('смешение, которое сведение не снимает, по-прежнему blocker', () => {
    const findings = scanStep(step(['часы', 'zwykłы']))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ kind: 'mixed_script', value: 'zwykłы' })
    expect(findings[0].detail).toContain('ы')
  })

  it('двуязычный вариант из разных слов подменой не считается', () => {
    expect(scanStep(step(['кафе Bar', 'zwykły', 'звыклы']))).toEqual([])
    expect(mixedScriptWords('кафе bar')).toEqual([])
    expect(mixedScriptWords('zwykłы')).toEqual(['zwykłы'])
  })

  it('дефисное соединение алфавитов подменой не считается — normalize срезает дефис, игрок нет', () => {
    // `normalizeAnswer('SPA-центр') === 'spaцентр'`, и если считать пробеги по
    // нормализованной строке, вводимая форма получает вердикт «набрать нельзя».
    expect(mixedScriptWords('SPA-центр')).toEqual([])
    expect(mixedScriptWords('XIX-го')).toEqual([])
    expect(scanStep(step(['SPA-центр']))).toEqual([])
  })

  it('шаг без единой вводимой формы отмечается отдельно и как blocker', () => {
    expect(kinds(['-', '.'])).toEqual(['empty_after_normalize', 'empty_after_normalize', 'step_unreachable'])
    expect(kinds(['zwykłы'])).toEqual(['mixed_script', 'step_unreachable'])
  })

  it('неразбираемый или пустой словарь делает шаг непроходимым', () => {
    expect(scanStep(step([], { answer_pattern: { type: 'exact_any', value: '[не json' } }))[0]).toMatchObject({
      kind: 'dictionary_unusable',
    })
    expect(scanStep(step([]))[0]).toMatchObject({ kind: 'dictionary_unusable', value: '[]' })
  })

  it('синтетический словарь со всеми классами сразу ловится целиком', () => {
    const findings = scanStep(step(['цэгла', '-', 'цэгла', 'цэгłа']))
    expect(findings.map((f: { kind: string }) => f.kind).sort()).toEqual([
      'duplicate_raw',
      'empty_after_normalize',
      'mixed_script',
    ])
  })
})

describe('case_form_gap — вопрос в родительном падеже против словаря в именительном', () => {
  // Разбор прохождения 305 `yelnya-bog-bells`, шаг 791: «Какого она цвета?»,
  // словарь только в именительном — `коричневого` и `рыжего` отклонены, принят
  // `коричневый` с четвёртой попытки.
  const colourStep = (variants: string[], task = 'Подойди к воде и посмотри на неё. Какого она цвета?') =>
    step(variants, { task })

  it('ловит словарь, где родительного падежа нет ни в одном варианте', () => {
    const findings = scanStep(colourStep(['коричневый', 'коричневая', 'рыжая']))
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({ kind: 'case_form_gap' })
  })

  it('не срабатывает, когда родительный падеж в словаре есть — в любом слове варианта', () => {
    expect(scanStep(colourStep(['коричневый', 'коричневого', 'рыжая']))).toEqual([])
    expect(scanStep(colourStep(['жёлтый', 'жёлтая', 'жёлтого цвета']))).toEqual([])
  })

  it('не трогает вопрос, где естественный ответ — существительное', () => {
    // «Из какого материала» тоже начинается с «какого», но требовать
    // «кирпичного» вместо «кирпич» бессмысленно.
    expect(scanStep(colourStep(['кирпич', 'кирпичный'], 'Из какого материала сложены стены форта?'))).toEqual([])
  })

  it('словарь без прилагательных пропуском падежа не считается', () => {
    expect(scanStep(colourStep(['золото', 'бирюза']))).toEqual([])
  })

  it('без текста задания класс не срабатывает', () => {
    expect(hasCaseFormGap({ task: undefined }, ['коричневый'])).toBe(false)
  })
})

describe('baseline — гейт падает на том, что принесла правка', () => {
  const finding = (over: Record<string, unknown> = {}) => ({
    kind: 'mixed_script',
    quest_id: 'q',
    step_id: 's',
    value: 'гадзiннiк',
    ...over,
  })

  it('ключ находки складывается из опознавательных признаков, а не из текста отчёта', () => {
    expect(findingKey(finding())).toBe('mixed_script|q|s|гадзiннiк')
  })

  it('известное отделяется от нового, а не глушится целиком', () => {
    const known = finding()
    const fresh = finding({ value: 'могiслаў' })
    const split = splitByBaseline([known, fresh], [findingKey(known)])

    expect(split.known).toEqual([known])
    expect(split.fresh).toEqual([fresh])
  })

  it('без записей baseline новыми считаются все находки', () => {
    const rows = [finding()]
    expect(splitByBaseline(rows, undefined).fresh).toEqual(rows)
  })
})

describe('scanQuests', () => {
  it('считает шаги и варианты, пропускает intro и несловарные типы, метит severity', () => {
    const quests = [
      {
        id: 7,
        quest_id: 'q',
        steps: [
          step(['-'], { id: 1, step_id: 'intro', is_intro: true }),
          step(['мост'], { id: 2, step_id: 'free', answer_pattern: { type: 'any_text', value: '{}' } }),
          step(['орел', 'орёл', '-'], { id: 3, step_id: 's3' }),
        ],
      },
    ]
    const { findings, scannedSteps, scannedVariants } = scanQuests(quests)

    expect(scannedSteps).toBe(1)
    expect(scannedVariants).toBe(3)
    expect(findings.map((f: { kind: string; severity: string }) => [f.kind, f.severity])).toEqual([
      ['duplicate_normalized', 'warning'],
      ['empty_after_normalize', 'blocker'],
    ])
    expect(findings[0]).toMatchObject({ quest_db_id: 7, quest_id: 'q', step_db_id: 3, step_id: 's3' })
  })
})

describe('доказательство рантаймом: шаг 130 grodno-royal до и после правки словаря', () => {
  // Словарь шага 130 `grodno-royal/farny` до правки #1455, скопирован из ответа
  // прода `GET /api/quest-steps/130/` как есть: латинская i (U+0069) в
  // «гадзiннiк». До #3191 такая запись была недостижима и давала blocker
  // `mixed_script`; теперь подменыш сводится нормализацией, а blocker остаётся
  // за смешением, которое сведение не снимает («zwykłы»).
  const PROD_STEP_130_BEFORE =
    '["часы","часов","куранты","часы куранты","башенные часы","гадзiннiк","гадзинник","clock"]'
  // Тот же шаг после правки #1455 (LIVE-патч 2026-08-18, сверено
  // `GET /api/quests/by-quest-id/grodno-royal/`): белорусская і (U+0456).
  const PROD_STEP_130_AFTER =
    '["часы","часов","куранты","часы куранты","башенные часы","гадзіннік","гадзинник","clock"]'

  it('кириллическая і доходит до варианта «гадзинник», латинская i — тоже', () => {
    // До #1455 в словаре лежала латинская i (U+0069). Игрок набирает белорусскую
    // і (U+0456). #1927 сводит і→и, поэтому ввод совпадает с уже лежащим
    // «гадзинник»; с #3191 латинская i в кириллическом слове сводится к
    // кириллице с обеих сторон сравнения, и запись перестала быть мёртвой.
    const check = buildAnswerChecker('exact_any', PROD_STEP_130_BEFORE)

    expect(check('гадзіннік')).toBe(true)       // U+0456 → «гадзинник»
    expect(check('гадзiннiк')).toBe(true)       // U+0069 — сведение подменышей (#3191)
    expect(check('часы')).toBe(true)
  })

  it('после правки: набранное кириллицей «гадзіннік» засчитывается', () => {
    const check = buildAnswerChecker('exact_any', PROD_STEP_130_AFTER)

    expect(check('гадзіннік')).toBe(true)       // U+0456 — ради этой формы вариант и заводили
    expect(check('гадзiннiк')).toBe(true)       // U+0069 с телефона — тоже засчитывается (#3191)
    expect(check('часы')).toBe(true)            // контроль на здоровой позиции
  })

  it('после правки: национальные формы остальных пяти шагов вводимы своей раскладкой', () => {
    // Словари сверены с прод-ответами `GET /api/quests/by-quest-id/{id}/` после LIVE-патча #1455.
    const cases: Array<[string, string, string]> = [
      ['mogilev-stargazer/ratusha', '["могислав","могіслаў","могислаў","магислав"]', 'могіслаў'],
      ['amsterdam-on-piles/5-munttoren', '["4","четыре","четыре циферблата","4 циферблата"]', 'четыре'],
      [
        'belgrade-white-city/1-skadarlija',
        '["tri sesira","tri šešira","три шешира","три шешире","три сесира"]',
        'три шешира',
      ],
      ['lodz-murals/4-twozywo', '["zwykly","zwykły","звыклы","звыклый","звыкли"]', 'zwykły'],
      [
        'bratislava-coronation-crown/4-stara-radnica',
        '["ядро","ядра","пушечное ядро","ядро пушечное","снаряд","ядро от пушки","delová guľa","delova gula","gula"]',
        'delová guľa',
      ],
    ]

    for (const [label, dictionary, typed] of cases) {
      expect([label, buildAnswerChecker('exact_any', dictionary)(typed)]).toEqual([label, true])
    }
  })
})
