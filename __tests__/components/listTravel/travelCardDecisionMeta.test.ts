import { i18n } from '@/i18n'
import {
  buildTravelCardDecisionMeta,
  type CardDistanceOrigin,
} from '@/components/listTravel/travelCardDecisionMeta'

const USER: CardDistanceOrigin = { lat: 53.9, lng: 27.56, kind: 'user' }

describe('buildTravelCardDecisionMeta', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ru')
  })

  it('measures distance from the user when that origin is known', () => {
    const meta = buildTravelCardDecisionMeta({
      numberDays: 2,
      lat: 53.95,
      lng: 27.6,
      origin: USER,
    })

    expect(meta.duration).toBe('2 дня')
    expect(meta.distance).toMatch(/от вас$/)
    expect(meta.line).toBe(`${meta.duration} · ${meta.distance}`)
  })

  // #3918: на карточке видно только «120 км» — город назван в «Расстояния от».
  it('keeps the city in the full label but not in the visible value', () => {
    const meta = buildTravelCardDecisionMeta({
      numberDays: 1,
      lat: 49.3,
      lng: 19.95,
      origin: { lat: 50.0614, lng: 19.9366, kind: 'city', name: 'Краков' },
    })
    expect(meta.distance).toMatch(/^Краков — /)
    expect(meta.distanceValue).toMatch(/км$/)
    expect(meta.distanceValue).not.toMatch(/Краков/)
    expect(meta.distance).toContain(meta.distanceValue)
  })

  // #3566: без точки отсчёта расстояние не считается от «запасного» города.
  it('shows only the duration when no origin is known', () => {
    for (const origin of [undefined, null]) {
      const meta = buildTravelCardDecisionMeta({ numberDays: 1, lat: 50.72, lng: 15.96, origin })
      expect(meta.distance).toBeNull()
      expect(meta.line).toBe('1 день')
      expect(meta.line).not.toMatch(/Минск/)
    }
  })

  it('keeps duration when the anchor is missing', () => {
    expect(buildTravelCardDecisionMeta({ numberDays: 3, lat: null, lng: null, origin: USER }).line).toBe('3 дня')
  })

  it('drops a zero distance and an empty duration', () => {
    const samePoint = buildTravelCardDecisionMeta({ numberDays: 1, lat: USER.lat, lng: USER.lng, origin: USER })
    expect(samePoint.distance).toBeNull()
    expect(samePoint.line).toBe('1 день')

    expect(buildTravelCardDecisionMeta({ numberDays: 0, lat: null, lng: null }).line).toBeNull()
    expect(buildTravelCardDecisionMeta({ numberDays: 'nope', lat: 999, lng: 10, origin: USER }).line).toBeNull()
  })

  // #3567: выбранный город отправления подписывается без падежа.
  it('measures distance from the chosen departure city', () => {
    const meta = buildTravelCardDecisionMeta({
      numberDays: 1,
      lat: 50.72,
      lng: 15.96,
      origin: { lat: 50.06, lng: 19.94, kind: 'city', name: 'Kraków' },
    })
    expect(meta.distance).toMatch(/^Kraków — .+ км$/)
    expect(meta.line).toBe(`1 день · ${meta.distance}`)
  })

  it('shows only known, compact calendar month tags with duration', async () => {
    await i18n.changeLanguage('en')
    const meta = buildTravelCardDecisionMeta({ numberDays: 2, monthTags: [7, 5, 5, 0, 13] })
    expect(meta.months).toMatch(/^Months: May.*Jul$/)
    expect(meta.line).toBe(`2 days · ${meta.months}`)
    expect(buildTravelCardDecisionMeta({ monthTags: [] }).line).toBeNull()
    expect(buildTravelCardDecisionMeta({ monthTags: [0, 13] }).line).toBeNull()
    expect(buildTravelCardDecisionMeta({ monthTags: [5, 6, 7, 8, 9, 10] }).line).toBeNull()
  })

  it('explains the existing straight-line figure when a different filter match is shown', async () => {
    await i18n.changeLanguage('pl')
    const matchedPoints = [{ id: 8, name: 'Morskie Oko', category_id: 84 }]
    const origin = { lat: 50.06, lng: 19.94, kind: 'city', name: 'Kraków' } as const
    const input = { lat: 52.23, lng: 21.01, origin }
    const meta = buildTravelCardDecisionMeta({ ...input, matchedPoints })
    expect(meta.distanceValue).toBe(buildTravelCardDecisionMeta(input).distanceValue)
    expect(meta.distanceBasis).toBe('W linii prostej do pierwszego zapisanego punktu ze współrzędnymi')
    expect(meta.match?.label).toBe('Na trasie: Morskie Oko')
    expect(buildTravelCardDecisionMeta(input).distanceBasis).toBeNull()
    expect(buildTravelCardDecisionMeta({ ...input, origin: null, matchedPoints }).distanceBasis).toBeNull()
  })

  it('localizes the distance phrase', async () => {
    await i18n.changeLanguage('en')
    const meta = buildTravelCardDecisionMeta({ numberDays: 1, lat: USER.lat + 0.2, lng: USER.lng, origin: USER })
    expect(meta.duration).toBe('1 day')
    expect(meta.distance).not.toBeNull()
    expect(meta.distance).not.toMatch(/Minsk/)
  })
})
