// #2196: правило нормализации ответа выбирается по языку контента квеста.
// Сценарии требования «Ответ принимается на языке перевода и на языке
// источника» из `openspec/changes/add-quest-content-localization`.
import fs from 'fs'
import path from 'path'

import { SUPPORTED_LOCALES } from '@/i18n/config'
import { buildAnswerChecker } from '@/utils/questAdapters'
import { evaluateQuestAnswer } from '@/utils/questAnswerEvaluation'
import punctuation from '@/__tests__/fixtures/questAnswerPunctuationCases.json'
import {
  ANSWER_APOSTROPHES,
  ANSWER_PUNCTUATION,
  QUEST_ANSWER_NORMALIZERS,
  UNIVERSAL_QUEST_ANSWER_NORMALIZER,
  normalize,
  normalizeQuestAnswer,
  resolveQuestAnswerNormalizer,
} from '@/utils/questAnswerNormalization'

const exactAny = (...variants: string[]) => buildAnswerChecker('exact_any', JSON.stringify(variants))

describe('реестр нормализаторов', () => {
  it('ключи реестра — только локали из SUPPORTED_LOCALES', () => {
    for (const key of Object.keys(QUEST_ANSWER_NORMALIZERS)) {
      expect(SUPPORTED_LOCALES).toContain(key)
    }
  })

  it('каждая локаль из SUPPORTED_LOCALES разрешается в нормализатор', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(typeof resolveQuestAnswerNormalizer(locale).normalize).toBe('function')
    }
  })

  it('локаль без записи получает универсальное правило, регион отбрасывается', () => {
    expect(resolveQuestAnswerNormalizer('de')).toBe(UNIVERSAL_QUEST_ANSWER_NORMALIZER)
    expect(resolveQuestAnswerNormalizer('cs-CZ')).toBe(UNIVERSAL_QUEST_ANSWER_NORMALIZER)
    expect(resolveQuestAnswerNormalizer('pl-PL')).toBe(QUEST_ANSWER_NORMALIZERS.pl)
    expect(resolveQuestAnswerNormalizer(undefined)).toBe(QUEST_ANSWER_NORMALIZERS.ru)
  })

  it('ru и be сохраняют правила кириллицы', () => {
    expect(normalizeQuestAnswer('Белый Орёл!', 'ru')).toBe(normalize('Белый Орёл!'))
    expect(normalizeQuestAnswer('Ад Куль', 'be')).toBe('от куль')
  })

  it('pl снимает диакритику и ł, en — ещё и ведущий артикль, uk — апострофы и ґ', () => {
    expect(normalizeQuestAnswer('Orzeł Biały', 'pl')).toBe('orzel bialy')
    expect(normalizeQuestAnswer('Żółć', 'pl')).toBe('zolc')
    expect(normalizeQuestAnswer('The Eagle', 'en')).toBe('eagle')
    expect(normalizeQuestAnswer('Café', 'en')).toBe('cafe')
    expect(normalizeQuestAnswer('a', 'en')).toBe('a')
    expect(normalizeQuestAnswer('пам’ятка', 'uk')).toBe(normalizeQuestAnswer("пам'ятка", 'uk'))
    expect(normalizeQuestAnswer('ґанок', 'uk')).toBe('ганок')
    expect(normalizeQuestAnswer('  Straße  ', 'de')).toBe('strasse')
  })
})

describe('ответ принимается на языке перевода и на языке источника', () => {
  const eagle = exactAny('орёл', 'белый орёл', 'orzeł', 'eagle')

  it('квест на pl принимает ответ без диакритики', () => {
    expect(eagle('orzel', 'pl')).toBe(true)
    expect(eagle('Orzeł', 'pl')).toBe(true)
  })

  it('квест на en принимает ответ с артиклем', () => {
    expect(eagle('the eagle', 'en')).toBe(true)
    expect(eagle('an eagle', 'en')).toBe(true)
  })

  it('русский вариант принимается в квесте на любом языке — по правилу источника', () => {
    for (const locale of [...SUPPORTED_LOCALES, 'de']) {
      expect(eagle('Орел', locale)).toBe(true)
      expect(eagle('белый орёл', locale)).toBe(true)
      // Морфология источника (#1631): «снаряд» — словоформа «снаряды».
      expect(exactAny('снаряды')('снаряд', locale)).toBe(true)
    }
  })

  it('неверный ответ отклоняется на любом языке', () => {
    for (const locale of [...SUPPORTED_LOCALES, 'de']) {
      expect(eagle('дракон', locale)).toBe(false)
      expect(eagle('dragon', locale)).toBe(false)
    }
  })

  it('русский квест принимает латиницу без диакритики, но не английский артикль', () => {
    expect(eagle('orzel')).toBe(true)
    expect(eagle('orzel', 'ru')).toBe(true)
    expect(eagle('the eagle', 'ru')).toBe(false)
  })

  it('exact: эталон сверяется под правилом локали контента', () => {
    const checker = buildAnswerChecker('exact', 'Kraków')
    expect(checker('krakow', 'pl')).toBe(true)
    expect(checker('krakow', 'ru')).toBe(true)
    expect(buildAnswerChecker('exact', '1410')('1410', 'en')).toBe(true)
  })
})

describe('evaluateQuestAnswer читает локаль контента из шага', () => {
  const answer = exactAny('orzeł', 'eagle')

  it('без contentLocale — ru', () => {
    expect(evaluateQuestAnswer({ answer, inputType: 'text' }, 'orzel').ok).toBe(true)
    expect(evaluateQuestAnswer({ answer, inputType: 'text' }, 'the eagle').ok).toBe(false)
  })

  it('contentLocale шага выбирает правило', () => {
    expect(evaluateQuestAnswer({ answer, inputType: 'text', contentLocale: 'pl' }, 'Orzel').ok).toBe(true)
    expect(evaluateQuestAnswer({ answer, inputType: 'text', contentLocale: 'en' }, 'the eagle').ok).toBe(true)
  })
})

describe('второго списка языков в коде проверки нет', () => {
  it('чекер и точка оценки не перечисляют локали сами', () => {
    for (const file of ['utils/questAdapters.ts', 'utils/questAnswerEvaluation.ts']) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8')
      expect(source).not.toMatch(/['"](be|uk|pl|en)['"]/)
    }
  })
})

// #2986: пробелы схлопываются после снятия пунктуации, иначе отдельно стоящее
// тире оставляло двойной пробел и фраза-ответ с тире была недостижима.
describe('тире и пунктуация между словами', () => {
  const motto = exactAny('дорога это жизнь')

  it.each(['Дорога — это жизнь', 'дорога - это жизнь', 'дорога – это жизнь', 'дорога-это жизнь', 'Дорога—это жизнь', 'Дорога , это жизнь!'])(
    'пунктуация не ломает фразу: %j',
    (input) => {
      expect(motto(input, 'ru')).toBe(true)
      expect(normalize(input)).toBe(normalize('дорога это жизнь'))
    },
  )

  it('то же под правилом перевода: квест на be/uk/pl/en сверяет фразу и по источнику', () => {
    for (const locale of ['be', 'uk', 'pl', 'en']) expect(motto('Дорога — это жизнь', locale)).toBe(true)
    expect(exactAny('road is life')('Road—is life', 'en')).toBe(true)
  })

  it('дефис внутри слова по-прежнему снимается: «северо-запад» = «северозапад»', () => {
    expect(exactAny('северо-запад')('северозапад', 'ru')).toBe(true)
    expect(exactAny('северозапад')('Северо-Запад', 'ru')).toBe(true)
    expect(exactAny('северо-запад')('северо запад', 'ru')).toBe(false)
    expect(exactAny('улица северо-запад')('улица северозапад', 'ru')).toBe(true)
  })

  it('неверная фраза с тире отклоняется', () => {
    expect(motto('дорога — это смерть', 'ru')).toBe(false)
    expect(motto('дорога – жизнь', 'ru')).toBe(false)
  })
})

describe('буквы-подменыши в слове смешанного алфавита (#3191)', () => {
  it('латинская i в кириллическом слове равна кириллической', () => {
    expect(normalize('вiнцэнт')).toBe(normalize('вінцэнт'))
    expect(normalize('вiнцэнт')).toBe('винцент')
    expect(normalize('ВIНЦЭНТ')).toBe('винцент')
    expect(normalize('Bитебск')).toBe('витебск')
  })

  it('полностью латинские и полностью кириллические слова не меняются', () => {
    expect(normalize('cat')).toBe('cat')
    expect(normalize('pizza')).toBe('pizza')
    expect(normalizeQuestAnswer('Pizza', 'pl')).toBe('pizza')
    expect(normalizeQuestAnswer('The Cat', 'en')).toBe('cat')
    expect(normalize('кафе Bar')).toBe('кафе bar')
    expect(normalize('SPA-центр')).toBe('spaцентр')
  })

  it('слово с латинским большинством сводится к латинице', () => {
    expect(normalize('flеur de lis')).toBe('fleur de lis')
  })

  it('чекер принимает ввод с латинской i на русском и белорусском квесте', () => {
    const vincent = exactAny('вінцэнт', 'винцент')
    expect(vincent('вiнцэнт')).toBe(true)
    expect(vincent('вiнцент')).toBe(true)
    expect(evaluateQuestAnswer({ answer: exactAny('вінцэнт'), inputType: 'text', contentLocale: 'be' }, 'вiнцэнт').ok).toBe(true)
    // Одна замена в слове из 7 букв — не описка (#3816: допуск от 8 букв).
    expect(vincent('винсент')).toBe(false)
  })

  it('украинский квест принимает «мiсто» с латинской i через правило источника', () => {
    expect(exactAny('місто')('мiсто', 'uk')).toBe(true)
  })
})

// #5560: iPhone ставит «’», другие клавиатуры — «ʼ», «`» или «´».
describe('вид апострофа не влияет на ответ', () => {
  const forms = ['', "'", '’', '‘', 'ʼ', '`', '´']
  const words: ((mark: string) => string)[] = [
    (mark) => `коп${mark}е`,
    (mark) => `кам${mark}яні леви`,
    (mark) => `king${mark}s`,
    (mark) => `d${mark}Artagnan`,
    (mark) => `д${mark}Артаньян`,
    (mark) => `п${mark}ять`,
  ]

  it.each([...SUPPORTED_LOCALES, 'de'])('%s: любая форма в словаре и во вводе — один ответ', (locale) => {
    for (const word of words) {
      const normalized = new Set(forms.map((mark) => normalizeQuestAnswer(word(mark), locale)))
      expect(normalized.size).toBe(1)
      for (const stored of forms) {
        const checker = exactAny(word(stored))
        for (const typed of forms) expect(checker(word(typed), locale)).toBe(true)
        expect(checker('лук', locale)).toBe(false)
      }
    }
  })

  it('белорусский шаг с «коп\'е» принимает ввод с iPhone, но не другое слово', () => {
    const step = { answer: exactAny('страла', "коп'е"), inputType: 'text' as const, contentLocale: 'be' as const }
    expect(evaluateQuestAnswer(step, 'Коп’е').ok).toBe(true)
    expect(evaluateQuestAnswer(step, 'коп е').ok).toBe(false)
    expect(evaluateQuestAnswer(step, 'меч').ok).toBe(false)
  })

  it('ввод и вариант из одного апострофа ответом не становятся', () => {
    for (const mark of forms.slice(1)) {
      for (const locale of SUPPORTED_LOCALES) {
        expect(exactAny(mark, 'страла')(mark, locale)).toBe(false)
      }
    }
  })
})

// #5561: телефон сам ставит «ёлочки» и “лапки”; знак вокруг ответа не значим.
// Таблица общая с сервером (#5562): `{m}` — каждый знак набора по очереди.
describe('пунктуация не влияет на ответ', () => {
  const cases = punctuation.cases.flatMap((row) => {
    const marks = `${row.answer}${row.variant}`.includes('{m}') ? punctuation.marks : ['']
    return marks.map((mark) => ({
      answer: row.answer.replaceAll('{m}', mark),
      variant: row.variant.replaceAll('{m}', mark),
      correct: row.correct,
    }))
  })

  it.each([...SUPPORTED_LOCALES, 'de'])('%s: общая таблица случаев', (locale) => {
    const mismatched = cases.filter(({ answer, variant, correct }) => exactAny(variant)(answer, locale) !== correct)
    expect(mismatched).toEqual([])
  })

  it('каждый знак из правил языков есть в таблице', () => {
    const listed = [ANSWER_APOSTROPHES, ANSWER_PUNCTUATION]
      .flatMap((set) => [...set.source.slice(1, -1).replace('\\]', ']')])
    expect([...listed].sort()).toEqual([...punctuation.marks].sort())
  })

  it('косая черта удаляется, а не разделяет слова', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(exactAny('1961 / 1989')('1961 1989', locale)).toBe(true)
      expect(exactAny('1961 / 1989')('1961/1989', locale)).toBe(false)
      expect(exactAny('1961 / 1989')('1961 / 1990', locale)).toBe(false)
    }
  })

  it('оценка русского шага: кавычки не мешают верному и не спасают неверное', () => {
    const step = { answer: exactAny('скрытый народ'), inputType: 'text' as const, contentLocale: 'ru' as const }
    for (const typed of ['«Скрытый народ»', '“скрытый народ”', '„скрытый народ“']) {
      expect(evaluateQuestAnswer(step, typed).ok).toBe(true)
    }
    expect(evaluateQuestAnswer(step, '«тролли»').ok).toBe(false)
  })
})

// #5351: локальные надписи латиницей доступны и в квестах на кириллице.
describe('диакритика латиницы в правилах ru/be/uk', () => {
  const latinPairs = [
    ['tiyatro', 'TİYATRO'],
    ['tiyatro', 'TI\u0307YATRO'],
    ['tiyatro', 'Tiyatro'],
    ['ziyafet', 'ZİYAFET'],
    ['kitap', 'KİTAP'],
    ['dogduk', 'doğduk'],
    ['cicek', 'ÇİÇEK'],
    ['isik', 'IŞIK'],
    ['isik', 'ışık'],
    ['zolc', 'ŻÓŁĆ'],
    ['cafe', 'cafe\u0301'],
    ['strasse', 'Straße'],
    ['chuyen', 'chuyến'],
  ]

  it.each(latinPairs)('симметрично принимает %s и %s во всех локалях', (plain, accented) => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(exactAny(plain)(accented, locale)).toBe(true)
      expect(exactAny(accented)(plain, locale)).toBe(true)
    }
    for (const locale of ['ru', 'be', 'uk']) {
      expect(normalizeQuestAnswer(accented, locale)).toBe(plain)
    }
  })

  it('оценка шага принимает TİYATRO, но не посторонний ответ', () => {
    const step = { answer: exactAny('tiyatro'), inputType: 'text' as const, contentLocale: 'ru' as const }
    expect(evaluateQuestAnswer(step, 'TİYATRO').ok).toBe(true)
    expect(evaluateQuestAnswer(step, 'tiyatro').ok).toBe(true)
    expect(evaluateQuestAnswer(step, 'KİTAP').ok).toBe(false)
  })

  it('не разлагает кириллицу и не меняет белорусские правила', () => {
    expect(normalizeQuestAnswer('Й Ё Ў І Э', 'ru')).toBe('й е ў и е')
    expect(normalizeQuestAnswer('Ад Куль Й Ё Ў І Э', 'be')).toBe('от куль й е ў и е')
    expect(normalizeQuestAnswer('Й Ї Ґ', 'uk')).toBe('й ї г')
    expect(normalizeQuestAnswer('Café Й Ё Ў Ї', 'be')).toBe('cafe й е ў ї')
    expect(exactAny('й')('и', 'ru')).toBe(false)
    expect(exactAny('ў')('у', 'be')).toBe(false)
    expect(exactAny('ї')('і', 'uk')).toBe(false)
    expect(exactAny('ёлка')('елка', 'ru')).toBe(true)
    expect(normalize('flеur café')).toBe('fleur cafe')
  })

  it('без Unicode normalize остаётся прежняя нормализация и исключение не выходит', () => {
    const original = String.prototype.normalize
    let result: string
    try {
      Object.defineProperty(String.prototype, 'normalize', { value: undefined, configurable: true, writable: true })
      result = normalizeQuestAnswer('Łódź Й', 'ru')
    } finally {
      Object.defineProperty(String.prototype, 'normalize', { value: original, configurable: true, writable: true })
    }
    expect(result!).toBe('łódź й')
  })
})
