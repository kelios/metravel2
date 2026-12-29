// [FE-634 / FE-635 T1] — Предрассчитанная геометрия мира для scratch-карты профиля.
// Источник: world-atlas@2 countries-110m (Natural Earth 110m, public domain),
// спроецировано d3-geo Equal Earth (geoPath с авто-клипом антимеридиана 180°) в
// viewBox 0 0 1000 494 — без полярного растяжения и без штрихов через всю карту.
// Ключ — ISO 3166-1 alpha-2 (uppercase). Поля: d — SVG path, cx/cy — центроид
// (path.centroid, для флаг-маркеров), name — англ. название.
// Покрытие: 175 стран с полигонами. Микрогосударства/мелкие острова (Монако,
// Сингапур, Мальта и т.п.) отсутствуют в 110m — для них маркер ставится отдельно.
// Регенерация: scratchpad build_ee.mjs (d3-geo + topojson-client, build-only).

// Only the losslessly encoded JSON enters the app bundle. The expanded file
// remains the source for scripts/pack-profile-world-geometry.js.
import packedGeometry from './worldGeometry.compact.json'

export interface WorldCountryGeometry {
  /** SVG path data в координатах viewBox (M…L…Z, multipolygon = несколько подпутей) */
  d: string
  /** X центроида крупнейшего полигона (для флаг-маркера) */
  cx: number
  /** Y центроида крупнейшего полигона */
  cy: number
  /** Англ. название страны из ISO 3166 */
  name: string
}

export const WORLD_MAP_WIDTH = 1000
export const WORLD_MAP_HEIGHT = 494
export const WORLD_MAP_VIEWBOX = `0 0 ${WORLD_MAP_WIDTH} ${WORLD_MAP_HEIGHT}`
/** Соотношение сторон карты (W/H) — для aspectRatio контейнера, чтобы совпадало с viewBox. */
export const WORLD_MAP_ASPECT = WORLD_MAP_WIDTH / WORLD_MAP_HEIGHT

// Заливка непосещённой суши. Токен surfaceMuted в светлой теме — near-white frost
// surface token и сливается с белым фоном карты, поэтому для scratch-эффекта
// нужен явный средне-серый, читаемый в обеих темах (нет подходящего токена в палитре).
export const getWorldMapUnvisitedFill = (isDark: boolean): string =>
  isDark ? '#3a3a3a' : '#dce1e6'

// Must match scripts/pack-profile-world-geometry.js (#4442).
const PATH_ALPHABET = '?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[!]^_`abcdefghijklmnopqrstuvwxyz{|}~'
const PATH_DIGIT = new Map(Array.from(PATH_ALPHABET, (char, index) => [char, index]))

/**
 * Rings are space-separated; each is an absolute pair followed by delta pairs, all
 * in tenths, written as zigzag varints of 5-bit digits (polyline-style).
 */
function decodeCoordinatePairs(packed: string): number[] {
  const values: number[] = []
  let value = 0
  let factor = 1
  let digits = 0
  for (const char of packed) {
    const digit = PATH_DIGIT.get(char)
    // Up to six 5-bit digits (deltas below 2^29); no trailing zero digit.
    if (digit === undefined || ++digits > 6) throw new Error('Invalid profile SVG coordinate')
    value += (digit % 32) * factor
    if (digit >= 32) {
      factor *= 32
      continue
    }
    if (digits > 1 && digit === 0) throw new Error('Invalid profile SVG coordinate')
    values.push(value % 2 ? -(value + 1) / 2 : value / 2)
    value = 0
    factor = 1
    digits = 0
  }
  if (!values.length || digits || values.length % 2 !== 0) throw new Error('Invalid profile SVG ring')
  return values
}

export function decodeWorldCountryPath(packed: string): string {
  if (!packed) return ''
  return packed.split(' ').map(ring => {
    const values = decodeCoordinatePairs(ring)
    const vertices: string[] = []
    let x = 0
    let y = 0
    for (let i = 0; i < values.length; i += 2) {
      x += values[i]
      y += values[i + 1]
      vertices.push(x / 10 + ',' + y / 10)
    }
    return 'M' + vertices.join('L') + 'Z'
  }).join('')
}

/** The generated columns preserve original codes, path/name order and exact
 * centroid tenths. Reject a drifted format rather than decode misaligned rows. */
export function decodePackedWorldGeometry(packed: unknown): Record<string, WorldCountryGeometry> {
  const fail = () => { throw new Error('Invalid packed profile geometry') }
  if (!packed || typeof packed !== 'object') return fail()
  const { version, codes, paths, centers, names } = packed as {
    version?: unknown; codes?: unknown; paths?: unknown; centers?: unknown; names?: unknown;
  }
  if (Object.keys(packed).length !== 5 || version !== 2 || typeof codes !== 'string' ||
    !/^(?:[A-Z]{2})+$/.test(codes) || !Array.isArray(paths) || !Array.isArray(names) || typeof centers !== 'string') return fail()
  const countries = codes.match(/../g) ?? []
  if (countries.length * 2 !== codes.length || new Set(countries).size !== countries.length || paths.length !== countries.length || names.length !== countries.length ||
    !countries.every((_, index) => typeof paths[index] === 'string' && typeof names[index] === 'string')) return fail()
  const coordinates = decodeCoordinatePairs(centers)
  if (coordinates.length !== countries.length * 2) return fail()
  let x = 0
  let y = 0
  return Object.fromEntries(countries.map((code, index) => {
    const dx = coordinates[2 * index]
    const dy = coordinates[2 * index + 1]
    if (Math.abs(dx) >= 2 ** 29 || Math.abs(dy) >= 2 ** 29) return fail()
    x += dx
    y += dy
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return fail()
    return [code, { d: decodeWorldCountryPath(paths[index]), cx: x / 10, cy: y / 10, name: names[index] }]
  }))
}

const worldCountryGeometry = decodePackedWorldGeometry(packedGeometry)

type PathBounds = {
  minX: number
  minY: number
  maxX: number
  maxY: number
  area: number
}

const parsePathBounds = (path: string): PathBounds | null => {
  const values = path.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? []
  if (values.length < 4) return null

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (let index = 0; index < values.length - 1; index += 2) {
    const x = values[index]
    const y = values[index + 1]
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }

  const area = Math.max(0, maxX - minX) * Math.max(0, maxY - minY)
  return Number.isFinite(area) && area > 0 ? { minX, minY, maxX, maxY, area } : null
}

const getLargestPathBounds = (d: string): PathBounds | null => {
  const subpaths = d.match(/M[^M]+/g) ?? []
  let largest: PathBounds | null = null

  for (const subpath of subpaths) {
    const bounds = parsePathBounds(subpath)
    if (!bounds || (largest && bounds.area <= largest.area)) continue
    largest = bounds
  }

  return largest
}

const isPointInsideBounds = (
  bounds: PathBounds,
  point: { cx: number; cy: number }
): boolean =>
  point.cx >= bounds.minX &&
  point.cx <= bounds.maxX &&
  point.cy >= bounds.minY &&
  point.cy <= bounds.maxY

/**
 * ISO alpha-2 коды с ПОЛИГОНОМ (d != '') — для отрисовки хорплета.
 * Микрогосударства/острова без полигона в 110m (VA, MU, SG, MC, MT, …) хранятся
 * как центроид-only записи (d='') и сюда НЕ входят, но getCountryGeometry их
 * возвращает — чтобы флаг-маркер (WorldMapFlags) показывался и для них.
 */
export const worldCountryCodes = Object.keys(worldCountryGeometry).filter(
  (code) => worldCountryGeometry[code].d.length > 0
)

/** Геометрия/центроид страны по ISO alpha-2 (регистр не важен). undefined, если кода нет. */
export const getCountryGeometry = (
  code: string | null | undefined
): WorldCountryGeometry | undefined => {
  if (!code) return undefined
  return worldCountryGeometry[code.trim().toUpperCase()]
}

export const getCountryFlagAnchor = (
  code: string | null | undefined
): WorldCountryGeometry | undefined => {
  const geometry = getCountryGeometry(code)
  if (!geometry) return undefined

  const mainBounds = getLargestPathBounds(geometry.d)
  if (!mainBounds || isPointInsideBounds(mainBounds, geometry)) return geometry

  return {
    ...geometry,
    cx: (mainBounds.minX + mainBounds.maxX) / 2,
    cy: (mainBounds.minY + mainBounds.maxY) / 2,
  }
}

export { worldCountryGeometry }
