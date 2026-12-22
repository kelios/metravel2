/**
 * Внешний ярус «Ещё в мире»: горы с названием-прилагательным и место, уточнённое страной (#4207).
 *
 * Разбор места — общий (`api/aiAssist/promptPlace.ts`); ярус только потребляет его. Здесь — путь службы целиком:
 * индекс загружается с диска, место маршрута собирает `worldIndex.ts`, подбор делает `selectWorldTrails`. Места
 * маршрутов фикстуры заменены так, как они записаны в полном индексе: «Скалистые горы» на пяти языках, «Альпы»
 * у маршрутов трёх стран и составное «Швейцарские Альпы» только у одного из двух швейцарских.
 */
import { loadWorldIndex, worldCandidates } from '@/scripts/ai-assist/worldIndex'
import { selectWorldTrails } from '@/scripts/ai-assist/worldTrails'

import { WORLD_FIXTURE_MODEL, WORLD_OPEN_LAYER, writeWorldFixture } from '../../fixtures/worldTrails'
import { makeTempDir } from '../cli-test-utils'

type Locale = 'ru' | 'be' | 'uk' | 'pl' | 'en'
type OpenRecord = (typeof WORLD_OPEN_LAYER)[number]

/** Трек вокруг Монблана: Швейцария, Франция, Италия. */
const TMB = 'Q24777'
/** GR 20: Франция. */
const GR20 = 'Q262374'
/** Swiss Path: Швейцария — единственный с составным местом «Швейцарские Альпы». */
const SWISS_PATH = 'Q361659'
/** Overland Track — здесь с местом «Скалистые горы». */
const ROCKY = 'Q491216'
/** Hong Kong Trail — здесь с местом «Высокие Татры». */
const HIGH_TATRAS = 'Q849831'

const names = (ru: string, be: string, uk: string, pl: string, en: string) => ({ ru, be, uk, pl, en })
const place = (qid: string, value: ReturnType<typeof names>) => ({ qid, names: value, kind: 'range' })
const ALPS = place('Q1286', names('Альпы', 'Альпы', 'Альпи', 'Alpy', 'Alps'))

const OPEN = WORLD_OPEN_LAYER.map((record): OpenRecord => {
  if (record.source_id === TMB || record.source_id === GR20) return { ...record, places: [ALPS] } as OpenRecord
  if (record.source_id === SWISS_PATH) {
    return { ...record, places: [ALPS, place('Q1255858', names('Швейцарские Альпы', 'Швейцарскія Альпы', 'Швейцарські Альпи', 'Alpy Szwajcarskie', 'Swiss Alps'))] } as OpenRecord
  }
  if (record.source_id === ROCKY) return { ...record, places: [place('Q5463', names('Скалистые горы', 'Скалістыя горы', 'Скелясті гори', 'Góry Skaliste', 'Rocky Mountains'))] } as OpenRecord
  if (record.source_id === HIGH_TATRAS) return { ...record, places: [place('Q1136186', names('Высокие Татры', 'Высокія Татры', 'Високі Татри', 'Tatry Wysokie', 'High Tatras'))] } as OpenRecord
  return record
})

describe('маршруты мира: горы с названием-прилагательным и место, уточнённое страной (#4207)', () => {
  const index = loadWorldIndex(writeWorldFixture(makeTempDir('ai-world-mountains-'), { open: OPEN }), { expectedModel: WORLD_FIXTURE_MODEL })
  const all = (locale: Locale) => worldCandidates(index, new Float32Array(index.dim).fill(0.35), locale)
  const pick = (question: string, locale: Locale = 'ru'): string[] =>
    selectWorldTrails(question, all(locale), 20)
      .map((trail) => trail.source_id)
      .sort()
  const everything = all('ru').length

  it.each<[Locale, string]>([
    ['ru', 'Пеший маршрут в Скалистых горах'],
    ['be', 'Пешы маршрут у Скалістых гарах'],
    ['uk', 'Піший маршрут у Скелястих горах'],
    ['pl', 'Szlak pieszy w Górach Skalistych'],
    ['pl', 'Szlak pieszy w Skalistych Górach'],
    ['en', 'A hiking trail in the Rocky Mountains'],
    ['ru', 'Поход по Скалистым горам'],
    ['ru', 'Пеший маршрут рядом со Скалистыми горами'],
  ])('%s: «%s» — маршрут Скалистых гор', (locale, question) => {
    expect(pick(question, locale)).toEqual([ROCKY])
  })

  it('прилагательное со строчной буквы — обычное слово: место не названо, отбора по нему нет', () => {
    for (const question of ['Пеший маршрут в высоких горах', 'Пеший маршрут по высоким горам', 'Пеший маршрут в скалистых горах', 'Пеший маршрут в красивых горах']) {
      expect({ question, count: pick(question).length }).toEqual({ question, count: everything })
    }
  })

  it('составное название с прилагательным работает как раньше', () => {
    expect(pick('Пеший маршрут в Высоких Татрах')).toEqual([HIGH_TATRAS])
    expect(pick('Szlak pieszy w Tatrach Wysokich', 'pl')).toEqual([HIGH_TATRAS])
    expect(pick('A hiking trail in the High Tatras', 'en')).toEqual([HIGH_TATRAS])
  })

  it.each<[Locale, string]>([
    ['ru', 'Пеший маршрут в Итальянских Альпах'],
    ['ru', 'Пеший маршрут в итальянских Альпах'],
    ['be', 'Пешы маршрут у Італьянскіх Альпах'],
    ['uk', 'Піший маршрут в Італійських Альпах'],
    ['pl', 'Szlak pieszy we Włoskich Alpach'],
    ['pl', 'Szlak pieszy w Alpach Włoskich'],
    ['en', 'A hiking trail in the Italian Alps'],
  ])('%s: «%s» — только маршруты Альп, проходящие по Италии', (locale, question) => {
    expect(pick(question, locale)).toEqual([TMB])
  })

  it('место без прилагательного страны — все его маршруты; место и страна словами — их пересечение', () => {
    expect(pick('Пеший маршрут в Альпах')).toEqual([TMB, GR20, SWISS_PATH].sort())
    expect(pick('Пеший маршрут в Альпах в Италии')).toEqual([TMB])
  })

  it.each<[Locale, string, string[]]>([
    ['ru', 'Пеший маршрут во Французских Альпах', [TMB, GR20]],
    ['en', 'A hiking trail in the French Alps', [TMB, GR20]],
    // Составное место газеттира записано у одного швейцарского маршрута из двух — в ответе оба.
    ['ru', 'Пеший маршрут в Швейцарских Альпах', [TMB, SWISS_PATH]],
    ['be', 'Пешы маршрут у Швейцарскіх Альпах', [TMB, SWISS_PATH]],
    ['uk', 'Піший маршрут у Швейцарських Альпах', [TMB, SWISS_PATH]],
    ['pl', 'Szlak pieszy w Alpach Szwajcarskich', [TMB, SWISS_PATH]],
    ['en', 'A hiking trail in the Swiss Alps', [TMB, SWISS_PATH]],
  ])('%s: «%s» — маршруты места в названной стране', (locale, question, ids) => {
    expect(pick(question, locale)).toEqual([...ids].sort())
  })

  it('страна, по которой маршруты места не проходят, — маршрутов нет, а не всё место', () => {
    expect(pick('Пеший маршрут в Польских Альпах')).toEqual([])
    expect(pick('A hiking trail in the Polish Alps', 'en')).toEqual([])
  })

  it('прилагательное страны перед словом, которое местом не служит, место не сужает', () => {
    const alps = [TMB, GR20, SWISS_PATH].sort()
    expect(pick('пеший маршрут в альпах для украинских туристов')).toEqual(alps)
    expect(pick('Пеший маршрут в Альпах, летим Швейцарской Авиакомпанией')).toEqual(alps)
    expect(pick('A hiking trail in the Alps with American Airlines miles', 'en')).toEqual(alps)
    // Название-прилагательное за прилагательным страны — место: маршрутов Скалистых гор в Польше нет.
    expect(pick('Пеший маршрут в Скалистых горах')).toEqual([ROCKY])
    expect(pick('Пеший маршрут в Польских Скалистых горах')).toEqual([])
  })

  it('прилагательное страны не у названия места отбор не сужает', () => {
    expect(pick('Итальянские рестораны и пеший маршрут в Альпах')).toEqual([TMB, GR20, SWISS_PATH].sort())
    expect(pick('Пеший маршрут в Альпах, итальянская кухня по дороге')).toEqual([TMB, GR20, SWISS_PATH].sort())
  })
})
