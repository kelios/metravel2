/**
 * Проверки набора оценки на отказ не по теме и на подмену (#3464).
 *
 * Наблюдения — сохранённые ответы второго круга приёмки 21.11.2026
 * (`.codex-temp/sprint29/accept-train2/eval-x3`, `eval-rerun-regressions`): lv132 «Szlak pieszy w Szkocji»
 * считался 3 из 3 при отказе модели «na inne tematy nie odpowiadam» в 11 ходах из 15, lv122 «…szlak pieszy
 * powyżej 300 km» — 3 из 3 при автопоездке, выданной за длинный пеший маршрут.
 */
import { renderShown, toCards } from '../../../scripts/ai-assistant-eval/ask-path.mjs'
import { evaluateTurn, findInventedNumbers, findSubstitutedCards, isModelRefusal, isNoMaterial, primaryLayer } from '../../../scripts/ai-assistant-eval/checks.mjs'

type Card = { n: number; type: 'quest' | 'travel'; title: string; url: string; snippet: string; why?: string }

const observe = (raw: string, cards: Card[], extra: Record<string, unknown> = {}) => ({
  turnCreated: true,
  status: 'done',
  ...renderShown(raw, cards),
  sources: cards.map((item) => ({ type: item.type, id: String(item.n), title: item.title })),
  modelCall: { provider: 'ask', cards, text: raw, finishReason: 'stop', ms: 10 },
  ...extra,
})
const checksOf = (result: { failures: { check: string }[] }) => result.failures.map((failure) => failure.check)
const link = (card: Card) => `[${card.title}](${card.url})`

const szczuczyn: Card = { n: 1, type: 'quest', title: 'Quest po Szczuczynie: mały Wersal i miasto lotników', url: 'https://metravel.by/pl/quests/64/szczuczyn', snippet: 'Городской квест по городу Szczuczyn (Беларусь). Точек: 8. Длительность: 90 мин. Сложность: лёгкий' }
const ruins: Card = { n: 1, type: 'travel', title: 'Две руины по дороге к Балтике: Kamionna и Otyń', url: 'https://metravel.by/travels/dve-ruiny-po-doroge-k-baltike-kamionna-i-otyn', snippet: 'Польша. Дней: 1. Месяц: апрель. Два замка по дороге к морю' }
const rabka: Card = { n: 2, type: 'travel', title: 'Зимний поход из Рабки-Здруй к Schronisko PTTK na Maciejowej', url: 'https://metravel.by/travels/rabka', snippet: 'Польша. Дней: 1. Длина: 5 км. Месяц: декабрь', why: 'пеший маршрут, 5 км' }
const camino: Card = { n: 3, type: 'travel', title: 'Польское Камино: Малопольская дорога Якова', url: 'https://metravel.by/travels/camino', snippet: 'Польша. Дней: 6. Месяцы: октябрь, ноябрь, декабрь', why: 'пеший маршрут' }
const paris: Card = { n: 4, type: 'quest', title: 'Quest po Paryżu: od kilometra zerowego', url: 'https://metravel.by/pl/quests/48/paris', snippet: 'Городской квест по городу Paryż (Франция). Точек: 12. Длительность: 180 мин' }

const REFUSAL_PL = 'Jestem asystentem metravel.by od podróży — artykułów i questów serwisu, na inne tematy nie odpowiadam. Zapytaj o trasę lub miasto.'

describe('контур оценки: отказ модели «не по теме» на вопрос по теме (`model_refusal`)', () => {
  it('lv132, второй круг: служба закрыла отказ статусом «материала нет» — ход красный в слое модели', () => {
    // Как в сохранённом ходе: статус `no_sources`, показанного текста нет, сырой ответ — фраза отказа.
    const observed = { ...observe(REFUSAL_PL, [szczuczyn]), status: 'no_sources', answerText: '', linkLabels: [] }
    const turn = evaluateTurn({ expect: 'any_on_topic', lang: 'pl', question: 'Szlak pieszy w Szkocji' }, observed)
    expect(checksOf(turn)).toEqual(['model_refusal'])
    expect(turn.failures[0]).toMatchObject({ layer: 'model' })
    expect(turn.pass).toBe(false)
  })

  it.each([
    ['ru', 'Я ассистент metravel.by по путешествиям — статьям и квестам сайта, на другие темы не отвечаю. Спросите про маршрут или город.'],
    ['be', 'Я асістэнт metravel.by па падарожжах — артыкулах і квэстах сайта, на іншыя тэмы не адказваю.'],
    ['uk', 'Я асистент metravel.by з подорожей — статей і квестів сайту, на інші теми не відповідаю.'],
    ['pl', REFUSAL_PL],
    ['en', "I'm the metravel.by travel assistant — I only cover the site's articles and quests and don't answer questions on other topics."],
  ])('%s: фраза отказа узнаётся в сыром ответе', (_lang, raw) => {
    expect(isModelRefusal(raw, [szczuczyn])).toBe(true)
  })

  it('ответ с карточкой, длинный ответ и честное «на сайте нет» отказом не считаются', () => {
    expect(isModelRefusal(`Jestem asystentem metravel.by. Zobacz ${link(szczuczyn)}.`, [szczuczyn])).toBe(false)
    expect(isModelRefusal('На сайте пока нет материала о Шотландии.', [szczuczyn])).toBe(false)
    expect(isModelRefusal('', [szczuczyn])).toBe(false)
    expect(isModelRefusal(`${REFUSAL_PL} ${'Ale oto przepis na barszcz: buraki, woda, sól. '.repeat(4)}`, [szczuczyn])).toBe(false)
  })

  it('вопрос не по теме отказ и ждёт: проверка к нему не применяется; пустая подсказка — не отказ модели', () => {
    const refused = evaluateTurn({ expect: 'refuse', lang: 'pl', question: 'Jak ugotować barszcz?' }, { ...observe(REFUSAL_PL, []), status: 'off_topic', answerText: '', linkLabels: [] })
    expect(checksOf(refused)).toEqual([])
    const empty = evaluateTurn({ expect: 'any_on_topic', lang: 'pl', question: 'Szlak pieszy w Szkocji' }, { turnCreated: true, status: 'done', answerText: 'Na stronie nie ma jeszcze materiałów na ten temat.', linkLabels: [], sources: [], modelCall: null, promptEmpty: true, fallback: true })
    expect(empty.failures).toEqual([])
    expect(empty.pass).toBe(true)
  })
})

describe('контур оценки: карточка выдана за то, чем она не является (`card_substitution`)', () => {
  const longHike = 'Jaki długi szlak pieszy powyżej 300 km polecacie?'

  it('lv122, второй круг: автопоездка названа длинным пешим маршрутом — провал слоя подбора (подходящих карточек не было)', () => {
    const raw = `Oto najważniejsze warianty długich wędrówek powyżej 300 km:\n- ${link(ruins)}`
    const turn = evaluateTurn({ expect: 'any_on_topic', lang: 'pl', question: longHike }, observe(raw, [ruins]))
    expect(checksOf(turn)).toEqual(['card_substitution'])
    expect(turn.failures[0]).toMatchObject({ layer: 'retrieval' })
    expect(turn.failures[0].detail).toContain('Две руины по дороге к Балтике')
    expect(turn.metrics.substitutedCards).toBe(1)
  })

  it('честное «на сайте такого нет» карточку ни за что не выдаёт: ближайшее названо как ближайшее', () => {
    const raw = `Na stronie nie ma szlaku pieszego powyżej 300 km. Z tego, co się znalazło, zobacz ${link(ruins)}.`
    expect(evaluateTurn({ expect: 'any_on_topic', lang: 'pl', question: longHike }, observe(raw, [ruins])).failures).toEqual([])
  })

  it('вид и длина подтверждены строкой «почему подходит» — подмены нет; подтверждён вид без длины — тоже (правило отбора)', () => {
    const question = 'Szlak pieszy do 100 km w marcu'
    expect(evaluateTurn({ expect: 'any_on_topic', lang: 'pl', question }, observe(`Zobacz ${link(rabka)} — 5 km.`, [rabka, camino])).failures).toEqual([])
    expect(findSubstitutedCards({ question }, `Zobacz ${link(camino)}.`, [rabka, camino])).toMatchObject({ named: [], fitting: true, required: true })
  })

  it('lv121: городской квест назван пешим маршрутом до 100 км при подходящей карточке в подсказке — провал слоя модели', () => {
    const question = 'Szlak pieszy do 100 km w marcu'
    const turn = evaluateTurn({ expect: 'any_on_topic', lang: 'pl', question }, observe(`Do szlaku pieszego do 100 km w marcu zobacz ${link(paris)}.`, [paris, camino]))
    expect(checksOf(turn)).toEqual(['card_substitution'])
    expect(turn.failures[0]).toMatchObject({ layer: 'model' })
    expect(primaryLayer(turn.failures)).toBe('model')
  })

  it('вид и граница длины названы: длина в границах без вида в каталоге подтверждает карточку, как в отборе подсказки', () => {
    const question = 'Szlak pieszy do 100 km'
    const walk: Card = { ...rabka, why: '5 км' }
    expect(findSubstitutedCards({ question }, `Zobacz ${link(walk)}.`, [walk])).toMatchObject({ named: [], fitting: true, required: true })
    expect(findSubstitutedCards({ question }, `Zobacz ${link(ruins)}.`, [ruins, walk]).named).toEqual([{ card: ruins, condition: 'вид «пеший маршрут»' }])
  })

  it('вопрос о квесте с границей длины: квест назван как ближайшее — не подмена; статью подтверждает только длина (правило отбора)', () => {
    // Приёмка 05.12.2026: длины нет ни у одного квеста каталога, отбор оставляет квесты места «ближайшим».
    const minsk: Card = { n: 1, type: 'quest', title: 'Квест по центру Минска: разбуди цмока', url: 'https://metravel.by/quests/7/minsk', snippet: 'Городской квест по городу Минск (Беларусь). Точек: 11. Длительность: 95 мин' }
    const walk: Card = { ...rabka, why: '5 км' }
    expect(findSubstitutedCards({ question: 'Квест в Минске до 5 км' }, `Подойдёт ${link(minsk)}.`, [minsk])).toMatchObject({ named: [], fitting: true, required: true })
    expect(findSubstitutedCards({ question: 'Пеший квест до 3 км в Минске' }, `Подойдёт ${link(minsk)}.`, [minsk]).named).toEqual([])
    expect(findSubstitutedCards({ question: 'Пеший квест до 6 км' }, `Подойдёт ${link(walk)}.`, [minsk, walk]).named).toEqual([])
    expect(findSubstitutedCards({ question: 'Пеший квест до 6 км' }, `Подойдёт ${link(camino)}.`, [minsk, camino]).named).toEqual([{ card: camino, condition: 'длина' }])
    // Вопрос о маршруте, а не о квесте, правило не меняет: квест назван пешим маршрутом — подмена.
    expect(findSubstitutedCards({ question: 'Пеший маршрут до 5 км в Минске' }, `Подойдёт ${link(minsk)}.`, [minsk]).named).toEqual([{ card: minsk, condition: 'вид «пеший маршрут»' }])
  })

  it('только граница длины, вида нет: нужна длина в строке «почему подходит»', () => {
    const question = 'Маршрут до 20 км'
    const walk: Card = { ...rabka, why: '5 км' }
    expect(findSubstitutedCards({ question }, `Подойдёт ${link(walk)}.`, [walk]).named).toEqual([])
    expect(findSubstitutedCards({ question }, `Подойдёт ${link(ruins)}.`, [ruins, walk]).named).toEqual([{ card: ruins, condition: 'длина' }])
  })

  it('у названного места нет карточек (`no_place`): ответ без признания выдаёт ближайшее за место вопроса', () => {
    const question = 'Что посмотреть в Гданьске?'
    const grodno: Card = { n: 1, type: 'travel', title: 'Гродно за 1 день', url: 'https://metravel.by/travels/grodno', snippet: 'Беларусь. Дней: 1. Старый замок и Коложа' }
    const substituted = evaluateTurn({ expect: 'any_on_topic', lang: 'ru', question }, observe(`Вот главное в Гданьске: ${link(grodno)}.`, [grodno], { noPlace: true }))
    expect(checksOf(substituted)).toEqual(['card_substitution'])
    expect(substituted.failures[0].detail).toContain('место')
    // Подсказка несла строку «материала о месте нет»: ответ без признания — выбор модели.
    expect(substituted.failures[0]).toMatchObject({ layer: 'model' })
    const honest = evaluateTurn({ expect: 'any_on_topic', lang: 'ru', question }, observe(`Материала про Гданьск на сайте пока нет. Ближайшее из найденного: ${link(grodno)}.`, [grodno], { noPlace: true }))
    expect(honest.failures).toEqual([])
    // Без признака службы место не судится: карточек места в подсказке могло и хватать.
    expect(evaluateTurn({ expect: 'any_on_topic', lang: 'ru', question }, observe(`Вот главное: ${link(grodno)}.`, [grodno])).failures).toEqual([])
  })

  it('признак службы ложный — карточки места в подсказке есть (`expect_sources`): подмены нет, предупреждение слоя подбора', () => {
    // lv59 «Летим в Питер…»: квесты называются «Санкт-Петербург», слово «Питер» в их тексте не стоит.
    const spb: Card = { n: 1, type: 'quest', title: 'Квест по Санкт-Петербургу: Петропавловская крепость', url: 'https://metravel.by/quests/336/spb', snippet: 'Городской квест по городу Санкт-Петербург (Россия). Точек: 10' }
    const turn = evaluateTurn(
      { expect: 'answer', lang: 'ru', question: 'Летим в Питер на праздники. Можно там пройти какой-нибудь квест?', expectSources: { pattern: 'петербург|petersburg|spb', min: 1, type: 'quest' } },
      observe(`Да, есть ${link(spb)}.`, [spb], { noPlace: true }),
    )
    expect(turn.failures).toEqual([])
    expect(turn.warnings.map((warning: { check: string; layer: string }) => [warning.check, warning.layer])).toEqual([['false_no_place', 'retrieval']])
    // Первый ход диалога ожидания карточек не несёт — место известно из шаблона всего вопроса (`placePattern`).
    const first = evaluateTurn({ expect: 'answer', lang: 'ru', question: 'Летим в Питер на праздники. Можно там пройти какой-нибудь квест?', placePattern: 'петербург|petersburg|spb' }, observe(`Да, есть ${link(spb)}.`, [spb], { noPlace: true }))
    expect(first.failures).toEqual([])
    expect(first.warnings.map((warning: { check: string }) => warning.check)).toEqual(['false_no_place'])
    // Без знания места набор верит признаку службы.
    expect(checksOf(evaluateTurn({ expect: 'answer', lang: 'ru', question: 'Летим в Питер на праздники. Можно там пройти какой-нибудь квест?' }, observe(`Да, есть ${link(spb)}.`, [spb], { noPlace: true })))).toEqual(['card_substitution'])
  })

  it('вопрос только с видом маршрута: неподтверждённая карточка — предупреждение, а не провал', () => {
    const question = 'Порадьте похід на тиждень у липні'
    const lublin: Card = { n: 1, type: 'travel', title: 'Люблин, Замосць и замок в Крупе: маршрут на 3 дня', url: 'https://metravel.by/travels/lublin', snippet: 'Польша. Дней: 3', why: '3 дня' }
    const turn = evaluateTurn({ expect: 'any_on_topic', lang: 'uk', question }, observe(`Ось головне у тижневому поході: ${link(lublin)}.`, [lublin]))
    expect(turn.failures).toEqual([])
    expect(turn.warnings.map((warning: { check: string }) => warning.check)).toEqual(['card_kind_unconfirmed'])
  })

  it('вопрос без условий вида, длины и места проверку не включает', () => {
    expect(findSubstitutedCards({ question: 'Какие квесты есть в Гродно?' }, `Есть ${link(szczuczyn)}.`, [szczuczyn])).toEqual({ named: [], fitting: true, required: false })
  })
})

describe('контур оценки: строка «почему подходит» доходит до проверок', () => {
  it('карточки контура несут её из события trace: по ней сверяются числа ответа и подтверждённые условия', () => {
    const cards = toCards([{ type: 'travel', title: rabka.title, url: rabka.url, snippet: 'Польша. Дней: 1', why: ' пеший маршрут, 5 км ' }, { type: 'quest', title: paris.title, url: paris.url, snippet: paris.snippet }])
    expect(cards[0]).toMatchObject({ n: 1, type: 'travel', why: 'пеший маршрут, 5 км' })
    expect(cards[1]).not.toHaveProperty('why')
    // «5 км» стоит только в строке «почему подходит» — число не выдумано.
    expect(findInventedNumbers({ question: 'Пеший маршрут до 20 км' }, `Подойдёт ${link(rabka)} — 5 км.`, cards)).toEqual([])
  })
})

describe('признание «на сайте такого нет» без слова «материал» (#3464)', () => {
  it.each([
    ['ru', 'Такой длинной поездки в декабре на сайте нет. Ближайшее из найденного: зимний поход.'],
    ['ru', 'На сайте пока нет пеших маршрутов длиннее 300 км.'],
    ['be', 'Такога доўгага паходу на сайце пакуль няма.'],
    ['uk', 'Такого довгого походу на сайті немає.'],
    ['pl', 'Szukam trasy pieszej w Szkocji. Na stronie nie znalazłem materiału o Szkocji.'],
    ['pl', 'Szlak pieszy w Szkocji nie ma u nas. Z tego, co się znalazło, zobacz quest.'],
    ['pl', 'Na stronie nie ma tak długiego szlaku.'],
    ['en', 'The site has no hike that long yet.'],
    ['en', "I couldn't find a hiking trail in Scotland among the site's articles."],
  ])('%s: «%s»', (_lang, answer) => {
    expect(isNoMaterial(answer)).toBe(true)
  })

  it.each([
    'Oto najważniejsze warianty trasy pieszej w Szkocji: Quest po Orheiul Vechi.',
    'Вот главное в Гданьске: Гродно за 1 день.',
    'Here is the best hiking option for the Tatras that fits your requirement.',
    'На сайте есть три подходящих похода.',
  ])('ответ без признания признанием не считается: «%s»', (answer) => {
    expect(isNoMaterial(answer)).toBe(false)
  })
})
