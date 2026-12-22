import { selectPromptSources } from '@/scripts/ai-assist/prompt'
import type { QuestFacts, TravelFacts } from '@/api/aiAssist/sourceFacts'
import { arrangeSources, arrangeWithLengthRoutes, isArranged, withoutNearby } from '@/scripts/ai-assist/sourceSelection'
import type { AiSource } from '@/api/aiAssist/types'

type TravelInput = { id: number; title: string; country: string; snippet?: string; facts?: Partial<TravelFacts> | null }
type QuestInput = { id: number; title: string; city: string; country: string; facts?: Partial<QuestFacts> | null }

const travel = ({ id, title, country, snippet = '', facts = {} }: TravelInput): AiSource => ({
  type: 'travel',
  source_id: String(id),
  title,
  url: `https://metravel.by/travels/${id}`,
  path: `/travels/${id}`,
  snippet,
  score: 1,
  place: { countries: [country] },
  facts: facts === null ? null : { type: 'travel', source_id: id, ...facts },
})

const quest = ({ id, title, city, country, facts = {} }: QuestInput): AiSource => ({
  type: 'quest',
  source_id: String(id),
  title,
  url: `https://metravel.by/quests/${id}`,
  path: `/quests/${id}`,
  snippet: `Городской квест по городу ${city} (${country})`,
  score: 1,
  place: { cities: [city], countries: [country] },
  facts: facts === null ? null : { type: 'quest', source_id: id, ...facts },
})

const ids = (sources: readonly AiSource[]) => sources.map((source) => `${source.type[0]}${source.source_id}`)
const groupOf = (sources: readonly AiSource[], group: AiSource['group']) => ids(sources.filter((source) => source.group === group))

const WEEKEND = ['Самостоятельное путешествие', 'Тур выходного дня']

// Карточки и факты — как в пробе пути службы 11.11.2026 (`.codex-temp/ai-review-20261111/probe.jsonl`) и `facts.jsonl` индекса.
const P05 = [
  travel({ id: 634, title: 'Голубые источники Niebieskie Źródła в Польше', country: 'Польша', facts: { number_days: 1, months: [4], transports: ['Машина'] } }),
  travel({ id: 568, title: 'Краков: путеводитель по местам', country: 'Польша', facts: { months: [6] } }),
  travel({ id: 502, title: 'Варшавские Лазенки', country: 'Польша', snippet: 'Парк Лазенки в Варшаве: дворец на воде и павлины', facts: { number_days: 1, months: [2], transports: ['Машина'] } }),
  travel({ id: 459, title: 'Хельская коса: три маяка и неделя на Балтике', country: 'Польша', facts: { months: [4] } }),
  quest({ id: 129, title: 'Детский квест по Варшаве: знаки для базилишка', city: 'Варшава', country: 'Польша', facts: { points: 8, duration_min: 75, difficulty: 'easy', pet_friendly: true, audience: 'kids', age: [8, 10] } }),
]

const P08 = [
  travel({ id: 600, title: 'Териева хата в Высоких Татрах: маршрут из Старого Смоковца', country: 'Словакия', facts: { number_days: 1, months: [6], transports: ['Машина'] } }),
  travel({ id: 451, title: 'Гора Турбач (1310 м): поход в Горце, Польша', country: 'Польша', facts: { number_days: 1, months: [2], transports: ['Машина'] } }),
  travel({ id: 553, title: 'Закопане: лёгкая тропа Ścieżka nad Reglami', country: 'Польша', snippet: 'Тропа идёт вдоль подножия Татр', facts: { number_days: 1, months: [8], transports: ['Машина'] } }),
  travel({ id: 761, title: 'Mullerthal Trail: 112 км по Люксембургу за 6 дней', country: 'Люксембург', facts: { number_days: 6, months: [9, 10], transports: ['Автобус'] } }),
  travel({ id: 362, title: 'Морское око в мае: озеро в Татрах, Польша', country: 'Польша', facts: { number_days: 1, months: [5], transports: ['Машина'] } }),
]

const P09 = [
  travel({ id: 672, title: 'Маршруты выходного дня из Минска: 13 поездок', country: 'Беларусь', facts: { categories: WEEKEND } }),
  travel({ id: 635, title: 'Замки и усадьбы Беларуси: 19 маршрутов из Минска', country: 'Беларусь', facts: { categories: WEEKEND } }),
  travel({ id: 135, title: 'Жемыславль: дворец Умястовских и маршрут из Минска', country: 'Беларусь', facts: { number_days: 1, months: [3], transports: ['Машина'] } }),
  travel({ id: 566, title: 'Куда поехать в Беларуси на выходные: 4 маршрута', country: 'Беларусь', facts: { months: [3, 4, 5, 6, 7, 8, 10, 11], transports: ['Велосипед', 'Машина'], categories: WEEKEND } }),
  travel({ id: 155, title: 'Зимний маршрут: Польша, Германия, Чехия, Австрия', country: 'Австрия, Германия, Польша, Чехия', snippet: 'Выехали из Беларуси в январе', facts: { number_days: 14, months: [1, 2], transports: ['Машина'] } }),
  travel({ id: 594, title: 'Блатня (Błatnia) — наш поход', country: 'Польша', facts: { number_days: 1, months: [5], transports: ['Машина'] } }),
  travel({ id: 187, title: 'Могилёв, усадьба Толстых и Быховский замок', country: 'Беларусь', facts: { number_days: 1, months: [8], transports: ['Машина'] } }),
]

const P13 = [
  travel({ id: 816, title: 'Рождественские ярмарки Польши 2026', country: 'Польша', facts: { months: [11, 12] } }),
  travel({ id: 178, title: 'Польша за 4 дня: маршрут из Минска в Гданьск', country: 'Польша', facts: { number_days: 4, months: [11], transports: ['Машина'] } }),
  travel({ id: 177, title: 'Польша. Варшава - Закопане - Морское Око - Краков.', country: 'Польша', facts: { number_days: 4, months: [3], transports: ['Машина'] } }),
  travel({ id: 637, title: 'Горы Польши: 19 пеших маршрутов', country: 'Польша, Словакия', facts: {} }),
  travel({ id: 386, title: 'Energylandia - польский Диснейленд.', country: 'Польша', facts: { number_days: 1, months: [7], transports: ['Машина'], categories: WEEKEND } }),
  travel({ id: 421, title: 'Шклярска-Поремба за 3 дня: замки и Снежка', country: 'Польша', facts: { number_days: 3, months: [10], transports: ['Машина'] } }),
  travel({ id: 438, title: 'Нижняя Силезия за неделю', country: 'Польша', facts: { number_days: 7, months: [11], transports: ['Машина'] } }),
  travel({ id: 263, title: 'Прогулка по парку «Орлиные гнёзда»: скалы и пещеры', country: 'Польша', facts: { number_days: 1, months: [1], transports: ['Машина'] } }),
]

const P15 = [
  travel({ id: 682, title: 'Заброшенные усадьбы и замки Беларуси: 38 мест', country: 'Беларусь', facts: { months: [5, 9], transports: ['Машина'] } }),
  travel({ id: 635, title: 'Замки и усадьбы Беларуси: 19 маршрутов из Минска', country: 'Беларусь', facts: { categories: WEEKEND } }),
  travel({ id: 566, title: 'Куда поехать в Беларуси на выходные: 4 маршрута', country: 'Беларусь', facts: { months: [3, 4, 5, 6, 7, 8, 10, 11], categories: WEEKEND } }),
  travel({ id: 196, title: 'Веломаршрут за день: Кревский замок и Гольшаны', country: 'Беларусь', facts: { number_days: 1, months: [9], transports: ['Машина', 'Велосипед'] } }),
  travel({ id: 339, title: 'Усадьба Новицких. Беларусь, Совейки.', country: 'Беларусь', facts: { number_days: 1, months: [8], transports: ['Машина'] } }),
  travel({ id: 421, title: 'Шклярска-Поремба за 3 дня: замки и Снежка', country: 'Польша', facts: { number_days: 3, months: [10], transports: ['Машина'] } }),
]

describe('цепочка порядка карточек (#3289): место → условия → превосходная степень', () => {
  it('без места и условий порядок подбора не меняется и групп нет', () => {
    const sources = [travel({ id: 1, title: 'Статья', country: 'Польша' }), quest({ id: 2, title: 'Квест', city: 'Гродно', country: 'Беларусь' })]
    const result = arrangeSources('Что нового на сайте?', sources)
    expect(result.sources).toEqual(sources)
    expect(result).toMatchObject({ conditions: {}, noPlace: false })
    expect(isArranged(result.sources)).toBe(false)
    expect(arrangeSources('', sources).sources).toEqual(sources)
    expect(arrangeSources(null, sources).sources).toEqual(sources)
  })

  it('место: карточки названного города — группа match, остальные — nearby и в подсказку не идут', () => {
    const sources = [
      quest({ id: 1, title: 'Квест по Бресту', city: 'Брест', country: 'Беларусь' }),
      quest({ id: 2, title: 'Квест по Гродно', city: 'Гродно', country: 'Беларусь' }),
      travel({ id: 3, title: 'Гродно за выходные', country: 'Беларусь' }),
      quest({ id: 4, title: 'Квест по Карловым Варам', city: 'Карловы Вары', country: 'Чехия' }),
    ]
    const { sources: arranged } = arrangeSources('Что посмотреть в Гродно?', sources)
    expect(groupOf(arranged, 'match')).toEqual(['q2', 't3'])
    expect(groupOf(arranged, 'nearby')).toEqual(['q1', 'q4'])
    expect(ids(withoutNearby(arranged))).toEqual(['q2', 't3'])
    expect(ids(selectPromptSources(sources, 8, 'Что посмотреть в Гродно?'))).toEqual(['q2', 't3'])
    // Уже расставленное повторно не переставляется.
    expect(arrangeSources('Что посмотреть в Бресте?', arranged).sources).toEqual(arranged)
    expect(ids(selectPromptSources(arranged, 8, 'Что посмотреть в Бресте?'))).toEqual(['q2', 't3'])
    // `groups: false` — только порядок: закреплённая страница (#2897).
    const plain = arrangeSources('Что посмотреть в Гродно?', sources, { groups: false }).sources
    expect(ids(plain)).toEqual(['q2', 't3', 'q1', 'q4'])
    expect(isArranged(plain)).toBe(false)
  })

  it('дети: детские, затем семейные квесты города встают первыми; чужой город уходит в nearby, просьба о статье квесты не поднимает (#3276)', () => {
    const sources = [
      travel({ id: 1, title: 'Несвижский замок Радзивиллов', country: 'Беларусь' }),
      quest({ id: 2, title: 'Квест по Несвижу', city: 'Несвиж', country: 'Беларусь' }),
      quest({ id: 3, title: 'Семейный квест', city: 'Несвиж', country: 'Беларусь', facts: { audience: 'family' } }),
      quest({ id: 4, title: 'Детский квест Бреста', city: 'Брест', country: 'Беларусь', facts: { audience: 'kids' } }),
      quest({ id: 5, title: 'Детский квест', city: 'Несвиж', country: 'Беларусь', facts: { audience: 'kids', age: [8, 10] } }),
    ]
    const children = arrangeSources('Что посмотреть в Несвиже? А какой из них подойдёт детям?', sources).sources
    expect(ids(children)).toEqual(['q5', 'q3', 't1', 'q2', 'q4'])
    // Условие выделило две карточки — подсказка сокращается до трёх: они и первая по порядку из остальных.
    expect(groupOf(children, 'match')).toEqual(['q5', 'q3', 't1'])
    expect(groupOf(children, 'nearby')).toEqual(['q2', 'q4'])
    expect(children[0].why).toBe('детский')
    expect(children[1].why).toBe('семейный')
    expect(children[2].why).toBeUndefined()
    expect(ids(arrangeSources('Что посмотреть в Несвиже?', sources).sources)).toEqual(['t1', 'q2', 'q3', 'q5', 'q4'])
    // «Статья про Несвиж с детьми»: статья первой, квесты ниже — детский и семейный впереди остальных.
    expect(ids(arrangeSources('Есть статья про Несвиж с детьми?', sources).sources)).toEqual(['t1', 'q5', 'q3', 'q2', 'q4'])
  })

  it('неизвестно ≠ нарушено: карточки без факта остаются в подсказке в порядке подбора; убирается только явное нарушение числа', () => {
    const sources = [
      quest({ id: 1, title: 'Без фактов', city: 'Минск', country: 'Беларусь', facts: null }),
      quest({ id: 2, title: 'Длинный', city: 'Минск', country: 'Беларусь', facts: { duration_min: 150 } }),
      quest({ id: 3, title: 'Без длительности', city: 'Минск', country: 'Беларусь', facts: { points: 9 } }),
      quest({ id: 4, title: 'Короткий', city: 'Минск', country: 'Беларусь', facts: { duration_min: 45 } }),
      travel({ id: 5, title: 'Минск за один день', country: 'Беларусь', facts: { number_days: 1 } }),
      travel({ id: 6, title: 'Минск и окрестности за 3 дня', country: 'Беларусь', facts: { number_days: 3 } }),
    ]
    const { sources: arranged } = arrangeSources('Что пройти в Минске до часа?', sources)
    // Без сокращения подсказки: совпавший — первым; без факта — следом в порядке подбора; нарушившие число — в nearby.
    const whole = arrangeSources('Что пройти в Минске до часа?', sources, { focus: false }).sources
    expect(groupOf(whole, 'match')).toEqual(['q4', 'q1', 'q3', 't5'])
    expect(groupOf(whole, 'nearby')).toEqual(['q2', 't6'])
    // Условие выделило одну карточку — подсказка сокращается до трёх: она и две первые по порядку. Четвёртая
    // карточка условий не нарушала: это предел размера подсказки, в списке источников она остаётся.
    expect(groupOf(arranged, 'match')).toEqual(['q4', 'q1', 'q3'])
    expect(groupOf(arranged, 'nearby')).toEqual(['t5', 'q2', 't6'])
    expect(arranged[0].why).toBe('45 мин')
    expect(arranged.slice(1).every((source) => source.why === undefined)).toBe(true)
  })

  it('если убирать нечем заменить, карточки остаются как ближайшее — без строки «почему подходит»', () => {
    const sources = [
      quest({ id: 1, title: 'Длинный', city: 'Минск', country: 'Беларусь', facts: { duration_min: 150 } }),
      quest({ id: 2, title: 'Ещё длиннее', city: 'Минск', country: 'Беларусь', facts: { duration_min: 240 } }),
    ]
    const { sources: arranged } = arrangeSources('Квесты в Минске до часа', sources)
    expect(ids(arranged)).toEqual(['q1', 'q2'])
    expect(isArranged(arranged)).toBe(false)
    expect(arranged.every((source) => source.why === undefined)).toBe(true)
    // Остались бы одни статьи на вопрос о квестах — квесты не убираются и идут первыми.
    const withArticle = [travel({ id: 3, title: 'Минск за один день', country: 'Беларусь', facts: { number_days: 1 } }), ...sources]
    const mixed = arrangeSources('Квесты в Минске до часа', withArticle).sources
    expect(ids(mixed)).toEqual(['q1', 'q2', 't3'])
    expect(isArranged(mixed)).toBe(false)
    expect(mixed.every((source) => source.why === undefined)).toBe(true)
    // Квест без длительности в каталоге условий не нарушает: длинные квесты уходят в nearby.
    const unknown = quest({ id: 4, title: 'Без длительности', city: 'Минск', country: 'Беларусь', facts: { points: 7 } })
    const withUnknown = arrangeSources('Квесты в Минске до часа', [...withArticle, unknown]).sources
    expect(groupOf(withUnknown, 'match')).toEqual(['q4', 't3'])
    expect(groupOf(withUnknown, 'nearby')).toEqual(['q1', 'q2'])
  })

  it('превосходная степень — после места и условий: «самый короткий детский квест в Минске»', () => {
    const found = [
      travel({ id: 1, title: 'Минск за выходные', country: 'Беларусь' }),
      quest({ id: 2, title: 'Квест Минска', city: 'Минск', country: 'Беларусь', facts: { duration_min: 40 } }),
      quest({ id: 3, title: 'Детский долгий', city: 'Минск', country: 'Беларусь', facts: { duration_min: 120, audience: 'kids' } }),
      quest({ id: 4, title: 'Детский Бреста', city: 'Брест', country: 'Беларусь', facts: { duration_min: 30, audience: 'kids' } }),
    ]
    // Самого короткого детского квеста города в подборе нет — он приходит из каталога.
    const pool = [...found.filter((source) => source.type === 'quest'), quest({ id: 5, title: 'Детский короткий', city: 'Минск', country: 'Беларусь', facts: { duration_min: 60, audience: 'kids' } })]
    const { sources: arranged } = arrangeSources('Самый короткий детский квест в Минске', found, { pool: () => pool })
    // Место: Минск; условия: детские; степень: по длительности. Короткий недетский и детский Бреста первыми не встают.
    expect(ids(arranged)).toEqual(['q5', 'q3', 'q2', 't1', 'q4'])
    // В подсказку идут только карточки-ответы: остальной подбор — «рядом» (живая модель при восьми
    // карточках называла статью, стоявшую последней).
    expect(groupOf(arranged, 'match')).toEqual(['q5', 'q3'])
    expect(groupOf(arranged, 'nearby')).toEqual(['q2', 't1', 'q4'])
    expect(ids(selectPromptSources(arranged, 8, null, true))).toEqual(['q5', 'q3'])
    // Карточка-ответ названа прямо (#3369): строка «почему подходит» несёт саму превосходную степень.
    expect(arranged[0].why).toBe('детский, самый короткий: 60 мин')
    expect(arranged[1].why).toBe('детский')
    // Без каталога (экран) кандидаты — найденные карточки места.
    expect(ids(arrangeSources('Самый короткий детский квест в Минске', found).sources)).toEqual(['q3', 'q2', 't1', 'q4'])
    // Без условий — прежнее правило #3287: самые короткие квесты города; их не больше трёх, статья города — «рядом».
    const shortest = arrangeSources('Самый короткий квест в Минске', found, { pool: () => pool }).sources
    expect(groupOf(shortest, 'match')).toEqual(['q2', 'q5', 'q3'])
    expect(groupOf(shortest, 'nearby')).toEqual(['t1', 'q4'])
    // С закреплённой страницей — только порядок, без групп.
    const plain = arrangeSources('Самый короткий квест в Минске', found, { pool: () => pool, groups: false }).sources
    expect(ids(plain)).toEqual(['q2', 'q5', 'q3', 't1', 'q4'])
    expect(isArranged(plain)).toBe(false)
    // Подбор не нашёл ни одной карточки города, а в каталоге его квесты есть: строки «материала о месте нет» быть не должно.
    const elsewhere = [quest({ id: 9, title: 'Квест по Бресту', city: 'Брест', country: 'Беларусь', facts: { duration_min: 30 } })]
    const fromPool = arrangeSources('Самый короткий квест в Минске', elsewhere, { pool: () => pool })
    expect(fromPool.noPlace).toBe(false)
    expect(groupOf(fromPool.sources, 'match')).toEqual(['q2', 'q5', 'q3'])
    expect(arrangeSources('Самый короткий квест в Минске', elsewhere).noPlace).toBe(true)
  })

  it('место названо, но в карточках его нет — признак noPlace; условие никого не поднимает', () => {
    const sources = [
      travel({ id: 1, title: 'Польша на машине', country: 'Польша', facts: { transports: ['Машина'] } }),
      travel({ id: 2, title: 'Люксембург на автобусе', country: 'Люксембург', facts: { transports: ['Автобус'] } }),
    ]
    const iceland = arrangeSources('Куда поехать в Исландии без машины?', sources)
    expect(iceland.noPlace).toBe(true)
    expect(ids(iceland.sources)).toEqual(['t1', 't2'])
    expect(iceland.sources.every((source) => source.why === undefined)).toBe(true)
    // Место не названо — условие работает как обычно.
    const anywhere = arrangeSources('Куда поехать без машины?', sources)
    expect(anywhere.noPlace).toBe(false)
    expect(ids(anywhere.sources)).toEqual(['t2', 't1'])
    expect(anywhere.sources[0].why).toBe('без машины: автобус')
    // Праздник и предлог темы местом не считаются.
    expect(arrangeSources('Куда поехать в Рождество?', sources).noPlace).toBe(false)
    expect(arrangeSources('Что почитать на Новый год?', sources).noPlace).toBe(false)
    // Служба смотрит весь текст источника: упоминание вне фрагмента карточки снимает признак.
    expect(arrangeSources('Куда поехать в Исландии?', sources, { mentions: (source) => source.source_id === '1' }).noPlace).toBe(false)
  })
})

describe('цепочка порядка карточек: город, которого подбор не нашёл (#3277)', () => {
  // lv21 прогона живых вопросов 12.11.2026: «да Нясвіжа» при русских текстах о Несвиже — в подборе маршруты из
  // Минска и квест Заславля, ни одной карточки Несвижа; модель назвала «Маршруты выходного дня из Минска».
  const found = [
    travel({ id: 672, title: 'Маршруты выходного дня из Минска: 13 поездок', country: 'Беларусь', facts: { categories: WEEKEND } }),
    quest({ id: 232, title: 'Квэст па Заслаўі: Рагнеда, Ізяслаў і горад, пабудаваны для выгнанніцы', city: 'Заслаўе', country: 'Беларусь', facts: { points: 9, duration_min: 120 } }),
    travel({ id: 635, title: 'Замки и усадьбы Беларуси: 19 маршрутов из Минска', country: 'Беларусь', snippet: 'Беларусь. Несвижский замок Радзивиллов и Мирский замок за один день', facts: { categories: WEEKEND } }),
    travel({ id: 646, title: 'Минск за выходные: путеводитель по столице Беларуси', country: 'Беларусь', facts: { number_days: 2 } }),
  ]
  const nesvizh = { ...quest({ id: 90, title: 'Квэст па Нясвіжы: скарб Радзівілаў', city: 'Нясвіж', country: 'Беларусь', facts: { points: 9, duration_min: 90 } }), place: { cities: ['Нясвіж', 'Несвиж', 'Nieśwież', 'Nesvizh'], countries: ['Беларусь'] } }
  const minsk = { ...quest({ id: 4, title: 'Квэст па цэнтры Мінска', city: 'Мінск', country: 'Беларусь', facts: { points: 10, duration_min: 45 } }), place: { cities: ['Мінск', 'Минск', 'Mińsk', 'Minsk'], countries: ['Беларусь'] } }
  const pool = () => [minsk, nesvizh]
  const question = 'Як даехаць з Мінска да Нясвіжа без машыны і што там паглядзець за дзень?'

  it('lv21: квест Несвижа из каталога встаёт первым, из найденного остаётся карточка, которая город упоминает', () => {
    const arranged = arrangeSources(question, found, { pool })
    expect(groupOf(arranged.sources, 'match')).toEqual(['q90', 't635'])
    expect(groupOf(arranged.sources, 'nearby').sort()).toEqual(['q232', 't646', 't672'])
    expect(arranged.noPlace).toBe(false)
    expect(ids(selectPromptSources(arranged.sources, 8, null, true))).toEqual(['q90', 't635'])
    // Служба смотрит весь текст источника: карточка, упоминающая город дальше фрагмента, тоже остаётся.
    const mentions = (source: AiSource, places: readonly string[]) => source.source_id === '672' && places.includes('Несвиж')
    expect(groupOf(arrangeSources(question, found, { pool, mentions }).sources, 'match')).toEqual(['q90', 't672', 't635'])
    // Без каталога (экран) подбор прежний: место не узнано, квест Несвижа взять неоткуда.
    const screen = arrangeSources(question, found).sources
    expect(ids(screen)).not.toContain('q90')
    expect(ids(screen).sort()).toEqual(ids(found).sort())
  })

  it('lv23 (регресс замера r1): «километров на сорок-пятьдесят» — квест Сорок из каталога в подсказку не идёт, подбор остаётся целым', () => {
    const question = 'Посоветуй веломаршрут на день недалеко от Минска, километров на сорок-пятьдесят.'
    const bikes = [1, 2, 3, 4, 5, 6, 7].map((id) => travel({ id, title: `Веломаршрут из Минска №${id}`, country: 'Беларусь', facts: { number_days: 1 } }))
    const soroki = { ...quest({ id: 148, title: 'Квест по Сорокам: круглая крепость и цыганская гора', city: 'Сороки', country: 'Молдова', facts: { points: 10, duration_min: 180 } }), place: { cities: ['Сороки', 'Soroki', 'Soroca'], countries: ['Молдова'] } }
    const arranged = arrangeSources(question, bikes, { pool: () => [soroki, minsk] })
    expect(ids(arranged.sources)).not.toContain('q148')
    expect(ids(withoutNearby(arranged.sources))).toEqual(ids(bikes))
    expect(ids(selectPromptSources(arranged.sources, 8, null, true))).toHaveLength(7)
    // «Недалеко от Минска» — место отправления: квесты Минска из каталога в подсказку не добавляются.
    expect(ids(arranged.sources)).not.toContain('q4')
    // То же семейство: «Квест на сорок минут».
    expect(ids(arrangeSources('Квест на сорок минут', bikes, { pool: () => [soroki, minsk] }).sources)).not.toContain('q148')
    // Город каталога со строчной буквы после предлога из каталога не добирается (названий сотни) — только с заглавной.
    expect(ids(arrangeSources('что есть в сороках?', bikes, { pool: () => [soroki] }).sources)).not.toContain('q148')
    expect(ids(arrangeSources('Что есть в Сороках?', bikes, { pool: () => [soroki] }).sources)[0]).toBe('q148')
  })

  it('город найден подбором — каталог не нужен; город отправления без назначения в каталоге — тоже', () => {
    let calls = 0
    const counted = () => {
      calls += 1
      return pool()
    }
    // Квест Несвижа уже среди найденного: место берётся из подбора.
    const arranged = arrangeSources(question, [...found, nesvizh], { pool: counted })
    expect(groupOf(arranged.sources, 'match')).toEqual(['t635', 'q90'])
    expect(calls).toBe(0)
    // Места в вопросе нет — из каталога ничего не добавляется.
    const plain = arrangeSources('Куды паехаць на выхадныя без машыны?', found, { pool: counted })
    expect(ids(plain.sources).sort()).toEqual(ids(found).sort())
    // Назван только город каталога — его квесты; не больше трёх.
    const many = () => [minsk, ...[5, 6, 7, 8].map((id) => ({ ...minsk, source_id: String(id), url: `https://metravel.by/quests/${id}` })), nesvizh]
    const onlyTravels = found.filter((source) => source.type === 'travel').map((source) => ({ ...source, title: source.title.replace(/Минск\p{L}*/gu, 'столицы'), snippet: '' }))
    const fromMinsk = arrangeSources('Якія квэсты ёсць у Мінску?', onlyTravels, { pool: many })
    expect(groupOf(fromMinsk.sources, 'match')).toEqual(['q4', 'q5', 'q6'])
  })

  it('подбор нашёл только город отправления: «з Мінска да Нясвіжа» с квестом Минска среди найденного — место назначения из каталога', () => {
    // Смысловой подбор на «з Мінска …» почти всегда приносит квесты Минска: без этого правила отбор по месту
    // держался за них, и в подсказку уходил город отправления (#3277).
    const arranged = arrangeSources(question, [...found, minsk], { pool })
    expect(groupOf(arranged.sources, 'match')).toEqual(['q90', 't635'])
    expect(groupOf(arranged.sources, 'nearby')).toContain('q4')
    // Места назначения в каталоге нет — город отправления остаётся местом вопроса, как раньше.
    const weekend = (options = {}) => arrangeSources('Якія квэсты ёсць, калі ехаць з Мінска?', [...found, minsk], options).sources
    expect(weekend({ pool })).toEqual(weekend())
  })
})

describe('цепочка порядка карточек (#3289): случаи пробы 11.11.2026', () => {
  it('p05 «с собакой недалеко от Варшавы»: детский квест на вопрос без детей в подсказку не идёт; с детьми — первым', () => {
    for (const question of ['Где погулять с собакой недалеко от Варшавы?', 'Куда сходить с собакой в Варшаве?', 'Gdzie na spacer z psem w Warszawie?']) {
      // PL-вопрос называет город латиницей — у квеста в каталоге есть и это написание.
      const cards = P05.map((card) => (card.type === 'quest' ? { ...card, place: { cities: ['Варшава', 'Warszawa'], countries: ['Польша'] } } : card))
      const { sources } = arrangeSources(question, cards)
      expect(sources.find((source) => source.source_id === '129')).toMatchObject({ group: 'nearby' })
      expect(sources.find((source) => source.source_id === '129')?.why).toBeUndefined()
      expect(groupOf(sources, 'nearby')).toEqual(expect.arrayContaining(['q129', 't634', 't568', 't459']))
    }
    const ru = arrangeSources('Где погулять с собакой недалеко от Варшавы?', P05).sources
    expect(groupOf(ru, 'match')).toEqual(['t502'])
    // Кроме детского квеста о Варшаве ничего нет — подсказка пуста: модель честно скажет «подходящего нет».
    const only = arrangeSources('Где погулять с собакой недалеко от Варшавы?', P05.filter((card) => card.source_id !== '502')).sources
    expect(groupOf(only, 'match')).toEqual([])
    expect(ids(selectPromptSources(only, 8, null, true))).toEqual([])
    expect(groupOf(only, 'nearby')).toEqual(['q129', 't634', 't568', 't459'])
    // В вопросе есть дети — тот же квест подходит и встаёт первым.
    const withKids = arrangeSources('Где погулять с собакой и детьми в Варшаве?', P05).sources
    expect(withKids[0]).toMatchObject({ source_id: '129', group: 'match', why: 'детский, можно с собакой' })
    // Вопрос без личных условий детский квест показывает, как раньше.
    expect(groupOf(arrangeSources('Какие квесты есть в Варшаве?', P05).sources, 'match')).toEqual(['q129', 't502'])
  })

  it('p08 «в Татрах для новичков без машины»: лёгкая тропа встаёт первой среди карточек Татр, маршрут по Люксембургу не поднимается', () => {
    const { sources, noPlace } = arrangeSources('Посоветуй маршрут в Татрах для новичков без машины', P08)
    expect(noPlace).toBe(false)
    // По условиям переставляются только карточки, упоминающие Татры (600, 553, 362): лёгкая тропа — первая из них.
    expect(ids(sources)).toEqual(['t553', 't451', 't600', 't761', 't362'])
    expect(sources[0].why).toBe('лёгкий маршрут')
    expect(sources.find((source) => source.source_id === '761')?.why).toBeUndefined()
    // Условие выделило одну карточку — в подсказке она и две первые по порядку; по названию и фрагменту
    // карточки место не отбирает, поэтому добор идёт по порядку подбора.
    expect(groupOf(sources, 'match')).toEqual(['t553', 't451', 't600'])
    expect(groupOf(sources, 'nearby')).toEqual(['t761', 't362'])
    expect(isArranged(arrangeSources('Посоветуй маршрут в Татрах для новичков без машины', P08, { focus: false }).sources)).toBe(false)
    const plain = arrangeSources('Куда сходить в Татрах без машины?', P08).sources
    expect(ids(plain)).toEqual(ids(P08))
    // Служба сверяет место по всему тексту источника — тогда не упоминающие его карточки уходят в nearby.
    const inText = new Set(['600', '451', '553', '362'])
    const service = arrangeSources('Посоветуй маршрут в Татрах для новичков без машины', P08, { mentions: (source) => inText.has(source.source_id) }).sources
    expect(groupOf(service, 'match')).toEqual(['t553', 't600', 't451'])
    expect(groupOf(service, 'nearby')).toEqual(['t362', 't761'])
    const unfocused = arrangeSources('Посоветуй маршрут в Татрах для новичков без машины', P08, { mentions: (source) => inText.has(source.source_id), focus: false }).sources
    expect(groupOf(unfocused, 'match')).toEqual(['t553', 't600', 't451', 't362'])
    expect(groupOf(unfocused, 'nearby')).toEqual(['t761'])
    // Ни один источник место не упоминает — отбирать нечем: все карточки остаются, подсказка получает строку о месте.
    const nowhere = arrangeSources('Посоветуй маршрут в Татрах для новичков без машины', P08, { mentions: () => false })
    expect(nowhere.noPlace).toBe(true)
    expect(ids(nowhere.sources)).toEqual(ids(P08))
  })

  it('p09 «зимой в Беларуси на один день»: поездка на 14 дней по четырём странам убрана, подборки выходного дня — первыми', () => {
    for (const question of ['Куда поехать зимой в Беларуси на один день?', 'Куда съездить по Беларуси в январе одним днём?', 'Куды паехаць па Беларусі ўзімку на адзін дзень?']) {
      const { sources } = arrangeSources(question, P09)
      expect(ids(withoutNearby(sources)).slice(0, 2)).toEqual(['t672', 't635'])
      expect(groupOf(sources, 'nearby')).toEqual(expect.arrayContaining(['t155', 't594']))
      expect(sources[0].why).toBe('тур выходного дня')
    }
    // Мартовская однодневная поездка под «зимой» не убирается: месяц — не число.
    expect(groupOf(arrangeSources('Куда поехать зимой в Беларуси на один день?', P09).sources, 'match')).toEqual(['t672', 't635', 't135', 't566', 't187'])
  })

  it('p13 «з дітьми на вихідні у Польщі»: поездки на 3–7 дней убраны, Energylandia — первой', () => {
    for (const question of ['Куди поїхати з дітьми на вихідні у Польщі?', 'Куда поехать с детьми на выходные в Польше?', 'Where to go in Poland with kids for the weekend?']) {
      const cards = P13.map((card) => ({ ...card, place: { countries: [...(card.place?.countries ?? []), 'Poland', 'Польща'] } }))
      const { sources } = arrangeSources(question, cards)
      expect(sources[0]).toMatchObject({ source_id: '386', group: 'match', why: '1 день' })
      // Условие «на выходные» выделило две однодневные поездки — в подсказке они и первая по порядку из остальных.
      expect(groupOf(sources, 'match')).toEqual(['t386', 't263', 't816'])
      expect(groupOf(sources, 'nearby')).toEqual(['t637', 't178', 't177', 't421', 't438'])
    }
  })

  it('p15 «замки Беларуси за выходные»: подборка «19 маршрутов из Минска» остаётся среди первых, чужая страна — в nearby', () => {
    for (const question of ['Какие замки Беларуси можно объехать за выходные?', 'Замки в Беларуси на выходные', 'Якія замкі Беларусі можна аб’ехаць за выхадныя?']) {
      const { sources } = arrangeSources(question, P15)
      expect(ids(withoutNearby(sources))).toEqual(['t635', 't566', 't196', 't339', 't682'])
      expect(groupOf(sources, 'nearby')).toEqual(['t421'])
      expect(sources[0].why).toBe('тур выходного дня')
    }
  })
})

// #3353: условие «длина маршрута». Карточки и длины — из слепка индекса 12.11.2026 с фактом длины.
describe('цепочка порядка карточек (#3353): длина маршрута', () => {
  const HIKE = ['Поход', 'Хайкинг']
  const mnikowska = travel({ id: 559, title: 'Долина Мниковская', country: 'Польша', facts: { number_days: 1, categories: HIKE, distance_km: 9.6 } })
  const harz = travel({ id: 544, title: 'Тропа ведьм в Гарце: как пройти Hexenstieg', country: 'Германия', facts: { number_days: 6, categories: HIKE, distance_km: 96.6 } })
  const mullerthal = travel({ id: 761, title: 'Mullerthal Trail: 112 км по Люксембургу за 6 дней', country: 'Люксембург', facts: { number_days: 6, categories: HIKE, distance_km: 112 } })
  const gr21 = travel({ id: 628, title: 'GR21: пешком по Алебастровому берегу Нормандии', country: 'Франция', facts: { number_days: 9, categories: HIKE, distance_km: 186.3 } })
  const turbacz = travel({ id: 451, title: 'Гора Турбач (1310 м): поход в Горце, Польша', country: 'Польша', facts: { number_days: 1, categories: HIKE } })
  const vistula = travel({ id: 483, title: 'Веломаршрут вдоль Вислы: Wiślana Trasa Rowerowa', country: 'Польша', facts: { number_days: 1, categories: ['Веломаршрут'] } })
  const found = [gr21, mullerthal, turbacz, harz, vistula, mnikowska]

  it('«пеший маршрут не более 100 километров»: длиннее названного — в «рядом», подходящие первыми и названы в «почему подходит»', () => {
    const { sources, conditions } = arrangeSources('Пеший маршрут не более 100 километров', found)
    expect(conditions).toMatchObject({ maxKm: 100, route: 'foot' })
    // 186 и 112 км уходят в «рядом»; веломаршрут без длины — тоже: вопрос назвал пеший маршрут (#3416).
    expect(groupOf(sources, 'nearby').sort()).toEqual(['t483', 't628', 't761'])
    expect(groupOf(sources, 'match').slice(0, 2)).toEqual(['t544', 't559'])
    expect(sources.find((source) => source.source_id === '544')?.why).toBe('пеший маршрут, 97 км')
    expect(sources.find((source) => source.source_id === '559')?.why).toBe('пеший маршрут, 9,6 км')
    // Модель видит только подходящие: длинных маршрутов в подсказке нет.
    const prompt = ids(selectPromptSources(sources, 8, null, true))
    expect(prompt).not.toContain('t628')
    expect(prompt).not.toContain('t761')
    expect(prompt.slice(0, 2)).toEqual(['t544', 't559'])
  })

  it('«поход около 50 км»: запас 25 % — 60 км допустим, 120 км нет; статья без факта длины условие не нарушает', () => {
    const sixty = travel({ id: 1, title: 'Поход на 60 км', country: 'Польша', facts: { categories: HIKE, distance_km: 60 } })
    const far = travel({ id: 2, title: 'Поход на 120 км', country: 'Польша', facts: { categories: HIKE, distance_km: 120 } })
    const { sources } = arrangeSources('Поход около 50 км', [far, sixty, turbacz])
    expect(groupOf(sources, 'match')).toEqual(['t1', 't451'])
    expect(groupOf(sources, 'nearby')).toEqual(['t2'])
    // Турбач без длины остаётся в подсказке без числа в «почему подходит».
    expect(sources.find((source) => source.source_id === '451')?.why).toBe('пеший маршрут')
  })

  it('на польском и английском — тот же отбор', () => {
    for (const question of ['Szlak pieszy do 100 km', 'A hike of no more than 100 km', 'Піший маршрут до ста кілометрів', 'Пешы маршрут да ста кіламетраў']) {
      const { sources } = arrangeSources(question, found)
      expect({ question, nearby: groupOf(sources, 'nearby').filter((id) => id === 't628' || id === 't761').sort() }).toEqual({ question, nearby: ['t628', 't761'] })
      expect({ question, lead: groupOf(sources, 'match').slice(0, 2) }).toEqual({ question, lead: ['t544', 't559'] })
    }
  })

  it('все маршруты длиннее названного — ярус сайта честно пуст (#3464); до правила они оставались «ближайшим»', () => {
    const { sources } = arrangeSources('Маршрут до 5 км', [mullerthal, gr21])
    expect(ids(sources)).toEqual(['t761', 't628'])
    expect(sources.every((source) => !source.why && source.group === 'nearby')).toBe(true)
    expect(selectPromptSources(sources, 8, null, true)).toEqual([])
    // Состояние до #3464 — переключателем службы.
    const before = arrangeSources('Маршрут до 5 км', [mullerthal, gr21], { siteTier: 'off' }).sources
    expect(before.every((source) => !source.why && !source.group)).toBe(true)
  })

  it('вопрос без условия длины порядок не меняет', () => {
    const quests = [quest({ id: 7, title: 'Квест по Гродно', city: 'Гродно', country: 'Беларусь', facts: { duration_min: 100 } }), quest({ id: 53, title: 'Городница', city: 'Гродно', country: 'Беларусь', facts: { duration_min: 90 } })]
    expect(ids(arrangeSources('Какие квесты есть в Гродно?', [...quests, mnikowska]).sources)).toEqual(['q7', 'q53', 't559'])
  })

  // #3416 п.3, второй круг. Подбор lv121 «Szlak pieszy do 100 km w marcu» (оценка 21.11.2026): шесть карточек
  // из восьми — о велосипеде. Балл −1 опускал их, но велоквест Барановичей добирал подсказку до трёх и попадал
  // в ответ; на lv106 «…w Polsce» его убирал отбор по стране, а не вид маршрута.
  describe('вид маршрута: материал другого вида в подсказку не идёт (#3416)', () => {
    const paris = quest({ id: 48, title: 'Quest po Paryżu: od kilometra zerowego', city: 'Paryż', country: 'Франция', facts: { points: 12, duration_min: 180, difficulty: 'easy' } })
    const camino = travel({ id: 556, title: 'Польское Камино: Малопольская дорога Якова', country: 'Польша', facts: { number_days: 6, months: [10, 11, 12], categories: HIKE } })
    const baranovichi = quest({ id: 160, title: 'Quest rowerowy z Baranowicz: majątki Kotłubajów i Bohwiczów', city: 'Baranowicze', country: 'Беларусь', facts: { points: 11, duration_min: 300, route: 'bike' } })
    const grodno = quest({ id: 162, title: 'Quest rowerowy z Grodna: forty Twierdzy Grodzieńskiej', city: 'Grodno', country: 'Беларусь', facts: { points: 10, duration_min: 330, route: 'bike' } })
    // Запись фактов старого индекса вида не несёт — он читается из названия.
    const krakow = quest({ id: 125, title: 'Quest rowerowy z Krakowa: Twardowski, Tyniec i biała góra', city: 'Kraków', country: 'Польша' })
    const greenVelo = travel({ id: 541, title: 'Велопоход по Польше: GreenVelo и ночёвки', country: 'Польша', facts: { categories: ['Велопоход'], transports: ['Велосипед', 'Машина'] } })
    const lv121 = [baranovichi, grodno, camino, krakow, paris, greenVelo, vistula]
    const promptOf = (question: string, cards: readonly AiSource[]) => ids(selectPromptSources(arrangeSources(question, cards).sources, 8, null, true))

    it('lv121 «Szlak pieszy do 100 km w marcu» (страна не названа): велоквестов и веломаршрутов в подсказке нет', () => {
      const { sources, conditions } = arrangeSources('Szlak pieszy do 100 km w marcu', lv121)
      expect(conditions).toMatchObject({ route: 'foot', maxKm: 100, months: [3] })
      // #3464: городской квест без вида маршрута подсказку больше не добирает — названа граница длины.
      expect(groupOf(sources, 'match')).toEqual(['t556'])
      expect(groupOf(sources, 'nearby').sort()).toEqual(['q125', 'q160', 'q162', 'q48', 't483', 't541'])
      expect(promptOf('Szlak pieszy do 100 km w marcu', lv121)).toEqual(['t556'])
    })

    it('lv106 «Szlak pieszy do 30 km w Polsce» (страна названа): то же правило, а не только отбор по стране', () => {
      // Велоквест и велопоход Польши отбор по стране оставляет — убирает их вид маршрута.
      expect(promptOf('Szlak pieszy do 30 km w Polsce', lv121)).toEqual(['t556'])
      expect(promptOf('Szlak pieszy do 30 km w Polsce', [krakow, greenVelo, camino, mnikowska])).toEqual(['t559', 't556'])
    })

    it.each(['Пеший маршрут до 100 км в марте', 'Пешы маршрут да 100 км у сакавіку', 'Піший маршрут до 100 км у березні', 'A hiking trail under 100 km in March'])('«%s» — тот же отбор на языке вопроса', (question) => {
      expect(promptOf(question, lv121)).toEqual(['t556'])
    })

    it('симметрично: на вопрос о веломаршруте пеший поход в подсказку не идёт, велоквесты остаются', () => {
      expect(promptOf('Trasa rowerowa do 60 km', lv121)).not.toContain('t556')
      expect(promptOf('Trasa rowerowa do 60 km', lv121)).toEqual(expect.arrayContaining(['q160', 'q162', 'q125', 't541', 't483']))
    })

    it('вопрос с границей длины, а материал только другого вида — ярус сайта честно пуст (#3464)', () => {
      const { sources } = arrangeSources('Szlak pieszy do 100 km w marcu', [baranovichi, grodno, greenVelo])
      expect(ids(sources)).toEqual(['q160', 'q162', 't541'])
      expect(sources.every((source) => !source.why && source.group === 'nearby')).toBe(true)
      expect(promptOf('Szlak pieszy do 100 km w marcu', [baranovichi])).toEqual([])
    })

    it('вопрос без границы длины: материал другого вида остаётся как ближайшее, без строки «почему подходит»', () => {
      const { sources } = arrangeSources('Szlak pieszy w marcu', [baranovichi, grodno, greenVelo])
      expect(ids(sources)).toEqual(['q160', 'q162', 't541'])
      expect(sources.every((source) => !source.why && !source.group)).toBe(true)
      expect(promptOf('Szlak pieszy w marcu', [baranovichi])).toEqual(['q160'])
    })

    it('подборка с одной категорией «Веломаршрут» опускается, но не убирается; однозначные велоквест и велопоход — убираются', () => {
      const krakowRoutes = travel({ id: 636, title: 'Что посмотреть вокруг Кракова: 18 маршрутов', country: 'Польша', facts: { categories: ['Веломаршрут', 'Самостоятельное путешествие', 'Тур выходного дня'] } })
      const { sources } = arrangeSources('Szlak pieszy do 100 km w marcu', [krakowRoutes, baranovichi, greenVelo, camino, paris])
      // Граница длины названа (#3464): в подсказке только подтверждённый пеший маршрут; подборка и квест — «рядом».
      expect(groupOf(sources, 'match')).toEqual(['t556'])
      expect(groupOf(sources, 'nearby').sort()).toEqual(['q160', 'q48', 't541', 't636'])
      // Без границы длины правило прежнее: подборка опущена, но не убрана.
      const soft = arrangeSources('Szlak pieszy w marcu', [krakowRoutes, baranovichi, greenVelo, camino, paris]).sources
      expect(groupOf(soft, 'match')).toEqual(['t556', 'q48', 't636'])
      expect(groupOf(soft, 'nearby').sort()).toEqual(['q160', 't541'])
    })

    it('вопрос без вида маршрута велоквесты не убирает', () => {
      expect(promptOf('Co zobaczyć w marcu?', lv121)).toEqual(expect.arrayContaining(['q160', 'q162', 'q125']))
      expect(promptOf('Jakie questy macie w Baranowiczach?', lv121)).toEqual(['q160'])
    })

    // #3416 п.3, третий круг (приёмка 21.11.2026). «Остаётся чем ответить» значило «осталась карточка без
    // нарушения»: велоквест уходил, а в подсказке оставалась одна карточка без вида маршрута — добор, а не ответ.
    describe('другой вид убирается, только когда остаётся карточка названного вида', () => {
      const szczuczyn = quest({ id: 71, title: 'Quest po Szczuczynie: mały Wersal i miasto lotników', city: 'Szczuczyn', country: 'Беларусь', facts: { points: 8, duration_min: 90, difficulty: 'easy' } })
      const rabka = travel({ id: 603, title: 'Зимний поход из Рабки-Здруй к Schronisko PTTK na Maciejowej', country: 'Польша', facts: { number_days: 1, categories: HIKE, distance_km: 5 } })
      const ruins = travel({ id: 591, title: 'Две руины по дороге к Балтике: Kamionna и Otyń', country: 'Польша', facts: { number_days: 1, categories: ['Автопутешествие'], transports: ['Машина'] } })
      const montBlanc = travel({ id: 470, title: 'Tour du Mont Blanc - Вокруг Монблана 170км за 10 дней', country: 'Франция', facts: { number_days: 10, categories: HIKE, distance_km: 170 } })

      it('lv132 «Szlak pieszy w Szkocji»: карточки места — квест без вида маршрута и велоквест, велоквест остаётся', () => {
        // Служба отбирает карточки места по всему тексту источника: у места их две, поход Рабки — вне места.
        const ofPlace = new Set([szczuczyn, krakow])
        const { sources, noPlace } = arrangeSources('Szlak pieszy w Szkocji', [szczuczyn, krakow, greenVelo, rabka, paris], { mentions: (source) => ofPlace.has(source) })
        expect(noPlace).toBe(false)
        expect(groupOf(sources, 'match')).toEqual(['q71', 'q125'])
        expect(groupOf(sources, 'nearby')).toEqual(['t541', 't603', 'q48'])
        // Балл −1 у велоквеста остаётся: без совпадения он опущен, а не убран.
        expect(sources.every((source) => !source.why)).toBe(true)
      })

      it('карточка названного вида среди карточек места есть — велоквест уходит в «рядом»', () => {
        const ofPlace = new Set([szczuczyn, krakow, rabka])
        const { sources } = arrangeSources('Szlak pieszy w Szkocji', [szczuczyn, krakow, greenVelo, rabka, paris], { mentions: (source) => ofPlace.has(source) })
        expect(groupOf(sources, 'match')).toEqual(['t603', 'q71'])
        expect(groupOf(sources, 'nearby')).toEqual(['q125', 't541', 'q48'])
      })

      it('lv122 «…szlak pieszy powyżej 300 km»: подтверждённого маршрута нет — ярус сайта честно пуст (#3464)', () => {
        const question = 'Jaki długi szlak pieszy powyżej 300 km polecacie?'
        const { sources, conditions } = arrangeSources(question, [ruins, greenVelo, baranovichi, vistula, montBlanc])
        expect(conditions).toMatchObject({ route: 'foot', minKm: 300 })
        // Автопоездка, велопоход и велоквест ответом не служат, поход на 170 км короче границы.
        expect(groupOf(sources, 'match')).toEqual([])
        expect(groupOf(sources, 'nearby').sort()).toEqual(['q160', 't470', 't483', 't541', 't591'])
        // До #3464 (третий круг) подсказку добирала автопоездка `t591` — её модель и выдавала за длинный маршрут.
        expect(groupOf(arrangeSources(question, [ruins, greenVelo, baranovichi, vistula, montBlanc], { siteTier: 'off' }).sources, 'match')).toEqual(['t591', 't541', 'q160', 't483'])
      })

      it('вопрос назвал вид маршрута, а у названного места нет карточек — подсказка пуста (#3464)', () => {
        const { sources, noPlace } = arrangeSources('Szlak pieszy w Szkocji', [szczuczyn, krakow, rabka], { mentions: () => false })
        expect(noPlace).toBe(true)
        // Ни городской квест, ни велоквест, ни поход в Польше «пешим маршрутом в Шотландии» не станут.
        expect(groupOf(sources, 'match')).toEqual([])
        expect(groupOf(sources, 'nearby')).toEqual(['q71', 'q125', 't603'])
        // Вариант `nearest`: «ближайшим» остаётся материал названного вида.
        const nearest = arrangeSources('Szlak pieszy w Szkocji', [szczuczyn, krakow, rabka], { mentions: () => false, siteTier: 'nearest' })
        expect(groupOf(nearest.sources, 'match')).toEqual(['t603'])
        expect(groupOf(nearest.sources, 'nearby')).toEqual(['q71', 'q125'])
      })

      it('граница длины без подтверждённой карточки: ни карточка без вида маршрута, ни другой вид подсказку не добирают', () => {
        expect(promptOf('Szlak pieszy do 100 km w marcu', [paris, baranovichi])).toEqual([])
        expect(promptOf('Trasa rowerowa do 60 km', [paris, camino])).toEqual([])
        // Без границы длины обе остаются «ближайшим из того, что есть», как раньше.
        expect(promptOf('Szlak pieszy w marcu', [paris, baranovichi])).toEqual(['q48', 'q160'])
      })
    })
  })
})

// #3464: правило «ни одна карточка не подходит под условия — ярус сайта честно пуст» и его варианты.
// Карточки и вопросы — из базы оценки 05.12.2026 (`.codex-temp/sprint29/train-place/eval-before-x3`).
describe('ярус сайта честно пуст (#3464): карточка подтверждает фактом, что она — маршрут из вопроса', () => {
  const HIKE = ['Поход']
  const camino = travel({ id: 556, title: 'Польское Камино: Малопольская дорога Якова', country: 'Польша', facts: { number_days: 6, categories: HIKE } })
  const rabka = travel({ id: 603, title: 'Зимний поход из Рабки-Здруй к Schronisko PTTK na Maciejowej', country: 'Польша', facts: { number_days: 1, categories: HIKE, distance_km: 5 } })
  const montBlanc = travel({ id: 470, title: 'Tour du Mont Blanc - Вокруг Монблана 170км за 10 дней', country: 'Франция', facts: { number_days: 10, categories: HIKE, distance_km: 170 } })
  const mountains = travel({ id: 637, title: 'Горы Польши: 19 пеших маршрутов', country: 'Польша, Словакия', facts: { categories: HIKE } })
  const warsaw = travel({ id: 177, title: 'Польша. Варшава - Закопане - Морское Око - Краков.', country: 'Польша', facts: { number_days: 4, months: [3] } })
  const ruins = travel({ id: 591, title: 'Две руины по дороге к Балтике: Kamionna и Otyń', country: 'Польша', facts: { number_days: 1, categories: ['Автопутешествие'], transports: ['Машина'] } })
  const paris = quest({ id: 48, title: 'Quest po Paryżu: od kilometra zerowego', city: 'Paryż', country: 'Франция', facts: { points: 12, duration_min: 180 } })
  const wroclaw = quest({ id: 250, title: 'Wrocław: dzwon grzesznika i cienie Starego Miasta', city: 'Wrocław', country: 'Польша', facts: { points: 9, duration_min: 100 } })
  const lakes = quest({ id: 158, title: 'Квест озёрами Хотомли: Святое озеро и колокола под водой', city: 'оз. Хотомля', country: 'Беларусь', facts: { points: 9, duration_min: 150, route: 'foot' } })
  const bikeQuest = quest({ id: 160, title: 'Quest rowerowy z Baranowicz: majątki Kotłubajów i Bohwiczów', city: 'Baranowicze', country: 'Беларусь', facts: { points: 11, duration_min: 300, route: 'bike' } })
  const promptOf = (question: string, cards: readonly AiSource[], options: Parameters<typeof arrangeSources>[2] = {}) => ids(selectPromptSources(arrangeSources(question, cards, options).sources, 8, null, true))

  it.each([
    ['lv122', 'Jaki długi szlak pieszy powyżej 300 km polecacie?', [ruins, bikeQuest, montBlanc, paris]],
    ['lv127', 'Trasa rowerowa do 40 km w okolicach Wrocławia', [wroclaw]],
    ['lv118', 'Параіце доўгі паход, больш за 200 км', [paris, wroclaw, ruins]],
    ['lv108', 'Піший маршрут до ста кілометрів', [paris, wroclaw]],
  ])('%s «%s»: подтверждённого маршрута нет — подсказка пуста, всё найденное — «рядом»', (_id, question, cards) => {
    const { sources } = arrangeSources(question, cards)
    expect(groupOf(sources, 'match')).toEqual([])
    expect(groupOf(sources, 'nearby').sort()).toEqual(ids(cards).sort())
    expect(promptOf(question, cards)).toEqual([])
    // До правила подсказка добиралась: хотя бы одна из этих карточек шла модели.
    expect(promptOf(question, cards, { siteTier: 'off' }).length).toBeGreaterThan(0)
  })

  it('граница длины: остаются карточки с подтверждённым видом либо длиной; квест без вида, автопоездка и статья о городах — «рядом»', () => {
    // lv109 «Пешы маршрут да дваццаці кіламетраў у Польшчы»: до правила четырёхдневная поездка Варшава — Краков шла в ответ «20-километровым маршрутом».
    expect(promptOf('Пешы маршрут да дваццаці кіламетраў у Польшчы', [warsaw, camino, mountains])).toEqual(['t556', 't637'])
    // lv121: пеший маршрут без факта длины остаётся (вид подтверждён), городской квест — нет.
    expect(promptOf('Szlak pieszy do 100 km w marcu', [paris, camino])).toEqual(['t556'])
    // lv124: подборка пеших маршрутов остаётся ближайшим, квест Парижа — нет.
    expect(promptOf('Recommend a long-distance hike of at least 400 km', [mountains, paris])).toEqual(['t637'])
    // Пеший квест (тег каталога) — тоже маршрут названного вида.
    expect(promptOf('Піший маршрут до ста кілометрів', [lakes, paris, wroclaw])).toEqual(['q158'])
    // Длина в границах подтверждает и без слова о виде в вопросе.
    expect(promptOf('Маршрут до 20 км', [rabka, ruins, paris])).toEqual(['t603'])
  })

  it('вопрос о квесте с границей длины: квест без факта длины остаётся «ближайшим», статью подтверждает только длина', () => {
    // Приёмка 05.12.2026: длины нет ни у одного квеста каталога — «Квест в Минске до 5 км» получал пустую
    // подсказку при живых квестах Минска, а «Пеший квест до 3 км в Кракове» — статьи о пеших маршрутах.
    const minsk = quest({ id: 7, title: 'Квест по Минску: Верхний город', city: 'Минск', country: 'Беларусь', facts: { points: 10, duration_min: 120 } })
    const krakowQuest = quest({ id: 2, title: 'Квест по Кракову: Вавельский дракон', city: 'Краков', country: 'Польша', facts: { points: 10, duration_min: 120 } })
    const cityGuide = travel({ id: 568, title: 'Минск: что посмотреть за день', country: 'Беларусь', facts: { months: [6] } })

    const asked = arrangeSources('Квест в Минске до 5 км', [minsk, cityGuide])
    expect(asked.conditions).toMatchObject({ kind: 'quest', maxKm: 5 })
    expect(groupOf(asked.sources, 'nearby')).toEqual(['t568'])
    // Квест в подсказке, но без строки «почему подходит»: границу длины он не подтвердил.
    expect(withoutNearby(asked.sources).map((source) => [source.source_id, source.why])).toEqual([['7', undefined]])

    // Пеший маршрут без длины и статья-подборка на вопрос о квесте — не тот вид материала; с длиной в границах статья остаётся.
    expect(promptOf('Пеший квест до 3 км в Кракове', [krakowQuest, mountains, camino])).toEqual(['q2'])
    expect(promptOf('Пеший квест до 6 км', [krakowQuest, rabka, camino])).toEqual(expect.arrayContaining(['q2', 't603']))
    expect(promptOf('Пеший квест до 6 км', [krakowQuest, rabka, camino])).not.toContain('t556')
    // Квест другого вида уходит и здесь; вопрос о маршруте (не о квесте) правило не меняет.
    expect(promptOf('Пеший квест до 3 км', [bikeQuest, krakowQuest])).toEqual(['q2'])
    expect(promptOf('Szlak pieszy do 100 km w marcu', [paris, camino])).toEqual(['t556'])
    // Вариант `off` — как до правила пустого яруса.
    expect(promptOf('Квест в Минске до 5 км', [minsk, cityGuide], { siteTier: 'off' })).toContain('q7')
  })

  it('вопрос без границы длины и с карточками места правило не трогает: «пешком по городу» городские материалы не теряет', () => {
    // Вид маршрута у городских материалов каталог не называет: требовать его подтверждения на любой вопрос с
    // видом (отвергнутый вариант) оставило бы «Что посмотреть в Кракове пешком?» без единой карточки.
    const krakow = travel({ id: 568, title: 'Краков: путеводитель по местам', country: 'Польша', snippet: 'Что посмотреть в Кракове за день', facts: { months: [6] } })
    const questKrakow = quest({ id: 2, title: 'Квест по Кракову: Вавельский дракон', city: 'Краков', country: 'Польша', facts: { points: 10, duration_min: 120 } })
    const { sources, conditions } = arrangeSources('Что посмотреть в Кракове пешком за день?', [krakow, questKrakow])
    expect(conditions.route).toBe('foot')
    expect(ids(withoutNearby(sources)).sort()).toEqual(['q2', 't568'])
  })

  it('варианты правила на lv132 «Szlak pieszy w Szkocji» без карточек места', () => {
    const cards = [paris, bikeQuest, rabka, lakes]
    const none = { mentions: () => false }
    // off и length: место без карточек — все найденные «ближайшее» (другой вид убран только потому, что есть совпавший).
    expect(promptOf('Szlak pieszy w Szkocji', cards, { ...none, siteTier: 'off' })).toEqual(['q48', 't603', 'q158'])
    expect(promptOf('Szlak pieszy w Szkocji', cards, { ...none, siteTier: 'length' })).toEqual(['q48', 't603', 'q158'])
    // nearest: только материал названного вида.
    expect(promptOf('Szlak pieszy w Szkocji', cards, { ...none, siteTier: 'nearest' })).toEqual(['t603', 'q158'])
    // route (по умолчанию) и place: у места нет карточек — подсказка пуста, признак «материала о месте нет» остаётся.
    expect(promptOf('Szlak pieszy w Szkocji', cards, none)).toEqual([])
    expect(promptOf('Szlak pieszy w Szkocji', cards, { ...none, siteTier: 'route' })).toEqual([])
    expect(promptOf('Szlak pieszy w Szkocji', cards, { ...none, siteTier: 'place' })).toEqual([])
    expect(arrangeSources('Szlak pieszy w Szkocji', cards, none).noPlace).toBe(true)
  })

  it('место без карточек и вопрос без вида маршрута: «ближайшее из того, что есть» остаётся, как до правила', () => {
    const { sources, noPlace } = arrangeSources('Что посмотреть в Гданьске?', [warsaw, paris], { mentions: () => false })
    expect(noPlace).toBe(true)
    expect(ids(withoutNearby(sources))).toEqual(['t177', 'q48'])
    // Только вариант `place` опустошает подсказку и здесь: место по тексту узнаётся не всегда («в Питер» при
    // квестах Санкт-Петербурга), и честный ответ «нет, ближайшее — …» он заменил бы запасной фразой.
    expect(promptOf('Что посмотреть в Гданьске?', [warsaw, paris], { mentions: () => false, siteTier: 'place' })).toEqual([])
  })
})

// #3464 п.1: место вопроса читает общий разбор — месяц и часть света строкой «материала о месте нет» не
// становятся, а место после «на» становится.
describe('место вопроса для отбора карточек — общий разбор (#3464)', () => {
  const HIKE = ['Поход']
  const rabka = travel({ id: 603, title: 'Зимний поход из Рабки-Здруй к Schronisko PTTK na Maciejowej', country: 'Польша', facts: { number_days: 1, categories: HIKE, distance_km: 5 } })
  const camino = travel({ id: 556, title: 'Польское Камино: Малопольская дорога Якова', country: 'Польша', facts: { number_days: 6, categories: HIKE } })
  const none = { mentions: () => false }

  it.each(['A hiking trail under 100 km in March', 'Which hiking trail can I walk in 4 days in June?', 'Пеший маршрут в Европе до 100 км', 'Szlak pieszy w Azji', 'Best hiking trails in the World'])(
    'месяц, часть света и «весь мир» — не место без карточек: «%s»',
    (question) => {
      expect(arrangeSources(question, [rabka, camino], none).noPlace).toBe(false)
    },
  )

  it.each(['Пеший маршрут в Шотландии', 'Szlak pieszy w Szkocji', 'Пеший маршрут на Кубани', 'Szlak pieszy na Mazurach', 'Пеший маршрут в Миргороде', 'Пеший маршрут в Нижней Саксонии'])(
    'место, о котором в карточках ничего нет, — признак «материала о месте нет»: «%s»',
    (question) => {
      expect(arrangeSources(question, [rabka, camino], none).noPlace).toBe(true)
    },
  )

  it('упоминание по умолчанию — общий разбор формы: «szkołę» в карточке местом «Szkocji» её не делает', () => {
    const szczuczyn = quest({ id: 71, title: 'Quest po Szczuczynie: mały Wersal i miasto lotników', city: 'Szczuczyn', country: 'Беларусь', facts: { points: 8 } })
    const withSchool: AiSource = { ...szczuczyn, snippet: 'Городской квест по городу Szczuczyn (Беларусь). Szkołę pijarów zamknięto po powstaniu' }
    const scotland = travel({ id: 900, title: 'West Highland Way: pieszo przez Szkocję', country: 'Великобритания', facts: { categories: HIKE } })
    expect(arrangeSources('Szlak pieszy w Szkocji', [withSchool, rabka]).noPlace).toBe(true)
    const found = arrangeSources('Szlak pieszy w Szkocji', [withSchool, rabka, scotland])
    expect(found.noPlace).toBe(false)
    expect(ids(withoutNearby(found.sources))).toContain('t900')
  })
})

describe('ярус сайта пуст на вопрос с границей длины — кандидатами встают статьи с известной длиной (#4208, lv108)', () => {
  // lv108 «Піший маршрут до ста кілометрів», приёмка 13.12.2026 (3 из 3): подбор отдал восемь квестов на языке
  // вопроса, длины нет ни у одного — подсказка пуста, ответ «матеріалів поки немає» при статьях о походах.
  const WALK = ['Поход', 'Хайкинг']
  const paris = quest({ id: 48, title: 'Квест Парижем: від нульового кілометра', city: 'Париж', country: 'Франция', facts: { points: 12, duration_min: 180 } })
  const toledo = quest({ id: 367, title: 'Квест по Толедо: три віри одного пагорба', city: 'Толедо', country: 'Испания', facts: { points: 10, duration_min: 150 } })
  const poznan = quest({ id: 251, title: 'Квест по Познані: Людгарда, відьма з Хвалішева і привиди острова', city: 'Познань', country: 'Польша', facts: { points: 10, duration_min: 150 } })
  const harz = travel({ id: 544, title: 'Тропа ведьм в Гарце: как пройти Hexenstieg', country: 'Германия', facts: { number_days: 5, categories: WALK, distance_km: 96.6 } })
  const valley = travel({ id: 601, title: 'Долина Мниковская', country: 'Польша', facts: { number_days: 1, categories: WALK, distance_km: 9.6 } })
  const mullerthal = travel({ id: 761, title: 'Mullerthal Trail: 112 км по Люксембургу за 6 дней', country: 'Люксембург', facts: { number_days: 6, categories: WALK, distance_km: 112 } })
  const lakesByBike = travel({ id: 700, title: 'Веломаршрут из Минска по Сарочанским озёрам за день', country: 'Беларусь', facts: { categories: ['Веломаршрут'], transports: ['Велосипед'], distance_km: 48.7 } })
  const found = [paris, toledo, poznan]
  const question = 'Піший маршрут до ста кілометрів'

  it('найдены одни квесты: подсказку занимают статьи с длиной в границах, длиннее границы и веломаршрут — «рядом»', () => {
    expect(withoutNearby(arrangeSources(question, found).sources)).toEqual([])
    const arranged = arrangeWithLengthRoutes(question, found, {}, () => [harz, valley, mullerthal, lakesByBike])
    expect(groupOf(arranged.sources, 'match')).toEqual(['t544', 't601'])
    expect(groupOf(arranged.sources, 'nearby').sort()).toEqual(['q251', 'q367', 'q48', 't700', 't761'])
    // Строка «почему подходит» несёт саму длину — модель называет её, а не выдумывает.
    expect(withoutNearby(arranged.sources).map((source) => source.why)).toEqual(['пеший маршрут, 97 км', 'пеший маршрут, 9,6 км'])
    expect(arranged.noPlace).toBe(false)
  })

  it('место вопроса сверяет тот же отбор: «у Польшчы» — только маршрут Польши', () => {
    const arranged = arrangeWithLengthRoutes('Пешы маршрут да дваццаці кіламетраў у Польшчы', found, {}, () => [harz, valley, mullerthal])
    expect(groupOf(arranged.sources, 'match')).toEqual(['t601'])
  })

  it('статей нужной длины нет — ярус остаётся честно пустым; повтор найденного не удваивается', () => {
    const none = arrangeWithLengthRoutes('Пеший маршрут длиннее 300 км', found, {}, () => [harz, valley, mullerthal])
    expect(withoutNearby(none.sources)).toEqual([])
    const twice = arrangeWithLengthRoutes(question, [paris, mullerthal], {}, () => [mullerthal, harz])
    expect(ids(twice.sources).sort()).toEqual(['q48', 't544', 't761'])
  })

  it('место, о котором материала нет: маршруты других мест его не подменяют — ярус остаётся пустым', () => {
    for (const asked of ['Маршрут до 20 км в Нарнии', 'A trail under 20 km in the Narnia', 'Пеший маршрут до 20 км в Нарнии']) {
      const arranged = arrangeWithLengthRoutes(asked, found, {}, () => [harz, valley, mullerthal])
      expect({ asked, prompt: ids(withoutNearby(arranged.sources)), noPlace: arranged.noPlace }).toEqual({ asked, prompt: [], noPlace: true })
    }
  })

  it('вопрос без границы длины, подсказка с карточкой и режим страницы статей не запрашивают', () => {
    const routes = jest.fn(() => [harz, valley])
    // Границы длины нет.
    expect(arrangeWithLengthRoutes('Піший маршрут у Франції', found, {}, routes).sources).toEqual(arrangeSources('Піший маршрут у Франції', found).sources)
    // Подсказка не пуста: найденная статья границу подтвердила сама.
    expect(groupOf(arrangeWithLengthRoutes(question, [paris, valley], {}, routes).sources, 'match')).toEqual(['t601'])
    // Режим страницы (#3290): порядок без групп, карточки уже выбраны.
    expect(arrangeWithLengthRoutes(question, found, { groups: false }, routes).sources).toEqual(arrangeSources(question, found, { groups: false }).sources)
    // Правило пустого яруса выключено — подсказка добирается как до #3464.
    expect(arrangeWithLengthRoutes(question, found, { siteTier: 'off' }, routes).sources).toEqual(arrangeSources(question, found, { siteTier: 'off' }).sources)
    expect(routes).not.toHaveBeenCalled()
  })
})

// #5281 п.10: приёмка поезда s29b, локальный стенд 22.12.2026. «Маршрут в Новой Зеландии» клал в подсказку восемь
// чужих карточек (до поезда — две, по слову «Новой»), «Маршрут до 20 км в Новой Зеландии» — две «подтверждённые»
// длиной, и модель в одном прогоне написала «вот что есть в Новой Зеландии» про белорусское озеро.
describe('страна названа, а материалов о ней на сайте нет — ярус сайта честно пуст (#5281)', () => {
  const SITE = new Set(['BY', 'PL', 'DK', 'JP'])
  const italy = travel({ id: 12, title: 'О путешествии по Италии с палаткой', country: 'Италия', facts: { number_days: 14 } })
  const river = travel({ id: 701, title: 'Пеший маршрут вдоль реки Бяла Пшемша', country: 'Польша', facts: { categories: ['Поход'], distance_km: 14 } })
  const lake = travel({ id: 702, title: 'Веломаршрут 15 км на лесное озеро', country: 'Беларусь', facts: { categories: ['Веломаршрут'], transports: ['Велосипед'], distance_km: 15 } })
  const almaty = quest({ id: 301, title: 'Квест по Алматы: родина яблок', city: 'Алматы', country: 'Казахстан', facts: { points: 9, duration_min: 120 } })
  const copenhagen = travel({ id: 703, title: 'Копенгаген и остров Зеландия за три дня', country: 'Дания', snippet: 'Замки Зеландии и белые скалы Мёна', facts: { number_days: 3 } })
  const kyoto = quest({ id: 302, title: 'Квест по Киото: от Гиона к храму', city: 'Киото', country: 'Япония', facts: { points: 10, duration_min: 150 } })
  const found = [italy, river, lake, almaty]
  const promptOf = (question: string, cards: readonly AiSource[], options: Parameters<typeof arrangeSources>[2] = { siteCountries: SITE }) => ids(withoutNearby(arrangeSources(question, cards, options).sources))

  it.each([
    'Маршрут в Новой Зеландии',
    'маршрут в новой зеландии',
    'Што паглядзець у Новай Зеландыі?',
    'Що подивитися в Новій Зеландії?',
    'Co zobaczyć w Nowej Zelandii?',
    'What to see in New Zealand?',
    'Что посмотреть в Перу?',
  ])('«%s»: подсказка пуста, найденное — «рядом», признак «материала о месте нет»', (question) => {
    const { sources, noPlace } = arrangeSources(question, found, { siteCountries: SITE })
    expect({ question, prompt: ids(withoutNearby(sources)), nearby: groupOf(sources, 'nearby').sort(), noPlace }).toEqual({ question, prompt: [], nearby: ids(found).sort(), noPlace: true })
    // До правила «ближайшее из того, что есть» шло модели целиком.
    expect(promptOf(question, found, {}).length).toBe(found.length)
  })

  it('граница длины: карточки других стран, подтверждённые длиной, ответом не служат; добор статьями — тоже', () => {
    const question = 'Маршрут до 20 км в Новой Зеландии'
    expect(promptOf(question, found, {})).toEqual(['t701', 't702'])
    expect(promptOf(question, found)).toEqual([])
    const widened = arrangeWithLengthRoutes(question, [almaty], { siteCountries: SITE }, () => [river, lake])
    expect({ prompt: ids(withoutNearby(widened.sources)), noPlace: widened.noPlace }).toEqual({ prompt: [], noPlace: true })
  })

  it('слово названия страны в чужом материале её не заменяет: датская Зеландия — не Новая Зеландия', () => {
    const cards = [copenhagen, italy]
    const everywhere = { mentions: (source: AiSource) => source === copenhagen }
    expect(promptOf('Маршрут в Новой Зеландии', cards, { ...everywhere, siteCountries: SITE })).toEqual([])
    expect(arrangeSources('Маршрут в Новой Зеландии', cards, { ...everywhere, siteCountries: SITE }).noPlace).toBe(true)
  })

  it('материал страны на сайте есть — правило не действует: карточки страны, а без них — прежнее «ближайшее»', () => {
    expect(promptOf('Что посмотреть в Японии?', [kyoto, italy])).toEqual(['q302'])
    // Страна на сайте есть, но подбор её карточек не нашёл: решает прежняя цепочка, а не это правило.
    expect(promptOf('Что посмотреть в Японии?', found)).toEqual(ids(found))
    expect(promptOf('Что посмотреть в Дании?', found)).toEqual(ids(found))
  })

  it('город без материала остаётся с «ближайшим»: его страна неизвестна или есть на сайте', () => {
    const { sources, noPlace } = arrangeSources('Что посмотреть в Гданьске?', found, { siteCountries: SITE, mentions: () => false })
    expect({ prompt: ids(withoutNearby(sources)), noPlace }).toEqual({ prompt: ids(found), noPlace: true })
  })

  it('место вопроса — куда едут: страна после «откуда» считается, только когда другой не названо', () => {
    // «Из Новой Зеландии в Польшу» — вопрос о Польше.
    expect(promptOf('Маршрут из Новой Зеландии в Польшу', found)).toEqual(['t701'])
    // «Из Польши в Новую Зеландию» — о Новой Зеландии, карточки Польши ответом не служат.
    expect(promptOf('Маршрут из Польши в Новую Зеландию', found)).toEqual([])
    expect(promptOf('Куда поехать из Новой Зеландии на выходные?', found)).toEqual([])
  })

  it('едут в город, а страна названа только как «откуда» — правило не действует', () => {
    expect(promptOf('Лечу из Турции в Гданьск, что посмотреть?', found)).toEqual(ids(found))
  })

  it('две страны, об одной материал есть — правило не действует', () => {
    expect(promptOf('Что выбрать: Новую Зеландию или Японию?', found)).toEqual(ids(found))
  })

  it('исключение («кроме Перу») и слово не о стране правило не включают', () => {
    expect(promptOf('Куда поехать, кроме Перу?', found)).toEqual(ids(found))
    expect(promptOf('Новые маршруты и квесты', found)).toEqual(ids(found))
  })

  it('правило выключено (`siteTier: off`) и план по дням без списка стран — подсказка как до правила', () => {
    expect(promptOf('Маршрут в Новой Зеландии', found, { siteCountries: SITE, siteTier: 'off' })).toEqual(ids(found))
  })
})

describe('ярус сайта: место, уточнённое прилагательным страны (#5281, п.5)', () => {
  const salzburg = quest({ id: 401, title: 'Quest po Salzburgu', city: 'Зальцбург', country: 'Австрия' })
  const hallstatt = travel({ id: 402, title: 'Гальштат зимой: озеро и Альпы', country: 'Австрия', snippet: 'Зимний Гальштат в Альпах' })
  const karpacz = quest({ id: 403, title: 'Quest po Karpaczu', city: 'Карпач', country: 'Польша' })
  const dolomites = travel({ id: 404, title: 'Доломиты: неделя в Альпах', country: 'Италия', snippet: 'Тропы Доломитовых Альп' })
  const found = [salzburg, hallstatt, karpacz, dolomites]
  // Служба сверяет место по всему тексту источника; здесь текст — эта таблица.
  const TEXT: Record<string, string> = {
    q401: 'Зальцбург у подножия Альп. Salzburg leży u stóp Alp. Salzburg at the foot of the Alps',
    t402: 'Гальштат в Альпах. Hallstatt w Alpach. Hallstatt in the Alps',
    q403: 'Карпач называют воротами в Альпы Силезии. Karpacz — jak w Alpach. Karpacz feels like the Alps',
    t404: 'Доломитовые Альпы. Dolomity w Alpach. The Dolomites in the Alps',
  }
  const options = { mentions: (source: AiSource, places: readonly string[]) => places.some((place) => new RegExp(place.slice(0, 3), 'iu').test(TEXT[ids([source])[0]])) }
  const promptOf = (question: string) => ids(withoutNearby(arrangeSources(question, found, options).sources))

  it.each([
    ['Szlak pieszy w Alpach Austriackich', ['q401', 't402']],
    ['Что посмотреть в Австрийских Альпах?', ['q401', 't402']],
    ['Что посмотреть в австрийских Альпах?', ['q401', 't402']],
    ['What to see in the Austrian Alps?', ['q401', 't402']],
    ['Что посмотреть в Итальянских Альпах?', ['t404']],
  ])('«%s» — карточки места только названной страны; остальные — «рядом»', (question, expected) => {
    const { sources } = arrangeSources(question, found, options)
    expect({ question, prompt: ids(withoutNearby(sources)).sort() }).toEqual({ question, prompt: expected })
    expect(groupOf(sources, 'nearby').sort()).toEqual(ids(found).filter((id) => !expected.includes(id)).sort())
  })

  it('место без прилагательного страны — все его карточки; страна, которой среди карточек места нет, отбор не сужает', () => {
    expect(promptOf('Что посмотреть в Альпах?').sort()).toEqual(['q401', 'q403', 't402', 't404'])
    expect(promptOf('Что посмотреть во Французских Альпах?').sort()).toEqual(['q401', 'q403', 't402', 't404'])
  })
})

describe('ярус сайта: прилагательное страны без названного места отбор не сужает (#5281, п.5)', () => {
  it('«квесты на польском языке» — не о Польше', () => {
    const cards = [quest({ id: 405, title: 'Квест по Вильнюсу', city: 'Вильнюс', country: 'Литва' }), quest({ id: 406, title: 'Квест по Гданьску', city: 'Гданьск', country: 'Польша' })]
    expect(ids(withoutNearby(arrangeSources('Есть ли квесты на польском языке?', cards).sources))).toEqual(['q405', 'q406'])
  })

  it('«в Итальянских Альпах» — текст об Альпах без слова «итальянские» место упоминает', () => {
    const { mentionsAnyPlace } = jest.requireActual('@/api/aiAssist/promptPlace') as typeof import('@/api/aiAssist/promptPlace')
    const dolomites = travel({ id: 407, title: 'Доломиты за неделю', country: 'Италия' })
    const vienna = travel({ id: 408, title: 'Вена зимой', country: 'Австрия' })
    const mentions = (source: AiSource, places: readonly string[]) => mentionsAnyPlace(places, source === dolomites ? 'Неделя в Альпах с палаткой' : 'Кофейни Вены')
    const { sources, noPlace } = arrangeSources('Что посмотреть в Итальянских Альпах?', [vienna, dolomites], { mentions })
    expect({ prompt: ids(withoutNearby(sources)), noPlace }).toEqual({ prompt: ['t407'], noPlace: false })
  })
})

describe('ярус сайта: составное название сверяется целиком (#5281, п.6)', () => {
  const bastei = travel({ id: 411, title: 'Зимний Дрезден и Бастай', country: 'Германия', snippet: 'Скалы Бастай в Саксонской Швейцарии' })
  const winter = travel({ id: 412, title: 'Зимний маршрут: Польша, Германия, Чехия', country: 'Германия, Польша, Чехия', snippet: 'День в Саксонской Швейцарии и вечер в Праге' })
  const dresden = quest({ id: 413, title: 'Квест по Дрездену: шествие князей', city: 'Дрезден', country: 'Германия' })
  const zurich = quest({ id: 414, title: 'Квест по Цюриху', city: 'Цюрих', country: 'Швейцария' })
  const found = [bastei, winter, dresden, zurich]
  const TEXT: Record<string, string> = {
    t411: 'Мост Бастай — главный вид Саксонской Швейцарии. Саксонскую Швейцарию видно с моста',
    t412: 'Заехали в Саксонскую Швейцарию, потом в Прагу',
    q413: 'Саксонская государственная опера, Цвингер и шествие князей. До Швейцарии отсюда далеко',
    q414: 'Цюрих — крупнейший город Швейцарии',
  }
  // Как служба: общий разбор места по всему тексту источника (`mentionsAnyPlace`).
  const { mentionsAnyPlace } = jest.requireActual('@/api/aiAssist/promptPlace') as typeof import('@/api/aiAssist/promptPlace')
  const options = { mentions: (source: AiSource, places: readonly string[]) => mentionsAnyPlace(places, TEXT[ids([source])[0]]) }

  it.each(['Что посмотреть в Саксонской Швейцарии?', 'Што паглядзець у Саксонскай Швейцарыі?', 'Что посмотреть в «Саксонской Швейцарии»?'])(
    '«%s» — квест Дрездена с «Саксонской оперой» в ответ не идёт',
    (question) => {
      const { sources, noPlace } = arrangeSources(question, found, options)
      expect({ question, prompt: ids(withoutNearby(sources)).sort(), nearby: groupOf(sources, 'nearby').sort(), noPlace }).toEqual({
        question,
        prompt: ['t411', 't412'],
        nearby: ['q413', 'q414'],
        noPlace: false,
      })
    },
  )

  it('одно слово названия по-прежнему сверяется одним словом', () => {
    expect(ids(withoutNearby(arrangeSources('Что посмотреть в Саксонии?', found, { mentions: (source, places) => mentionsAnyPlace(places, `${TEXT[ids([source])[0]]} Саксония`) }).sources)).length).toBe(4)
  })
})

describe('сравнение двух квестов ставит карточки по факту (#5281, п.8)', () => {
  // Каталог знает город на всех локалях — как место карточки в индексе.
  const inCity = (source: AiSource, cities: string[]): AiSource => ({ ...source, place: { cities, countries: ['Португалия'] } })
  const lisbon = inCity(quest({ id: 421, title: 'Lisbon quest: from Alfama to Belém', city: 'Lisbon', country: 'Португалия', facts: { points: 10, duration_min: 170, difficulty: 'medium' } }), ['Лиссабон', 'Lisbon', 'Lizbona'])
  const porto = inCity(quest({ id: 422, title: 'Porto quest: bridges and azulejo', city: 'Porto', country: 'Португалия', facts: { points: 9, duration_min: 150, difficulty: 'hard' } }), ['Порту', 'Porto'])
  const way = travel({ id: 423, title: 'Португальский путь вдоль побережья', country: 'Португалия', facts: { number_days: 12 } })
  const found = [lisbon, way, porto]
  const tiny = quest({ id: 424, title: 'Sintra quest', city: 'Sintra', country: 'Португалия', facts: { points: 5, duration_min: 60, difficulty: 'easy' } })
  const arranged = (question: string) => arrangeSources(question, found, { pool: () => [lisbon, porto, tiny] })

  it.each([
    ['Which is shorter — the Lisbon quest or the Porto quest?', ['q422', 'q421']],
    ['Какой квест короче — по Лиссабону или по Порту?', ['q422', 'q421']],
    ['Który quest jest krótszy — po Lizbonie czy po Porto?', ['q422', 'q421']],
    ['Which quest is longer, Lisbon or Porto?', ['q421', 'q422']],
    ['Which quest is easier, Lisbon or Porto?', ['q421', 'q422']],
    ['Which quest is harder, Lisbon or Porto?', ['q422', 'q421']],
  ])('«%s» — названные квесты по порядку факта, статья — «рядом»', (question, expected) => {
    const { sources } = arranged(question)
    expect({ question, prompt: ids(withoutNearby(sources)), nearby: groupOf(sources, 'nearby') }).toEqual({ question, prompt: expected, nearby: ['t423'] })
  })

  it('первая карточка несёт сам ответ строкой «почему подходит»; квесты каталога, которых вопрос не называл, не добавляются', () => {
    const { sources } = arranged('Which is shorter — the Lisbon quest or the Porto quest?')
    expect(sources[0].why).toContain('150')
    expect(ids(sources)).not.toContain('q424')
  })

  it('граница времени — условие, а не сравнение; квестов больше трёх или у одного нет факта — порядок прежний', () => {
    const why = (question: string, cards: readonly AiSource[]) => arrangeSources(question, cards).sources.map((source) => source.why ?? '').join(' ')
    expect(why('A quest shorter than 3 hours in Portugal', found)).not.toContain('самый')
    expect(why('Quest in Portugal not longer than 3 hours', found)).not.toContain('самый')
    const many = [lisbon, porto, tiny, inCity(quest({ id: 425, title: 'Braga quest', city: 'Braga', country: 'Португалия', facts: { duration_min: 90 } }), ['Braga'])]
    expect(ids(withoutNearby(arrangeSources('Which quest in Portugal is shorter — the bridges or the Alfama one?', many).sources))).toEqual(ids(many))
    const unknown = inCity(quest({ id: 426, title: 'Porto quest: wine', city: 'Porto', country: 'Португалия' }), ['Порту', 'Porto'])
    expect(why('Which quest is shorter, Lisbon or Porto?', [lisbon, unknown])).not.toContain('самый')
  })

  it('«no longer» и вопрос не о квесте сравнением не считаются', () => {
    for (const question of ['Is the quest no longer available?', 'Shorter route across Portugal']) {
      const { sources } = arranged(question)
      // Порядок по длительности не выставлен, строки-ответа «самый…» нет, статья осталась в подсказке.
      expect({ question, why: sources.map((source) => source.why ?? ''), nearby: groupOf(sources, 'nearby') }).toEqual({ question, why: ['', '', ''], nearby: [] })
    }
  })
})
