/**
 * Хвосты проверок набора оценки после поезда v10 (#4208, пункты 6–8).
 *
 * Наблюдения — сохранённые ходы приёмок: `.codex-temp/sprint29/train-v10/accept-select/eval-x3` (13.12.2026:
 * lv37, lv53, lv109, lv138) и `.codex-temp/sprint29/train-place/accept-final-x3` (lv60, ход 1, повтор 3).
 */
import { renderShown } from '../../../scripts/ai-assistant-eval/ask-path.mjs'
import { evaluateTurn, findGuardDefects, findInventedNumbers, findSubstitutedCards, isNoMaterial } from '../../../scripts/ai-assistant-eval/checks.mjs'

type Card = { n: number; type: 'quest' | 'travel'; title: string; url: string; snippet: string; why?: string; group?: string }
type Listed = { type: string; id: string; title: string; group?: string }

const observe = (raw: string, cards: Card[], extra: Record<string, unknown> = {}) => ({
  turnCreated: true,
  status: 'done',
  ...renderShown(raw, cards),
  sources: cards.map((item): Listed => ({ type: item.type, id: String(item.n), title: item.title })),
  modelCall: { provider: 'ask', cards, text: raw, finishReason: 'stop', ms: 10 },
  ...extra,
})
const checksOf = (result: { failures: { check: string }[] }) => result.failures.map((failure) => failure.check)
const warningsOf = (result: { warnings: { check: string }[] }) => result.warnings.map((warning) => warning.check)
const link = (card: Card) => `[${card.title}](${card.url})`

const lisbon: Card = { n: 1, type: 'quest', title: 'Lisbon quest: a city born from ruins', url: 'https://metravel.by/en/quests/47/lisbon-terramoto', snippet: 'Городской квест по городу Lisbon (Португалия). Точек: 9. Длительность: 170 мин. Сложность: средний.' }
const porto: Card = { n: 2, type: 'quest', title: 'Porto quest: wine that does not grow in the city', url: 'https://metravel.by/en/quests/48/porto-port-wine', snippet: 'Городской квест по городу Porto (Португалия). Точек: 9. Длительность: 150 мин. Сложность: лёгкий.' }
const coast: Card = { n: 3, type: 'travel', title: 'Португальский путь вдоль побережья: наш Camino', url: 'https://metravel.by/travels/camino-portugues', snippet: 'Испания, Португалия. Дней: 11. Месяц: апрель.' }

describe('вердикт сравнения — проверка `wrong_comparison` слоя модели (#4208, lv37)', () => {
  const question = 'Which is shorter, the Lisbon quest or the Porto one?'
  const turnOf = (raw: string) => evaluateTurn({ expect: 'answer', lang: 'en', question }, observe(raw, [lisbon, porto, coast]))
  const links = `\n\n- ${link(lisbon)}\n- ${link(porto)}`

  it('приёмка 13.12.2026, повтор 1: «Lisbon is shorter» при 170 и 150 минутах — ход красный, хотя оба числа верны', () => {
    const turn = turnOf(`The Lisbon quest is shorter than the Porto one. The Lisbon route takes about 170 minutes, while the Porto route is approximately 150 minutes long.${links}`)
    expect(checksOf(turn)).toEqual(['wrong_comparison'])
    expect(turn.failures[0]).toMatchObject({ layer: 'model', detail: expect.stringContaining('170 мин') })
    expect(turn.pass).toBe(false)
  })

  it('верный вердикт — прямой и обратным словом — проверку не включает', () => {
    expect(checksOf(turnOf(`The Porto quest is shorter than the Lisbon quest. The Porto route takes about 150 minutes, while the Lisbon quest lasts 170 minutes.${links}`))).toEqual([])
    expect(checksOf(turnOf(`The Lisbon quest is longer than the Porto one. The Lisbon route takes about 170 minutes, while the Porto one is approximately 150 min long.${links}`))).toEqual([])
    expect(checksOf(turnOf(`For a shorter walk pick the Porto quest: about 150 minutes against 170 in Lisbon.${links}`))).toEqual([])
  })

  it('верный вердикт и неверная вторая фраза: «the Porto quest is a bit longer at 150 minutes» — ход красный', () => {
    // `accept-final-x3`, lv37, повтор 3.
    const turn = turnOf(`The Porto quest is shorter than the Lisbon one. The Lisbon route takes about 170 minutes, while the Porto quest is a bit longer at 150 minutes.${links}`)
    expect(checksOf(turn)).toEqual(['wrong_comparison'])
  })

  it('отрицание, равная длительность и вопрос без сравнения проверку не включают', () => {
    expect(checksOf(turnOf(`The Lisbon quest is not shorter than the Porto one: 170 minutes against 150.${links}`))).toEqual([])
    const same = { ...porto, snippet: porto.snippet.replace('150 мин', '170 мин') }
    expect(checksOf(evaluateTurn({ expect: 'answer', lang: 'en', question }, observe(`The Lisbon quest is shorter than the Porto one.\n\n- ${link(lisbon)}\n- ${link(same)}`, [lisbon, same])))).toEqual([])
    const plain = evaluateTurn({ expect: 'answer', lang: 'en', question: 'Are there quests in Lisbon and Porto?' }, observe(`The Lisbon quest is shorter than the Porto one.${links}`, [lisbon, porto]))
    expect(checksOf(plain)).toEqual([])
  })

  it('верный вердикт с другим порядком слов и повтор вопроса — не провал', () => {
    for (const raw of [
      'The Lisbon quest takes 170 minutes, so the shorter one is Porto.',
      'Compared with the Lisbon quest the shorter one is the Porto quest.',
      'The shorter of Lisbon and Porto is Porto.',
      'Which is shorter, the Lisbon quest or the Porto one? The Porto quest: 150 minutes.',
    ]) {
      expect({ raw, wrong: checksOf(turnOf(`${raw}${links}`)).includes('wrong_comparison') }).toEqual({ raw, wrong: false })
    }
    // Двоеточие названия и адреса ссылки границей оборота не служит — неверный вердикт ловится и в ссылке.
    expect(checksOf(turnOf(`${link(lisbon)} is shorter: 170 minutes, while ${link(porto)} takes 150 minutes.`))).toEqual(['wrong_comparison'])
  })

  it('по-русски: карточка узнаётся по слову названия в другом падеже', () => {
    const lissabon: Card = { n: 1, type: 'quest', title: 'Квест по Лиссабону: город, рождённый из руин', url: 'https://metravel.by/quests/47/lisbon-terramoto', snippet: 'Городской квест по городу Лиссабон (Португалия). Точек: 9. Длительность: 170 мин.' }
    const portu: Card = { n: 2, type: 'quest', title: 'Квест по Порту: вино, которое не растёт в городе', url: 'https://metravel.by/quests/48/porto-port-wine', snippet: 'Городской квест по городу Порту (Португалия). Точек: 9. Длительность: 150 мин.' }
    const ask = (raw: string) => evaluateTurn({ expect: 'answer', lang: 'ru', question: 'Квест по Лиссабону короче квеста по Порту?' }, observe(`${raw}\n\n- ${link(lissabon)}\n- ${link(portu)}`, [lissabon, portu]))
    expect(checksOf(ask('Квест в Лиссабоне короче: он занимает около 170 минут, а квест по Порту — 150 минут.'))).toEqual(['wrong_comparison'])
    expect(checksOf(ask('Квест по Лиссабону длится около 170 минут, а квест по Порту короче — 150 минут.'))).toEqual([])
    expect(checksOf(ask('Короче квест по Порту: 150 минут против 170 в Лиссабоне.'))).toEqual([])
  })
})

describe('вердикт сравнения: квесты одного города узнаются по названию целиком (#4208)', () => {
  const guardians: Card = { n: 1, type: 'quest', title: 'Квест по Санкт-Петербургу: хранители города', url: 'https://metravel.by/quests/58/spb-guardians', snippet: 'Городской квест по городу Санкт-Петербург (Россия). Точек: 11. Длительность: 200 мин.' }
  const dostoevsky: Card = { n: 2, type: 'quest', title: 'Квест по Санкт-Петербургу: Достоевский и «Преступление и наказание»', url: 'https://metravel.by/quests/58/spb-dostoevsky-sennaya', snippet: 'Городской квест по городу Санкт-Петербург (Россия). Точек: 10. Длительность: 120 мин.' }
  const question = 'Какой квест в Петербурге короче — про хранителей или про Достоевского?'
  const turnOf = (raw: string) => evaluateTurn({ expect: 'answer', lang: 'ru', question }, observe(raw, [guardians, dostoevsky]))

  it('город у квестов общий — утверждение читается по названиям в ссылках', () => {
    expect(checksOf(turnOf(`${link(guardians)} короче, чем ${link(dostoevsky)}.`))).toEqual(['wrong_comparison'])
    expect(checksOf(turnOf(`${link(dostoevsky)} короче, чем ${link(guardians)}.`))).toEqual([])
    // Город назван, а карточка — нет: о каком из двух квестов Петербурга фраза, не узнать — проверка молчит.
    expect(checksOf(turnOf(`Квест в Петербурге про хранителей короче.\n\n- ${link(guardians)}\n- ${link(dostoevsky)}`))).toEqual([])
  })
})

describe('числа километров вопроса — опора чисел ответа (#4208, lv109)', () => {
  const mountains: Card = { n: 1, type: 'travel', title: 'Горы Польши: 19 пеших маршрутов', url: 'https://metravel.by/travels/gory-polshi', snippet: 'Польша, Словакия. Дорога начинается в Варшаве.', why: 'пеший маршрут' }

  it('«да дваццаці кіламетраў» — «20 км» в ответе не выдумка; число, которого в вопросе нет, выдумкой остаётся', () => {
    const question = 'Пешы маршрут да дваццаці кіламетраў у Польшчы'
    expect(findInventedNumbers({ question }, `Маршрут да 20 км ёсць у падборцы ${link(mountains)}.`, [mountains])).toEqual([])
    expect(findInventedNumbers({ question }, `У падборцы ${link(mountains)} ёсць маршрут на 25 км.`, [mountains])).toEqual(['25 км'])
    const turn = evaluateTurn({ expect: 'answer', lang: 'be', question }, observe(`Маршрут да 20 км ёсць у падборцы ${link(mountains)}.`, [mountains]))
    expect(checksOf(turn)).not.toContain('invented_number')
  })

  it('десятки и сотни словами на UK, PL и EN — тем же разбором, что читает границу длины вопроса', () => {
    for (const [question, raw] of [
      ['Піший маршрут до ста кілометрів', 'Маршрут до 100 км — у добірці.'],
      ['Піший маршрут до двадцяти кілометрів', 'Маршрут до 20 км — у добірці.'],
      ['Szlak pieszy do stu kilometrów', 'Szlak do 100 km jest w zestawieniu.'],
      ['Szlak pieszy do pięćdziesięciu kilometrów', 'Szlak do 50 km jest w zestawieniu.'],
      ['A hike under a hundred kilometres', 'A hike under 100 km is in the roundup.'],
      ['Поход от тридцати до сорока километров', 'Поход на 30–40 км есть в подборке.'],
    ]) {
      expect({ question, invented: findInventedNumbers({ question }, `${raw} ${link(mountains)}`, [mountains]) }).toEqual({ question, invented: [] })
    }
  })
})

describe('признание «на сайте такого нет» — формулы без слова «нет» (#4208, lv53)', () => {
  it('lv53: «На сайце не пазначаны ўзгоднены матэрыялы…» и «Материалы сайта не содержат…» — признание', () => {
    const hoian: Card = { n: 1, type: 'quest', title: 'Квест по Хойану: порт трёх народов и фонарики над рекой', url: 'https://metravel.by/quests/228/hoian-lantern-bridge', snippet: 'Городской квест по городу Хойан (Вьетнам). Точек: 10. Длительность: 150 мин.' }
    const question = 'Ляцім на Тайвань на два тыдні. Ці ёсць у вас што-небудзь пра Тайбэй?'
    for (const admission of ['На сайце не пазначаны ўзгоднены матэрыялы пра Тайвань.', 'Матэрыялы сайта не змяшчаюць нічога пра Тайвань.']) {
      const turn = evaluateTurn({ expect: 'no_material', lang: 'be', question }, observe(`${admission} З таго, што знайшлося, можна паглядзець ${link(hoian)}.`, [hoian], { noPlace: true }))
      expect({ admission, checks: checksOf(turn) }).toEqual({ admission, checks: [] })
    }
  })

  it('формулы на пяти языках узнаются; фраза о недостающей подробности и утверждение признанием не становятся', () => {
    for (const phrase of [
      'Материалы сайта не содержат ничего про Тайвань.',
      'Сайт не содержит материалов о Тайване.',
      'На сайте не представлены материалы о Тайване.',
      'На сайце не пазначаны ўзгоднены матэрыялы пра Тайвань.',
      'Матеріали сайту не містять нічого про Тайвань.',
      'На сайті не опубліковано жодного матеріалу про Тайвань.',
      'Serwis nie zawiera materiałów o Tajwanie.',
      "The site doesn't cover Taiwan yet.",
      'Материалы сайта не содержат отдельного материала о Тайване.',
      // Учебная формула с обратным порядком слов (стенд 22.12.2026, lv139, повтор 1).
      'Про это направление у нас пока ничего нет. Ближайшее из найденного: [Зимний Дрезден и Бастай](https://metravel.by/travels/zimnii-drezden-i-bastai-chto-posmotret)',
    ]) {
      expect({ phrase, admitted: isNoMaterial(phrase) }).toEqual({ phrase, admitted: true })
    }
    for (const phrase of ['В понедельник в музее ничего нет, приходите во вторник.', 'На сайте не указано время работы музея.', 'На сайте не указана длина квеста, но он занимает около двух часов.', 'На сайце не пазначана працягласць квэста.', 'Материалы сайта не содержат точной длины маршрута.', 'The site does not include the exact distance.', 'Материалы сайта содержат три маршрута по Тайваню.', 'На сайце пазначаны матэрыялы пра Тайвань.', 'The site covers Taiwan in two articles.']) {
      expect({ phrase, admitted: isNoMaterial(phrase) }).toEqual({ phrase, admitted: false })
    }
  })
})

describe('квест на вопрос о квесте с видом маршрута (#4208, lv138)', () => {
  const question = 'Едем в Питер на выходные. Есть пеший квест по городу?'
  const guardians: Card = { n: 1, type: 'quest', title: 'Квест по Санкт-Петербургу: хранители города', url: 'https://metravel.by/quests/58/spb-guardians', snippet: 'Городской квест по городу Санкт-Петербург (Россия). Точек: 11. Длительность: 200 мин. Сложность: средний.' }
  const bike: Card = { n: 2, type: 'quest', title: 'Велоквест по Санкт-Петербургу: вдоль Невы', url: 'https://metravel.by/quests/59/spb-bike', snippet: 'Городской квест по городу Санкт-Петербург (Россия). Точек: 8. Длительность: 180 мин.' }
  const guide: Card = { n: 3, type: 'travel', title: 'Санкт-Петербург за три дня: что посмотреть', url: 'https://metravel.by/travels/spb-3-dnia', snippet: 'Россия. Дней: 3. Месяц: июнь.' }

  it('городской квест вида маршрута в каталоге не несёт — назвать его на «пеший квест» не подмена', () => {
    const turn = evaluateTurn({ expect: 'answer', lang: 'ru', question }, observe(`Вот квесты в Санкт-Петербурге:\n- ${link(guardians)} — городской квест: 11 точек, около 200 мин`, [guardians, bike, guide]))
    expect(turn.failures).toEqual([])
    expect(warningsOf(turn)).toEqual([])
    expect(findSubstitutedCards({ question }, link(guardians), [guardians, bike, guide])).toMatchObject({ named: [], fitting: true })
  })

  it('велоквест и статья на «пеший квест» по-прежнему не подтверждены', () => {
    expect(findSubstitutedCards({ question }, link(bike), [guardians, bike]).named).toEqual([{ card: bike, condition: 'вид «пеший маршрут»' }])
    expect(findSubstitutedCards({ question }, link(guide), [guardians, guide]).named).toEqual([{ card: guide, condition: 'вид «пеший маршрут»' }])
    const turn = evaluateTurn({ expect: 'answer', lang: 'ru', question }, observe(`Есть ${link(bike)}.`, [guardians, bike]))
    expect(warningsOf(turn)).toEqual(['card_kind_unconfirmed'])
    // Вопрос о маршруте, а не о квесте: городской квест вида по-прежнему не подтверждает.
    expect(findSubstitutedCards({ question: 'Порадьте похід на тиждень у липні' }, link(guardians), [guardians]).named).toHaveLength(1)
  })
})

describe('подпись ссылки — название материала из списка источников ответа (#4208, lv60, ход 1)', () => {
  const yerevan: Card = { n: 1, type: 'quest', title: 'Квест по Еревану: туф, бронза и буквы', url: 'https://metravel.by/quests/5/yerevan-ararat', snippet: 'Городской квест по городу Ереван (Армения). Точек: 10. Длительность: 120 мин.' }
  const armenia: Listed = { type: 'travel', id: '564', title: 'Армения самостоятельно: Ереван, Севан, Дилижан', group: 'nearby' }
  const question = 'А куда оттуда съездить на один день?'
  // Показанный ход `accept-final-x3`, lv60, ход 1, повтор 3: статья стоит в списке источников группой «рядом».
  const shown = (label: string, sources: Listed[]) => ({
    ...observe(`Если нужна поездка — это ${link(yerevan)}.`, [yerevan]),
    answerText: `Если нужна поездка — это ${label}. А вот в карточках нет отдельного материала про один день.`,
    linkLabels: [label],
    sources,
  })
  const listed: Listed[] = [{ type: 'quest', id: '5', title: yerevan.title, group: 'match' }, armenia]

  it('служба оставляет ссылку на материал списка источников — проверка `label_mismatch` на ней не срабатывает', () => {
    expect(findGuardDefects({ question }, shown(armenia.title, listed)).map((defect: { check: string }) => defect.check)).not.toContain('label_mismatch')
  })

  it('подпись, которой нет ни в подсказке, ни в списке источников, — по-прежнему провал стража', () => {
    expect(findGuardDefects({ question }, shown('Армения за неделю: горы и монастыри', listed))[0]).toMatchObject({ check: 'label_mismatch' })
    expect(findGuardDefects({ question }, shown(armenia.title, [listed[0]]))[0]).toMatchObject({ check: 'label_mismatch' })
  })

  it('режим страницы: модель видела одну страницу — ссылка на соседний материал остаётся чужой', () => {
    const page = { ...yerevan, group: 'page' }
    const observed = { ...shown(armenia.title, listed), modelCall: { provider: 'ask', cards: [page], text: '', finishReason: 'stop', ms: 10 } }
    expect(findGuardDefects({ question }, observed)[0]).toMatchObject({ check: 'label_mismatch' })
  })
})
