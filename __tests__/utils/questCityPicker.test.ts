/**
 * #3522: выбор квеста по возрасту и длине на хабе города.
 *
 * Модель общая для SSR-проекции и экрана, поэтому здесь — её контракт на трёх
 * сценариях карточки (несколько квестов, один квест, город без статьи-маршрута)
 * и паритет с теми местами, откуда она берёт правила: бейдж возраста карточки и
 * `formatTravelTime`.
 */
import { translate, translatePlural } from '@/i18n'
import { formatInteger } from '@/i18n/format'
import { getQuestAgeCategory, QUEST_AUDIENCE_TAGS } from '@/utils/questAudience'
import { formatQuestDuration, formatTravelTime } from '@/utils/travelTime'

const {
  QUEST_CITY_ROUTE_ARTICLES,
  QUEST_PICKER_AGE_IDS,
  buildQuestCityPicker,
  filterQuestCityPicker,
  resolveQuestCityPickerQuery,
  questCityPickerFacts,
  questCityPickerLengthLabel,
  questCityPickerTitle,
  questPickerAgeId,
  questPickerLengthId,
} = require('@/utils/questCityPicker')

const fmt = { t: translate, tp: translatePlural, formatInteger, duration: formatQuestDuration }

// Строки каталога Гомеля с прода (29.11.2026, `/api/quests/?compact=1`): снимок
// публикации несёт теги картой, приложение — списком; модель читает обе формы.
const gomelCatalog = [
  { quest_id: 'gomel-palace', city_id: '19', title: 'Дворец', duration_min: 90, points: 8, tags: { park: true, history: true } },
  { quest_id: 'gomel-soviet', city_id: '19', title: 'Советская', duration_min: 60, points: 6, tags: { history: true } },
  { quest_id: 'gomel-kids-park-secrets', city_id: '19', title: 'Тайны парка', duration_min: 80, points: 8,
    tags: { kids: true, family: true, 'age-8-10': true } },
  { quest_id: 'gomel-kids-lost-playbill', city_id: '19', title: 'Афиша', duration_min: 50, points: 6,
    tags: { kids: true, 'age-5-7': true } },
  { quest_id: 'gomel-teens-city-blueprint', city_id: '19', title: 'Чертёж', duration_min: 100, points: 8,
    tags: { teens: true, 'age-11-14': true } },
]
const appQuest = (overrides: Record<string, unknown>) => ({ id: 'baranovichi-dva-goroda', cityId: '61', title: 'Два города',
  durationMin: 140, points: 9, tags: ['history', 'railway'], ...overrides })

describe('buildQuestCityPicker', () => {
  it('orders several quests by age, then by length, and offers only the switches that narrow the list', () => {
    const picker = buildQuestCityPicker({ segment: 'gomel', quests: gomelCatalog })
    expect(picker.single).toBe(false)
    expect(picker.entries.map((entry: { questId: string }) => entry.questId)).toEqual([
      'gomel-kids-lost-playbill', 'gomel-kids-park-secrets', 'gomel-teens-city-blueprint', 'gomel-soviet', 'gomel-palace',
    ])
    expect(picker.ageOptions).toEqual(['age-5-7', 'age-8-10', 'age-11-14'])
    expect(picker.lengthOptions).toEqual(['short', 'medium'])
    expect(picker.routeArticle).toEqual({ id: 658, slug: 'gomel-chto-posmotret-za-odin-den' })
  })

  it('never invents an age: a quest without an audience tag stays without one', () => {
    const picker = buildQuestCityPicker({ segment: 'gomel', quests: gomelCatalog })
    const palace = picker.entries.find((entry: { questId: string }) => entry.questId === 'gomel-palace')
    expect(palace.ageId).toBeNull()
    expect(filterQuestCityPicker(picker.entries, { age: 'age-8-10' }).map((entry: { questId: string }) => entry.questId))
      .toEqual(['gomel-kids-park-secrets'])
    expect(filterQuestCityPicker(picker.entries, { length: 'short' }).map((entry: { questId: string }) => entry.questId))
      .toEqual(['gomel-kids-lost-playbill', 'gomel-soviet'])
    expect(filterQuestCityPicker(picker.entries, { age: 'age-5-7', length: 'medium' })).toEqual([])
    expect(filterQuestCityPicker(picker.entries, null)).toHaveLength(5)
  })

  it('a single quest gets one line «age, time» and no switches', () => {
    const picker = buildQuestCityPicker({ segment: 'orsha', quests: [appQuest({ id: 'orsha-kids', cityId: '40', tags: ['kids', 'age-8-10'], durationMin: 75 })] })
    expect(picker.single).toBe(true)
    expect(picker.ageOptions).toEqual([])
    expect(picker.lengthOptions).toEqual([])
    const [entry] = picker.entries
    expect(questCityPickerFacts(entry, fmt, { single: true })).toBe('Возраст: 8-10 лет · 1 ч 15 мин · 9 точек')
    expect(questCityPickerTitle(picker, 'Орша', fmt)).toBe('Кому подойдёт квест: Орша')
  })

  it('a city without a published route article of its own gets no article link', () => {
    const picker = buildQuestCityPicker({ segment: 'baranovichi', quests: [appQuest({}), appQuest({ id: 'baranovichi-kids-iron-horse', tags: ['kids', 'age-8-10'], durationMin: 75 })] })
    expect(picker.routeArticle).toBeNull()
    expect(QUEST_CITY_ROUTE_ARTICLES).not.toHaveProperty('baranovichi')
    expect(picker.ageOptions).toEqual(['age-8-10'])
    expect(picker.lengthOptions).toEqual(['medium', 'long'])
  })

  it('omits the age switch when every quest has the same age', () => {
    const picker = buildQuestCityPicker({ segment: 'x', quests: [
      appQuest({ id: 'x-a', tags: ['age-8-10'], durationMin: 40 }), appQuest({ id: 'x-b', tags: ['age-8-10'], durationMin: 140 })] })
    expect(picker.ageOptions).toEqual([])
    expect(picker.lengthOptions).toEqual(['short', 'long'])
  })

  it('skips rows that cannot be routed and returns an empty model for an empty city', () => {
    expect(buildQuestCityPicker({ segment: 'x', quests: [{ title: 'Без адреса' }] }).entries).toEqual([])
    expect(buildQuestCityPicker(null).entries).toEqual([])
  })
})

describe('labels', () => {
  it('reads the age with the same priority as the card badge', () => {
    expect([...QUEST_PICKER_AGE_IDS].sort()).toEqual([...QUEST_AUDIENCE_TAGS].sort())
    for (const tags of [['kids', 'age-8-10'], ['teens', 'age-11-14'], ['kids'], ['teens'], ['family'], [], ['age-5-7', 'age-11-14']]) {
      expect(questPickerAgeId(tags)).toBe(getQuestAgeCategory(tags)?.id ?? null)
    }
    expect(questPickerAgeId({ 'age-8-10': false, kids: true })).toBe('kids')
  })

  it('formats the duration exactly as formatTravelTime', () => {
    const facts = (durationMin: number) => questCityPickerFacts({ questId: 'q', cityId: '1', title: 'Q', ageId: null, lengthId: null, durationMin, points: 0 }, fmt)
    for (const minutes of [5, 50, 60, 75, 120, 140, 300]) {
      expect(facts(minutes)).toBe(formatTravelTime(minutes))
    }
    expect(facts(0)).toBe('')
  })

  it('buckets length at one and two hours', () => {
    expect([0, 1, 60, 61, 120, 121].map(questPickerLengthId)).toEqual([null, 'short', 'short', 'medium', 'medium', 'long'])
    expect(['short', 'medium', 'long'].map((id) => questCityPickerLengthLabel(id, fmt))).toEqual(['до 1 ч', '1–2 ч', 'больше 2 ч'])
  })

  it('a row of several quests names the age without a prefix', () => {
    const picker = buildQuestCityPicker({ segment: 'gomel', quests: gomelCatalog })
    expect(picker.entries.map((entry: unknown) => questCityPickerFacts(entry, fmt))).toEqual([
      '5-7 лет · 50 мин · 6 точек',
      '8-10 лет · 1 ч 20 мин · 8 точек',
      '11-14 лет · 1 ч 40 мин · 8 точек',
      '1 ч · 6 точек',
      '1 ч 30 мин · 8 точек',
    ])
    expect(questCityPickerTitle(picker, 'Гомель', fmt)).toBe('Квест по возрасту и времени: Гомель')
  })
})


describe('shareable quest family filter', () => {
  const picker = buildQuestCityPicker({ segment: 'gomel', quests: gomelCatalog })
  it('restores a supported age and duration together', () => {
    const query = new URLSearchParams('familyAge=age-8-10&familyTime=medium&utm_source=test')
    const result = resolveQuestCityPickerQuery(query, picker)
    expect(result).toEqual({ age: 'age-8-10', length: 'medium', canonicalAge: 'age-8-10', canonicalLength: 'medium', needsCleanup: false })
    expect(filterQuestCityPicker(picker.entries, result).map((entry: { questId: string }) => entry.questId))
      .toEqual(['gomel-kids-park-secrets'])
  })
  it.each(['familyAge=age-8-10&familyAge=age-8-10', 'familyAge=unknown', 'familyAge='])(
    'rejects duplicate, unsupported, or empty values without dropping a valid sibling: %s', (ageQuery) => {
      expect(resolveQuestCityPickerQuery(new URLSearchParams(ageQuery + '&familyTime=medium'), picker))
        .toEqual({ age: null, length: 'medium', canonicalAge: null, canonicalLength: 'medium', needsCleanup: true })
    },
  )
  it('preserves a valid age until fresh entries offer it, even while cleaning malformed duration', () => {
    const query = new URLSearchParams('familyAge=age-8-10&familyTime=unsupported&utm_source=test')
    const stale = buildQuestCityPicker({ segment: 'gomel', quests: gomelCatalog.slice(0, 2) })
    const fromDiscovery = resolveQuestCityPickerQuery(query, stale)
    expect(fromDiscovery).toEqual({ age: null, length: null, canonicalAge: 'age-8-10', canonicalLength: null, needsCleanup: true })
    query.delete('familyTime')
    expect(resolveQuestCityPickerQuery(query, picker)).toEqual({
      age: 'age-8-10', length: null, canonicalAge: 'age-8-10', canonicalLength: null, needsCleanup: false,
    })
  })
  it('labels unknown age without implying that the quest is unsuitable', () => {
    const missingAge = picker.entries.find((entry: { ageId: string | null }) => !entry.ageId)
    expect(questCityPickerFacts(missingAge, fmt, { showUnknownAge: true })).toContain('Возраст не указан')
  })
})
