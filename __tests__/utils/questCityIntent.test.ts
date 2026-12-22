import { buildQuestCityFirstChoices } from '@/utils/questCityIntent'
import { hasQuestCityWalkIntent } from '@/utils/questCityIntentSeo'
import { buildQuestCityLandingMeta, encodedAttributeLength } from '@/utils/questSeo'

const pilot = {
  segment: 'gomel',
  quests: [
    { city_id: 19, quest_id: 'gomel-kids-lost-playbill', points: 7, duration_min: 45, title: 'Афиша' },
    { city_id: 19, quest_id: 'gomel-palace', points: 10, duration_min: 90, title: 'Дворец' },
  ],
}

describe('approved RU city walk intent and pilot recommendations', () => {
  it.each([
    ['Гомель', 'gomel', 'Гомелю'],
    ['Барановичи', 'baranovichi', 'Барановичам'],
    ['Могилёв', 'mogilev', 'Могилёву'],
    ['Бобруйск', 'bobruisk', 'Бобруйску'],
  ])('keeps the approved title and date-independent lead for %s', (cityName, walkIntentSegment, dative) => {
    const meta = buildQuestCityLandingMeta({ cityName, walkIntentSegment })
    expect(meta.title).toBe(`${cityName}: городские квесты-прогулки с заданиями | MeTravel`)
    expect(meta.description).toBe(`Выберите маршрут с заданиями по ${dative}. Прогулка на улице, без гида и бронирования, в любой день. Начать можно бесплатно. Смотрите время и точки на карте.`)
    expect(encodedAttributeLength(meta.description)).toBeLessThanOrEqual(160)
  })

  it('disambiguates cities sharing a Russian name without inventing dative forms', () => {
    const a = buildQuestCityLandingMeta({ cityName: 'Городок', walkIntentSegment: 'gorodok', countryName: 'Беларусь' })
    const b = buildQuestCityLandingMeta({ cityName: 'Городок', walkIntentSegment: 'gorodok', countryName: 'Россия' })
    expect(a.title).not.toBe(b.title)
    expect(a.description).not.toBe(b.description)
    expect(a.description).toContain('по городу «Городок» (Беларусь)')
    expect(buildQuestCityLandingMeta({ cityName: 'Gomel', walkIntentSegment: 'gomel', locale: 'en-US' }).description)
      .not.toContain('Выберите маршрут')
  })

  it('retains the specific Hel guidance and skips cycling-only cities', () => {
    expect(hasQuestCityWalkIntent(pilot)).toBe(true)
    expect(hasQuestCityWalkIntent({ ...pilot, segment: 'hel' })).toBe(false)
    expect(hasQuestCityWalkIntent({ ...pilot, quests: [{ tags: ['bike'] }] })).toBe(false)
  })

  it('links only matched facts and paths, hiding the whole block if catalog facts drift', () => {
    const choices = buildQuestCityFirstChoices(pilot)
    expect(choices.map(({ path }) => path)).toEqual(['/quests/19/gomel-kids-lost-playbill', '/quests/19/gomel-palace'])
    expect(choices[0].label).toContain('7 точек, около 45 минут')
    expect(buildQuestCityFirstChoices({ ...pilot, quests: [{ ...pilot.quests[0], duration_min: 51 }, pilot.quests[1]] })).toEqual([])
  })

  it('prepares approved expansion without exposing it before the pilot gate', () => {
    const baranovichi = { segment: 'baranovichi', quests: [
      { city_id: 61, quest_id: 'baranovichi-kids-iron-horse', points: 9, duration_min: 75, title: 'Дымок' },
      { city_id: 61, quest_id: 'baranovichi-dva-goroda', points: 9, duration_min: 140, title: 'Город' },
    ] }
    const mogilev = { segment: 'mogilev', quests: [
      { city_id: 14, quest_id: 'mogilev-kids-lion-ball', points: 8, duration_min: 55, title: 'Львёнок' },
      { city_id: 14, quest_id: 'mogilev-stargazer', points: 11, duration_min: 120, title: 'Звездочёт' },
    ] }
    for (const city of [baranovichi, mogilev]) {
      expect(buildQuestCityFirstChoices(city)).toEqual([])
      expect(buildQuestCityFirstChoices(city, { includeExpansion: true })).toHaveLength(2)
    }
  })
})
