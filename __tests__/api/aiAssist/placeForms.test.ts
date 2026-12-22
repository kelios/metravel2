/**
 * Место в тексте карточки — тем же разбором падежной формы, что место вопроса (#3464).
 *
 * До правки `mentionsAnyPlace` сравнивал слова по общему началу: польское «szkołę» («школу») совпадало с
 * «Szkocji», и на «Szlak pieszy w Szkocji» карточками «места» вставали квесты Щучина и Кракова (lv132).
 * Здесь — каждая форма на RU/BE/UK/PL/EN: что считается одним названием, а что — нет; тот же общий разбор
 * для «всего мира», уточнений («Северная», «Нижняя»), сторон Европы и места назначения вопроса.
 */
import { CONTINENT_COUNTRIES, continentOfPoint, EUROPE_SIDES } from '@/api/aiAssist/placeCountries'
import { WORLD_NAMES } from '@/api/aiAssist/placeRegions'
import {
  countryCodeOfNameWord,
  countryCodesOf,
  mentionsAnyPlace,
  namedContinents,
  namedCountryCodes,
  namedRegion,
  qualifierOf,
  sameNameForm,
} from '@/api/aiAssist/promptPlace'
import { askedDestinations, askedDestinationWords, isContinentWord, isOriginPreposition, isWorldWord } from '@/api/aiAssist/questionPlace'
import { namesMonth } from '@/api/aiAssist/questionTime'

const fold = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()

describe('общий разбор места: две формы одного названия (`sameNameForm`)', () => {
  // Форма вопроса — форма текста карточки. Падежи, чередование согласной, беглая гласная, множественное число.
  it.each([
    ['RU', 'Шотландии', 'Шотландия'],
    ['RU', 'Татрах', 'Татры'],
    ['RU', 'Татрах', 'Татр'],
    ['RU', 'Минском', 'Минска'],
    ['RU', 'Гданьске', 'Гданьска'],
    ['RU', 'Гродно', 'Гродна'],
    ['RU', 'Гомеля', 'Гомель'],
    ['RU', 'Глубоком', 'Глубокое'],
    ['RU', 'Корсике', 'Корсику'],
    ['BE', 'Шатландыі', 'Шатландыя'],
    ['BE', 'Брэсце', 'Брэст'],
    ['BE', 'Лідзе', 'Ліда'],
    ['BE', 'Кракаве', 'Кракаў'],
    ['BE', 'Татрах', 'Татры'],
    ['UK', 'Шотландії', 'Шотландія'],
    ['UK', 'Львові', 'Львів'],
    ['UK', 'Відня', 'Відень'],
    ['UK', 'Татрах', 'Татри'],
    ['UK', 'Києва', 'Київ'],
    ['PL', 'Szkocji', 'Szkocja'],
    ['PL', 'Szkocji', 'Szkocję'],
    ['PL', 'Tatrach', 'Tatry'],
    ['PL', 'Krakowie', 'Kraków'],
    ['PL', 'Budapeszcie', 'Budapesztu'],
    ['PL', 'Zakopanego', 'Zakopane'],
    ['PL', 'Korsyce', 'Korsyka'],
    ['PL', 'Poznania', 'Poznań'],
    ['EN', 'Scotland', 'Scotland'],
    ['EN', 'Tatras', 'Tatra'],
    ['EN', 'Alps', 'Alpy'],
  ])('%s: «%s» и «%s» — одно название', (_lang, asked, written) => {
    expect(sameNameForm(fold(asked), fold(written))).toBe(true)
    expect(sameNameForm(fold(written), fold(asked))).toBe(true)
  })

  // Общее начало — не одно название: именно эти пары давали ложное «место» до правки.
  it.each([
    ['PL', 'Szkocji', 'szkołę'],
    ['PL', 'Szkocji', 'szkoły'],
    ['PL', 'Szkocji', 'szkocki'],
    ['RU', 'Кубани', 'Куба'],
    ['RU', 'Кубе', 'Кубань'],
    ['RU', 'Азии', 'азимут'],
    ['RU', 'Альпах', 'альпийский'],
    ['RU', 'Альпах', 'альпинист'],
    ['RU', 'Нарнии', 'Нара'],
    ['BE', 'Лідзе', 'лідар'],
    ['RU', 'Лида', 'Лидия'],
    ['RU', 'Лида', 'Лидии'],
    ['UK', 'Львові', 'львівський'],
    ['EN', 'Alps', 'alpine'],
    ['EN', 'Asia', 'Asiago'],
  ])('%s: «%s» и «%s» — разные слова', (_lang, asked, written) => {
    expect(sameNameForm(fold(asked), fold(written))).toBe(false)
  })
})

describe('упоминание места в тексте карточки (`mentionsAnyPlace`)', () => {
  it('lv132: польское «szkołę» — не «Szkocji»; квесты Щучина и Кракова о Шотландии не говорят', () => {
    const szczuczyn = 'Quest po Szczuczynie: mały Wersal i miasto lotników. Szkołę pijarów zamknięto po powstaniu, a w gmachu urządzono koszary.'
    const krakow = 'Quest rowerowy z Krakowa: Twardowski, Tyniec i biała góra. Mistrz Twardowski prowadził tu niemal szkołę magii.'
    expect(mentionsAnyPlace(['Szkocji'], szczuczyn)).toBe(false)
    expect(mentionsAnyPlace(['Szkocji'], krakow)).toBe(false)
    expect(mentionsAnyPlace(['Szkocji'], 'West Highland Way: pieszo przez Szkocję w sześć dni')).toBe(true)
  })

  it.each([
    ['RU', 'Шотландии', 'Неделя в Шотландии: Эдинбург и Хайленд'],
    ['RU', 'Татрах', 'Тропа идёт по Татрам от Закопане'],
    ['BE', 'Шатландыі', 'Тыдзень у Шатландыі: Эдынбург'],
    ['UK', 'Шотландії', 'Тиждень у Шотландії: Единбург'],
    ['PL', 'Szkocji', 'Tydzień w Szkocji: Edynburg i Highlands'],
    ['PL', 'Tatrach', 'Szlak prowadzi przez Tatry do Morskiego Oka'],
    ['EN', 'Scotland', 'A week in Scotland: Edinburgh and the Highlands'],
  ])('%s: место вопроса «%s» находится в тексте в его падеже', (_lang, asked, text) => {
    expect(mentionsAnyPlace([asked], text)).toBe(true)
  })

  it('«на Кубани» — не Куба, «азимут» — не Азия, прилагательное — не название', () => {
    expect(mentionsAnyPlace(['Кубе'], 'Сплав по рекам на Кубани: маршрут на три дня')).toBe(false)
    expect(mentionsAnyPlace(['Кубани'], 'Гавана и пляжи: неделя на Кубе')).toBe(false)
    expect(mentionsAnyPlace(['Азии'], 'Идём по азимуту через лес')).toBe(false)
    expect(mentionsAnyPlace(['Szkocji'], 'Szkocki zamek na wzgórzu')).toBe(false)
    expect(mentionsAnyPlace(['Альпах'], 'Альпийский луг и альпинисты на привале')).toBe(false)
    // Основа без окончания второй раз окончание не меняет: «Лидия» — не Лида; короткое прилагательное — упоминание.
    expect(mentionsAnyPlace(['Лиде'], 'Лидия рассказывает о Лидии Чарской')).toBe(false)
    expect(mentionsAnyPlace(['Гданьске'], 'Гданьская верфь и Длинный рынок')).toBe(true)
    // Страна сверяется по названиям таблицы: «по-польски» упоминанием Польши не становится.
    expect(mentionsAnyPlace(['Polsce'], 'Rozmawiamy po polsku i po angielsku')).toBe(false)
    expect(mentionsAnyPlace(['Polsce'], 'Trasa przez Polskę i Słowację')).toBe(true)
  })

  it('короткое название засчитывается только словом с заглавной буквы: «мира» в тексте — не Мир', () => {
    expect(mentionsAnyPlace(['Мире'], 'Лучшие замки мира и Европы')).toBe(false)
    expect(mentionsAnyPlace(['Мире'], 'Замок в Мире и дворец в Несвиже')).toBe(true)
    expect(mentionsAnyPlace(['Риге'], 'Старый город Риги за день')).toBe(true)
  })
})

describe('слова, которые место не называют', () => {
  it('«весь мир» — закрытый список форм; «Миргород» и «Светлогорск» миром не считаются', () => {
    for (const word of ['мире', 'мира', 'свеце', 'світі', 'swiecie', 'swiata', 'world']) expect({ word, world: isWorldWord(word) }).toEqual({ word, world: true })
    for (const word of ['миргороде', 'мирном', 'светлогорске', 'светлана', 'worldwide', 'swietokrzyskie']) expect({ word, world: isWorldWord(word) }).toEqual({ word, world: false })
    expect(WORLD_NAMES.length).toBeGreaterThanOrEqual(5)
  })

  it('«в Asiago» — город, а не Азия: окончание прилагательного к названию на «-а» не приставляется', () => {
    expect(isContinentWord('asiago')).toBe(false)
    expect(isContinentWord('азиям')).toBe(false)
    expect(namedContinents('Пеший маршрут в Asiago')).toBeNull()
    expect(namedContinents('A hiking trail near Asiago')).toBeNull()
    // Формы названий-прилагательных не сломаны: «Zakopane — z Zakopanego», «Глубокое — в Глубоком».
    expect(sameNameForm('zakopanego', 'zakopane')).toBe(true)
    expect(sameNameForm('глубоком', 'глубокое')).toBe(true)
  })

  it.each(['March', 'June', 'May', 'August', 'Январе', 'Styczniu', 'Winter'])('месяц и сезон после предлога места — не место: «%s»', (word) => {
    expect(namesMonth(word)).toBe(true)
  })

  it.each(['Marche', 'Мариуполе', 'Майорке', 'Augustowie', 'Гродно'])('название, похожее на месяц, местом остаётся: «%s»', (word) => {
    expect(namesMonth(word)).toBe(false)
  })
})

describe('уточнение перед названием и сторона части света', () => {
  it.each([
    ['RU', 'Северной', 'north'],
    ['RU', 'Южная', 'south'],
    ['RU', 'Восточной', 'east'],
    ['RU', 'Западные', 'west'],
    ['RU', 'Центральной', 'central'],
    ['RU', 'Нижней', 'lower'],
    ['RU', 'Верхняя', 'upper'],
    ['BE', 'Паўночнай', 'north'],
    ['BE', 'Паўднёвай', 'south'],
    ['BE', 'Усходняй', 'east'],
    ['BE', 'Заходняй', 'west'],
    ['BE', 'Ніжняй', 'lower'],
    ['UK', 'Північній', 'north'],
    ['UK', 'Південній', 'south'],
    ['UK', 'Східній', 'east'],
    ['UK', 'Західній', 'west'],
    ['PL', 'Północnej', 'north'],
    ['PL', 'Południowej', 'south'],
    ['PL', 'Wschodniej', 'east'],
    ['PL', 'Zachodniej', 'west'],
    ['PL', 'Dolnej', 'lower'],
    ['PL', 'Górny', 'upper'],
    ['EN', 'Northern', 'north'],
    ['EN', 'South', 'south'],
    ['EN', 'Eastern', 'east'],
    ['EN', 'Western', 'west'],
    ['EN', 'Lower', 'lower'],
    ['EN', 'Upper', 'upper'],
  ])('%s: «%s» — уточнение %s', (_lang, word, qualifier) => {
    expect(qualifierOf(word)).toBe(qualifier)
  })

  it('слово с тем же началом уточнением не считается', () => {
    for (const word of ['Northumberland', 'Southampton', 'Easter', 'Westfalen', 'Северск', 'Нижний', 'Dolnośląskie'].filter((name) => name !== 'Нижний')) expect({ word, qualifier: qualifierOf(word) }).toEqual({ word, qualifier: null })
    // «Нижний» — уточнение («Нижний Новгород»), оно и читается уточнением.
    expect(qualifierOf('Нижний')).toBe('lower')
  })

  it('стороны Европы делят страны Европы таблицы без остатка и повторов', () => {
    const sided = Object.values(EUROPE_SIDES).flat()
    expect([...sided].sort()).toEqual([...CONTINENT_COUNTRIES.europe].sort())
    expect(new Set(sided).size).toBe(sided.length)
  })

  it.each([
    ['RU', 'Пеший маршрут в Северной Европе', EUROPE_SIDES.north],
    ['RU', 'пеший маршрут в северной европе', EUROPE_SIDES.north],
    ['BE', 'Пешы маршрут у Паўднёвай Еўропе', EUROPE_SIDES.south],
    ['UK', 'Піший маршрут у Східній Європі', EUROPE_SIDES.east],
    ['PL', 'Szlak pieszy w Europie Północnej', EUROPE_SIDES.north],
    ['PL', 'Szlak pieszy w Europie Zachodniej', EUROPE_SIDES.west],
    ['EN', 'A hiking trail in Northern Europe', EUROPE_SIDES.north],
    ['EN', 'A hiking trail in Eastern Europe', EUROPE_SIDES.east],
  ])('%s: «%s» — Европа и страны названной стороны', (_lang, query, codes) => {
    expect(namedRegion(query)).toEqual({ continents: ['europe'], codes })
  })

  it('сторона, которой таблица не знает, — пустой список стран; без стороны — вся часть света', () => {
    expect(namedRegion('Пеший маршрут в Центральной Европе')).toEqual({ continents: ['europe'], codes: [] })
    expect(namedRegion('Пеший маршрут в Юго-Восточной Азии')).toEqual({ continents: ['asia'], codes: [] })
    expect(namedRegion('Пеший маршрут в Европе')).toEqual({ continents: ['europe'], codes: null })
    // У Америки «Северная» и «Южная» — сами части света, как раньше.
    expect(namedRegion('Пеший маршрут в Южной Америке')).toEqual({ continents: ['south-america'], codes: null })
    expect(namedRegion('Пеший маршрут в Нарнии')).toBeNull()
  })
})

describe('часть света по точке маршрута (`continentOfPoint`)', () => {
  it.each([
    ['Sultans Trail, середина в Сербии', 43.63, 21.31, 'europe'],
    ['GR R1, Реюньон', -21.11, 55.43, 'africa'],
    ['GR G1, Гваделупа', 16.13, -61.72, 'north-america'],
    ['West Highland Way', 56.4, -4.7, 'europe'],
    ['Лаугавегур, Исландия', 63.9, -19.2, 'europe'],
    ['Arctic Circle Trail, Гренландия', 66.9, -51.5, 'north-america'],
    ['Annapurna Circuit', 28.56, 84.22, 'asia'],
    ['Israel National Trail', 31.72, 35.06, 'asia'],
    ['Байкал', 53.5, 108.0, 'asia'],
    ['Otter Trail, ЮАР', -34.0, 23.6, 'africa'],
    ['Тубкаль, Марокко', 31.06, -7.92, 'africa'],
    ['Kepler Track', -45.39, 167.53, 'oceania'],
    ['Appalachian Trail', 38.74, -78.3, 'north-america'],
    ['Santa Cruz Trek, Перу', -8.9, -77.6, 'south-america'],
  ])('%s — %s', (_name, lat, lng, continent) => {
    expect(continentOfPoint(lat as number, lng as number)).toBe(continent)
  })

  it.each([
    ['GR 131, Канары', 28.3, -16.6],
    ['Мадейра', 32.75, -17.0],
    ['Ликийская тропа, Турция', 36.4, 29.8],
    ['Кавказ, Грузия', 42.7, 44.6],
    ['Калалау, Гавайи', 22.2, -159.6],
    ['Крит', 35.2, 24.5],
  ])('%s — спорная полоса: решает страна', (_name, lat, lng) => {
    expect(continentOfPoint(lat as number, lng as number)).toBeNull()
  })

  it('без точки части света нет', () => {
    expect(continentOfPoint(undefined, undefined)).toBeNull()
    expect(continentOfPoint(Number.NaN, 10)).toBeNull()
  })
})

describe('страны: название целиком и место отправления', () => {
  it('значение, совпавшее с таблицей целиком, на слова не раскладывается: Тайвань — не Китай', () => {
    expect(countryCodesOf(['Республіка Китай'])).toEqual(['TW'])
    expect(countryCodesOf(['Republika Chińska'])).toEqual(['TW'])
    expect(countryCodesOf(['Китайская Республика (Тайвань)', 'Тайвань', 'Республіка Китай', 'Republika Chińska', 'Taiwan'])).toEqual(['TW'])
    expect(countryCodesOf(['Китай', 'Китайська Народна Республіка', "People's Republic of China"])).toEqual(['CN'])
    // Несколько стран в одном значении раскладываются по частям, как раньше.
    expect(countryCodesOf(['Польша, Словакия'])).toEqual(['PL', 'SK'])
    expect(countryCodesOf(['Bosnia and Herzegovina'])).toEqual(['BA'])
  })

  it('слово названия страны, образованное от другой страны, узнаётся и прилагательным', () => {
    expect(countryCodeOfNameWord('китаиская')).toBe('CN')
    expect(countryCodeOfNameWord('chinska')).toBe('CN')
    expect(countryCodeOfNameWord('китаи')).toBe('CN')
    expect(countryCodeOfNameWord('таивань')).toBe('TW')
    expect(countryCodeOfNameWord('республика')).toBeNull()
  })

  it.each([
    ['RU', 'Пеший маршрут из Польши в Альпы'],
    ['BE', 'Пешы маршрут з Польшчы ў Альпы'],
    ['UK', 'Піший маршрут із Польщі в Альпи'],
    ['PL', 'Szlak pieszy z Polski w Alpy'],
    ['EN', 'A hiking trail from Poland to the Alps'],
  ])('%s: страна после предлога «откуда» — место отправления, а не место вопроса', (_lang, query) => {
    expect(namedCountryCodes(query)).toEqual(['PL'])
    expect(namedCountryCodes(query, { origins: false })).toEqual([])
  })

  it('предлог «откуда» узнаётся в любом регистре', () => {
    for (const word of ['из', 'Из', 'з', 'from', 'From', 'z', 'od']) expect(isOriginPreposition(word)).toBe(true)
    for (const word of ['в', 'до', 'in', 'to', 'na']) expect(isOriginPreposition(word)).toBe(false)
  })
})

describe('место назначения вопроса — один разбор для сайта и маршрутов мира (`askedDestinations`)', () => {
  it.each([
    ['RU', 'Пеший маршрут в Шотландии', ['Шотландии']],
    ['BE', 'Пешы маршрут у Шатландыі', ['Шатландыі']],
    ['UK', 'Піший маршрут у Шотландії', ['Шотландії']],
    ['PL', 'Szlak pieszy w Szkocji', ['Szkocji']],
    ['EN', 'A hiking trail in Scotland', ['Scotland']],
    ['RU', 'Сплав на Кубани', ['Кубани']],
    ['PL', 'Weekend na Mazurach', ['Mazurach']],
  ])('%s: «%s» — %j', (_lang, query, words) => {
    expect(askedDestinationWords(query)).toEqual(words)
  })

  it.each([
    'A hiking trail under 100 km in March',
    'Which hiking trail can I walk in 4 days in June?',
    'Пеший маршрут в Европе до 100 км',
    'Szlak pieszy w Azji',
    'Best hiking trail in the World',
    'Пеший маршрут в Северной Европе',
    'A hiking trail in Northern Europe',
    'Куда поехать на Рождество?',
    'Куда поехать на выходные?',
  ])('месяц, часть света, «весь мир», праздник и время местом не становятся: «%s»', (query) => {
    expect(askedDestinations(query)).toEqual([])
  })

  it('«в Миргороде» и «в Светлогорске» — места; до правки начало слова читало их как «в мире»', () => {
    expect(askedDestinationWords('Пеший маршрут в Миргороде')).toEqual(['Миргороде'])
    expect(askedDestinationWords('Пеший маршрут в Светлогорске')).toEqual(['Светлогорске'])
  })

  it('уточнение заменяется названием за ним; место отправления помечено', () => {
    expect(askedDestinations('Пеший маршрут в Нижней Саксонии')).toEqual([{ word: 'Саксонии', origin: false, qualifier: 'lower' }])
    expect(askedDestinations('A hiking trail in Lower Saxony')).toEqual([{ word: 'Saxony', origin: false, qualifier: 'lower' }])
    expect(askedDestinations('Пеший маршрут из Польши в Нарнию')).toEqual([
      { word: 'Польши', origin: true, qualifier: null },
      { word: 'Нарнию', origin: false, qualifier: null },
    ])
    // Уточнение без названия за ним местом не считается.
    expect(askedDestinations('Едем в Северной части страны')).toEqual([])
  })
})
