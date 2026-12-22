/**
 * Внешний ярус «Ещё в мире»: место из нескольких слов и английский артикль (#4205, #4206).
 *
 * Разбор места — общий (`api/aiAssist/promptPlace.ts`); ярус только потребляет его. Здесь — путь службы целиком:
 * индекс загружается с диска, место маршрута собирает `worldIndex.ts`, подбор делает `selectWorldTrails`. Места
 * маршрутов фикстуры заменены так, как они записаны в полном индексе: датская Зеландия рядом с Новой Зеландией,
 * Новая Шотландия рядом с Шотландией, Саксонская Швейцария рядом со Швейцарией, ЮАР.
 */
import { loadWorldIndex, worldCandidates } from '@/scripts/ai-assist/worldIndex'
import { selectWorldTrails } from '@/scripts/ai-assist/worldTrails'

import { WORLD_FIXTURE_MODEL, WORLD_OPEN_LAYER, writeWorldFixture } from '../../fixtures/worldTrails'
import { makeTempDir } from '../cli-test-utils'

type Locale = 'ru' | 'be' | 'uk' | 'pl' | 'en'
type OpenRecord = (typeof WORLD_OPEN_LAYER)[number]

const TMB = 'Q24777'
const SWISS_PATH = 'Q361659'
const KEPLER = 'Q846931'
const WHW = 'Q965998'
const SUDETES = 'Q5627668'
/** Gendarmstien (Дания) — с местом «Зеландия». */
const ZEALAND = 'Q1501319'
/** Записи фикстуры с заменённым местом: маршрут Новой Шотландии (Канада), Саксонской Швейцарии (Германия), ЮАР. */
const NOVA_SCOTIA = 'Q1149449'
const SAXON = 'Q6185202'
const SOUTH_AFRICA = 'Q8421867'

const names = (ru: string, be: string, uk: string, pl: string, en: string) => ({ ru, be, uk, pl, en })
const place = (qid: string, value: ReturnType<typeof names>) => ({ qid, names: value, kind: 'admin' })
const country = (qid: string, value: ReturnType<typeof names>) => ({ qid, names: value })

const OPEN = WORLD_OPEN_LAYER.map((record): OpenRecord => {
  if (record.source_id === ZEALAND) return { ...record, places: [...(record.places ?? []), place('Q25535', names('Зеландия', 'Зеландыя', 'Зеландія', 'Zelandia', 'Zealand'))] } as OpenRecord
  if (record.source_id === NOVA_SCOTIA) {
    return {
      ...record,
      countries: [country('Q16', names('Канада', 'Канада', 'Канада', 'Kanada', 'Canada'))],
      places: [place('Q1952', names('Новая Шотландия', 'Новая Шатландыя', 'Нова Шотландія', 'Nowa Szkocja', 'Nova Scotia'))],
    } as OpenRecord
  }
  if (record.source_id === SAXON) {
    return {
      ...record,
      countries: [country('Q183', names('Германия', 'Германія', 'Німеччина', 'Niemcy', 'Germany'))],
      places: [
        place('Q157080', names('Саксонская Швейцария', 'Саксонская Швейцарыя', 'Саксонська Швейцарія', 'Saska Szwajcaria', 'Saxon Switzerland')),
        place('Q1202', names('Саксония', 'Саксонія', 'Саксонія', 'Saksonia', 'Saxony')),
      ],
    } as OpenRecord
  }
  if (record.source_id === SOUTH_AFRICA) {
    return { ...record, countries: [country('Q258', names('ЮАР', 'Паўднёва-Афрыканская Рэспубліка', 'Південно-Африканська Республіка', 'Południowa Afryka', 'South Africa'))], places: [] } as OpenRecord
  }
  // Город с общим словом в названии: «по живописным местам» — не Нове-Место.
  if (record.source_id === SUDETES) return { ...record, places: [...(record.places ?? []), place('Q1004107', names('Нове-Место-над-Метуйи', 'Нове-Места-над-Метуі', 'Нове-Место-над-Метуї', 'Nowe Miasto nad Metują', 'Nové Město nad Metují'))] } as OpenRecord
  return record
})

describe('маршруты мира: название места из нескольких слов и артикль (#4205, #4206)', () => {
  const index = loadWorldIndex(writeWorldFixture(makeTempDir('ai-world-compound-'), { open: OPEN }), { expectedModel: WORLD_FIXTURE_MODEL })
  const pick = (question: string, locale: Locale = 'ru'): string[] =>
    selectWorldTrails(question, worldCandidates(index, new Float32Array(index.dim).fill(0.35), locale), 20)
      .map((trail) => trail.source_id)
      .sort()

  it.each<[Locale, string]>([
    ['ru', 'Пеший маршрут в Новой Зеландии'],
    ['be', 'Пешы маршрут у Новай Зеландыі'],
    ['uk', 'Піший маршрут у Новій Зеландії'],
    ['pl', 'Szlak pieszy w Nowej Zelandii'],
    ['en', 'A hiking trail in New Zealand'],
    ['ru', 'Поход по Новой Зеландии'],
    ['ru', 'Новая Зеландия: пеший маршрут'],
    ['ru', 'пеший маршрут в новой зеландии'],
    ['uk', 'піший маршрут у новій зеландії'],
    ['en', 'a hiking trail in new zealand'],
  ])('%s: «%s» — маршруты Новой Зеландии, а не датской Зеландии', (locale, question) => {
    expect(pick(question, locale)).toEqual([KEPLER])
  })

  it('датская Зеландия остаётся своим местом', () => {
    expect(pick('Пеший маршрут в Зеландии в Дании')).toEqual([ZEALAND])
    expect(pick('Hiking trail on Zealand in Denmark', 'en')).toEqual([ZEALAND])
  })

  it.each<[Locale, string]>([
    ['ru', 'Пеший маршрут в Новой Шотландии'],
    ['be', 'Пешы маршрут у Новай Шатландыі'],
    ['uk', 'Піший маршрут у Новій Шотландії'],
    ['pl', 'Szlak pieszy w Nowej Szkocji'],
    ['en', 'A hiking trail in Nova Scotia'],
    ['ru', 'пеший маршрут в новой шотландии'],
  ])('%s: «%s» — маршрут Новой Шотландии, а не Шотландии', (locale, question) => {
    expect(pick(question, locale)).toEqual([NOVA_SCOTIA])
  })

  it('«новое» место, которого газеттир не знает, блок закрывает — чужих маршрутов нет', () => {
    // По-английски провинция называется «Nova Scotia»: «New Scotland» — не она и не Шотландия.
    expect(pick('A hiking trail in New Scotland', 'en')).toEqual([])
    expect(pick('Пеший маршрут в Новой Англии')).toEqual([])
    expect(pick('Пеший маршрут в Новой Гвинее')).toEqual([])
  })

  it('слово без «новой» читается как раньше', () => {
    for (const [question, locale] of [['Пеший маршрут в Шотландии', 'ru'], ['Hiking trail in Scotland', 'en'], ['Szlak pieszy w Szkocji', 'pl'], ['Новый пеший маршрут в Шотландии', 'ru'], ['A new hiking trail in Scotland', 'en']] as const) {
      expect({ question, ids: pick(question, locale) }).toEqual({ question, ids: [WHW] })
    }
  })

  it.each<[Locale, string]>([
    ['ru', 'Пеший маршрут в Южной Африке'],
    ['be', 'Пешы маршрут у Паўднёвай Афрыцы'],
    ['uk', 'Піший маршрут у Південній Африці'],
    ['pl', 'Szlak pieszy w Południowej Afryce'],
    ['en', 'A hiking trail in South Africa'],
  ])('%s: «%s» — маршрут ЮАР', (locale, question) => {
    expect(pick(question, locale)).toEqual([SOUTH_AFRICA])
  })

  it.each<[Locale, string]>([
    ['ru', 'пеший маршрут в саксонской швейцарии'],
    ['ru', 'Пеший маршрут в Саксонской Швейцарии'],
    ['ru', 'Пеший маршрут в «Саксонской Швейцарии»'],
    ['be', 'пешы маршрут у саксонскай швейцарыі'],
    ['uk', 'піший маршрут у саксонській швейцарії'],
    ['pl', 'szlak pieszy w saskiej szwajcarii'],
    ['pl', 'Szlak pieszy w Saskiej Szwajcarii'],
    ['pl', 'Szlak pieszy w Szwajcarii Saksońskiej'],
    ['en', 'a hiking trail in saxon switzerland'],
  ])('%s: «%s» — маршрут Саксонской Швейцарии, а не Швейцарии и не весь индекс', (locale, question) => {
    expect(pick(question, locale)).toEqual([SAXON])
  })

  it('страна без составного названия — маршруты страны, в том числе после прилагательного со строчной', () => {
    const swiss = [TMB, SWISS_PATH].sort()
    expect(pick('Пеший маршрут в Швейцарии')).toEqual(swiss)
    expect(pick('пеший маршрут в швейцарии')).toEqual(swiss)
    expect(pick('пеший маршрут в красивой швейцарии')).toEqual(swiss)
  })

  it('общее слово после прилагательного местом не становится: блок идёт как на вопрос без места', () => {
    const open = pick('нужен пеший маршрут')
    expect(open.length).toBeGreaterThan(3)
    expect(pick('пеший маршрут по живописным местам')).toEqual(open)
    expect(pick('пеший маршрут по историческим местам')).toEqual(open)
  })

  it.each(['A hiking trail in the Pamirs', 'A hiking trail in the Caucasus', 'A hiking trail in the Narnia', 'A hiking trail in Narnia', 'A hiking trail in Pamirs', 'A hiking trail in the Hague'])(
    'неизвестное место — с артиклем и без: «%s» — блока нет',
    (question) => {
      expect(pick(question, 'en')).toEqual([])
    },
  )

  it('известное место после артикля находит свои маршруты — как без артикля', () => {
    expect(pick('A hiking trail in the Alps', 'en')).toEqual([TMB])
    expect(pick('A hiking trail in Alps', 'en')).toEqual([TMB])
    expect(pick('A hiking trail in the Sudetes', 'en')).toEqual([SUDETES])
    expect(pick('a hiking trail in the sudetes', 'en')).toEqual([SUDETES])
    expect(pick('A hiking trail from the Alps to the Sudetes', 'en')).toEqual([SUDETES])
  })

  it('слово со строчной после артикля местом не становится', () => {
    const open = pick('I need a hiking trail', 'en')
    expect(open.length).toBeGreaterThan(3)
    expect(pick('A hiking trail in the mountains', 'en')).toEqual(open)
    expect(pick('What is the best hiking trail in the world?', 'en')).toEqual(open)
  })
})
