/**
 * Одно правило подписи цены для карточки шага, страницы города и SSG-текста (#5290).
 */
import { questPoiPriceKind } from '@/utils/questPoiPrice'

const { buildQuestPointFacts } = require('@/utils/questStoryText')

describe('questPoiPriceKind', () => {
  it('музей — ticket, в обоих написаниях поля', () => {
    expect(questPoiPriceKind({ is_museum: true })).toBe('ticket')
    expect(questPoiPriceKind({ isMuseum: true })).toBe('ticket')
  })

  it('кафе и неизвестный тип места — price', () => {
    expect(questPoiPriceKind({ is_museum: false })).toBe('price')
    expect(questPoiPriceKind({ isMuseum: false })).toBe('price')
    expect(questPoiPriceKind({})).toBe('price')
    expect(questPoiPriceKind(null)).toBe('price')
    expect(questPoiPriceKind(undefined)).toBe('price')
  })
})

describe('buildQuestPointFacts: подпись цены в SSG-тексте квеста', () => {
  it('у кафе — «Цена», у музея — «Билет»', () => {
    expect(buildQuestPointFacts({ is_museum: false, opening_hours: '10:00–20:00', ticket_price: 'оплата по меню' }))
      .toEqual(['Часы работы: 10:00–20:00', 'Цена: оплата по меню'])
    expect(buildQuestPointFacts({ is_museum: true, ticket_price: '10 руб.' })).toEqual(['Билет: 10 руб.'])
  })

  it('локализованная подпись получает вид факта: hours, ticket или price', () => {
    const seen: string[] = []
    const format = (kind: string, value: string) => { seen.push(kind); return `${kind}=${value}` }

    expect(buildQuestPointFacts(JSON.stringify({ is_museum: false, opening_hours: 'a', ticket_price: 'b' }), format))
      .toEqual(['hours=a', 'price=b'])
    expect(buildQuestPointFacts({ is_museum: true, ticket_price: 'c' }, format)).toEqual(['ticket=c'])
    expect(seen).toEqual(['hours', 'price', 'ticket'])
  })
})

describe('страница города: тип места доезжает до подписи цены', () => {
  const { buildQuestCityWalkModel } = require('@/utils/questCityWalk')

  const bundle = (poi: Record<string, unknown>) => ({
    quest_id: 'gomel-kids',
    title: 'Квест по Гомелю',
    intro: { location: 'Парк', story: 'Вступление.' },
    steps: [
      {
        step_id: 'p1',
        title: 'Ратуша',
        location: 'Площадь Свободы',
        story: [
          'Ратуша на рыночной площади считается старейшей сохранившейся в стране.',
          'Её восстановили в две тысячи четвёртом году по старым обмерным чертежам.',
          // Первые фразы уходят странице квеста; заметка города начинается с третьей.
          'Внутри работает городской музей с коллекцией старых городских печатей.',
          'Здание перестраивали дважды, и последний раз это было перед войной.',
        ].join(' '),
        answer_pattern: { type: 'any_text' },
        poi_info: poi,
      },
    ],
  })
  const quest = { quest_id: 'gomel-kids', city_id: '7', title: 'Квест по Гомелю', points: 1 }

  it('кафе и музей различимы в модели прогулки', () => {
    const cafe = buildQuestCityWalkModel([quest], { 'gomel-kids': bundle({ is_museum: false, ticket_price: 'оплата по меню' }) })
    const museum = buildQuestCityWalkModel([quest], { 'gomel-kids': bundle({ is_museum: true, ticket_price: '10 руб.' }) })

    expect(cafe.places[0]).toMatchObject({ ticketPrice: 'оплата по меню', isMuseum: false })
    expect(museum.places[0]).toMatchObject({ ticketPrice: '10 руб.', isMuseum: true })
    expect(questPoiPriceKind(cafe.places[0])).toBe('price')
    expect(questPoiPriceKind(museum.places[0])).toBe('ticket')
    expect(buildQuestPointFacts(cafe.places[0])).toEqual(['Цена: оплата по меню'])
  })
})
