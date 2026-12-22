/**
 * Горные системы внешнего индекса (#3684): привязка маршрута к горной системе по его геометрии.
 *
 * Место маршрута ниже страны слой Wikidata берёт из свойств элемента (P131, P706, P4552…), а они заполнены
 * неровно: на индексе 21.11.2026 Альпы названы у 18 маршрутов, и среди неназванных — Alta Via 1 и 2, GR 58,
 * Goetheweg, Via Alpina. Геометрия у каждого маршрута индекса есть, поэтому принадлежность горной системе
 * считается при сборке: доля точек маршрута внутри контура системы.
 *
 * Контуры — из двух источников (`MOUNTAIN_SOURCES`): Natural Earth, слой «Geography Regions Polygons» 1:10m
 * (общественное достояние), и GMBA Mountain Inventory v2 (CC BY 4.0) — для систем, чей контур в Natural Earth
 * шире гор или в стороне от них (#5305). В репозитории лежит выжимка нужных систем `mountain-systems.json`
 * (`build.ts mountains --source <слой Natural Earth> --gmba <шейп-файл GMBA>`), сборка индекса сеть за ней не
 * трогает. Названия систем на пяти языках сайта — метки элементов Wikidata (CC0), записаны здесь: в выжимке и
 * в слое OSM остаётся только идентификатор системы.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Point } from './geo.ts'
import type { ShapeRecord } from './shapefile.ts'
import type { CardLocale, TrailPlace } from './wikidata.ts'

/** Источники контуров: идентификатор — он же идентификатор источника в манифесте индекса (`WORLD_SOURCES`). */
export const MOUNTAIN_SOURCES = ['natural-earth', 'gmba'] as const
export type MountainSourceId = (typeof MOUNTAIN_SOURCES)[number]

export interface MountainSystem {
  /** Идентификатор системы в слое OSM (`ranges`) и в выжимке контуров. */
  id: string
  /** Элемент Wikidata системы: тот же, каким её называет слой Wikidata, — место в газеттире одно. */
  qid: string
  /** Откуда взят контур системы. */
  source: MountainSourceId
  /** Название объекта в источнике: `NAME` класса `Range/mtn` слоя Natural Earth либо `MapName` набора GMBA. */
  source_name: string
  /** Номер объекта в наборе GMBA (`GMBA_V2_ID`): по нему объект берётся, название только сверяется. */
  gmba_id?: number
  names: Record<CardLocale, string>
}

/**
 * Системы, чей контур в источнике сверен с маршрутами индекса (замер 13.12.2026, 771 маршрут): внутри лежат
 * маршруты именно этой системы. Из Natural Earth не взяты:
 *   - «Tatra Mts.», «Vosges», «Erzgebirge» — контур источника шире или в стороне от гор: в «Татрах» целиком
 *     лежит Главный Бескидский маршрут, в «Вогезах» — тропы Пфальцского Леса, в «Рудных горах» — Фихтель.
 *     Контуры этих трёх систем — из GMBA (ниже);
 *   - «Южные Альпы» Новой Зеландии и «Австралийские Альпы»: слово «Альпы» стоит в них на всех языках, и
 *     вопрос «в Альпах» находил бы их маршруты;
 *   - системы с названием-прилагательным («Скалистые горы», «Скандинавские горы», «Динарское нагорье»): до
 *     #4207 разбор места читал их только по-английски. Теперь название читается на пяти языках, и маршруты
 *     «Скалистых гор» находятся по месту слоя Wikidata (7 из 7 на RU/BE/UK/PL/EN); контуры этих систем с
 *     маршрутами индекса не сверялись — до такой сверки в список не взяты.
 *
 * Татры, Вогезы и Рудные горы — из GMBA Mountain Inventory v2 (#5305; Snethlage et al., 2022, DOI
 * 10.48601/earthenv-t9k2-1407, CC BY 4.0 — так указано на странице набора earthenv.org/mountains и в записи
 * DOI): объекты «Tatras» (уровень над Западными и Восточными Татрами), «Vosges Mountains» и «Ore Mountains».
 * Контур Татр кончается южнее Подгалья, Вогезов — южнее Савернского прохода, Рудных гор — восточнее Фогтланда:
 * Главный Бескидский маршрут, тропы Пфальцского Леса и Фихтель в них не попадают (тест контуров). Татры лежат
 * внутри Карпат: маршрут в Татрах привязан к обеим системам.
 */
export const MOUNTAIN_SYSTEMS: readonly MountainSystem[] = [
  { id: 'alps', qid: 'Q1286', source: 'natural-earth', source_name: 'ALPS', names: { ru: 'Альпы', be: 'Альпы', uk: 'Альпи', pl: 'Alpy', en: 'Alps' } },
  { id: 'carpathians', qid: 'Q1288', source: 'natural-earth', source_name: 'CARPATHIAN MOUNTAINS', names: { ru: 'Карпаты', be: 'Карпаты', uk: 'Карпати', pl: 'Karpaty', en: 'Carpathians' } },
  { id: 'pyrenees', qid: 'Q12431', source: 'natural-earth', source_name: 'PYRENEES', names: { ru: 'Пиренеи', be: 'Пірэнеі', uk: 'Піренеї', pl: 'Pireneje', en: 'Pyrenees' } },
  { id: 'apennines', qid: 'Q1285', source: 'natural-earth', source_name: 'APPENNINI', names: { ru: 'Апеннины', be: 'Апеніны', uk: 'Апенніни', pl: 'Apeniny', en: 'Apennines' } },
  { id: 'sudetes', qid: 'Q152131', source: 'natural-earth', source_name: 'Sudetes Mts.', names: { ru: 'Судеты', be: 'Судэты', uk: 'Судети', pl: 'Sudety', en: 'Sudetes' } },
  { id: 'harz', qid: 'Q4186', source: 'natural-earth', source_name: 'Harz', names: { ru: 'Гарц', be: 'Гарц', uk: 'Гарц', pl: 'Harz', en: 'Harz' } },
  { id: 'himalayas', qid: 'Q5451', source: 'natural-earth', source_name: 'HIMALAYAS', names: { ru: 'Гималаи', be: 'Гімалаі', uk: 'Гімалаї', pl: 'Himalaje', en: 'Himalayas' } },
  { id: 'andes', qid: 'Q5456', source: 'natural-earth', source_name: 'ANDES', names: { ru: 'Анды', be: 'Анды', uk: 'Анди', pl: 'Andy', en: 'Andes' } },
  { id: 'appalachians', qid: 'Q93332', source: 'natural-earth', source_name: 'APPALACHIAN MTS.', names: { ru: 'Аппалачи', be: 'Апалачы', uk: 'Аппалачі', pl: 'Appalachy', en: 'Appalachians' } },
  { id: 'tatras', qid: 'Q194263', source: 'gmba', source_name: 'Tatras', gmba_id: 12707, names: { ru: 'Татры', be: 'Татры', uk: 'Татри', pl: 'Tatry', en: 'Tatra Mountains' } },
  { id: 'vosges', qid: 'Q187843', source: 'gmba', source_name: 'Vosges Mountains', gmba_id: 12042, names: { ru: 'Вогезы', be: 'Вагезы', uk: 'Воґези', pl: 'Wogezy', en: 'Vosges Mountains' } },
  { id: 'erzgebirge', qid: 'Q4198', source: 'gmba', source_name: 'Ore Mountains', gmba_id: 12458, names: { ru: 'Рудные горы', be: 'Рудныя горы', uk: 'Рудні гори', pl: 'Rudawy', en: 'Ore Mountains' } },
]

/** Контур системы: многоугольники из колец `[долгота, широта]`; первое кольцо — внешнее, остальные — вырезы. */
export interface MountainContour {
  id: string
  polygons: number[][][][]
}

/** Происхождение контуров одного источника: слой, его отпечаток, лицензия и системы, взятые из него. */
export interface MountainContourSource {
  id: MountainSourceId
  source: string
  source_url: string
  source_file: string
  source_sha256: string
  license: string
  license_url: string
  extracted_at: string
  systems: string[]
}

/** Выжимка контуров и её происхождение: по этим полям сборка пишет источники и отпечатки в манифест. */
export interface MountainContourFile {
  sources: MountainContourSource[]
  systems: MountainContour[]
}

export const MOUNTAIN_CONTOURS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mountain-systems.json')

/** Знаков после запятой в координатах выжимки: 0,001° — около ста метров; слой 1:10m Natural Earth грубее, а контур GMBA этим округлением упрощён. */
export const CONTOUR_DECIMALS = 3

/**
 * Какая доля маршрута должна лежать внутри контура, чтобы он считался маршрутом системы. Половина: маршрут
 * «в Альпах» идёт по ним большей частью; сквозная тропа, которая задевает горы краем (E4 через всю Европу,
 * 9 % в Альпах), на вопрос о них не выходит. Замер на индексе 21.11.2026 — в заметках поезда v10.
 *
 * Порог сверен на живых вопросах 22.12.2026 (#4207) и оставлен: между 0,2 и 0,5 у Альп лежат семь маршрутов —
 * GR 5 (0,28), Dorsale del Triangolo Lariano (0,32), Словенский горный маршрут (0,35), GR 9 (0,36), Sentiero
 * Italia (0,36; 7600 км через всю Италию), Alta Via 8 (0,41), GR 49 (0,43), — и порог 0,35 привёл бы на «в
 * Альпах» вместе со Словенским горным маршрутом тропу через всю Италию и GR 9 по Провансу. Словенский горный
 * маршрут (треть в Альпах, треть в Динарском нагорье) находится по стране — «в Словении» (4 маршрута), а на «в
 * Альпах в Словении» не выходит. GR 5 стоит в «в Альпах» по месту слоя Wikidata, а не по геометрии.
 */
export const MOUNTAIN_MIN_SHARE = 0.5

interface GeoFeature {
  properties?: Record<string, unknown>
  geometry?: { type?: string; coordinates?: unknown }
}

const roundTo = (value: number, decimals: number): number => Math.round(value * 10 ** decimals) / 10 ** decimals

/** Кольца выжимки: координаты округлены до `CONTOUR_DECIMALS`, соседние точки, совпавшие после округления, слиты. */
const roundPolygon = (polygon: readonly (readonly (readonly number[])[])[]): number[][][] =>
  polygon.map((ring) => {
    const out: number[][] = []
    for (const [lon, lat] of ring) {
      const point = [roundTo(lon, CONTOUR_DECIMALS), roundTo(lat, CONTOUR_DECIMALS)]
      const last = out[out.length - 1]
      if (!last || last[0] !== point[0] || last[1] !== point[1]) out.push(point)
    }
    return out
  })

/** Системы перечня, чей контур берётся из источника. */
export const systemsOfSource = (source: MountainSourceId, systems: readonly MountainSystem[] = MOUNTAIN_SYSTEMS): MountainSystem[] => systems.filter((system) => system.source === source)

/**
 * Выжимка контуров из слоя Natural Earth: объекты класса `Range/mtn` с названием системы. Соседние точки,
 * совпавшие после округления, сливаются; объекта с названием нет — ошибка, а не пустой контур.
 */
export function extractContours(features: readonly GeoFeature[], systems: readonly MountainSystem[] = systemsOfSource('natural-earth')): MountainContour[] {
  return systems.map((system) => {
    const polygons: number[][][][] = []
    for (const feature of features) {
      if (feature.properties?.FEATURECLA !== 'Range/mtn' || feature.properties?.NAME !== system.source_name) continue
      const { type, coordinates } = feature.geometry ?? {}
      const own = type === 'Polygon' ? [coordinates as number[][][]] : type === 'MultiPolygon' ? (coordinates as number[][][][]) : []
      for (const polygon of own) polygons.push(roundPolygon(polygon))
    }
    if (!polygons.length) throw new Error(`в слое Natural Earth нет горной системы «${system.source_name}» (${system.id})`)
    return { id: system.id, polygons }
  })
}

/** Поля таблицы атрибутов набора GMBA: номер объекта и его название на карте. */
export const GMBA_ID_FIELD = 'GMBA_V2_ID'
const GMBA_NAME_FIELD = 'MapName'

/**
 * Выжимка контуров из набора GMBA Mountain Inventory v2: объект берётся по номеру `GMBA_V2_ID`, а название
 * `MapName` сверяется с перечнем — номер, под которым в другой версии набора лежит другой объект, даёт ошибку,
 * а не чужой контур. Записи — из шейп-файла (`readShapefilePolygons`), координаты округляются так же.
 */
export function extractGmbaContours(records: readonly ShapeRecord[], systems: readonly MountainSystem[] = systemsOfSource('gmba')): MountainContour[] {
  return systems.map((system) => {
    const own = records.filter((record) => record.attributes[GMBA_ID_FIELD] === String(system.gmba_id))
    if (!own.length) throw new Error(`в наборе GMBA нет горной системы «${system.source_name}» (${system.id}, ${GMBA_ID_FIELD} ${system.gmba_id})`)
    const stranger = own.find((record) => record.attributes[GMBA_NAME_FIELD] !== system.source_name)
    if (stranger) throw new Error(`набор GMBA: под номером ${system.gmba_id} лежит «${stranger.attributes[GMBA_NAME_FIELD]}», а не «${system.source_name}» (${system.id})`)
    const polygons = own.flatMap((record) => record.polygons.map(roundPolygon))
    if (!polygons.length) throw new Error(`набор GMBA: у горной системы «${system.source_name}» (${system.id}) нет контура`)
    return { id: system.id, polygons }
  })
}

const sameList = (left: readonly string[], right: readonly string[]): boolean => left.length === right.length && left.every((value, index) => value === right[index])

export function loadMountainContours(file: string = MOUNTAIN_CONTOURS_FILE): MountainContourFile {
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as MountainContourFile
  const known = new Set(MOUNTAIN_SYSTEMS.map((system) => system.id))
  const missing = MOUNTAIN_SYSTEMS.filter((system) => !data.systems.some((contour) => contour.id === system.id)).map((system) => system.id)
  const extra = data.systems.filter((contour) => !known.has(contour.id)).map((contour) => contour.id)
  if (missing.length || extra.length) throw new Error(`${file} расходится с перечнем горных систем: нет контура — ${missing.join(', ') || 'нет'}; лишний контур — ${extra.join(', ') || 'нет'}`)
  // Источник каждой системы записан дважды — в перечне и в выжимке: расхождение значит, что контур взят не оттуда.
  for (const source of MOUNTAIN_SOURCES) {
    const expected = systemsOfSource(source).map((system) => system.id)
    const own = (data.sources ?? []).filter((entry) => entry.id === source)
    if (!expected.length && !own.length) continue
    if (own.length !== 1 || !sameList(own[0].systems ?? [], expected)) throw new Error(`${file}: источник ${source} расходится с перечнем горных систем — в перечне ${expected.join(', ') || 'нет'}, в выжимке ${own.map((entry) => (entry.systems ?? []).join(', ')).join(' | ') || 'нет'}`)
  }
  const stray = (data.sources ?? []).filter((entry) => !(MOUNTAIN_SOURCES as readonly string[]).includes(entry.id)).map((entry) => entry.id)
  if (stray.length) throw new Error(`${file}: незнакомый источник контуров — ${stray.join(', ')}`)
  return data
}

/**
 * Текст файла выжимки. Кольца системы — одной строкой: файл читается глазами и даёт короткий diff при смене
 * одной системы; происхождение источников — обычным отступом.
 */
export function serializeContourFile(file: MountainContourFile): string {
  const head = JSON.stringify({ sources: file.sources }, null, 2).replace(/\n}$/, '')
  const lines = file.systems.map((system) => `    {"id": ${JSON.stringify(system.id)}, "polygons": ${JSON.stringify(system.polygons)}}`)
  return `${head},\n  "systems": [\n${lines.join(',\n')}\n  ]\n}\n`
}

/** Точка внутри кольца (правило чётности пересечений луча). Координаты кольца — `[долгота, широта]`. */
const inRing = (lon: number, lat: number, ring: readonly (readonly number[])[]): boolean => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[j]
    if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside
  }
  return inside
}

type Box = readonly [west: number, south: number, east: number, north: number]

const boxOf = (ring: readonly (readonly number[])[]): Box => {
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity
  for (const [lon, lat] of ring) {
    if (lon < west) west = lon
    if (lon > east) east = lon
    if (lat < south) south = lat
    if (lat > north) north = lat
  }
  return [west, south, east, north]
}

const boxes = new WeakMap<MountainContour, Box[]>()
const boxesOf = (contour: MountainContour): Box[] => {
  let own = boxes.get(contour)
  if (!own) {
    own = contour.polygons.map((polygon) => boxOf(polygon[0]))
    boxes.set(contour, own)
  }
  return own
}

/** Точка `[широта, долгота]` внутри контура системы: во внешнем кольце многоугольника и вне его вырезов. */
export function insideContour(point: Point, contour: MountainContour): boolean {
  const [lat, lon] = point
  const own = boxesOf(contour)
  return contour.polygons.some((polygon, index) => {
    const [west, south, east, north] = own[index]
    if (lon < west || lon > east || lat < south || lat > north) return false
    return inRing(lon, lat, polygon[0]) && !polygon.slice(1).some((hole) => inRing(lon, lat, hole))
  })
}

/**
 * Доля точек маршрута внутри контура каждой системы, от 0 до 1. Точки — равномерные вдоль маршрута (шаг
 * расчёта рельефа): доля точек равна доле длины. Систем без единой точки в ответе нет.
 */
export function mountainShares(points: readonly Point[], contours: readonly MountainContour[]): Record<string, number> {
  const out: Record<string, number> = {}
  if (!points.length) return out
  for (const contour of contours) {
    let inside = 0
    for (const point of points) if (insideContour(point, contour)) inside += 1
    if (inside) out[contour.id] = inside / points.length
  }
  return out
}

/** Горные системы маршрута: те, внутри контура которых лежит не меньше `MOUNTAIN_MIN_SHARE` его длины. */
export function mountainSystemsOf(points: readonly Point[], contours: readonly MountainContour[], minShare: number = MOUNTAIN_MIN_SHARE): string[] {
  const shares = mountainShares(points, contours)
  return contours.filter((contour) => (shares[contour.id] ?? 0) >= minShare).map((contour) => contour.id)
}

const SYSTEM_BY_ID: ReadonlyMap<string, MountainSystem> = new Map(MOUNTAIN_SYSTEMS.map((system) => [system.id, system]))

/**
 * Места газеттира по привязке слоя OSM: система как место маршрута с названиями на пяти языках. Идентификатор,
 * которого в перечне нет (слой собран другим перечнем), пропускается — служба с таким индексом работает.
 */
export const mountainPlaces = (ids: readonly string[] | undefined): TrailPlace[] =>
  (ids ?? []).flatMap((id) => {
    const system = SYSTEM_BY_ID.get(id)
    return system ? [{ qid: system.qid, names: system.names, kind: 'range' as const }] : []
  })
