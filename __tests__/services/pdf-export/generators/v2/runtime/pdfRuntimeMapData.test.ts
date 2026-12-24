/**
 * #1468, случай 2: подпись загруженного трека в PDF собиралась
 * `Math.round(distanceKm * 10) / 10` и печаталась английским «12.6 км» — то же
 * число, что блок «Профиль высот» на странице путешествия. После #1465
 * карточка «Дистанция» и ось X в PDF уже верные, а подпись трека отставала;
 * этот тест держит её через сам продовый `buildPdfMapRuntimeData` на RU и EN.
 */
import { buildPdfMapRuntimeData, preparePdfMapRoute } from '@/services/pdf-export/generators/v2/runtime/pdfRuntimeMapData'
import { i18n } from '@/i18n'
import { generateCanvasMapSnapshot } from '@/utils/mapImageGenerator'

jest.mock('@/utils/mapImageGenerator', () => ({ generateCanvasMapSnapshot: jest.fn(async () => null) }))

jest.mock('@/api/travelRoutes', () => ({
  listTravelRouteFiles: jest.fn(async () => [
    { id: 7, ext: 'gpx', original_name: 'track.gpx' },
  ]),
  downloadTravelRouteFileBlob: jest.fn(async () => ({ text: '<gpx></gpx>' })),
}))

jest.mock('@/utils/routeFileParser', () => ({
  parseRouteFilePreview: jest.fn(() => ({
    linePoints: [
      { coord: '53.9,27.56' },
      { coord: '53.95,27.6' },
    ],
  })),
}))

const buildParams = () => ({
  travel: { id: 42 } as any,
  locations: [],
  buildRouteSvg: () => '<svg></svg>',
  calculateRouteDistanceFromPreview: () => 12.64,
  generateLocationQRCodes: async () => [],
  buildLocationCards: () => [],
})

describe('#1468 подпись загруженного трека в PDF идёт по нормам локали', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ru')
  })

  it.each([
    ['ru', '12,6 км'],
    ['en', '12.6 km'],
  ])('печатает дистанцию трека по локали %s', async (locale, distance) => {
    await i18n.changeLanguage(locale)

    const result = await buildPdfMapRuntimeData(buildParams())

    expect(result.routeInfo).toBe(`track.gpx • ${distance}`)
  })

  it('на RU не печатает английскую точку в километрах трека', async () => {
    await i18n.changeLanguage('ru')

    const result = await buildPdfMapRuntimeData(buildParams())

    expect(result.routeInfo).not.toMatch(/\d\.\d\s*км/)
  })
})

it('reuses the exact route resolution and does not retry failed/empty preparation during rendering', async () => {
  const api = require('@/api/travelRoutes')
  api.listTravelRouteFiles.mockClear()
  const params = buildParams()
  const prepared = await preparePdfMapRoute(params.travel, params.calculateRouteDistanceFromPreview)
  const result = await buildPdfMapRuntimeData({ ...params, preparedRoute: prepared })
  expect(result.routePreview).toBe(prepared.routePreview)
  expect(api.listTravelRouteFiles).toHaveBeenCalledTimes(1)
  api.listTravelRouteFiles.mockRejectedValueOnce(new Error('offline'))
  const fallback = await preparePdfMapRoute(params.travel, params.calculateRouteDistanceFromPreview)
  expect(fallback.routePreview).toBeNull()
  expect((await buildPdfMapRuntimeData({ ...params, preparedRoute: fallback })).routePreview).toBeNull()
  expect(api.listTravelRouteFiles).toHaveBeenCalledTimes(2)
})

// The real canvas renderer already rejects a missing tile with this option.
// A failed raster attempt must retain the route SVG, not a second renderer.
it('requires complete tiles and preserves the existing SVG on incomplete or successful raster', async () => {
  const snapshot = jest.mocked(generateCanvasMapSnapshot)
  const params = { ...buildParams(), buildRouteSvg: () => '<svg>route and points</svg>' }
  snapshot.mockRejectedValueOnce(new Error('MAP_TILES_INCOMPLETE'))
  const fallback = await buildPdfMapRuntimeData(params)
  expect(snapshot).toHaveBeenLastCalledWith([], expect.objectContaining({ requireCompleteTiles: true, routeLine: [[53.9,27.56],[53.95,27.6]], showLabels:false }))
  expect(fallback.snapshotDataUrl).toBeNull()
  expect(fallback.mapSvg).toBe('<svg>route and points</svg>')
  snapshot.mockResolvedValueOnce('data:image/png;base64,synthetic-map')
  const complete = await buildPdfMapRuntimeData(params)
  expect(complete.snapshotDataUrl).toBe('data:image/png;base64,synthetic-map')
  expect(complete.mapSvg).toBe(fallback.mapSvg)
})
