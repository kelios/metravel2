/**
 * Хвосты общего разбора места и превосходной степени после поезда s29b (#5281, пункты 1, 2, 3, 6, 8).
 *
 * Все правила — в общем модуле `api/aiAssist/`; служба и экран их только потребляют. До правки: «New» первым
 * словом фразы всегда читалось частью названия («New Lisbon quests» Лиссабон не находил); «in the Senate» и «in
 * the Bible» давали сигнал поездки; название в кавычках местом вопроса не было; составное название сверялось по
 * одному слову («Саксонская опера» вместо Саксонской Швейцарии); «Which is shorter…» порядка не задавало.
 */
import { mentionsPlace } from '@/api/aiAssist/placePrepositions'
import { leavesPage } from '@/api/aiAssist/pageSources'
import { matchPlaceSources, mentionsAnyPlace, namesPlaceByCountryName } from '@/api/aiAssist/promptPlace'
import { askedDestinations, askedDestinationWords } from '@/api/aiAssist/questionPlace'
import { detectComparative, detectSuperlative } from '@/api/aiAssist/sourceSuperlative'
import { classifyQuestion, hasTravelSignal } from '@/api/aiAssist/topicGate'
import type { AiSource } from '@/api/aiAssist/types'

const card = (id: string, cities: string[], countries: string[]): AiSource => ({
  type: 'quest',
  source_id: id,
  title: '',
  url: `https://metravel.by/quests/${id}`,
  path: `/quests/${id}`,
  snippet: '',
  score: 1,
  place: { cities, countries },
})

const CATALOG: AiSource[] = [
  card('lisbon', ['Лиссабон', 'Lisbon', 'Lizbona'], ['Португалия']),
  card('newyork', ['Нью-Йорк', 'New York'], ['США']),
  card('york', ['Йорк', 'York'], ['Великобритания']),
  card('auckland', ['Окленд', 'Auckland'], ['Новая Зеландия']),
  card('edinburgh', ['Эдинбург', 'Шотландия', 'Scotland'], ['Великобритания']),
  card('halifax', ['Галифакс', 'Новая Шотландия', 'Nova Scotia', 'New Scotland'], ['Канада']),
]
const found = (question: string): string[] | null => matchPlaceSources(question, CATALOG)?.map((source) => source.source_id).sort() ?? null

describe('п.1: «New» первым словом английской фразы', () => {
  it('обычное слово, когда составного названия с ним нет: место — следующее название', () => {
    expect(found('New Lisbon quests')).toEqual(['lisbon'])
    expect(found('New quests in Lisbon')).toEqual(['lisbon'])
  })

  it('часть названия, когда такое название есть: город, страна, регион', () => {
    expect(found('New York quests')).toEqual(['newyork'])
    expect(found('Quests in New York')).toEqual(['newyork'])
    expect(found('New Zealand quests')).toEqual(['auckland'])
    expect(found('New Scotland quests')).toEqual(['halifax'])
    expect(found('Quests in New Scotland')).toEqual(['halifax'])
  })
})

describe('п.2: учреждение и книга после предлога — не место поездки', () => {
  it.each([
    'Who won the election in the Senate?',
    'What happened in Congress?',
    'What happened in the Parliament?',
    'What does it say in the Bible?',
    'Кто победил на выборах в Сенат?',
    'Хто перамог у Сенаце?',
    'Что написано в Библии?',
    'Что написано в Коране?',
    'Kto wygrał wybory w Sejmie?',
  ])('«%s» — сигнала поездки и места нет', (question) => {
    expect({ question, signal: hasTravelSignal(question), place: mentionsPlace(question), words: askedDestinationWords(question) }).toEqual({ question, signal: false, place: false, words: [] })
  })

  it('без ложного сигнала поездки вопрос о выборах — не по теме', () => {
    expect(classifyQuestion('Who won the election in the Senate?')).toEqual({ offTopic: true, reason: 'politics' })
    expect(classifyQuestion('Kto wygrał wybory w Sejmie?')).toEqual({ offTopic: true, reason: 'politics' })
  })

  it('место с тем же словом остаётся местом: прилагательное, название следом, страна', () => {
    expect(askedDestinationWords('Что посмотреть на Сенатской площади?')).toEqual(['Сенатской'])
    expect(askedDestinationWords('What to see in Senate Square?')).toEqual(['Senate'])
    expect(askedDestinationWords('Что посмотреть в Сенате Берлина?')).toEqual(['Сенате'])
    expect(hasTravelSignal('What to see in Senate Square?')).toBe(true)
    expect(hasTravelSignal('Who won the election in Poland?')).toBe(true)
  })
})

describe('п.2: место, которое начинается со слова праздника', () => {
  it('«Новый Орлеан», «Новый Свет», «Easter Island» — место; «Новый Год» с заглавными — праздник', () => {
    for (const question of ['А в Новый Орлеан?', 'А в Новый Свет?', 'And in Easter Island?']) expect({ question, place: mentionsPlace(question) }).toEqual({ question, place: true })
    for (const question of ['А на Новый Год?', 'А на Новый год?', 'And in Easter?']) expect({ question, place: mentionsPlace(question) }).toEqual({ question, place: false })
  })
})

describe('п.3: название в кавычках и вопрос без заглавных букв', () => {
  it('название в кавычках после предлога места — место вопроса', () => {
    expect(askedDestinationWords('Что посмотреть в «Чешской Швейцарии»?')).toEqual(['Чешской Швейцарии'])
    expect(askedDestinationWords('Квесты в «Саксонской Швейцарии»')).toEqual(['Саксонской Швейцарии'])
  })

  it('сигналом поездки и уходом со страницы название в кавычках не служит — как раньше', () => {
    for (const question of ['Кто победил в «Игре престолов»?', 'Что купить в «Пятёрочке»?']) {
      expect({ question, signal: hasTravelSignal(question), place: mentionsPlace(question), topic: askedDestinations(question, { topic: true }) }).toEqual({ question, signal: false, place: false, topic: [] })
    }
  })

  it('прилагательное от названия перед страной — составное название другого места, с заглавными и строчными', () => {
    for (const question of ['Пеший маршрут в Чешской Швейцарии', 'пеший маршрут в чешской швейцарии', 'Маршрут в Саксонской Швейцарии']) {
      expect({ question, other: namesPlaceByCountryName(question) }).toEqual({ question, other: true })
    }
    for (const question of ['Маршрут в Швейцарии', 'пеший маршрут в швейцарии', 'пеший маршрут в красивой швейцарии', 'агроусадьбы в сельской беларуси']) {
      expect({ question, other: namesPlaceByCountryName(question) }).toEqual({ question, other: false })
    }
  })
})

describe('п.6: составное название места — оба слова', () => {
  it.each([
    ['Что посмотреть в Саксонской Швейцарии?', ['Саксонской Швейцарии']],
    ['Квесты в Карловых Варах', ['Карловых Варах']],
    ['Что посмотреть в Великом Новгороде?', ['Великом Новгороде']],
    ['Что посмотреть в Итальянских Альпах?', ['Итальянских Альпах']],
    // Одно слово, уточнение стороны света и слово со строчной следом — как раньше.
    ['Что посмотреть в Татрах?', ['Татрах']],
    ['Что посмотреть в Нижней Саксонии?', ['Саксонии']],
    ['Что посмотреть в Беловежской пуще?', ['Беловежской']],
  ])('«%s» → %j', (question, expected) => {
    expect(askedDestinationWords(question)).toEqual(expected)
  })

  it.each([
    ['Есть ли в Минске Макдональдс?', ['Минске']],
    ['Где в Гданьске Старый город?', ['Гданьске']],
    ['Что посмотреть в Карелии Рускеала?', ['Карелии']],
    ['Loty z Gdańska Ryanair', ['Gdańska']],
    ['Отель под Минском Раубичи', ['Минском']],
    ['Jak dojechać do Polski Południowej?', ['Polski']],
    ['Подорож у Саксонську Швейцарію', ['Саксонську Швейцарію']],
  ])('«%s» → %j: падеж существительного перед другим названием — не прилагательное', (question, expected) => {
    expect(askedDestinationWords(question)).toEqual(expected)
  })

  it('со страницы места не уводит: слово за городом, «старый» город, страна-прилагательное перед горами', () => {
    expect(leavesPage('Есть ли в Минске Макдональдс?', 'Минск за день: Троицкое предместье')).toBe(false)
    expect(leavesPage('Где поесть в Старом Таллине?', 'Таллин за день: стены и башни')).toBe(false)
    expect(leavesPage('Где поесть в Итальянских Альпах?', 'Доломиты: неделя в Альпах')).toBe(false)
    expect(leavesPage('Что посмотреть в Старых Дорогах?', 'Минск: дороги и парковки')).toBe(true)
  })

  const OPERA = 'Квест по Дрездену: шествие князей. Саксонская государственная опера и Цвингер. До Швейцарии далеко'
  const BASTEI = 'Зимний Дрезден и Бастай: скалы Бастай в Саксонской Швейцарии'

  it('в тексте ищутся оба слова вплотную, каждое в любом падеже', () => {
    expect(mentionsAnyPlace(['Саксонской Швейцарии'], OPERA)).toBe(false)
    expect(mentionsAnyPlace(['Саксонской Швейцарии'], BASTEI)).toBe(true)
    expect(mentionsAnyPlace(['Саксонской Швейцарии'], 'Саксонскую Швейцарию видно с моста')).toBe(true)
    expect(mentionsAnyPlace(['Карловых Варах'], 'Квест по Карловым Варам: источники')).toBe(true)
    expect(mentionsAnyPlace(['Великом Новгороде'], 'Великий Новгород за два дня')).toBe(true)
    expect(mentionsAnyPlace(['Великом Новгороде'], 'великий князь и Новгород')).toBe(false)
  })

  it('белорусский вопрос находит то же место в русском тексте: страна во втором слове сверяется по таблице стран', () => {
    expect(mentionsAnyPlace(['Саксонскай Швейцарыі'], BASTEI)).toBe(true)
    expect(mentionsAnyPlace(['Саксонскай Швейцарыі'], OPERA)).toBe(false)
    // Предел, как и до правки: украинское написание прилагательного («Саксонській») в русском тексте не узнаётся.
    expect(mentionsAnyPlace(['Саксонській'], BASTEI)).toBe(false)
    expect(mentionsAnyPlace(['Саксонській Швейцарії'], BASTEI)).toBe(false)
  })

  it('одно слово сверяется как раньше — оно и находило «Саксонскую оперу»', () => {
    expect(mentionsAnyPlace(['Саксонской'], OPERA)).toBe(true)
    expect(mentionsAnyPlace(['Татрах'], 'Морское око в Татрах')).toBe(true)
  })
})

describe('п.8: сравнительная степень в вопросе о квестах', () => {
  it.each([
    ['Which is shorter — the Lisbon quest or the Porto quest?', { field: 'duration_min', order: 'asc' }],
    ['Which is shorter, the Lisbon quest or the Porto one?', { field: 'duration_min', order: 'asc' }],
    ['Какой квест короче — по Лиссабону или по Порту?', { field: 'duration_min', order: 'asc' }],
    ['Які квэст карацейшы — па Лісабоне ці па Порту?', { field: 'duration_min', order: 'asc' }],
    ['Який квест коротший — у Лісабоні чи в Порту?', { field: 'duration_min', order: 'asc' }],
    ['Który quest jest krótszy — po Lizbonie czy po Porto?', { field: 'duration_min', order: 'asc' }],
    ['Which quest is longer, Lisbon or Porto?', { field: 'duration_min', order: 'desc' }],
    ['Какой из квестов длиннее?', { field: 'duration_min', order: 'desc' }],
    ['Is the Lisbon quest easier than the Porto one?', { field: 'difficulty', order: 'asc' }],
    ['Which quest is harder?', { field: 'difficulty', order: 'desc' }],
  ])('«%s» → %j; превосходной степенью вопрос не считается', (question, expected) => {
    expect({ question, comparative: detectComparative(question), superlative: detectSuperlative(question) }).toEqual({ question, comparative: expected, superlative: null })
  })

  it('«no longer», вопрос не о квесте и вводное «короче» сравнением не считаются', () => {
    for (const question of ['Is the quest no longer available?', 'Quest w Krakowie nie dłuższy niż 2 godziny', 'Quest not longer than 2 hours', 'Shorter route to Minsk', 'Короче, какой квест выбрать?', 'Какие квесты есть в Минске?']) {
      expect({ question, comparative: detectComparative(question) }).toEqual({ question, comparative: null })
    }
  })
})
