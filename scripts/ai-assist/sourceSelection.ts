/**
 * Одна цепочка порядка карточек под вопрос (#3289): место → условия → превосходная степень.
 *
 * До неё порядок правили три места порознь: отбор по месту в подсказке (#3315), подъём детских
 * квестов города в службе (`liftForChildren`, #3276) и превосходная степень там же (#3287). Условия
 * вопроса кроме детей не проверял никто, а карточки чужих городов стояли в списке источников
 * вперемешку с подходящими.
 *
 * Шаги:
 *   1. Место (`matchPlaceSources`, #3315): названо место и у него есть карточки — дальше идут только
 *      они, остальные уходят в группу «рядом». В маршруте «из X в Y» место — Y (#3277). Город назван, а
 *      в подборе его карточек нет — кандидатами встают его квесты из каталога (`pool`) и найденные
 *      карточки, которые город упоминают: каталог знает написания города на всех локалях.
 *   2. Условия (`questionConditions.ts`): карточка с явным нарушением числового условия уходит в
 *      «рядом» (если после этого остаётся чем ответить); остальные встают по числу совпавших условий,
 *      при равенстве — в порядке подбора. Совпавшее записывается в `why` — строку «почему подходит»
 *      карточки подсказки. Однозначно другой вид маршрута («велоквест» на «пеший маршрут», #3416) убирается,
 *      только когда остаётся карточка названного вида; иначе он опущен баллом и остаётся в подсказке.
 *   3. Превосходная степень (`detectSuperlative`, #3287): «самый короткий детский квест в Минске» —
 *      среди квестов места, прошедших условия, первыми встают до `AI_MAX_RECOMMENDATIONS` по факту.
 *      Служба отдаёт кандидатами все квесты индекса (`pool`): самого короткого может не быть в подборе.
 *      В подсказку идут только эти карточки-ответы, остальной подбор уходит в «рядом»: при восьми
 *      карточках модель называла не первую.
 *
 * Группы: подходящие карточки получают `match`, остальные — `nearby`; экран показывает вторые
 * отдельным блоком «Ещё по теме», в подсказку модели они не идут. Если отделять нечего, групп нет.
 *
 * Признак `noPlace`: вопрос называет место, которого нет ни в одной найденной карточке, — подсказка
 * получает строку «материала о месте нет». Условия тогда порядок не меняют: все карточки — «ближайшее».
 * То же для названного региона без своих карточек («в Татрах»): по условиям переставляются только
 * карточки, которые его упоминают, остальные стоят на своих местах.
 *
 * Ярус сайта честно пуст (#3464, `SiteTierRule`): условие, которое вопрос назвал сам, карточка подсказки
 * подтверждает фактом; не подтвердила ни одна — в подсказку не идёт ничего. Найденное уходит в «рядом», служба
 * отвечает «на сайте такого нет» без модели (`ask.ts`, пустая подсказка), маршруты мира показываются своим
 * блоком.
 *
 * Модуль общий для экрана и службы, без `@/`-импортов.
 */

import { AI_MAX_RECOMMENDATIONS } from '../../api/aiAssist/policy.ts'
import { countryCodesOf, matchPlaceSources, mentionsAnyPlace, namedCountryCodes, namesOnlyOrigin, placeCountryAdjectives } from '../../api/aiAssist/promptPlace.ts'
import { type CardVerdict, judgeCard, parseConditions, type QuestionConditions } from '../../api/aiAssist/questionConditions.ts'
import { askedDestinations, askedDestinationWords } from '../../api/aiAssist/questionPlace.ts'
import { detectComparative, detectSuperlative, rankBySuperlative, superlativeReason } from '../../api/aiAssist/sourceSuperlative.ts'
import type { AiSource } from '../../api/aiAssist/types.ts'

export type ArrangeOptions = {
  /**
   * Кандидаты шире подбора — все квесты каталога карточками. Нужны превосходной степени («самый
   * короткий квест в Минске» может не попасть в подбор) и городу, который подбор не нашёл (#3277).
   * Вызывается только на такие вопросы.
   */
  pool?: () => readonly AiSource[]
  /**
   * Источник упоминает одно из названных мест. По умолчанию — название, фрагмент и место карточки;
   * служба смотрит весь текст источника в индексе (фрагмент карточки — 120 знаков). С проверкой по
   * всему тексту место, которого отбор #3315 не узнал («в Татрах», город без квеста), отбирает карточки:
   * не упоминающие его уходят в «рядом». По одному фрагменту карточки так отбирать нельзя — статья о
   * тропе в Закопане слова «Татры» в нём не несёт.
   */
  mentions?: (source: AiSource, places: readonly string[]) => boolean
  /** `false` — только порядок, без групп: закреплённая страница (#2897), её карточки уже выбраны. */
  groups?: boolean
  /**
   * `false` — не сокращать подсказку до карточек, выделенных условиями (служба выключает переменной
   * окружения для живого сравнения). По умолчанию сокращение включено.
   */
  focus?: boolean
  /** Правило пустого яруса сайта (#3464, `SiteTierRule`); по умолчанию — `SITE_TIER_DEFAULT`. */
  siteTier?: SiteTierRule
  /**
   * Коды стран, о которых у сайта есть хоть один материал; служба считает их по индексу один раз. Вопрос назвал
   * страну, которой здесь нет, — ярус сайта честно пуст (#5281, `absentCountry`). Без списка правило не действует.
   */
  siteCountries?: ReadonlySet<string>
}

/**
 * Когда ярус сайта честно пуст (#3464): условие, которое вопрос назвал сам, карточка подсказки подтверждает
 * фактом каталога, а не подтвердила ни одна — в подсказку не идёт ничего. «Подтвердила» — вид маршрута
 * карточки совпал с названным (`route: 'match'` вердикта `judgeCard`) либо её длина известна и лежит в
 * названных границах (`length: 'match'`); нарушившая условие карточка не подходит никогда.
 *   - `route` (по умолчанию):
 *       1. вопрос назвал границу длины («до 100 км», «powyżej 300 km») — он о маршруте, и городской квест,
 *          автопоездка или статья о городе ответом не служат, даже «ближайшим»: в подсказке только
 *          подтверждённые карточки;
 *       2. вопрос назвал вид маршрута, а у названного места нет ни одной карточки («Szlak pieszy w Szkocji») —
 *          подсказка пуста: «ближайший» поход другой страны модель выдавала за маршрут в названном месте;
 *   - `length` — только первое; `nearest` — первое, а во втором случае «ближайшим» остаётся материал
 *     названного вида; `place` — первое, и у места без карточек подсказка пуста на любой вопрос;
 *   - `off` — состояние до #3464: подсказка добирается до порога.
 * Место без карточек на вопрос без вида маршрута («Что посмотреть в Гданьске?») по-прежнему получает
 * «ближайшее из того, что есть» со строкой «материала о месте нет». Замер вариантов и причины выбора —
 * `docs/features/ai-assistant.md`, «Ярус сайта честно пуст». Служба переключает правило переменной окружения
 * `AI_ASSIST_SITE_TIER` — для живого сравнения.
 */
export type SiteTierRule = 'off' | 'length' | 'nearest' | 'route' | 'place'
export const SITE_TIER_RULES: readonly SiteTierRule[] = ['off', 'length', 'nearest', 'route', 'place']
export const SITE_TIER_DEFAULT: SiteTierRule = 'route'

export type Arrangement = {
  /** Карточки по порядку: подходящие, затем «рядом». */
  sources: AiSource[]
  conditions: QuestionConditions
  /** Вопрос называет место, которого нет ни в одной карточке. */
  noPlace: boolean
}

const keyOf = (source: Pick<AiSource, 'type' | 'source_id'>): string => `${source.type}:${source.source_id}`

const mentionsInCard = (source: AiSource, places: readonly string[]): boolean =>
  mentionsAnyPlace(places, [source.title, source.snippet, ...(source.place?.cities ?? []), ...(source.place?.countries ?? [])].filter(Boolean).join(' '))

/**
 * Карточки города, который подбор не нашёл (#3277): его квесты из каталога и те найденные карточки,
 * которые к городу относятся. С квестами каталога отбор по месту знает написания города на всех
 * локалях и находит статью по названию и фрагменту («Несвижский замок»); служба добавляет источники,
 * упоминающие город где-либо в тексте.
 */
const withCatalogPlace = (query: string, quests: readonly AiSource[], sources: readonly AiSource[], mentions: ArrangeOptions['mentions']): AiSource[] => {
  const ofPlace = new Set(matchPlaceSources(query, [...quests, ...sources], ['cities'], { strict: true }) ?? quests)
  const spellings = [...new Set(quests.flatMap((source) => source.place?.cities ?? []).filter((name): name is string => Boolean(name)))]
  return [...quests, ...sources.filter((source) => ofPlace.has(source) || mentions?.(source, spellings) === true)]
}

/**
 * Вопрос называет страну — и ни об одной из названных стран у сайта материала нет. Место вопроса — куда едут:
 * страна после «откуда» считается, только когда другого места не названо («из Новой Зеландии на выходные», но не
 * «лечу из Турции в Гданьск»).
 */
const namesOnlyAbsentCountries = (query: string, siteCountries: ReadonlySet<string>): boolean => {
  const destinations = namedCountryCodes(query, { origins: false })
  if (!destinations.length && askedDestinations(query, { broad: true }).some((place) => !place.origin)) return false
  const codes = destinations.length ? destinations : namedCountryCodes(query)
  return codes.length > 0 && !codes.some((code) => siteCountries.has(code))
}

/** Карточки уже расставлены: режим страницы (#3290) или группы прошлого вызова. */
export const isArranged = (sources: readonly AiSource[]): boolean => sources.some((source) => source.group !== undefined)

/** Карточки, которые видит модель: всё, кроме группы «рядом». */
export const withoutNearby = <T extends AiSource>(sources: readonly T[]): T[] => sources.filter((source) => source.group !== 'nearby')

export const arrangeSources = (query: string | null | undefined, sources: readonly AiSource[], options: ArrangeOptions = {}): Arrangement => {
  const text = String(query ?? '')
  const conditions = parseConditions(text)
  if (!text.trim() || !sources.length || isArranged(sources)) return { sources: [...sources], conditions, noPlace: false }

  // 1. Место.
  const found = matchPlaceSources(text, sources)
  // Город назван, а среди найденного его карточек нет (#3277): смысловой подбор не узнал написание —
  // «да Нясвіжа» при русских текстах о Несвиже отдавал маршруты из Минска. Каталог знает город на всех
  // локалях: его квесты встают кандидатами, из найденного к ним идут карточки, которые город упоминают.
  // По всему каталогу город узнаётся строго: только по слову с заглавной буквы (названий сотни, слово со
  // строчной после предлога совпало бы с чьим-нибудь городом — «километров на сорок» и Сороки, lv23) и только
  // как место, куда едут: «недалеко от Минска» квестов Минска не просит. Подбор нашёл только город
  // отправления («из Минска в Заславль» — квесты Минска, Заславля нет) — место назначения тоже ищется в каталоге.
  const rescued =
    (found && !namesOnlyOrigin(text, sources)) || !options.pool ? null : matchPlaceSources(text, options.pool(), ['cities'], { strict: true })?.slice(0, AI_MAX_RECOMMENDATIONS)
  const ofPlace = rescued?.length ? withCatalogPlace(text, rescued, sources, options.mentions) : found
  // Место названо, но отбор его не узнал (регион, место без своих карточек): кто его хотя бы упоминает.
  const destinations = ofPlace ? [] : askedDestinationWords(text)
  const mentions = options.mentions ?? mentionsInCard
  // Страна названа, а материалов о ней на сайте нет совсем (#5281, п.10). Таблица стран — закрытый список, и
  // страна узнаётся в любом регистре и падеже; есть ли о ней материал, говорит весь индекс, а не восемь найденных.
  // «Ближайшее из того, что есть» здесь — материал другой страны: на «Маршрут в Новой Зеландии» в подсказку шли
  // восемь чужих карточек, с границей длины — две «подтверждённые», и модель писала «вот что есть в Новой
  // Зеландии» про белорусское озеро. Город без материала («в Гданьске») остаётся с «ближайшим»: его соседи — та
  // же страна. Упоминание по слову названия («Зеландия» — датский остров) такую страну не заменяет.
  const absentCountry = !ofPlace && options.siteCountries !== undefined && namesOnlyAbsentCountries(text, options.siteCountries)
  const about = absentCountry ? new Set<AiSource>() : destinations.length ? new Set(sources.filter((source) => mentions(source, destinations))) : null
  const noPlace = about !== null && about.size === 0
  // Проверка по всему тексту источника (служба) надёжна настолько, чтобы отбирать: упоминающие место — кандидаты.
  const byMention = options.mentions && about?.size ? sources.filter((source) => about.has(source)) : null
  const placed = ofPlace ?? byMention ?? sources
  // Место уточнено прилагательным страны (#5281, п.5): «w Alpach Austriackich», «в Итальянских Альпах», «в
  // украинских Карпатах» — из карточек места остаются те, что в этой стране, если такие есть. Раньше страну так
  // читал только ярус маршрутов мира, и на «Szlak pieszy w Alpach Austriackich» в подсказку шёл квест Карпача.
  // Слово рядом с прилагательным — название с заглавной буквы, а когда место вопроса узнано — и слово после
  // предлога места: «Есть ли квесты на польском языке?» места не называет и карточек Польши не просит.
  const placeNamed = ofPlace !== null || about !== null
  const sides = placeCountryAdjectives(text, (head) => head.capital || (placeNamed && head.afterPreposition)).codes
  const ofSide = sides.length ? placed.filter((source) => countryCodesOf(source.place?.countries).some((code) => sides.includes(code))) : []
  const candidates = ofSide.length ? ofSide : placed
  const inPlace = new Set(candidates)
  const outside = sources.filter((source) => !inPlace.has(source))

  // 2. Условия. Карточку, которая названного места не упоминает, условие не двигает и не поясняет: иначе
  // «без машины» ставило бы маршрут по Люксембургу первым на вопрос про Татры. Такие карточки остаются на
  // своих местах, по баллу переставляются только остальные.
  const movable = (source: AiSource): boolean => !about || about.has(source)
  const judge = (source: AiSource) => {
    const verdict = judgeCard(conditions, source)
    // Карточка вне названного места совпадением по виду маршрута не считается (другой вид за ней остаётся);
    // у места совсем нет карточек — все они «ближайшее», и совпадение по виду ищется среди всех.
    return movable(source)
      ? verdict
      : { reasons: [], score: 0, dropped: verdict.dropped, unfit: verdict.unfit, route: noPlace || verdict.route === 'other' ? verdict.route : undefined, length: noPlace ? verdict.length : undefined }
  }
  const verdicts = candidates.map((source, index) => ({ source, index, ...judge(source) }))
  // Вид маршрута (#3416 п.3, третий круг): однозначно другой вид убирается, только когда в подсказке остаётся
  // настоящее совпадение — карточка названного вида без нарушений (и названного места, если у него есть карточки).
  // «Не нарушает» для этого мало: на «Szlak pieszy w Szkocji» велоквест уходил, оставалась одна карточка без
  // вида маршрута, и модель отвечала отказом (lv132); на «…powyżej 300 km» из семи осталась автопоездка (lv122).
  // Без совпадения другой вид только опущен баллом — состав подсказки не сокращается.
  type Judged = Pick<CardVerdict, 'route' | 'length' | 'dropped' | 'unfit'>
  const ofKind = verdicts.some((entry) => entry.route === 'match' && !entry.dropped)
  // Ярус сайта честно пуст (#3464): условие, которое вопрос назвал сам, карточка подсказки обязана подтвердить
  // фактом; не подтвердила — уходит в «рядом», а когда не подтвердила ни одна, подсказка пуста и модель не
  // вызывается (`SiteTierRule`). До правки подсказка добиралась до порога: «szlak pieszy powyżej 300 km»
  // получал автопоездку (lv122), «a long-distance hike of at least 400 km» — веломаршрут (lv124), «szlak
  // pieszy do 100 km» — городской квест (lv121), а «Szlak pieszy w Szkocji» — квесты других мест (lv132).
  const tier = options.siteTier ?? SITE_TIER_DEFAULT
  const lengthNamed = conditions.maxKm !== undefined || conditions.minKm !== undefined
  const kindNamed = conditions.route !== undefined
  const needsLength = tier !== 'off' && lengthNamed
  const needsKind = kindNamed && noPlace && tier === 'nearest'
  const emptyPlace = (noPlace && (tier === 'place' || (tier === 'route' && kindNamed))) || (absentCountry && tier !== 'off')
  // Вопрос о квесте с границей длины («Квест в Минске до 5 км», `conditions.kind`): длины квеста каталог не
  // называет ни у одного — подтвердить границу нечем, и нарушить её квест тоже не может. Он остаётся «ближайшим
  // из того, что есть», без строки «почему подходит» — как квесты от 90 минут на «до часа». Без этого подсказка
  // была пуста при живых квестах места, а на «Пеший квест до 3 км в Кракове» вместо квестов Кракова шли статьи
  // о пеших маршрутах других мест (приёмка 05.12.2026). Статья на такой вопрос — не тот вид материала: её
  // подтверждает только длина в границах, совпавшего вида маршрута мало.
  const questAsked = conditions.kind === 'quest'
  const lengthUnconfirmed = (entry: Judged & { source: AiSource }): boolean => {
    if (entry.length === 'match') return false
    if (questAsked) return entry.source.type !== 'quest'
    return !(kindNamed && entry.route === 'match')
  }
  const unconfirmed = (entry: Judged & { source: AiSource }): boolean =>
    emptyPlace || (needsKind && entry.route !== 'match') || (needsLength && lengthUnconfirmed(entry))
  const selective = emptyPlace || needsLength || needsKind
  const judged = ofKind || selective ? verdicts : verdicts.map((entry) => (entry.route === 'other' ? { ...entry, dropped: false } : entry))
  // Убирать можно, когда остаётся чем ответить — карточка, которая условий не нарушает. «Квесты в Гродно
  // до часа» при квестах от 90 минут: без них остались бы одни статьи (не тот вид материала), поэтому
  // квесты остаются как «ближайшее из того, что есть» — без строки «почему подходит».
  // Карточка другой аудитории (`unfit`: детский квест на вопрос без детей) уходит всегда — пусть в
  // подсказке не останется ничего: модель честно скажет «подходящего нет», соседние карточки — «рядом».
  const canDrop = judged.some((entry) => !entry.dropped && entry.score >= 0)
  const gone = (entry: Judged & { source: AiSource }): boolean => entry.unfit || (canDrop && entry.dropped) || unconfirmed(entry) || (selective && entry.dropped)
  const withWhy = (source: AiSource, reasons: readonly string[]): AiSource => (reasons.length ? { ...source, why: reasons.join(', ') } : source)
  const staying = judged.filter((entry) => !gone(entry))
  const ranked = staying.filter((entry) => movable(entry.source)).sort((a, b) => b.score - a.score || a.index - b.index)
  let next = 0
  const kept = staying
    .map((entry) => (movable(entry.source) ? ranked[next++] : entry))
    .map((entry) => withWhy(entry.source, entry.dropped ? [] : entry.reasons))
  const dropped = judged.filter(gone).map((entry) => entry.source)

  // 3. Превосходная степень. Карточки-ответы — единственные карточки подсказки: живая модель v7 при восьми
  // карточках называла статью, стоявшую последней («Самый короткий квест в Минске» — 1 из 3), при трёх
  // первых по сортировке — карточку-ответ (18 из 18 на шести формулировках, замер 11.11.2026).
  let ordered = kept
  let beyond: AiSource[] = []
  let placeInPool = false
  // Сравнение («Which is shorter — the Lisbon quest or the Porto one?», #5281) — тот же порядок по факту, но
  // только среди найденных квестов: каталог целиком отдал бы три самых коротких, а не два названных.
  // Названа граница времени («a quest shorter than 2 hours») — это условие, его уже сверил `judgeCard`.
  // Какие квесты названы, известно, пока их два-три и факт есть у каждого: из шести квестов Варшавы три коротких
  // вытеснили бы названные, а строка «самый короткий» досталась бы чужому — тогда порядок прежний.
  const strict = detectSuperlative(text)
  const superlative = strict ?? (conditions.maxMinutes === undefined ? detectComparative(text) : null)
  if (superlative) {
    const ofPlaceInPool = strict && options.pool ? matchPlaceSources(text, options.pool()) : null
    const passed = (ofPlaceInPool ?? kept).map((source) => ({ source, ...judge(source) })).filter((entry) => !entry.dropped && !entry.unfit)
    // Среди прошедших — те, у кого совпало больше всего условий: «самый короткий детский» ищется среди детских.
    const top = Math.max(...passed.map((entry) => entry.score))
    const best = strict ? passed.filter((entry) => entry.score === top) : passed
    const reasonsOf = new Map(best.map((entry) => [entry.source, entry.reasons]))
    // Квест, который нашёл и подбор, идёт его карточкой: фрагмент там подобран под вопрос.
    const found = new Map(kept.map((source) => [keyOf(source), source]))
    const quests = best.filter((entry) => entry.source.type === 'quest').length
    const ranked = rankBySuperlative(
      superlative,
      best.map((entry) => entry.source),
      (source) => (source.facts?.type === 'quest' ? source.facts : null),
    )
    const comparable = ranked.length === quests && quests > 1 && quests <= AI_MAX_RECOMMENDATIONS
    const lead = (strict || comparable ? ranked : [])
      .slice(0, AI_MAX_RECOMMENDATIONS)
      .map((source) => found.get(keyOf(source)) ?? withWhy(source, reasonsOf.get(source) ?? []))
      // Карточка-ответ названа прямо (#3369, f23): на «the longest quest in Krakow» модель при трёх карточках
      // (300, 270 и 240 минут) называла третью — 3 из 3. Строка «почему подходит» первой карточки несёт сам
      // ответ: «самый длинный: 300 мин»; остальные карточки её не получают.
      .map((source, index) => {
        const reason = index === 0 && source.facts?.type === 'quest' ? superlativeReason(superlative, source.facts) : null
        return reason ? { ...source, why: [source.why, reason].filter(Boolean).join(', ') } : source
      })
    if (lead.length) {
      const taken = new Set(lead.map(keyOf))
      ordered = lead
      beyond = kept.filter((source) => !taken.has(keyOf(source)))
      placeInPool = ofPlaceInPool !== null
    }
  }

  // Условия выделили немного карточек — не больше `AI_MAX_RECOMMENDATIONS` несут строку «почему подходит»:
  // подсказка сокращается до них с добором до трёх первыми по порядку. Это предел размера подсказки, а не
  // отсев: карточка без факта условий не нарушала и остаётся в списке источников группой «рядом». При семи
  // карточках живая модель v7 называла те, в названии которых стоит место вопроса, а не выделенную условием
  // («Закопане: лёгкая тропа» на «Татры для новичков» — 0 из 3; при трёх — 3 из 3, замер 12.11.2026).
  const singled = ordered.filter((source) => source.why)
  if (options.focus !== false && !beyond.length && singled.length > 0 && singled.length <= AI_MAX_RECOMMENDATIONS && ordered.length > AI_MAX_RECOMMENDATIONS) {
    const fill = ordered.filter((source) => !source.why).slice(0, AI_MAX_RECOMMENDATIONS - singled.length)
    const taken = new Set([...singled, ...fill])
    beyond = ordered.filter((source) => !taken.has(source))
    ordered = ordered.filter((source) => taken.has(source))
  }

  const rest = [...beyond, ...dropped, ...outside]
  const mark = options.groups !== false && rest.length > 0
  return {
    sources: mark
      ? [...ordered.map((source): AiSource => ({ ...source, group: 'match' })), ...rest.map((source): AiSource => ({ ...source, group: 'nearby' }))]
      : [...ordered, ...rest],
    conditions,
    // Первые места заняли квесты названного места из каталога — материал о месте есть, хотя подбор его не нашёл.
    noPlace: noPlace && !placeInPool,
  }
}

/**
 * Ярус сайта пуст на вопрос с границей длины (#4208, lv108). Длину маршрута несут только статьи, а статьи
 * лежат в индексе по-русски: на «Піший маршрут до ста кілометрів» ближе всех по вектору квесты на языке
 * вопроса, подтвердить границу им нечем — и ход закрывался «материала нет» при статьях о маршрутах нужной
 * длины. Прежде чем сказать «нет», кандидатами встают статьи с известной длиной (`routes` — служба отдаёт
 * ближайшие к вопросу); место, вид маршрута и саму границу сверяет тот же `arrangeSources`. Вопрос без
 * границы длины, режим страницы и подсказка, в которой уже есть хоть одна карточка, идут прежним путём —
 * `routes` не вызывается. Места, о котором у сайта материала нет («Маршрут до 20 км в Нарнии»), добор не
 * заполняет: длина совпала бы у маршрутов других мест, а честный ответ — пустой ярус.
 */
export const arrangeWithLengthRoutes = (query: string | null | undefined, sources: readonly AiSource[], options: ArrangeOptions, routes: () => readonly AiSource[]): Arrangement => {
  const arranged = arrangeSources(query, sources, options)
  const lengthNamed = arranged.conditions.maxKm !== undefined || arranged.conditions.minKm !== undefined
  if (!lengthNamed || options.groups === false || withoutNearby(arranged.sources).length > 0) return arranged
  const known = new Set(sources.map(keyOf))
  const extra = routes().filter((source) => !known.has(keyOf(source)))
  if (!extra.length) return arranged
  const widened = arrangeSources(query, [...sources, ...extra], options)
  return widened.noPlace ? arranged : widened
}
