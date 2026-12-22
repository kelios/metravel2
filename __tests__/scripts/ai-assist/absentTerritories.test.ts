import { continentsOfCodes, namedCountryCodes } from '@/api/aiAssist/promptPlace'
import type { AiSource } from '@/api/aiAssist/types'
import { arrangeSources, withoutNearby } from '@/scripts/ai-assist/sourceSelection'

/**
 * #5306: случай lv55 набора оценки (`scripts/ai-assistant-eval/cases.live.jsonl`), стенд 22.12.2026. На «Marzą nam
 * się Wyspy Owcze. Macie jakąś trasę albo relację stamtąd?» место не читалось: предлога места в вопросе нет, а
 * Фарерских островов не было в таблице стран. Правило «страна без материала — ярус сайта честно пуст» (#5281) не
 * включалось, в подсказку шли восемь чужих карточек, и модель писала «quest miejski w okolicy Wysp Owczych».
 */

const travel = (id: number, title: string, country: string, snippet = ''): AiSource => ({
  type: 'travel',
  source_id: String(id),
  title,
  url: `https://metravel.by/travels/${id}`,
  path: `/travels/${id}`,
  snippet,
  score: 1,
  place: { countries: [country] },
  facts: { type: 'travel', source_id: id },
})
const quest = (id: number, title: string, city: string, country: string): AiSource => ({
  type: 'quest',
  source_id: String(id),
  title,
  url: `https://metravel.by/quests/${id}`,
  path: `/quests/${id}`,
  snippet: `Городской квест по городу ${city} (${country})`,
  score: 1,
  place: { cities: [city], countries: [country] },
  facts: { type: 'quest', source_id: id },
})
const ids = (sources: readonly AiSource[]) => sources.map((source) => `${source.type[0]}${source.source_id}`)

// Страны, о которых у сайта есть материал, — как их собирает служба по индексу (`siteCountries`).
const SITE = new Set(['BY', 'PL', 'ES', 'HR', 'DK'])
// Найденное смысловым подбором на вопрос lv55: ближайшие по вектору карточки, к Фарерам отношения не имеют.
const ojcow = quest(501, 'Quest po Dolinie Ojcowskiej: maczuga, zamek i jaskinie', 'Ойцув', 'Польша')
const zakopane = travel(502, 'Польша. Варшава - Закопане - Морское Око - Краков', 'Польша')
const braslav = travel(503, 'Браславские озёра на выходные', 'Беларусь')
const tenerife = travel(504, 'Тенерифе: неделя на Канарских островах', 'Испания', 'Канарские острова зимой: вулкан Тейде и океан')
const hvar = travel(505, 'Острова Хорватии: Хвар и Брач', 'Хорватия', 'Паромы между островами Хорватии')
const found = [ojcow, zakopane, braslav, tenerife, hvar]

const arranged = (question: string, siteCountries: ReadonlySet<string> = SITE) => {
  const { sources, noPlace } = arrangeSources(question, found, { siteCountries, mentions: (source) => source === tenerife && /канар|kanar|canar/iu.test(question) })
  return { prompt: ids(withoutNearby(sources)), noPlace }
}

describe('территория без материала, названная без предлога места (#5306)', () => {
  it.each([
    ['PL, lv55', 'Marzą nam się Wyspy Owcze. Macie jakąś trasę albo relację stamtąd?'],
    ['RU', 'Нам снятся Фарерские острова. Есть у вас маршрут или рассказ оттуда?'],
    ['RU, предлог темы', 'Есть ли что-нибудь про Фарерские острова?'],
    ['RU, строчными', 'мечтаем о фарерских островах, есть маршрут оттуда?'],
    ['EN', 'We dream of the Faroe Islands. Do you have a route or a story from there?'],
    ['EN, «on»', 'Do you have anything on the Faroe Islands?'],
    ['BE', 'Нам сняцца Фарэрскія астравы. Ці ёсць маршрут адтуль?'],
    ['UK', 'Мріємо про Фарерські острови. Є маршрут звідти?'],
  ])('%s: место узнано, подсказка яруса сайта пуста', (_label, question) => {
    expect({ question, codes: namedCountryCodes(question) }).toEqual({ question, codes: ['FO'] })
    expect({ question, ...arranged(question) }).toEqual({ question, prompt: [], noPlace: true })
  })

  it.each([
    ['Macie jakąś trasę na Wyspach Owczych?', 'FO'],
    ['Relacja z Wysp Owczych', 'FO'],
    ['Zachwycamy się Wyspami Owczymi', 'FO'],
    ['Что посмотреть на Фарерах?', 'FO'],
    ['Any trips to the Faroes?', 'FO'],
    ['Хочу на Шпицберген. Есть маршрут?', 'SJ'],
    ['Нам снится Шпицберген. Есть маршрут оттуда?', 'SJ'],
    ['Co zobaczyć na Spitsbergenie?', 'SJ'],
    ['Anything about Svalbard?', 'SJ'],
    ['Что посмотреть на Аландских островах?', 'AX'],
    ['Co zobaczyć na Wyspach Alandzkich?', 'AX'],
    ['Åland Islands by bike?', 'AX'],
    ['Что посмотреть в Гибралтаре?', 'GI'],
    ['Co zobaczyć na Gibraltarze?', 'GI'],
  ])('«%s» называет территорию %s — в падеже и на языке вопроса; часть света — Европа', (question, code) => {
    expect({ question, codes: namedCountryCodes(question) }).toEqual({ question, codes: [code] })
    expect(continentsOfCodes([code])).toEqual(['europe'])
    expect({ question, ...arranged(question) }).toEqual({ question, prompt: [], noPlace: true })
  })

  it('материал о территории на сайте появился — правило не действует, подбор прежний', () => {
    const withFaroe = new Set([...SITE, 'FO'])
    expect(arranged('Marzą nam się Wyspy Owcze. Macie jakąś trasę albo relację stamtąd?', withFaroe).prompt).toEqual(ids(found))
  })

  it.each([
    // Слова записи по отдельности территорию не называют: острова другой страны, овцы, прилагательное без «островов».
    'Острова Хорватии: что посмотреть?',
    'Wyspy i owce w Polsce',
    'Квест про овец и острова',
    'Маршрут по фарерским мотивам в Минске',
    'Паром через Гибралтарский пролив',
    'Greek islands in May',
  ])('контроль «%s»: территория не названа', (question) => {
    expect(namedCountryCodes(question).filter((code) => ['FO', 'SJ', 'AX', 'GI'].includes(code))).toEqual([])
  })

  it('острова страны с материалом остаются местом по упоминанию: «Канарские острова» ведут к своей карточке', () => {
    expect(namedCountryCodes('Что посмотреть на Канарских островах?')).toEqual([])
    expect(arranged('Что посмотреть на Канарских островах?')).toEqual({ prompt: ['t504'], noPlace: false })
    expect(arranged('Острова Хорватии: что посмотреть?').prompt).toContain('t505')
  })
})
