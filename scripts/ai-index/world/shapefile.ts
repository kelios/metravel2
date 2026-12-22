/**
 * Чтение многоугольников из шейп-файла ESRI (#5305): набор GMBA Mountain Inventory v2 издан только в этом виде
 * (`.shp` 270 МБ, `.dbf` 66 МБ), а нужны из него три объекта. Читаются таблица атрибутов `.dbf`, указатель
 * записей `.shx` и сами записи `.shp` — без сторонних библиотек и без загрузки геометрии в память целиком.
 *
 * Формат — «ESRI Shapefile Technical Description» (1998): заголовок 100 байт, запись — номер и длина (big-endian),
 * затем вид фигуры и данные (little-endian). Многоугольник (вид 5; 15 и 25 — он же с высотой или мерой) — рамка,
 * число частей и точек, начала частей и точки `x, y`. Внешнее кольцо обходится по часовой стрелке, вырез —
 * против: по знаку площади кольца части собираются в многоугольники.
 */
import fs from 'node:fs'

/** Многоугольники записи: кольца из точек `[x, y]`; первое кольцо — внешнее, остальные — его вырезы. */
export interface ShapeRecord {
  attributes: Record<string, string>
  polygons: number[][][][]
}

interface DbfField {
  name: string
  offset: number
  length: number
}

const POLYGON_TYPES = new Set([5, 15, 25])

const siblingOf = (shpFile: string, extension: string): string => {
  const file = shpFile.replace(/\.shp$/i, extension)
  if (file === shpFile) throw new Error(`ожидался файл .shp: ${shpFile}`)
  if (!fs.existsSync(file)) throw new Error(`рядом с ${shpFile} нет файла ${extension}`)
  return file
}

/** Удвоенная площадь кольца со знаком: меньше нуля — обход по часовой стрелке (внешнее кольцо шейп-файла). */
const signedArea = (ring: readonly (readonly number[])[]): number => {
  let sum = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
  return sum
}

const pointInRing = (x: number, y: number, ring: readonly (readonly number[])[]): boolean => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[j]
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside
  }
  return inside
}

/**
 * Кольца записи → многоугольники: кольцо по часовой стрелке открывает многоугольник, кольцо против часовой —
 * вырез того внешнего кольца, внутри которого лежит его первая точка; таких колец несколько (остров внутри
 * выреза) — вырез принадлежит меньшему из них. Вырез без внешнего кольца (испорченная запись) — ошибка: молча
 * считать его сушей нельзя, контур стал бы шире источника.
 */
export function groupRings(rings: readonly number[][][]): number[][][][] {
  const polygons: number[][][][] = []
  const holes: number[][][] = []
  for (const ring of rings) {
    if (ring.length < 4) continue
    if (signedArea(ring) <= 0) polygons.push([ring])
    else holes.push(ring)
  }
  for (const hole of holes) {
    const [x, y] = hole[0]
    const [owner] = polygons.filter((polygon) => pointInRing(x, y, polygon[0])).sort((a, b) => Math.abs(signedArea(a[0])) - Math.abs(signedArea(b[0])))
    if (!owner) throw new Error('шейп-файл: вырез лежит вне внешних колец записи')
    owner.push(hole)
  }
  return polygons
}

const readDbfHeader = (dbf: Buffer): { count: number; headerLength: number; recordLength: number; fields: DbfField[] } => {
  const count = dbf.readUInt32LE(4)
  const headerLength = dbf.readUInt16LE(8)
  const recordLength = dbf.readUInt16LE(10)
  const fields: DbfField[] = []
  // Первый байт записи — отметка удаления, поля идут за ним.
  let offset = 1
  for (let at = 32; at + 32 <= headerLength && dbf[at] !== 0x0d; at += 32) {
    const zero = dbf.indexOf(0, at)
    const name = dbf.toString('ascii', at, Math.min(zero < 0 ? at + 11 : zero, at + 11))
    const length = dbf[at + 16]
    fields.push({ name, offset, length })
    offset += length
  }
  return { count, headerLength, recordLength, fields }
}

const readPolygonRecord = (shp: number, shx: Buffer, index: number): number[][][][] => {
  const offset = shx.readInt32BE(100 + index * 8) * 2
  const length = shx.readInt32BE(100 + index * 8 + 4) * 2
  const data = Buffer.alloc(length)
  // Недочитанный хвост остался бы нулями и стал точками `[0, 0]`: усечённый файл — ошибка, а не чужой контур.
  const read = fs.readSync(shp, data, 0, length, offset + 8)
  if (read !== length) throw new Error(`шейп-файл: запись ${index + 1} обрывается — прочитано ${read} байт из ${length}`)
  const type = data.readInt32LE(0)
  if (!POLYGON_TYPES.has(type)) throw new Error(`шейп-файл: запись ${index + 1} — фигура вида ${type}, а не многоугольник`)
  const parts = data.readInt32LE(36)
  const points = data.readInt32LE(40)
  const starts = Array.from({ length: parts }, (_, part) => data.readInt32LE(44 + part * 4))
  const base = 44 + parts * 4
  const rings = starts.map((start, part) => {
    const end = part + 1 < parts ? starts[part + 1] : points
    const ring: number[][] = []
    for (let point = start; point < end; point += 1) ring.push([data.readDoubleLE(base + point * 16), data.readDoubleLE(base + point * 16 + 8)])
    return ring
  })
  return groupRings(rings)
}

/**
 * Записи шейп-файла, у которых поле `field` таблицы атрибутов равно одному из `values` (сравнение строк без
 * пробелов по краям: число `12707` в таблице записано как `     12707`). Порядок — как в файле. Атрибуты
 * читаются как UTF-8: так записан набор GMBA (файл `.cpg`).
 */
export function readShapefilePolygons(shpFile: string, where: { field: string; values: readonly string[] }): ShapeRecord[] {
  const dbf = fs.readFileSync(siblingOf(shpFile, '.dbf'))
  const shx = fs.readFileSync(siblingOf(shpFile, '.shx'))
  const { count, headerLength, recordLength, fields } = readDbfHeader(dbf)
  const key = fields.find((field) => field.name === where.field)
  if (!key) throw new Error(`шейп-файл: в таблице атрибутов нет поля ${where.field} (есть: ${fields.map((field) => field.name).join(', ')})`)
  const wanted = new Set(where.values)
  const out: ShapeRecord[] = []
  const shp = fs.openSync(shpFile, 'r')
  try {
    for (let index = 0; index < count; index += 1) {
      const row = headerLength + index * recordLength
      if (!wanted.has(dbf.toString('utf8', row + key.offset, row + key.offset + key.length).trim())) continue
      const attributes = Object.fromEntries(fields.map((field) => [field.name, dbf.toString('utf8', row + field.offset, row + field.offset + field.length).trim()]))
      out.push({ attributes, polygons: readPolygonRecord(shp, shx, index) })
    }
  } finally {
    fs.closeSync(shp)
  }
  return out
}
