/**
 * Название места из нескольких слов и английский артикль в общем разборе места (#4205, #4206).
 *
 * До правки «в Новой Зеландии» читалось как «в Зеландии» (датский остров), «в Новой Шотландии» — как «в
 * Шотландии», «в саксонской швейцарии» строчными местом не было вовсе, а «in the Pamirs» место теряло из-за
 * артикля. Здесь — правила разбора на RU/BE/UK/PL/EN: что называет страну целиком, что — другое место, какие
 * польские формы узнаются и что остаётся как было.
 */
import { mentionsPlace } from '@/api/aiAssist/placePrepositions'
import { matchPlaceSources, mentionsAnyPlace, namedCountryCodes, namedRegion } from '@/api/aiAssist/promptPlace'
import { askedDestinations, askedDestinationWords } from '@/api/aiAssist/questionPlace'
import { hasTravelSignal } from '@/api/aiAssist/topicGate'
import type { AiSource } from '@/api/aiAssist/types'

const card = (id: string, cities: string[], countries: string[], type: AiSource['type'] = 'quest', title = '', snippet = ''): AiSource => ({
  type,
  source_id: id,
  title,
  url: `https://metravel.by/${type}s/${id}`,
  path: `/${type}s/${id}`,
  snippet,
  score: 1,
  place: { cities, countries },
})

const CATALOG: AiSource[] = [
  card('auckland', ['Окленд', 'Auckland'], ['Новая Зеландия']),
  card('copenhagen', ['Копенгаген', 'Зеландия', 'Зеландыя', 'Зеландія', 'Zelandia', 'Zealand'], ['Дания']),
  card('halifax', ['Галифакс', 'Новая Шотландия', 'Новая Шатландыя', 'Нова Шотландія', 'Nowa Szkocja', 'Nova Scotia'], ['Канада']),
  card('edinburgh', ['Эдинбург', 'Шотландия', 'Шатландыя', 'Шотландія', 'Szkocja', 'Scotland'], ['Великобритания']),
  card('bastei', ['Саксонская Швейцария', 'Саксонская Швейцарыя', 'Саксонська Швейцарія', 'Saska Szwajcaria', 'Saxon Switzerland', 'Саксония', 'Saksonia'], ['Германия']),
  card('zurich', ['Цюрих', 'Zurych', 'Zurich'], ['Швейцария']),
  card('kaliningrad', ['Калининград', 'Kaliningrad'], ['Россия']),
  card('almaty', ['Алматы', 'Almaty'], ['Казахстан']),
  card('prague', ['Прага', 'Praga', 'Prague'], ['Чехия']),
  card('szklarska', ['Szklarska Poręba'], ['Польша']),
  card('krakow', ['Краков', 'Kraków'], ['Польша']),
  card('valletta', ['Валлетта', 'Valletta'], ['Мальта']),
  card('capetown', ['Кейптаун', 'Cape Town'], ['ЮАР']),
  card('novisad', ['Нови-Сад', 'Novi Sad'], ['Сербия']),
  card('toronto', ['Торонто', 'Toronto'], ['Канада']),
  card('belgrade', ['Белград', 'Belgrad'], ['Сербия']),
  card('wisla', ['Wisła'], ['Польша']),
  card('nowogrodek', ['Новогрудок', 'Nowogródek'], ['Беларусь']),
]
const found = (question: string, options: { strict?: boolean; lowercase?: boolean } = {}): string[] | null =>
  matchPlaceSources(question, CATALOG, undefined, options)?.map((source) => source.source_id) ?? null

describe('страна, названная несколькими словами, читается целиком (#4205)', () => {
  it.each([
    ['RU', 'Что посмотреть в Новой Зеландии?'],
    ['RU', 'Новая Зеландия: что посмотреть'],
    ['BE', 'Што паглядзець у Новай Зеландыі?'],
    ['UK', 'Що подивитися в Новій Зеландії?'],
    ['PL', 'Co zobaczyć w Nowej Zelandii?'],
    ['EN', 'What to see in New Zealand?'],
    ['RU', 'что посмотреть в новой зеландии'],
    ['EN', 'what to see in new zealand'],
  ])('%s: «%s» — Новая Зеландия, а не датская Зеландия', (_lang, question) => {
    expect(namedCountryCodes(question)).toEqual(['NZ'])
    expect(found(question)).toEqual(['auckland'])
    expect(found(question, { strict: true, lowercase: true })).toEqual(['auckland'])
  })

  it('слово без «новой» по-прежнему называет остров: «в Зеландии» — не Новая Зеландия', () => {
    expect(namedCountryCodes('Что посмотреть в Зеландии?')).toEqual([])
    expect(found('Что посмотреть в Зеландии?')).toEqual(['copenhagen'])
    expect(found('Co zobaczyć na Zelandii w Danii?')).toEqual(['copenhagen'])
  })

  it.each([
    ['RU', 'Что посмотреть в Южной Африке?'],
    ['BE', 'Што паглядзець у Паўднёвай Афрыцы?'],
    ['UK', 'Що подивитися в Південній Африці?'],
    ['PL', 'Co zobaczyć w Południowej Afryce?'],
    ['EN', 'What to see in South Africa?'],
  ])('%s: «%s» — страна ЮАР, а не юг части света', (_lang, question) => {
    expect(namedCountryCodes(question)).toEqual(['ZA'])
    expect(namedRegion(question)).toBeNull()
    expect(found(question)).toEqual(['capetown'])
  })

  it('сторона части света остаётся стороной: «на юге Африки», «в Южной Америке»', () => {
    expect(namedCountryCodes('Куда поехать на юге Африки?')).toEqual([])
    expect(namedRegion('Пеший маршрут в Южной Америке')).not.toBeNull()
    expect(namedCountryCodes('Пеший маршрут в Южной Америке')).toEqual([])
  })

  it.each([
    ['in the United States', 'US'],
    ['in the United Kingdom', 'GB'],
    ['in the Czech Republic', 'CZ'],
    ['в Объединённых Арабских Эмиратах', 'AE'],
    ['Маршрут по Боснии и Герцеговине', 'BA'],
    ['в Шри-Ланке', 'LK'],
  ])('запись таблицы из нескольких слов: «%s» — %s', (question, code) => {
    expect(namedCountryCodes(question)).toEqual([code])
  })

  it('слова записи в разных фразах страну не называют', () => {
    expect(namedCountryCodes('Что нового? Зеландия зимой красива')).toEqual([])
  })
})

describe('«новое» название — другое место (#4205)', () => {
  it.each([
    ['RU', 'Что посмотреть в Новой Шотландии?'],
    ['BE', 'Што паглядзець у Новай Шатландыі?'],
    ['UK', 'Що подивитися в Новій Шотландії?'],
    ['PL', 'Co zobaczyć w Nowej Szkocji?'],
    ['RU', 'что посмотреть в новой шотландии'],
  ])('%s: «%s» — Новая Шотландия, а не Шотландия', (_lang, question) => {
    expect(found(question)).toEqual(['halifax'])
  })

  it('«новое» место, которого в каталоге нет, материалов Шотландии не получает', () => {
    const scotland = CATALOG.filter((source) => source.source_id !== 'halifax')
    const of = (question: string): string[] | null => matchPlaceSources(question, scotland)?.map((source) => source.source_id) ?? null
    // `null` — карточек названного места нет: вызывающий не получает карточек Шотландии.
    expect(of('Что посмотреть в Новой Шотландии?')).toBeNull()
    expect(of('What to see in New Scotland?')).toBeNull()
    expect(of('Co zobaczyć w Nowej Szkocji?')).toBeNull()
    expect(of('Что посмотреть в Шотландии?')).toEqual(['edinburgh'])
  })

  it('само слово места и слово «новый» в другой роли читаются как раньше', () => {
    expect(found('Что посмотреть в Шотландии?')).toEqual(['halifax', 'edinburgh'])
    expect(found('Что нового в Шотландии?')).toEqual(['halifax', 'edinburgh'])
    expect(found('Новый маршрут по Шотландии')).toEqual(['halifax', 'edinburgh'])
    expect(found('что нового в шотландии')).toEqual(['halifax', 'edinburgh'])
    // Прилагательное со строчной при заглавных в вопросе — обычное слово: «в новой Польше» — Польша.
    expect(namedCountryCodes('Что изменилось в новой Польше?')).toEqual(['PL'])
    expect(namedCountryCodes('Журнал «Новая Польша»')).toEqual([])
  })

  it('город, который лишь начинается на «нов-», уточнением не считается: Новара, Новка', () => {
    const places = [card('novara', ['Новара', 'Novara'], ['Италия']), card('novka', ['Новка'], ['Беларусь']), card('sacz', ['Новый Сонч', 'Nowy Sącz'], ['Польша'])]
    const of = (question: string): string[] | null => matchPlaceSources(question, places)?.map((source) => source.source_id) ?? null
    expect(of('Что посмотреть в Новаре?')).toEqual(['novara'])
    expect(of('Квест в Новке')).toEqual(['novka'])
    expect(of('Что посмотреть в Новом Сонче?')).toEqual(['sacz'])
    expect(of('Co zobaczyć w Nowym Sączu?')).toEqual(['sacz'])
  })

  it('название через дефис: «в Нови-Саде» — город, слово «новый» само местом не служит', () => {
    expect(found('Что посмотреть в Нови-Саде?')).toEqual(['novisad'])
    expect(askedDestinations('Пеший маршрут в Новой Зеландии')).toEqual([{ word: 'Зеландии', origin: false, qualifier: 'new' }])
  })
})

describe('составное название в вопросе без заглавных букв (#4205)', () => {
  it.each([
    ['RU', 'что посмотреть в саксонской швейцарии'],
    ['BE', 'што паглядзець у саксонскай швейцарыі'],
    ['UK', 'що подивитися в саксонській швейцарії'],
    ['PL', 'co zobaczyć w saskiej szwajcarii'],
    ['EN', 'what to see in saxon switzerland'],
  ])('%s: «%s» — Саксонская Швейцария, а не страна', (_lang, question) => {
    expect(found(question, { strict: true, lowercase: true })).toEqual(['bastei'])
  })

  it('прилагательное со строчной страну не отнимает: «в красивой швейцарии» — Швейцария', () => {
    expect(namedCountryCodes('что посмотреть в красивой швейцарии')).toEqual(['CH'])
    expect(namedCountryCodes('Что посмотреть в красивой Швейцарии?')).toEqual(['CH'])
    expect(namedCountryCodes('што паглядзець у прыгожай швейцарыі')).toEqual(['CH'])
    expect(namedCountryCodes('що подивитися в красивій швейцарії')).toEqual(['CH'])
  })

  it('слово после прилагательного — не место, пока оно не страна и не составное название карточки', () => {
    const places = [...CATALOG, card('mesto', ['Место'], ['Словакия']), card('strana', ['Страна Басков', 'Страна'], ['Испания'])]
    const of = (question: string): string[] | null => matchPlaceSources(question, places, undefined, { strict: true, lowercase: true })?.map((source) => source.source_id) ?? null
    expect(of('куда сходить в поход по живописным местам')).toBeNull()
    expect(of('маршрут в красивой стране')).toBeNull()
    expect(of('поход по историческим местам')).toBeNull()
  })
})

describe('польские формы названий (#4205, п.3)', () => {
  it('страна перед названием из двух слов сохраняется: «Gdzie w Polsce Szklarska Poręba?»', () => {
    expect(namedCountryCodes('Gdzie w Polsce Szklarska Poręba?')).toEqual(['PL'])
    expect(found('Gdzie w Polsce Szklarska Poręba?')).toEqual(['szklarska'])
    // Прилагательное за названием страны в косвенном падеже по-прежнему её продолжает.
    expect(namedCountryCodes('Co zobaczyć w Szwajcarii Saksońskiej?')).toEqual([])
  })

  it.each([
    ['Co zobaczyć w Królewcu?', 'kaliningrad'],
    ['Wycieczka z Królewca na weekend', 'kaliningrad'],
    ['co zobaczyć w królewcu', 'kaliningrad'],
    ['Co zobaczyć w Ałma-Acie?', 'almaty'],
    ['Co zobaczyć w Pradze?', 'prague'],
    ['Co zobaczyć w Belgradzie?', 'belgrade'],
    ['Co zobaczyć w Nowogródku?', 'nowogrodek'],
    ['Weekend w Wiśle', 'wisla'],
    ['Co zobaczyć w Szwajcarii Saksońskiej?', 'bastei'],
    ['Co zobaczyć w Saskiej Szwajcarii?', 'bastei'],
  ])('«%s» — %s', (question, id) => {
    expect(found(question)).toEqual([id])
  })

  it.each([
    ['Szlaki w Kanadzie', 'CA'],
    ['Wakacje na Malcie', 'MT'],
    ['Weekend w Pradze i w Czechach', 'CZ'],
  ])('страна в местном падеже с чередованием: «%s» — %s', (question, code) => {
    expect(namedCountryCodes(question)).toEqual([code])
  })

  it('то же чередование по-белорусски и по-украински — только сама форма: «у Алма-Аце», «на Мальце», но не «мальцы»', () => {
    expect(found('Што паглядзець у Алма-Аце?')).toEqual(['almaty'])
    expect(found('Што паглядзець у Празе?')).toEqual(['prague'])
    expect(found('Що подивитися у Празі?')).toEqual(['prague'])
    expect(namedCountryCodes('Адпачынак на Мальце')).toEqual(['MT'])
    expect(namedCountryCodes('Мальцы гуляюць у Мінску')).toEqual([])
  })

  it('месяц и обычное слово названием не становятся', () => {
    expect(found('Co zobaczyć w marcu?')).toBeNull()
    expect(namedCountryCodes('Co zobaczyć w marcu?')).toEqual([])
  })
})

describe('название в кавычках с заглавной — упоминание страны (#4205, п.4)', () => {
  it.each([
    ['RU', 'Квест «Тайная Польша»: о чём он?'],
    ['RU', 'Квест „Тайная Польша“ по городам'],
    ['PL', 'Quest „Tajemnicza Polska” — o czym jest?'],
    ['EN', 'The "Secret Poland" quest'],
    ['UK', 'Квест «Таємна Польща»'],
    ['BE', 'Квэст «Таемная Польшча»'],
  ])('%s: «%s» — Польша', (_lang, question) => {
    expect(namedCountryCodes(question)).toEqual(['PL'])
  })

  it('текст карточки с названием в кавычках говорит о стране', () => {
    expect(mentionsAnyPlace(['Польша'], 'Квест «Тайная Польша»: загадки')).toBe(true)
    expect(mentionsAnyPlace(['Польши'], 'Квест „Тайная Польша“ по городам')).toBe(true)
    expect(mentionsAnyPlace(['Poland'], 'The "Secret Poland" quest')).toBe(true)
  })

  it('прилагательное с заглавной в середине фразы по-прежнему называет другое место', () => {
    expect(namedCountryCodes('Едем в Саксонскую Швейцарию')).toEqual([])
    expect(namedCountryCodes('Маршрут по Британской Колумбии')).toEqual([])
  })

  it.each([
    ['RU', 'Заповедник «Саксонская Швейцария»'],
    ['RU', 'Парк «Чешская Швейцария» осенью'],
    ['PL', 'Park „Saska Szwajcaria” jesienią'],
  ])('%s: прилагательное от названия и в кавычках — часть названия: «%s» — не Швейцария', (_lang, question) => {
    expect(namedCountryCodes(question)).toEqual([])
  })

  it('текст карточки с составным названием в кавычках о стране не говорит', () => {
    expect(mentionsAnyPlace(['Швейцария'], 'Заповедник «Саксонская Швейцария»: тропы')).toBe(false)
  })
})

describe('английский артикль перед названием места (#4206)', () => {
  it.each([
    ['A hiking trail in the Pamirs', ['Pamirs']],
    ['A hiking trail in the Caucasus', ['Caucasus']],
    ['A hiking trail in the Narnia', ['Narnia']],
    ['A hike in the Tatras', ['Tatras']],
    ['A trip to the Hague', ['Hague']],
    ['A trip to The Hague', ['Hague']],
    ['From the Alps to the Tatras', ['Alps', 'Tatras']],
  ])('«%s» — место после артикля: %j', (question, words) => {
    expect(askedDestinationWords(question)).toEqual(words)
    expect(mentionsPlace(question)).toBe(true)
  })

  it.each([
    ['A hiking trail in Narnia', ['Narnia']],
    ['A hiking trail in Pamirs', ['Pamirs']],
    ['Пеший маршрут на Памире', ['Памире']],
    ['Szlak pieszy w Pamirze', ['Pamirze']],
  ])('без артикля — как раньше: «%s» — %j', (question, words) => {
    expect(askedDestinationWords(question)).toEqual(words)
  })

  it.each(['A hiking trail in the mountains', 'A hiking trail in the spring', 'A hiking trail for the weekend', 'What is the best trail in the world?', 'In the end we chose a short walk'])(
    'слово со строчной после артикля местом не становится: «%s»',
    (question) => {
      expect(askedDestinations(question)).toEqual([])
    },
  )

  it('артикль не мешает стране и карточке каталога', () => {
    expect(namedCountryCodes('A hiking trail in the Netherlands')).toEqual(['NL'])
    expect(namedCountryCodes('a hiking trail in the netherlands')).toEqual(['NL'])
    expect(found('What to see in the Scotland?')).toEqual(['halifax', 'edinburgh'])
    expect(found('what to see in the scotland', { strict: true, lowercase: true })).toEqual(['halifax', 'edinburgh'])
    expect(found('The Scotland quest')).toEqual(['halifax', 'edinburgh'])
  })

  it('вопрос с местом после артикля — о путешествиях', () => {
    expect(hasTravelSignal('What to see in the Pamirs?')).toBe(true)
  })
})
