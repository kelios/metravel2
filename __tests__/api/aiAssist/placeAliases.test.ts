/**
 * Вторые и составные названия мест в общем разборе места (#3683).
 *
 * До правки «Летим в Питер…» при квестах Санкт-Петербурга в подборе давал признак «материала о месте нет»
 * (lv59): «Питер» — не падежная форма названия каталога. А «в Саксонской Швейцарии» читалось как «в
 * Швейцарии»: совпадение по одному слову побеждало составное название, и ответом шли маршруты Швейцарии.
 * Здесь — оба правила на RU/BE/UK/PL/EN: что называет то же место, что — другое, и что остаётся как было.
 */
import { PLACE_NAME_GROUPS } from '@/api/aiAssist/placeAliases'
import { COUNTRY_NAMES } from '@/api/aiAssist/placeCountries'
import { matchPlaceSources, mentionsAnyPlace, namedCountryCodes, namesCompound } from '@/api/aiAssist/promptPlace'
import type { AiSource } from '@/api/aiAssist/types'
import { arrangeSources } from '@/scripts/ai-assist/sourceSelection'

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

// Написания городов — как в карточках квестов индекса содержимого (все локали сайта).
const CATALOG: AiSource[] = [
  card('spb', ['Санкт-Петербург', 'Санкт-Пецярбург', 'Saint Petersburg', 'Petersburg'], ['Россия'], 'quest', 'Квест по Санкт-Петербургу: хранители города'),
  card('grodno', ['Гродно', 'Гродна', 'Grodno'], ['Беларусь']),
  card('minsk', ['Минск', 'Мінск', 'Мінськ', 'Mińsk', 'Minsk'], ['Беларусь']),
  card('vilnius', ['Вильнюс', 'Вільня', 'Вільнюс', 'Wilno', 'Vilnius'], ['Литва']),
  card('kaliningrad', ['Калининград', 'Калінінград', 'Kaliningrad'], ['Россия']),
  card('almaty', ['Алматы', 'Алмати', 'Ałmaty', 'Almaty'], ['Казахстан']),
  card('astana', ['Астана', 'Astana'], ['Казахстан']),
  card('mogilev', ['Могилёв', 'Магілёў', 'Могильов', 'Mohylew', 'Mogilev'], ['Беларусь']),
  card('krakow', ['Краков', 'Кракаў', 'Краків', 'Kraków'], ['Польша']),
  card('cologne', ['Кёльн', 'Кельн', 'Kolonia', 'Cologne'], ['Германия']),
  card('karlovy', ['Карловы Вары', 'Карлавы Вары', 'Karlovy Vary'], ['Чехия']),
  card('zurich', ['Цюрих', 'Zurich'], ['Швейцария']),
  card('lucerne', [], ['Швейцария'], 'travel', 'Люцерн за день', 'Швейцария зимой: озеро и мост Капелльбрюкке.'),
  card('bastei', [], ['Германия'], 'travel', 'Зимний Дрезден и Бастай', 'Из Дрездена едем в Саксонскую Швейцарию: мост Бастай и скалы над Эльбой.'),
]
const found = (question: string, options: { strict?: boolean } = {}): string[] | null => matchPlaceSources(question, CATALOG, undefined, options)?.map((source) => source.source_id) ?? null

describe('второе название места — то же место каталога (#3683, п.1)', () => {
  it.each([
    ['RU', 'Летим в Питер на праздники. Можно там пройти какой-нибудь квест?', 'spb'],
    ['RU', 'Квесты в Питере на выходные', 'spb'],
    ['RU', 'Что посмотреть в СПб?', 'spb'],
    ['RU', 'квесты в спб', 'spb'],
    ['RU', 'Есть квест по Ленинграду?', 'spb'],
    ['BE', 'Ці ёсць квэст у Піцеры?', 'spb'],
    ['UK', 'Чи є квест у Пітері?', 'spb'],
    ['EN', 'Any quests in Piter?', 'spb'],
    ['RU', 'Квест в Кёнигсберге', 'kaliningrad'],
    ['PL', 'Czy jest quest Królewiec?', 'kaliningrad'],
    ['EN', 'A quest in Königsberg', 'kaliningrad'],
    ['RU', 'Квест в Вильно', 'vilnius'],
    ['EN', 'Quests in Vilna', 'vilnius'],
    ['BE', 'Квэсты ў Менску', 'minsk'],
    ['BE', 'Квэст у Горадні', 'grodno'],
    ['EN', 'Is there a quest in Hrodna?', 'grodno'],
    ['EN', 'Quests in Mahilyow', 'mogilev'],
    ['EN', 'A quest in Cracow', 'krakow'],
    ['EN', 'A quest in Köln', 'cologne'],
    ['RU', 'Квест в Алма-Ате', 'almaty'],
    ['PL', 'Czy jest quest Ałma-Ata?', 'almaty'],
    ['EN', 'Quests in Alma-Ata', 'almaty'],
    ['RU', 'Квест в Нур-Султане', 'astana'],
  ])('%s: «%s» — карточки места «%s»', (_lang, question, id) => {
    expect(found(question)).toEqual([id])
  })

  it('строгий поиск по всему каталогу узнаёт второе название по заглавной букве; со строчной — нет', () => {
    expect(found('Летим в Питер на праздники', { strict: true })).toEqual(['spb'])
    expect(found('Квест в Алма-Ате', { strict: true })).toEqual(['almaty'])
    expect(found('квесты в питере', { strict: true })).toBeNull()
  })

  it('место отправления и спутник читаются как у названия каталога', () => {
    // «Из Питера в Гродно» — место вопроса Гродно; названо одно место отправления — оно и есть место.
    expect(found('Едем из Питера в Гродно')).toEqual(['grodno'])
    expect(found('Куда съездить из Питера?')).toEqual(['spb'])
    // «С Питером» — спутник, а не город.
    expect(found('Еду с Питером в Минск')).toEqual(['minsk'])
  })

  it('слова, которых в словаре нет, местом не становятся', () => {
    for (const question of ['Питерские квесты зимой', 'Квест про алмазы', 'Нужен султан на квест', 'Квест по Горькому', 'Квест в Нижнем']) expect({ question, found: found(question) }).toEqual({ question, found: null })
  })

  it('текст карточки и место вопроса сходятся через словарь в обе стороны', () => {
    expect(mentionsAnyPlace(['Питер'], 'Квест по Санкт-Петербургу: хранители города')).toBe(true)
    expect(mentionsAnyPlace(['Петербурге'], 'Питер за два дня: что успеть')).toBe(true)
    expect(mentionsAnyPlace(['Hrodna'], 'Гродно за выходные')).toBe(true)
    // Место вопроса читается первым словом после предлога: «в Алма-Ату» — «Алма».
    expect(mentionsAnyPlace(['Алма'], 'Квест по Алматы: яблоки и горы')).toBe(true)
    expect(mentionsAnyPlace(['Питер'], 'Квест по Минску: Верхний город')).toBe(false)
    // Короткое второе название в тексте — только заглавными: «спб» строчными в тексте — не упоминание.
    expect(mentionsAnyPlace(['Петербург'], 'Выходные в СПб')).toBe(true)
  })

  it('lv59: квесты места стоят в подборе — признака «материала о месте нет» нет', () => {
    const sources = [CATALOG[0], card('potsdam', [], ['Германия'], 'travel', 'Потсдам на пять дней', 'Сан-Суси и мост Глинике'), card('beijing', ['Пекин'], ['Китай']), CATALOG[2]]
    const arranged = arrangeSources('Летим в Питер на праздники. Можно там пройти какой-нибудь квест?', sources)
    expect(arranged.noPlace).toBe(false)
    expect(arranged.sources.filter((source) => source.group === 'match').map((source) => source.source_id)).toEqual(['spb'])
    // Именованный вид маршрута при втором названии места: ярус сайта не пустеет из-за «неизвестного» места.
    expect(arrangeSources('Пеший квест в Питере', sources).noPlace).toBe(false)
  })

  it('словарь: группы не пересекаются, написания не повторяют страну и не короче трёх букв', () => {
    const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase()
    const countries = new Set(Object.values(COUNTRY_NAMES).flat().map(fold))
    const seen = new Map<string, number>()
    PLACE_NAME_GROUPS.forEach((group, at) => {
      expect(group.length).toBeGreaterThanOrEqual(2)
      for (const name of new Set(group.map(fold))) {
        expect({ name, country: countries.has(name), short: name.length < 3 }).toEqual({ name, country: false, short: false })
        expect({ name, group: seen.get(name) ?? at }).toEqual({ name, group: at })
        seen.set(name, at)
      }
    })
  })
})

describe('составное название побеждает совпадение по одному слову (#3683, п.2)', () => {
  it.each([
    ['RU', 'Пеший маршрут в Саксонской Швейцарии'],
    ['RU', 'Что посмотреть в Саксонской Швейцарии?'],
    ['RU', 'Саксонская Швейцария зимой'],
  ])('%s: «%s» — статья о Саксонской Швейцарии, а не карточки Швейцарии', (_lang, question) => {
    expect(found(question)).toEqual(['bastei'])
  })

  // Текст статьи — русский: по слову другого языка он не сверяется (как и до правки), но карточки Швейцарии
  // составное название не получает ни на одном языке.
  it.each([
    ['BE', 'Што паглядзець у Саксонскай Швейцарыі?'],
    ['UK', 'Що подивитися в Саксонській Швейцарії?'],
    ['PL', 'Co zobaczyć w Szwajcarii Saksońskiej?'],
  ])('%s: «%s» — не карточки Швейцарии', (_lang, question) => {
    expect(found(question)).toBeNull()
  })

  it('страна без прилагательного остаётся страной; статья о месте с её именем к ней не относится', () => {
    expect(found('Что посмотреть в Швейцарии?')).toEqual(['zurich', 'lucerne'])
    expect(found('Швейцария зимой')).toEqual(['zurich', 'lucerne'])
    expect(mentionsAnyPlace(['Швейцарии'], 'Из Дрездена едем в Саксонскую Швейцарию: мост Бастай.')).toBe(false)
    expect(mentionsAnyPlace(['Szwajcarii'], 'Szwajcaria Saksońska jest piękna jesienią.')).toBe(false)
    expect(mentionsAnyPlace(['Швейцарии'], 'Саксонская Швейцария красива, но настоящая Швейцария дороже.')).toBe(true)
    // Уточнение и общее слово название не меняют: «Северная Швейцария» — Швейцария.
    expect(mentionsAnyPlace(['Швейцарии'], 'В Северной Швейцарии холодно.')).toBe(true)
    expect(mentionsAnyPlace(['Саксонской'], 'Из Дрездена едем в Саксонскую Швейцарию.')).toBe(true)
  })

  it('составное название, которого карточки не знают, страной не становится', () => {
    for (const question of ['Пеший маршрут в Чешской Швейцарии', 'Квесты в Британской Колумбии']) expect({ question, found: found(question) }).toEqual({ question, found: null })
  })

  it.each([
    ['в Саксонской Швейцарии', []],
    ['у Саксонскай Швейцарыі', []],
    ['в Саксонській Швейцарії', []],
    ['w Szwajcarii Saksońskiej', []],
    ['в Чешской Швейцарии', []],
    ['в Британской Колумбии', []],
    ['в Экваториальной Гвинее', []],
    ['в Швейцарии', ['CH']],
    ['Швейцария зимой', ['CH']],
    // Первое слово фразы и английское слово без окончаний — только кандидаты: решает газеттир (`namesCompound`).
    ['Саксонская Швейцария зимой', ['CH']],
    ['in Saxon Switzerland', ['CH']],
    // Своё прилагательное страны, уточнение и общее слово страну не отменяют.
    ['в Объединённых Арабских Эмиратах', ['AE']],
    ['в Южной Корее', ['KR']],
    ['в Республике Беларусь', ['BY']],
    ['из Польши в Германию', ['PL', 'DE']],
    // Прилагательное от страны пишут со строчной — название оно не меняет.
    ['в польских Татрах и в Словакии', ['SK']],
  ])('страна вопроса: «%s» — %j', (question, codes) => {
    expect(namedCountryCodes(question)).toEqual(codes)
  })

  it('слова места карточки составляют название вопроса целиком (`namesCompound`)', () => {
    const saxon = ['Саксонская', 'Швейцария', 'Saxon', 'Switzerland', 'Szwajcaria', 'Saksońska']
    for (const question of ['Пеший маршрут в Саксонской Швейцарии', 'Саксонская Швейцария: пеший маршрут', 'Hiking in Saxon Switzerland', 'Szlak pieszy w Szwajcarii Saksońskiej', 'Szlak w Saksońskiej Szwajcarii']) {
      expect({ question, whole: namesCompound(question, saxon) }).toEqual({ question, whole: true })
    }
    for (const question of ['Пеший маршрут в Швейцарии', 'Пеший маршрут в Чешской Швейцарии', 'Hiking in Switzerland', 'Пеший маршрут в Саксонии и Швейцарии']) {
      expect({ question, whole: namesCompound(question, saxon) }).toEqual({ question, whole: false })
    }
    expect(namesCompound('Пеший маршрут в Высоких Татрах', ['Высокие', 'Татры', 'Tatry', 'Wysokie'])).toBe(true)
    expect(namesCompound('Пеший маршрут в Высоких Татрах', ['Татры', 'Tatry'])).toBe(false)
  })

  it('соседние названия двух мест и составные названия городов читаются как раньше', () => {
    expect(found('Квесты Минск Беларусь')).toEqual(['minsk'])
    expect(found('Гродно Беларусь квест')).toEqual(['grodno'])
    expect(found('Квест в Карловых Варах')).toEqual(['karlovy'])
    expect(found('Квесты в Беларуси Гродно')).toEqual(['grodno'])
    // Первое слово фразы с заглавной — правило письма: «Зимняя Швейцария» — Швейцария.
    expect(found('Зимняя Швейцария: что посмотреть')).toEqual(['zurich', 'lucerne'])
  })

  it('своё прилагательное страны карточки страны не отнимает: «в Арабских Эмиратах» — ОАЭ', () => {
    const emirates = [card('dubai', ['Дубай'], ['ОАЭ']), card('winter', [], [], 'travel', 'Зима в Арабских Эмиратах', 'Пустыня и море')]
    const of = (question: string): string[] | null => matchPlaceSources(question, emirates)?.map((source) => source.source_id) ?? null
    expect(of('Квест в Арабских Эмиратах')).toEqual(['dubai', 'winter'])
    expect(of('Квест в Объединённых Арабских Эмиратах')).toEqual(['dubai', 'winter'])
    expect(of('Що подивитися в Об’єднаних Арабських Еміратах?')).toEqual(['dubai'])
    expect(of('Co zobaczyć w Zjednoczonych Emiratach Arabskich?')).toEqual(['dubai'])
    expect(mentionsAnyPlace(['ОАЭ'], 'Отдых в Арабских Эмиратах')).toBe(true)
    expect(mentionsAnyPlace(['Emiraty'], 'Zima w Emiratach Arabskich')).toBe(true)
  })
})
