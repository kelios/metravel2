import fs from 'fs'
import path from 'path'

import { GMBA_SOURCE_ID, MOUNTAIN_SOURCE_ID, OSM_LAYER_FILE, type OsmLayerRecord, verifyWorldIndex, WORLD_MANIFEST_FILE, WORLD_SOURCES } from '@/scripts/ai-index/world/cards'
import type { Point } from '@/scripts/ai-index/world/geo'
import {
  CONTOUR_DECIMALS,
  extractContours,
  extractGmbaContours,
  insideContour,
  loadMountainContours,
  MOUNTAIN_CONTOURS_FILE,
  MOUNTAIN_MIN_SHARE,
  MOUNTAIN_SOURCES,
  MOUNTAIN_SYSTEMS,
  type MountainContour,
  type MountainContourFile,
  mountainPlaces,
  mountainShares,
  mountainSystemsOf,
  serializeContourFile,
  systemsOfSource,
} from '@/scripts/ai-index/world/mountains'
import { groupRings, readShapefilePolygons } from '@/scripts/ai-index/world/shapefile'
import { CARD_LOCALES } from '@/scripts/ai-index/world/wikidata'

import { WORLD_OPEN_LAYER, WORLD_OSM_LAYER, writeWorldFixture } from '../../fixtures/worldTrails'
import { makeTempDir } from '../cli-test-utils'

const file = loadMountainContours()
const contourOf = (id: string): MountainContour => file.systems.find((system) => system.id === id)!

/** Отрезок по параллели: `count` точек с равным шагом — как точки маршрута после расстановки вдоль линии. */
const along = (lat: number, fromLon: number, toLon: number, count: number): Point[] =>
  Array.from({ length: count }, (_, index) => [lat, fromLon + ((toLon - fromLon) * index) / (count - 1)] as const)

describe('внешний индекс маршрутов: горные системы (#3684)', () => {
  it('выжимка контуров лежит в репозитории, согласована с перечнем систем и несёт оба источника с лицензиями', () => {
    expect(file.systems.map((system) => system.id)).toEqual(MOUNTAIN_SYSTEMS.map((system) => system.id))
    // #5305: источников два, у каждого — свой слой, отпечаток, лицензия и перечень взятых из него систем.
    expect(file.sources.map((source) => source.id)).toEqual([...MOUNTAIN_SOURCES])
    const [naturalEarth, gmba] = file.sources
    expect(naturalEarth).toMatchObject({ license: 'Public domain', license_url: 'https://www.naturalearthdata.com/about/terms-of-use/' })
    expect(naturalEarth.source).toMatch(/Natural Earth/)
    expect(naturalEarth.systems).toEqual(['alps', 'carpathians', 'pyrenees', 'apennines', 'sudetes', 'harz', 'himalayas', 'andes', 'appalachians'])
    expect(gmba).toMatchObject({ license: 'CC BY 4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/', source_url: 'https://doi.org/10.48601/earthenv-t9k2-1407' })
    expect(gmba.source).toMatch(/GMBA Mountain Inventory v2/)
    expect(gmba.systems).toEqual(['tatras', 'vosges', 'erzgebirge'])
    for (const source of file.sources) {
      expect(source.source_sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(source.extracted_at).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(source.systems).toEqual(systemsOfSource(source.id).map((system) => system.id))
    }
    // Выжимка, а не слои целиком: слой Natural Earth — 5,6 МБ, шейп-файл GMBA — 270 МБ.
    expect(fs.statSync(MOUNTAIN_CONTOURS_FILE).size).toBeLessThan(64 * 1024)
    // Файл в репозитории записан тем же кодом, что пишет команда `mountains`.
    expect(fs.readFileSync(MOUNTAIN_CONTOURS_FILE, 'utf8')).toBe(serializeContourFile(file))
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
      // Название — метка Wikidata: одно слово либо два («Рудные горы», «Tatra Mountains»).
      for (const name of Object.values(system.names)) expect(name).toMatch(/^\p{Lu}\p{L}{2,}(?: \p{L}{4,})?$/u)
      expect(system.qid).toMatch(/^Q\d+$/)
      // Объект набора GMBA берётся по номеру; у системы из Natural Earth номера нет.
      expect(typeof system.gmba_id === 'number').toBe(system.source === 'gmba')
    }
    expect(new Set(MOUNTAIN_SYSTEMS.map((system) => system.qid)).size).toBe(MOUNTAIN_SYSTEMS.length)
    expect(new Set(MOUNTAIN_SYSTEMS.map((system) => system.id)).size).toBe(MOUNTAIN_SYSTEMS.length)
    expect(MOUNTAIN_SYSTEMS.find((system) => system.id === 'erzgebirge')!.names).toEqual({ ru: 'Рудные горы', be: 'Рудныя горы', uk: 'Рудні гори', pl: 'Rudawy', en: 'Ore Mountains' })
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

  // #5305: контуры Natural Earth у этих систем шире гор или в стороне от них — в «Татрах» целиком лежал Главный
  // Бескидский маршрут, в «Вогезах» — тропы Пфальцского Леса, в «Рудных горах» — Фихтель. Точки — вершины и города.
  it('Татры, Вогезы и Рудные горы — контуры GMBA: вершины системы внутри, соседние горы снаружи', () => {
    const inside = (id: string, points: Point[]): boolean[] => points.map((point) => insideContour(point, contourOf(id)))
    // Каспровы-Верх, Герлах, Быстра (Западные Татры), Закопане.
    expect(inside('tatras', [[49.2317, 19.9817], [49.164, 20.134], [49.189, 19.842], [49.299, 19.949]])).toEqual([true, true, true, true])
    // Главный Бескидский маршрут: Турбач (Горце), Бабья гора, Тарница (Бещады); дальше — Дюмбьер (Низкие Татры), Новы-Тарг.
    expect(inside('tatras', [[49.5433, 20.1111], [49.5731, 19.5294], [49.0747, 22.7264], [48.936, 19.64], [49.477, 20.032]])).toEqual([false, false, false, false, false])
    // Гран-Баллон, Онек, Донон.
    expect(inside('vosges', [[47.9011, 7.0981], [48.0375, 7.0167], [48.5136, 7.1653]])).toEqual([true, true, true])
    // Кальмит (Пфальцский Лес), Саверн, Страсбург.
    expect(inside('vosges', [[49.3194, 8.0825], [48.7417, 7.3622], [48.573, 7.752]])).toEqual([false, false, false])
    // Фихтельберг, Клиновец, Альтенберг.
    expect(inside('erzgebirge', [[50.4286, 12.9542], [50.3961, 12.9678], [50.766, 13.757]])).toEqual([true, true, true])
    // Шнеберг и Оксенкопф (Фихтель), Дрезден, Плауэн (Фогтланд).
    expect(inside('erzgebirge', [[50.0514, 11.8536], [50.0306, 11.8083], [51.05, 13.74], [50.495, 12.137]])).toEqual([false, false, false, false])
    // Татры лежат внутри Карпат: маршрут в Татрах — маршрут обеих систем; Главный Бескидский — только Карпат.
    const tatraTrail = along(49.2, 19.8, 20.2, 40)
    expect(mountainSystemsOf(tatraTrail, file.systems)).toEqual(['carpathians', 'tatras'])
    expect(mountainSystemsOf(along(49.55, 19.3, 22.4, 80), file.systems)).toEqual(['carpathians'])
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
    const system = { id: 'test', qid: 'Q1', source: 'natural-earth' as const, source_name: 'TEST RANGE', names: { ru: 'Тест', be: 'Тэст', uk: 'Тест', pl: 'Test', en: 'Test' } }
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

  it('выжимка из набора GMBA: объект — по номеру, название сверяется, координаты округлены', () => {
    const system = { id: 'test', qid: 'Q1', source: 'gmba' as const, source_name: 'Test Range', gmba_id: 777, names: { ru: 'Тест', be: 'Тэст', uk: 'Тест', pl: 'Test', en: 'Test' } }
    const ring = [[1.00004, 2.00004], [3, 4], [3.12345, 2.00004], [3.12349, 2.00001], [1.00004, 2.00004]]
    const records = [
      { attributes: { GMBA_V2_ID: '777', MapName: 'Test Range' }, polygons: [[ring]] },
      { attributes: { GMBA_V2_ID: '778', MapName: 'Other Range' }, polygons: [[[[9, 9], [8, 8], [7, 9], [9, 9]]]] },
    ]
    expect(extractGmbaContours(records, [system])).toEqual([{ id: 'test', polygons: [[[[1, 2], [3, 4], [3.123, 2], [1, 2]]]] }])
    // Номер, под которым лежит другой объект (другая версия набора), — ошибка, а не чужой контур.
    expect(() => extractGmbaContours(records, [{ ...system, gmba_id: 778 }])).toThrow(/под номером 778 лежит «Other Range», а не «Test Range»/)
    expect(() => extractGmbaContours(records, [{ ...system, gmba_id: 1 }])).toThrow(/нет горной системы «Test Range»/)
  })

  it('шейп-файл: запись находится по полю таблицы, части собираются в многоугольники с вырезами', () => {
    // Внешнее кольцо шейп-файла идёт по часовой стрелке, вырез — против.
    const outer = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]
    const hole = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]
    const island = [[20, 0], [20, 5], [25, 5], [25, 0], [20, 0]]
    expect(groupRings([outer, hole, island])).toEqual([[outer, hole], [island]])
    expect(() => groupRings([hole])).toThrow(/вырез лежит вне внешних колец/)
    // Остров внутри выреза со своим вырезом: вырез острова — его, а не объемлющего кольца.
    const inner = [[4.5, 4.5], [4.5, 5.5], [5.5, 5.5], [5.5, 4.5], [4.5, 4.5]]
    const pond = [[4.8, 4.8], [5.2, 4.8], [5.2, 5.2], [4.8, 5.2], [4.8, 4.8]]
    expect(groupRings([outer, hole, inner, pond])).toEqual([[outer, hole], [inner, pond]])

    const dir = makeTempDir('world-shapefile-')
    const records = [
      { id: 12, name: 'Skip', rings: [island] },
      { id: 777, name: 'Тест Range', rings: [outer, hole, island] },
    ]
    const shapeOf = (rings: number[][][]): Buffer => {
      const points = rings.flat()
      const body = Buffer.alloc(44 + rings.length * 4 + points.length * 16)
      body.writeInt32LE(5, 0)
      body.writeInt32LE(rings.length, 36)
      body.writeInt32LE(points.length, 40)
      let start = 0
      rings.forEach((ring, index) => {
        body.writeInt32LE(start, 44 + index * 4)
        start += ring.length
      })
      points.forEach(([x, y], index) => {
        body.writeDoubleLE(x, 44 + rings.length * 4 + index * 16)
        body.writeDoubleLE(y, 44 + rings.length * 4 + index * 16 + 8)
      })
      return body
    }
    const shp: Buffer[] = [Buffer.alloc(100)]
    const shx: Buffer[] = [Buffer.alloc(100)]
    let offset = 100
    records.forEach((record, index) => {
      const body = shapeOf(record.rings)
      const head = Buffer.alloc(8)
      head.writeInt32BE(index + 1, 0)
      head.writeInt32BE(body.length / 2, 4)
      const entry = Buffer.alloc(8)
      entry.writeInt32BE(offset / 2, 0)
      entry.writeInt32BE(body.length / 2, 4)
      shp.push(head, body)
      shx.push(entry)
      offset += 8 + body.length
    })
    // Таблица атрибутов: числовое поле шириной 10 (значение прижато вправо) и текстовое в UTF-8.
    const fields = [{ name: 'GMBA_V2_ID', type: 'N', length: 10 }, { name: 'MapName', type: 'C', length: 24 }]
    const headerLength = 32 + fields.length * 32 + 1
    const recordLength = 1 + fields.reduce((sum, field) => sum + field.length, 0)
    const dbf = Buffer.alloc(headerLength + records.length * recordLength, 0x20)
    dbf.fill(0, 0, headerLength)
    dbf.writeUInt32LE(records.length, 4)
    dbf.writeUInt16LE(headerLength, 8)
    dbf.writeUInt16LE(recordLength, 10)
    fields.forEach((field, index) => {
      dbf.write(field.name, 32 + index * 32, 'ascii')
      dbf.write(field.type, 32 + index * 32 + 11, 'ascii')
      dbf[32 + index * 32 + 16] = field.length
    })
    dbf[headerLength - 1] = 0x0d
    records.forEach((record, index) => {
      const row = headerLength + index * recordLength
      dbf.write(String(record.id).padStart(10), row + 1, 'ascii')
      dbf.write(record.name, row + 11, 'utf8')
    })
    const shpFile = path.join(dir, 'ranges.shp')
    fs.writeFileSync(shpFile, Buffer.concat(shp))
    fs.writeFileSync(path.join(dir, 'ranges.shx'), Buffer.concat(shx))
    fs.writeFileSync(path.join(dir, 'ranges.dbf'), dbf)

    expect(readShapefilePolygons(shpFile, { field: 'GMBA_V2_ID', values: ['777'] })).toEqual([{ attributes: { GMBA_V2_ID: '777', MapName: 'Тест Range' }, polygons: [[outer, hole], [island]] }])
    expect(readShapefilePolygons(shpFile, { field: 'GMBA_V2_ID', values: ['1'] })).toEqual([])
    expect(() => readShapefilePolygons(shpFile, { field: 'NoSuchField', values: ['777'] })).toThrow(/нет поля NoSuchField \(есть: GMBA_V2_ID, MapName\)/)
    // Усечённый файл (оборванная загрузка) — ошибка, а не контур с точками [0, 0] на месте недочитанных.
    fs.truncateSync(shpFile, offset - 32)
    expect(() => readShapefilePolygons(shpFile, { field: 'GMBA_V2_ID', values: ['777'] })).toThrow(/запись 2 обрывается/)
    fs.rmSync(path.join(dir, 'ranges.shx'))
    expect(() => readShapefilePolygons(shpFile, { field: 'GMBA_V2_ID', values: ['777'] })).toThrow(/нет файла \.shx/)
  })

  it('выжимка, чьи источники расходятся с перечнем систем, не загружается', () => {
    const dir = makeTempDir('world-contours-')
    const write = (change: (data: MountainContourFile) => MountainContourFile): string => {
      const target = path.join(dir, `contours-${fs.readdirSync(dir).length}.json`)
      fs.writeFileSync(target, serializeContourFile(change(JSON.parse(JSON.stringify(file)) as MountainContourFile)))
      return target
    }
    expect(loadMountainContours(write((data) => data)).systems).toHaveLength(MOUNTAIN_SYSTEMS.length)
    // Система записана за другим источником: контур взят не оттуда, откуда говорит перечень.
    const swapped = write((data) => ({ ...data, sources: [{ ...data.sources[0], systems: [...data.sources[0].systems, 'tatras'] }, { ...data.sources[1], systems: ['vosges', 'erzgebirge'] }] }))
    expect(() => loadMountainContours(swapped)).toThrow(/источник natural-earth расходится с перечнем/)
    expect(() => loadMountainContours(write((data) => ({ ...data, sources: [data.sources[0]] })))).toThrow(/источник gmba расходится с перечнем/)
    expect(() => loadMountainContours(write((data) => ({ ...data, systems: data.systems.slice(0, -1) })))).toThrow(/нет контура — erzgebirge/)
  })

  it('место газеттира по привязке: система с названиями на пяти языках; незнакомый идентификатор пропускается', () => {
    expect(mountainPlaces(['alps', 'unknown-range'])).toEqual([{ qid: 'Q1286', names: { ru: 'Альпы', be: 'Альпы', uk: 'Альпи', pl: 'Alpy', en: 'Alps' }, kind: 'range' }])
    expect(mountainPlaces(undefined)).toEqual([])
    expect(mountainPlaces(['tatras'])).toEqual([{ qid: 'Q194263', names: { ru: 'Татры', be: 'Татры', uk: 'Татри', pl: 'Tatry', en: 'Tatra Mountains' }, kind: 'range' }])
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
    // #5305: система из набора GMBA в слое — нужен и его источник с лицензией CC BY 4.0 и атрибуцией.
    expect(WORLD_SOURCES.find((source) => source.id === GMBA_SOURCE_ID)).toMatchObject({
      name: 'GMBA Mountain Inventory v2',
      license: 'CC BY 4.0',
      license_url: 'https://creativecommons.org/licenses/by/4.0/',
      attribution: expect.stringMatching(/Snethlage.*GMBA Mountain Inventory v2.*https:\/\/doi\.org\/10\.48601\/earthenv-t9k2-1407.*CC BY 4\.0.*rounded/),
    })
    const tatra: OsmLayerRecord[] = WORLD_OSM_LAYER.map((record) => (record.source_id === 'Q361659' ? { ...record, ranges: ['carpathians', 'tatras'] } : record))
    const mixed = writeWorldFixture(makeTempDir('world-mountains-gmba-'), { osm: tatra, open: WORLD_OPEN_LAYER })
    expect(verifyWorldIndex(mixed)).toEqual([])
    const mixedManifestFile = path.join(mixed, WORLD_MANIFEST_FILE)
    const mixedManifest = JSON.parse(fs.readFileSync(mixedManifestFile, 'utf8'))
    fs.writeFileSync(mixedManifestFile, JSON.stringify({ ...mixedManifest, sources: mixedManifest.sources.filter((source: { id: string }) => source.id !== GMBA_SOURCE_ID) }))
    expect(verifyWorldIndex(mixed)).toEqual([expect.stringMatching(/привязку к горным системам, а источника gmba в манифесте нет/)])
    // Оборванный слой — замечания проверки, а не сбой разбора JSON.
    const layerFile = path.join(mixed, OSM_LAYER_FILE)
    const layerBody = fs.readFileSync(layerFile, 'utf8')
    fs.writeFileSync(layerFile, layerBody.slice(0, layerBody.indexOf('"ranges":') + 12))
    expect(verifyWorldIndex(mixed).join(' ')).toMatch(/sha256 не совпадает с манифестом/)
    // Слой с одними системами Natural Earth источника GMBA не требует: индекс, собранный до #5305, проходит.
    fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, sources: manifest.sources.filter((source: { id: string }) => source.id !== GMBA_SOURCE_ID) }))
    expect(verifyWorldIndex(dist)).toEqual([])
    // Индекс без привязки (собран до #3684) источника не требует: служба с ним работает как раньше.
    const old = writeWorldFixture(makeTempDir('world-mountains-old-'))
    const oldManifestFile = path.join(old, WORLD_MANIFEST_FILE)
    const oldManifest = JSON.parse(fs.readFileSync(oldManifestFile, 'utf8'))
    fs.writeFileSync(oldManifestFile, JSON.stringify({ ...oldManifest, sources: oldManifest.sources.filter((source: { id: string }) => source.id !== MOUNTAIN_SOURCE_ID) }))
    expect(verifyWorldIndex(old)).toEqual([])
  })
})
