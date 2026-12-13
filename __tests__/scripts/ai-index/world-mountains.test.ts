import fs from 'fs'
import path from 'path'

import { MOUNTAIN_SOURCE_ID, OSM_LAYER_FILE, type OsmLayerRecord, verifyWorldIndex, WORLD_MANIFEST_FILE, WORLD_SOURCES } from '@/scripts/ai-index/world/cards'
import type { Point } from '@/scripts/ai-index/world/geo'
import {
  CONTOUR_DECIMALS,
  extractContours,
  insideContour,
  loadMountainContours,
  MOUNTAIN_CONTOURS_FILE,
  MOUNTAIN_MIN_SHARE,
  MOUNTAIN_SYSTEMS,
  type MountainContour,
  mountainPlaces,
  mountainShares,
  mountainSystemsOf,
} from '@/scripts/ai-index/world/mountains'
import { CARD_LOCALES } from '@/scripts/ai-index/world/wikidata'

import { WORLD_OPEN_LAYER, WORLD_OSM_LAYER, writeWorldFixture } from '../../fixtures/worldTrails'
import { makeTempDir } from '../cli-test-utils'

const file = loadMountainContours()
const contourOf = (id: string): MountainContour => file.systems.find((system) => system.id === id)!

/** Отрезок по параллели: `count` точек с равным шагом — как точки маршрута после расстановки вдоль линии. */
const along = (lat: number, fromLon: number, toLon: number, count: number): Point[] =>
  Array.from({ length: count }, (_, index) => [lat, fromLon + ((toLon - fromLon) * index) / (count - 1)] as const)

describe('внешний индекс маршрутов: горные системы (#3684)', () => {
  it('выжимка контуров лежит в репозитории, согласована с перечнем систем и несёт источник с лицензией', () => {
    expect(file.systems.map((system) => system.id)).toEqual(MOUNTAIN_SYSTEMS.map((system) => system.id))
    expect(file).toMatchObject({ license: 'Public domain', license_url: 'https://www.naturalearthdata.com/about/terms-of-use/' })
    expect(file.source).toMatch(/Natural Earth/)
    expect(file.source_sha256).toMatch(/^[0-9a-f]{64}$/)
    // Выжимка, а не весь слой: слой Natural Earth — 5,6 МБ.
    expect(fs.statSync(MOUNTAIN_CONTOURS_FILE).size).toBeLessThan(48 * 1024)
    for (const system of file.systems) {
      expect(system.polygons.length).toBeGreaterThan(0)
      for (const polygon of system.polygons) {
        const [outer] = polygon
        expect(outer.length).toBeGreaterThanOrEqual(4)
        // Кольцо замкнуто, координаты — долгота и широта с точностью выжимки.
        expect(outer[0]).toEqual(outer[outer.length - 1])
        for (const [lon, lat] of outer) {
          expect(Math.abs(lon)).toBeLessThanOrEqual(180)
          expect(Math.abs(lat)).toBeLessThanOrEqual(90)
          expect(Number(lon.toFixed(CONTOUR_DECIMALS))).toBe(lon)
        }
      }
    }
  })

  it('у каждой системы название на пяти языках сайта и свой элемент Wikidata', () => {
    for (const system of MOUNTAIN_SYSTEMS) {
      expect(Object.keys(system.names).sort()).toEqual([...CARD_LOCALES].sort())
      for (const name of Object.values(system.names)) expect(name).toMatch(/^\p{Lu}\p{L}{3,}$/u)
      expect(system.qid).toMatch(/^Q\d+$/)
    }
    expect(new Set(MOUNTAIN_SYSTEMS.map((system) => system.qid)).size).toBe(MOUNTAIN_SYSTEMS.length)
    expect(MOUNTAIN_SYSTEMS.find((system) => system.id === 'alps')!.names).toEqual({ ru: 'Альпы', be: 'Альпы', uk: 'Альпи', pl: 'Alpy', en: 'Alps' })
  })

  it('маршруты, у которых Wikidata Альпы не назвала, лежат внутри контура Альп — по середине маршрута из слоя OSM', () => {
    // Середины маршрутов индекса 21.11.2026: Alta Via 2, GR 58, Goetheweg, Alta Via 1, Via Alpina.
    const middles: Point[] = [
      [46.32807, 11.81075],
      [44.82266, 6.87608],
      [47.31744, 11.40443],
      [46.55668, 12.00632],
      [46.76921, 8.30758],
    ]
    for (const point of middles) expect(insideContour(point, contourOf('alps'))).toBe(true)
    // Мюнхен, Марсель (GR 2013 вокруг него в «Прованс — Альпы — Лазурный Берег»), Закопане — вне Альп.
    for (const point of [[48.137, 11.575], [43.3, 5.37], [49.299, 19.949]] as Point[]) expect(insideContour(point, contourOf('alps'))).toBe(false)
    expect(insideContour([49.299, 19.949], contourOf('carpathians'))).toBe(true)
    expect(insideContour([42.65, 0.6], contourOf('pyrenees'))).toBe(true)
    expect(insideContour([27.99, 86.93], contourOf('himalayas'))).toBe(true)
    expect(insideContour([-9.1, -77.6], contourOf('andes'))).toBe(true)
  })

  it('привязка — по доле длины маршрута внутри контура: большей частью в горах — маршрут системы', () => {
    // Параллель 46,5° с. ш.: Альпы — от 7,5° до 13° в. д.; западнее 6° — Юра и долина Соны.
    const inside = along(46.6, 8, 12, 60)
    const outside = along(46.6, 2, 4, 40)
    expect(mountainShares(inside, file.systems)).toEqual({ alps: 1 })
    expect(mountainShares(outside, file.systems)).toEqual({})
    expect(mountainShares([...inside, ...outside], file.systems).alps).toBeCloseTo(0.6, 5)
    expect(mountainSystemsOf([...inside, ...outside], file.systems)).toEqual(['alps'])
    // Сквозная тропа задевает горы краем: 60 точек из 160 — меньше половины.
    expect(mountainSystemsOf([...inside, ...outside, ...along(46.6, -2, 1, 60)], file.systems)).toEqual([])
    expect(MOUNTAIN_MIN_SHARE).toBe(0.5)
    expect(mountainSystemsOf([], file.systems)).toEqual([])
  })

  it('вырез внутри контура системой не считается', () => {
    const ring = (west: number, south: number, east: number, north: number): number[][] => [[west, south], [east, south], [east, north], [west, north], [west, south]]
    const contour: MountainContour = { id: 'test', polygons: [[ring(0, 0, 10, 10), ring(4, 4, 6, 6)]] }
    expect(insideContour([2, 2], contour)).toBe(true)
    expect(insideContour([5, 5], contour)).toBe(false)
    expect(insideContour([12, 2], contour)).toBe(false)
  })

  it('выжимка из слоя Natural Earth: только класс гор, координаты округлены, системы без контура быть не может', () => {
    const system = { id: 'test', qid: 'Q1', source_name: 'TEST RANGE', names: { ru: 'Тест', be: 'Тэст', uk: 'Тест', pl: 'Test', en: 'Test' } }
    const polygon = [[[1.00004, 2.00004], [3.12345, 2.00004], [3.12349, 2.00001], [3, 4], [1.00004, 2.00004]]]
    const features = [
      { properties: { FEATURECLA: 'Range/mtn', NAME: 'TEST RANGE' }, geometry: { type: 'Polygon', coordinates: polygon } },
      { properties: { FEATURECLA: 'Island', NAME: 'TEST RANGE' }, geometry: { type: 'Polygon', coordinates: [[[9, 9], [8, 8], [7, 9], [9, 9]]] } },
      { properties: { FEATURECLA: 'Range/mtn', NAME: 'TEST RANGE' }, geometry: { type: 'MultiPolygon', coordinates: [[[[5, 5], [6, 5], [6, 6], [5, 5]]]] } },
    ]
    // Две точки, совпавшие после округления до 0,001°, слились в одну.
    expect(extractContours(features, [system])).toEqual([{ id: 'test', polygons: [[[[1, 2], [3.123, 2], [3, 4], [1, 2]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] }])
    expect(() => extractContours(features, [{ ...system, source_name: 'NO SUCH RANGE' }])).toThrow(/нет горной системы «NO SUCH RANGE»/)
  })

  it('место газеттира по привязке: система с названиями на пяти языках; незнакомый идентификатор пропускается', () => {
    expect(mountainPlaces(['alps', 'unknown-range'])).toEqual([{ qid: 'Q1286', names: { ru: 'Альпы', be: 'Альпы', uk: 'Альпи', pl: 'Alpy', en: 'Alps' }, kind: 'range' }])
    expect(mountainPlaces(undefined)).toEqual([])
  })

  it('манифест: источник контуров с лицензией; слой с привязкой без этого источника проверку не проходит', () => {
    expect(WORLD_SOURCES.find((source) => source.id === MOUNTAIN_SOURCE_ID)).toMatchObject({ name: 'Natural Earth', license: 'Public domain', license_url: expect.stringMatching(/^https:\/\/www\.naturalearthdata\.com\//) })
    const osm: OsmLayerRecord[] = WORLD_OSM_LAYER.map((record) => (record.source_id === 'Q361659' ? { ...record, ranges: ['alps'] } : record))
    const dist = writeWorldFixture(makeTempDir('world-mountains-'), { osm, open: WORLD_OPEN_LAYER })
    expect(verifyWorldIndex(dist)).toEqual([])
    expect(fs.readFileSync(path.join(dist, OSM_LAYER_FILE), 'utf8')).toContain('"ranges":["alps"]')
    const manifestFile = path.join(dist, WORLD_MANIFEST_FILE)
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
    fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, sources: manifest.sources.filter((source: { id: string }) => source.id !== MOUNTAIN_SOURCE_ID) }))
    expect(verifyWorldIndex(dist).join(' ')).toMatch(/привязку к горным системам.*natural-earth/)
    // Индекс без привязки (собран до #3684) источника не требует: служба с ним работает как раньше.
    const old = writeWorldFixture(makeTempDir('world-mountains-old-'))
    const oldManifestFile = path.join(old, WORLD_MANIFEST_FILE)
    const oldManifest = JSON.parse(fs.readFileSync(oldManifestFile, 'utf8'))
    fs.writeFileSync(oldManifestFile, JSON.stringify({ ...oldManifest, sources: oldManifest.sources.filter((source: { id: string }) => source.id !== MOUNTAIN_SOURCE_ID) }))
    expect(verifyWorldIndex(old)).toEqual([])
  })
})
