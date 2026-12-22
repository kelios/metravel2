/**
 * Горные системы внешнего индекса (#3684): привязка маршрута к горной системе по его геометрии.
 *
 * Место маршрута ниже страны слой Wikidata берёт из свойств элемента (P131, P706, P4552…), а они заполнены
 * неровно: на индексе 21.11.2026 Альпы названы у 18 маршрутов, и среди неназванных — Alta Via 1 и 2, GR 58,
 * Goetheweg, Via Alpina. Геометрия у каждого маршрута индекса есть, поэтому принадлежность горной системе
 * считается при сборке: доля точек маршрута внутри контура системы.
 *
 * Контур — Natural Earth, слой «Geography Regions Polygons» 1:10m (общественное достояние): в репозитории
 * лежит выжимка нужных систем `mountain-systems.json` (`build.ts mountains --source <файл слоя>`), сборка
 * индекса сеть за ним не трогает. Названия систем на пяти языках сайта — метки элементов Wikidata (CC0),
 * записаны здесь: в выжимке и в слое OSM остаётся только идентификатор системы.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Point } from './geo.ts'
import type { CardLocale, TrailPlace } from './wikidata.ts'

export interface MountainSystem {
  /** Идентификатор системы в слое OSM (`ranges`) и в выжимке контуров. */
  id: string
  /** Элемент Wikidata системы: тот же, каким её называет слой Wikidata, — место в газеттире одно. */
  qid: string
  /** Название объекта в слое Natural Earth (`NAME`, класс `Range/mtn`). */
  source_name: string
  names: Record<CardLocale, string>
}

/**
 * Системы, чей контур в источнике сверен с маршрутами индекса (замер 13.12.2026, 771 маршрут): внутри лежат
 * маршруты именно этой системы. Не взяты:
 *   - «Tatra Mts.», «Vosges», «Erzgebirge» — контур источника шире или в стороне от гор: в «Татрах» целиком
 *     лежит Главный Бескидский маршрут, в «Вогезах» — тропы Пфальцского Леса, в «Рудных горах» — Фихтель;
 *   - «Южные Альпы» Новой Зеландии и «Австралийские Альпы»: слово «Альпы» стоит в них на всех языках, и
 *     вопрос «в Альпах» находил бы их маршруты;
 *   - системы с названием-прилагательным («Скалистые горы», «Скандинавские горы», «Динарское нагорье»): до
 *     #4207 разбор места читал их только по-английски. Теперь название читается на пяти языках, и маршруты
 *     «Скалистых гор» находятся по месту слоя Wikidata (7 из 7 на RU/BE/UK/PL/EN); контуры этих систем с
 *     маршрутами индекса не сверялись — до такой сверки в список не взяты.
 *
 * Замена контуров Татр, Вогезов и Рудных гор на GMBA Mountain Inventory v2 (#4207, проверено 22.12.2026):
 * лицензия набора — CC BY 4.0 (правообладатель — Global Mountain Biodiversity Assessment, DOI
 * 10.48601/earthenv-t9k2-1407), для выжимки с атрибуцией подходит. Данные не взяты: архив на data.earthenv.org
 * автоматическому клиенту не отдаётся (403), загрузка вручную — действие владельца. До неё эти три системы
 * остаются местами по словам слоя Wikidata: «в Татрах» — 2 маршрута, «в Вогезах» — 2, «в Рудных горах» — 3;
 * Главный Бескидский маршрут в «Татры» не попадает, потому что контура Татр в выжимке нет.
 */
export const MOUNTAIN_SYSTEMS: readonly MountainSystem[] = [
  { id: 'alps', qid: 'Q1286', source_name: 'ALPS', names: { ru: 'Альпы', be: 'Альпы', uk: 'Альпи', pl: 'Alpy', en: 'Alps' } },
  { id: 'carpathians', qid: 'Q1288', source_name: 'CARPATHIAN MOUNTAINS', names: { ru: 'Карпаты', be: 'Карпаты', uk: 'Карпати', pl: 'Karpaty', en: 'Carpathians' } },
  { id: 'pyrenees', qid: 'Q12431', source_name: 'PYRENEES', names: { ru: 'Пиренеи', be: 'Пірэнеі', uk: 'Піренеї', pl: 'Pireneje', en: 'Pyrenees' } },
  { id: 'apennines', qid: 'Q1285', source_name: 'APPENNINI', names: { ru: 'Апеннины', be: 'Апеніны', uk: 'Апенніни', pl: 'Apeniny', en: 'Apennines' } },
  { id: 'sudetes', qid: 'Q152131', source_name: 'Sudetes Mts.', names: { ru: 'Судеты', be: 'Судэты', uk: 'Судети', pl: 'Sudety', en: 'Sudetes' } },
  { id: 'harz', qid: 'Q4186', source_name: 'Harz', names: { ru: 'Гарц', be: 'Гарц', uk: 'Гарц', pl: 'Harz', en: 'Harz' } },
  { id: 'himalayas', qid: 'Q5451', source_name: 'HIMALAYAS', names: { ru: 'Гималаи', be: 'Гімалаі', uk: 'Гімалаї', pl: 'Himalaje', en: 'Himalayas' } },
  { id: 'andes', qid: 'Q5456', source_name: 'ANDES', names: { ru: 'Анды', be: 'Анды', uk: 'Анди', pl: 'Andy', en: 'Andes' } },
  { id: 'appalachians', qid: 'Q93332', source_name: 'APPALACHIAN MTS.', names: { ru: 'Аппалачи', be: 'Апалачы', uk: 'Аппалачі', pl: 'Appalachy', en: 'Appalachians' } },
]

/** Контур системы: многоугольники из колец `[долгота, широта]`; первое кольцо — внешнее, остальные — вырезы. */
export interface MountainContour {
  id: string
  polygons: number[][][][]
}

/** Выжимка контуров и её происхождение: по этим полям сборка пишет источник и лицензию в манифест. */
export interface MountainContourFile {
  source: string
  source_url: string
  source_file: string
  source_sha256: string
  license: string
  license_url: string
  extracted_at: string
  systems: MountainContour[]
}

export const MOUNTAIN_CONTOURS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mountain-systems.json')

/** Знаков после запятой в координатах выжимки: 0,001° — около ста метров, сам слой 1:10m грубее. */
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

/**
 * Выжимка контуров из слоя Natural Earth: объекты класса `Range/mtn` с названием системы. Соседние точки,
 * совпавшие после округления, сливаются; объекта с названием нет — ошибка, а не пустой контур.
 */
export function extractContours(features: readonly GeoFeature[], systems: readonly MountainSystem[] = MOUNTAIN_SYSTEMS): MountainContour[] {
  return systems.map((system) => {
    const polygons: number[][][][] = []
    for (const feature of features) {
      if (feature.properties?.FEATURECLA !== 'Range/mtn' || feature.properties?.NAME !== system.source_name) continue
      const { type, coordinates } = feature.geometry ?? {}
      const own = type === 'Polygon' ? [coordinates as number[][][]] : type === 'MultiPolygon' ? (coordinates as number[][][][]) : []
      for (const polygon of own) {
        polygons.push(
          polygon.map((ring) => {
            const out: number[][] = []
            for (const [lon, lat] of ring) {
              const point = [roundTo(lon, CONTOUR_DECIMALS), roundTo(lat, CONTOUR_DECIMALS)]
              const last = out[out.length - 1]
              if (!last || last[0] !== point[0] || last[1] !== point[1]) out.push(point)
            }
            return out
          }),
        )
      }
    }
    if (!polygons.length) throw new Error(`в слое Natural Earth нет горной системы «${system.source_name}» (${system.id})`)
    return { id: system.id, polygons }
  })
}

export function loadMountainContours(file: string = MOUNTAIN_CONTOURS_FILE): MountainContourFile {
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as MountainContourFile
  const known = new Set(MOUNTAIN_SYSTEMS.map((system) => system.id))
  const missing = MOUNTAIN_SYSTEMS.filter((system) => !data.systems.some((contour) => contour.id === system.id)).map((system) => system.id)
  const extra = data.systems.filter((contour) => !known.has(contour.id)).map((contour) => contour.id)
  if (missing.length || extra.length) throw new Error(`${file} расходится с перечнем горных систем: нет контура — ${missing.join(', ') || 'нет'}; лишний контур — ${extra.join(', ') || 'нет'}`)
  return data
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
