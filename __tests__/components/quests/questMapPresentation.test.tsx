import React from 'react'
import { render } from '@testing-library/react-native'

import QuestIntroSummary from '@/components/quests/QuestIntroSummary'
import {
  buildQuestOfflineMapGeoJSON,
  buildQuestOfflineMapGpx,
} from '@/components/quests/questOfflineMapExport'
import {
  questMapRouteMode,
  questPointsMapStatus,
  questRouteGeometryRequest,
  resolveQuestMapPresentation,
  type QuestMapPointInput,
} from '@/components/quests/questMapPresentation'
import type { QuestRouteGeometryState } from '@/components/quests/useQuestRouteGeometry'
import { formatDistanceMeters, ROUTE_DISTANCE_FORMAT } from '@/utils/distanceCalculator'

const WALKING_ROUTE_LABEL = 'Пеший маршрут готов'
const WHOLE_ROUTE_KM = '68,5 км'

const fakeRouted = (distanceM = 68500): QuestRouteGeometryState => ({
  status: 'ready',
  source: 'routed',
  distanceM,
  durationS: 50000,
  track: [[18.08, 54.79], [18.8, 54.6]],
})

const helLikePoints = (): QuestMapPointInput[] => [
  { lat: 0, lng: 0 },
  { lat: 54.78748, lng: 18.081829 },
  { lat: 54.83, lng: 18.3 },
  { lat: 54.6, lng: 18.8 },
]

describe('quest map presentation for a driving quest (#4188)', () => {
  it('does not present an unmarked roadtrip as a walking route of the whole distance', async () => {
    const presentation = resolveQuestMapPresentation({
      tags: ['roadtrip', 'legend', 'sea'],
      points: helLikePoints(),
    })

    expect(presentation).toEqual({ kind: 'points' })
    expect(questMapRouteMode(presentation)).toBe('points')
    expect(questRouteGeometryRequest(presentation)).toEqual({ enabled: false, routeMode: 'foot' })

    const status = questPointsMapStatus(null)
    expect(status).toBe('Точки маршрута, это не пеший маршрут')
    expect(status).not.toContain(WALKING_ROUTE_LABEL)
    expect(status).not.toContain('маршрут готов')
    expect(status).not.toContain(WHOLE_ROUTE_KM)

    const view = await render(
      <QuestIntroSummary
        durationMin={180}
        difficulty="medium"
        pointsCount={12}
        routeComplete
        route={fakeRouted()}
        distanceMode="points"
      />,
    )
    expect(view.getByText('На карте')).toBeTruthy()
    expect(view.getByText('Только точки, без пешего маршрута')).toBeTruthy()
    expect(view.queryByText('Длина маршрута')).toBeNull()
    expect(view.queryByText(WHOLE_ROUTE_KM)).toBeNull()
    expect(view.queryByText(WALKING_ROUTE_LABEL)).toBeNull()

    const file = buildQuestOfflineMapGpx({
      title: 'Hel',
      steps: helLikePoints().map((point, index) => ({ ...point, title: `Точка ${index}` })),
      pointsOnly: true,
    })
    expect(file.content).not.toContain('<trkpt')
    expect(file.content).not.toContain('Пеший маршрут квеста')
    expect(file.content).toContain('Линия, если есть, показывает только пеший участок.')
    expect(file.content).toContain('<wpt lat="54.78748" lon="18.081829">')
    expect(file.content).not.toContain('lat="0"')

    const geojson = JSON.parse(buildQuestOfflineMapGeoJSON({
      title: 'Hel',
      steps: helLikePoints(),
      pointsOnly: true,
    }))
    expect(geojson.features.some((feature: { geometry: { type: string } }) => feature.geometry.type === 'LineString')).toBe(false)
  })

  it('shows only a verified short walking tail, not the driving chain', async () => {
    const points: QuestMapPointInput[] = [
      { lat: 54.75, lng: 18.05, transportMode: 'driving' },
      { lat: 54.8, lng: 18.1, transportMode: 'foot' },
      { lat: 54.809, lng: 18.1, transportMode: 'walk' },
    ]
    const presentation = resolveQuestMapPresentation({ tags: ['roadtrip'], points })
    expect(presentation.kind).toBe('split')
    if (presentation.kind !== 'split') return

    const routedWalkMeters = 1410
    const tailKm = formatDistanceMeters(routedWalkMeters, ROUTE_DISTANCE_FORMAT)
    const chainMeters = routedWalkMeters + 6000
    const chainKm = formatDistanceMeters(chainMeters, ROUTE_DISTANCE_FORMAT)
    expect(tailKm).not.toBe(chainKm)
    expect(tailKm).not.toBe(WHOLE_ROUTE_KM)

    const providerTrack: [number, number][] = [[18.1, 54.8], [18.1035, 54.8045], [18.1, 54.809]]
    expect(questRouteGeometryRequest(presentation).enabled).toBe(false)

    const status = questPointsMapStatus(routedWalkMeters)
    expect(status).toBe(`На машине: точки. Пеший участок: ${tailKm}`)
    expect(status).not.toContain(chainKm)
    expect(status).not.toContain(WHOLE_ROUTE_KM)
    expect(status).not.toContain(WALKING_ROUTE_LABEL)

    const view = await render(
      <QuestIntroSummary
        pointsCount={3}
        routeComplete
        route={fakeRouted(chainMeters)}
        distanceMode="split"
        walkMeters={routedWalkMeters}
      />,
    )
    expect(view.getByText('На карте')).toBeTruthy()
    expect(view.getByText(`На машине: точки. Пеший участок: ${tailKm}`)).toBeTruthy()
    expect(view.queryByText(chainKm)).toBeNull()
    expect(view.queryByText(WHOLE_ROUTE_KM)).toBeNull()
    expect(view.queryByText('Длина маршрута')).toBeNull()

    const file = buildQuestOfflineMapGpx({
      title: 'Hel',
      steps: points,
      pointsOnly: true,
      routeTrack: providerTrack,
      routeSource: 'routed',
    })
    expect(file.content).toContain('<trkpt lat="54.8" lon="18.1"></trkpt>')
    expect(file.content).toContain('<trkpt lat="54.8045" lon="18.1035"></trkpt>')
    expect(file.content).toContain('<trkpt lat="54.809" lon="18.1"></trkpt>')
    expect(file.content).not.toContain('<trkpt lat="54.75" lon="18.05"></trkpt>')
    expect(file.content).not.toContain('Пеший маршрут квеста')
  })

  it('keeps points only when the walking suffix is too long or is not a single suffix', () => {
    const longTail: QuestMapPointInput[] = [
      { lat: 54.7, lng: 18.0, transportMode: 'car' },
      { lat: 54.8, lng: 18.2, transportMode: 'foot' },
    ]
    expect(resolveQuestMapPresentation({ tags: ['roadtrip'], points: longTail })).toEqual({ kind: 'points' })

    const gap: QuestMapPointInput[] = [
      { lat: 54.7, lng: 18.0, transportMode: 'car' },
      { lat: 54.701, lng: 18.0, transportMode: 'foot' },
      { lat: 54.702, lng: 18.0, transportMode: 'car' },
    ]
    expect(resolveQuestMapPresentation({ tags: ['roadtrip'], points: gap })).toEqual({ kind: 'points' })

    const unmarked: QuestMapPointInput[] = [
      { lat: 54.7, lng: 18.0, transportMode: 'car' },
      { lat: 54.701, lng: 18.0 },
    ]
    expect(resolveQuestMapPresentation({ tags: ['Roadtrip'], points: unmarked }).kind).toBe('points')
    expect(questRouteGeometryRequest(resolveQuestMapPresentation({ tags: ['roadtrip'], points: gap })).enabled).toBe(false)
  })

  it('accepts only the exact published Hel pedestrian suffix, never a driving POI or a gap', () => {
    const points = [
      { id: 'hel-muzeum-obrony', lat: 54.623066, lng: 18.801469 },
      { id: 'hel-fokarium', lat: 54.606889, lng: 18.800052 },
      { id: 'hel-latarnia', lat: 54.600008, lng: 18.812898 },
      { id: 'hel-kopiec-kaszubow', lat: 54.595380, lng: 18.807726 },
    ]
    const input = { questId: 'hel-jurata-amber', tags: ['roadtrip'], points }
    expect(resolveQuestMapPresentation(input)).toMatchObject({ kind: 'split', walkTail: { fromIndex: 1 } })
    expect(resolveQuestMapPresentation({ ...input, tags: undefined })).toMatchObject({ kind: 'split' })
    expect(resolveQuestMapPresentation({ ...input, tags: [], points: points.slice(0, -1) })).toEqual({ kind: 'points' })
    expect(resolveQuestMapPresentation({ ...input, points: points.map((point, index) =>
      index === 2 ? { ...point, lat: 0, lng: 0 } : point) })).toEqual({ kind: 'points' })
    expect(resolveQuestMapPresentation({ ...input, points: points.slice(0, -1) })).toEqual({ kind: 'points' })
    // Another roadtrip with the same short, unmarked legs is a walk, not a Hel drive.
    expect(resolveQuestMapPresentation({ ...input, questId: 'other-road-trip' }))
      .toEqual({ kind: 'routed', routeMode: 'foot' })
  })

  it('does not export an unverified straight walking segment as navigation', () => {
    const options = { title: 'Hel', steps: helLikePoints(), pointsOnly: true, routeSource: 'direct' as const,
      routeTrack: [[18.8, 54.6], [18.81, 54.59]] as [number, number][] }
    expect(buildQuestOfflineMapGpx(options).content).not.toContain('<trkpt')
    expect(JSON.parse(buildQuestOfflineMapGeoJSON(options)).features.every(
      ({ geometry }: { geometry: { type: string } }) => geometry.type === 'Point',
    )).toBe(true)
  })

  it('keeps a bike quest routed even with a roadtrip tag, and a city walk on foot', () => {
    const points = helLikePoints()
    const bike = resolveQuestMapPresentation({ tags: ['bike', 'roadtrip'], points })
    expect(bike).toEqual({ kind: 'routed', routeMode: 'bike' })
    expect(questRouteGeometryRequest(bike)).toEqual({ enabled: true, routeMode: 'bike' })

    const city = resolveQuestMapPresentation({ tags: ['citywalk', 'history'], points })
    expect(city).toEqual({ kind: 'routed', routeMode: 'foot' })
    expect(questRouteGeometryRequest(city).enabled).toBe(true)
  })

  it('decides a roadtrip drive by its legs, so a short themed walk keeps its route', () => {
    // lepel-tsmok on prod: citywalk + roadtrip, 8 stops, longest leg 0.56 km.
    const lepelLike: QuestMapPointInput[] = [
      { lat: 54.8814, lng: 28.6946 },
      { lat: 54.8838, lng: 28.6989 },
      { lat: 54.8862, lng: 28.6941 },
      { lat: 54.8875, lng: 28.6873 },
    ]
    const walk = resolveQuestMapPresentation({ tags: ['citywalk', 'roadtrip'], points: lepelLike })
    expect(walk).toEqual({ kind: 'routed', routeMode: 'foot' })
    expect(questRouteGeometryRequest(walk)).toEqual({ enabled: true, routeMode: 'foot' })

    // myadel-obet-i-ozernicy: one 34.9 km leg — a drive, markers only.
    const drive = [...lepelLike, { lat: 54.88, lng: 27.15 }]
    expect(resolveQuestMapPresentation({ tags: ['roadtrip'], points: drive })).toEqual({ kind: 'points' })

    // A roadtrip without usable coordinates fails closed.
    expect(resolveQuestMapPresentation({ tags: ['roadtrip'], points: [lepelLike[0]] })).toEqual({ kind: 'points' })
    expect(resolveQuestMapPresentation({ tags: ['roadtrip'], points: [{ lat: 0, lng: 0 }, lepelLike[1]] }))
      .toEqual({ kind: 'points' })
  })
})
