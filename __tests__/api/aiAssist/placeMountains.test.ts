/**
 * Общий разбор места: название-прилагательное во множественном числе, прилагательное страны перед названием и
 * написания горных систем на языках сайта (#4207).
 */
import type { AiSource } from '@/api/aiAssist/contract'
import { COUNTRY_ADJECTIVES, COUNTRY_NAMES } from '@/api/aiAssist/placeCountries'
import { matchPlaceSources, mentionsAnyPlace, placeCountryAdjectives } from '@/api/aiAssist/promptPlace'

const source = (id: string, cities: string[], countries: string[] = []): AiSource => ({
  id,
  type: 'travel',
  title: id,
  url: `https://metravel.by/travels/${id}`,
  path: `/travels/${id}`,
  snippet: '',
  score: 1,
  place: { cities, countries },
})
const ids = (found: readonly AiSource[] | null): string[] | null => found?.map((item) => item.id) ?? null
const STRICT = { strict: true, lowercase: true, countryForms: false } as const

describe('название-прилагательное во множественном числе (#4207)', () => {
  const sources = [
    source('rocky', ['Скалистые', 'Скалістыя', 'Скелясті', 'Skaliste', 'Rocky']),
    source('ore', ['Рудные', 'Рудныя', 'Рудні', 'Rudawy', 'Ore']),
    source('high', ['Высокие', 'Татры']),
    source('alps', ['Альпы']),
  ]
  const match = (question: string) => ids(matchPlaceSources(question, sources, ['cities'], STRICT))

  it.each([
    'Пеший маршрут в Скалистых горах',
    'Пешы маршрут у Скалістых гарах',
    'Піший маршрут у Скелястих горах',
    'Szlak pieszy w Górach Skalistych',
    'Поход по Скалистым горам',
    'Маршрут между Скалистыми горами и океаном',
    'Паход Скалістымі гарамі на захад',
  ])('«%s» называет Скалистые горы', (question) => {
    expect(match(question)).toEqual(['rocky'])
  })

  it('«в Рудных горах» — Рудные горы на RU, BE и UK', () => {
    for (const question of ['Пеший маршрут в Рудных горах', 'Пешы маршрут у Рудных гарах', 'Піший маршрут у Рудних горах']) {
      expect({ question, found: match(question) }).toEqual({ question, found: ['ore'] })
    }
  })

  it('со строчной буквы прилагательное — обычное слово', () => {
    for (const question of ['Пеший маршрут в высоких горах', 'Пеший маршрут по высоким горам', 'пеший маршрут в скалистых горах', 'Маршрут по рудным местам', 'Szlak w skalistych górach', 'Szlak po skalistym terenie']) {
      expect({ question, found: match(question) }).toEqual({ question, found: null })
    }
  })

  it('заглавная в начале фразы — правило письма, а не название', () => {
    expect(match('Высоких гор хочется. Что посоветуете?')).toBeNull()
    expect(match('Скалистых берегов много. Куда пойти?')).toBeNull()
  })

  it('основа обязана совпасть целиком: похожее слово — не форма названия', () => {
    // «Скалистовых», «Рудничных» — другие слова; «Альпийских» — не «Альпы».
    for (const question of ['Маршрут у Скалистовых озёр', 'Маршрут у Рудничных посёлков', 'Маршрут среди Альпийских лугов']) {
      expect({ question, found: match(question) }).toEqual({ question, found: null })
    }
  })

  it('обычные падежные формы названия читаются как раньше', () => {
    expect(match('Пеший маршрут в Альпах')).toEqual(['alps'])
    expect(match('Пеший маршрут в Высоких Татрах')).toEqual(['high'])
  })
})

describe('прилагательное страны перед названием места (#4207)', () => {
  it.each<[string, string[]]>([
    ['Пеший маршрут в Итальянских Альпах', ['IT']],
    ['Пеший маршрут в итальянских Альпах', ['IT']],
    ['Пешы маршрут у Італьянскіх Альпах', ['IT']],
    ['Піший маршрут в Італійських Альпах', ['IT']],
    ['Szlak pieszy we Włoskich Alpach', ['IT']],
    ['Szlak pieszy w Alpach Włoskich', ['IT']],
    ['A hiking trail in the Italian Alps', ['IT']],
    ['Пеший маршрут в Швейцарских Альпах', ['CH']],
    ['Пеший маршрут в Немецких Альпах', ['DE']],
    ['Пеший маршрут в Германских Альпах', ['DE']],
    ['Маршрут в Словацких Татрах', ['SK']],
    ['Szlak w Tatrach Polskich', ['PL']],
    ['A hike in the Polish Tatras', ['PL']],
    ['A hike in the German Alps', ['DE']],
    ['Маршрут в Украинских Карпатах', ['UA']],
    ['Маршрут у Румунських Карпатах', ['RO']],
    ['Маршрут в Перуанских Андах', ['PE']],
    ['пеший маршрут в итальянских альпах', ['IT']],
  ])('«%s» → %j', (question, codes) => {
    expect(placeCountryAdjectives(question).codes).toEqual(codes)
  })

  it('отдаёт и сами прилагательные — без них вопрос называет место целиком', () => {
    expect(placeCountryAdjectives('Пеший маршрут в Итальянских Альпах')).toEqual({ codes: ['IT'], words: ['итальянских'] })
    expect(placeCountryAdjectives('Szlak pieszy w Alpach Włoskich')).toEqual({ codes: ['IT'], words: ['włoskich'] })
  })

  it.each([
    // Название-страна после прилагательного — составное название, а не страна в стране.
    'Пеший маршрут в Чешской Швейцарии',
    // Прилагательное не от страны таблицы.
    'Пеший маршрут в Баварских Альпах',
    'Пеший маршрут в Саксонской Швейцарии',
    // Прилагательное страны стоит не у названия.
    'Итальянские рестораны и пеший маршрут в Альпах',
    'Пеший маршрут в Альпах, итальянская кухня по дороге',
    'Польский маршрут в Татрах',
    'A Swiss hiking trail',
    // Страна названа сама — её называет `namedCountryCodes`.
    'Пеший маршрут в Альпах в Италии',
    'Szlaki Polski w Tatrach',
  ])('«%s» страной место не уточняет', (question) => {
    expect(placeCountryAdjectives(question)).toEqual({ codes: [], words: [] })
  })

  it('таблица прилагательных: коды из таблицы стран, каждая запись узнаётся перед названием', () => {
    for (const [code, forms] of Object.entries(COUNTRY_ADJECTIVES)) {
      expect({ code, known: code in COUNTRY_NAMES }).toEqual({ code, known: true })
      for (const form of forms.split(' ')) {
        // Кириллица и польский («-sk», «-ck») — основа: к ней приставляется окончание множественного числа.
        const word = /\p{Script=Cyrillic}/u.test(form) ? `${form}их` : /[sc]k$/u.test(form) ? `${form}ich` : form
        const capital = word[0].toUpperCase() + word.slice(1)
        expect({ form, codes: placeCountryAdjectives(`Маршрут ${capital} Альпах`).codes }).toEqual({ form, codes: [code] })
      }
    }
  })
})

describe('горная система в тексте статьи — на языке вопроса (#4207)', () => {
  const TATRAS = ['Зелёное плесо в Высоких Татрах: поход к озеру', 'Долина Костелиска: маршрут по Татрам за день', 'Морское око в мае: озеро в Татрах, Польша']

  it.each(['Tatras', 'Tatrach', 'Tatry', 'Татрах', 'Татри'])('«%s» находит русский текст о Татрах', (name) => {
    for (const text of TATRAS) expect({ name, text, mentions: mentionsAnyPlace([name], text) }).toEqual({ name, text, mentions: true })
  })

  it('остальные системы с материалом сайта — так же', () => {
    expect(mentionsAnyPlace(['Beskids'], 'Малый Бескидский маршрут: три дня в Бескидах')).toBe(true)
    expect(mentionsAnyPlace(['Beskidach'], 'Три дня в Бескидах')).toBe(true)
    expect(mentionsAnyPlace(['Dolomites'], 'Поход в Доломитах: Тре Чиме')).toBe(true)
    expect(mentionsAnyPlace(['Alps'], 'Неделя в Альпах на машине')).toBe(true)
    expect(mentionsAnyPlace(['Carpathians'], 'Поход по Карпатам')).toBe(true)
    expect(mentionsAnyPlace(['Sudetes'], 'Маршрут в Судетах')).toBe(true)
  })

  it('место, на которое только смотрят, и чужой текст упоминанием не считаются', () => {
    expect(mentionsAnyPlace(['Tatras'], 'С вершины открывается панорама Татр')).toBe(false)
    expect(mentionsAnyPlace(['Tatras'], 'Гора Турбач в Горце')).toBe(false)
    expect(mentionsAnyPlace(['Alps'], 'Альпийская деревня у озера')).toBe(false)
    expect(mentionsAnyPlace(['Beskids'], 'Поход в Татрах')).toBe(false)
  })
})
