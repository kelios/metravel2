/**
 * Внешний ярус «Ещё в мире»: хвосты разбора места после поезда s29b (#5281, пункты 1, 3, 4).
 *
 * Разбор места — общий (`api/aiAssist/promptPlace.ts`); ярус только потребляет его. Путь службы целиком: индекс
 * загружается с диска, место маршрута собирает `worldIndex.ts`, подбор делает `selectWorldTrails`. До правки
 * «New Scotland hiking trails», «в итальянских альпах» строчными и «в «Чешской Швейцарии»» отдавали весь индекс,
 * а «в чешской швейцарии» строчными читалось страной Швейцарией.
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
/** Swiss Path: Швейцария. */
const SWISS_PATH = 'Q361659'
/** Gendarmstien — здесь с местом «Саксонская Швейцария». */
const SAXON_TRAIL = 'Q1501319'
/** West Highland Way: Великобритания, место «Шотландия». */
const WEST_HIGHLAND = 'Q965998'
/** Kepler Track: Новая Зеландия. */
const KEPLER = 'Q846931'

const names = (ru: string, be: string, uk: string, pl: string, en: string) => ({ ru, be, uk, pl, en })
const place = (qid: string, value: ReturnType<typeof names>, kind = 'range') => ({ qid, names: value, kind })
const ALPS = place('Q1286', names('Альпы', 'Альпы', 'Альпи', 'Alpy', 'Alps'))
const SAXON = place('Q161778', names('Саксонская Швейцария', 'Саксонская Швейцарыя', 'Саксонська Швейцарія', 'Szwajcaria Saksońska', 'Saxon Switzerland'), 'region')
const SCOTLAND = place('Q22', names('Шотландия', 'Шатландыя', 'Шотландія', 'Szkocja', 'Scotland'), 'region')

const OPEN = WORLD_OPEN_LAYER.map((record): OpenRecord => {
  if (record.source_id === TMB || record.source_id === GR20 || record.source_id === SWISS_PATH) return { ...record, places: [ALPS] } as OpenRecord
  if (record.source_id === SAXON_TRAIL) return { ...record, places: [SAXON] } as OpenRecord
  if (record.source_id === WEST_HIGHLAND) return { ...record, places: [SCOTLAND] } as OpenRecord
  return record
})

describe('маршруты мира: хвосты разбора места (#5281)', () => {
  const index = loadWorldIndex(writeWorldFixture(makeTempDir('ai-world-tails-'), { open: OPEN }), { expectedModel: WORLD_FIXTURE_MODEL })
  const all = (locale: Locale) => worldCandidates(index, new Float32Array(index.dim).fill(0.35), locale)
  const pick = (question: string, locale: Locale = 'ru'): string[] =>
    selectWorldTrails(question, all(locale), 20)
      .map((trail) => trail.source_id)
      .sort()
  const everything = all('ru').length

  describe('п.1: «New» первым словом фразы — обычное слово, если составного названия с ним нет', () => {
    it('«New Scotland hiking trails» — маршруты Шотландии, а не весь индекс', () => {
      expect(pick('New Scotland hiking trails', 'en')).toEqual([WEST_HIGHLAND])
      expect(pick('New Scotland hiking trails', 'en').length).toBeLessThan(everything)
    })

    it('страна с «New» в названии и «New Scotland» после предлога читаются как раньше', () => {
      expect(pick('New Zealand hiking trails', 'en')).toEqual([KEPLER])
      // «in New Scotland» — Новая Шотландия, которой в индексе нет: блок честно закрыт.
      expect(pick('Hiking trails in New Scotland', 'en')).toEqual([])
      expect(pick('New hiking trails in Scotland', 'en')).toEqual([WEST_HIGHLAND])
    })
  })

  describe('п.3: вопрос без заглавных букв и название в кавычках', () => {
    it.each([
      ['Пеший маршрут в итальянских альпах', [TMB]],
      ['Пеший маршрут в Итальянских Альпах', [TMB]],
      ['пеший маршрут во французских альпах', [GR20, TMB]],
    ])('«%s» — Альпы названной страны', (question, expected) => {
      expect(pick(question)).toEqual([...expected].sort())
    })

    it('«в чешской швейцарии» строчными — составное название, а не страна Швейцария: как с заглавными, блок закрыт', () => {
      expect(pick('Пеший маршрут в Чешской Швейцарии')).toEqual([])
      expect(pick('пеший маршрут в чешской швейцарии')).toEqual([])
      // Сама страна и обычное прилагательное перед ней читаются как раньше.
      expect(pick('пеший маршрут в швейцарии')).toEqual([SWISS_PATH, TMB].sort())
      expect(pick('пеший маршрут в красивой швейцарии')).toEqual([SWISS_PATH, TMB].sort())
    })

    it('название в кавычках — место вопроса: неизвестное закрывает блок, известное отбирает', () => {
      expect(pick('Пеший маршрут в «Чешской Швейцарии»')).toEqual([])
      expect(pick('Пеший маршрут в «Нарнии»')).toEqual([])
      expect(pick('Пеший маршрут в «Саксонской Швейцарии»')).toEqual([SAXON_TRAIL])
      expect(pick('пеший маршрут в саксонской швейцарии')).toEqual([SAXON_TRAIL])
      expect(pick('Пеший маршрут в «Швейцарии»')).toEqual([SWISS_PATH, TMB].sort())
    })

    // Предел, записан в `docs/features/ai-assistant.md`: обычное прилагательное перед горами строчными местом не читается.
    it('предел: «в красивых альпах» строчными места не называет — отбора нет', () => {
      expect(pick('пеший маршрут в красивых альпах').length).toBe(everything)
    })
  })

  // П.4 отклонён: «между Скалистыми горами и океаном» давало 0, потому что вопрос был не о пешем маршруте.
  it('п.4: место после «между» отбирает маршруты, когда вопрос о пешем маршруте; «маршрут» без вида ярус не включает', () => {
    expect(pick('Пеший маршрут между Альпами и океаном')).toEqual([GR20, SWISS_PATH, TMB].sort())
    expect(pick('Поход между Альпами и океаном')).toEqual([GR20, SWISS_PATH, TMB].sort())
    expect(pick('Маршрут между Альпами и океаном')).toEqual([])
  })
})
