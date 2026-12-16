/**
 * «Жидкое стекло» — поля вокруг `contain`-фото на web (решение владельца 16.12.2026,
 * вариант E макета `.codex-temp/letterbox-fill/liquid-glass.html`).
 *
 * Средний цвет кадра даёт плоское поле: один тон на всю площадь. Здесь цвета берутся
 * с краёв уже загруженного кадра (левый и правый край, по три полосы сверху вниз),
 * и шесть мягких пятен перетекают друг в друга. Поверх лежат стеклянный блик по
 * диагонали и тонкое зерно. Второго растра нет (#1208): кадр читается в канву 4×16
 * так же, как `sampleDominantColor` читает 1×1, зерно — встроенный SVG без запроса.
 *
 * Модуль грузится динамическим `import()` только после декода кадра с полями, поэтому
 * в eager-бандл главной не попадает. До его прихода в полях остаётся «цветное стекло»
 * по `dominant_color` (`letterboxGlassFill` в ImageCardMedia).
 */

type Rgb = [number, number, number]

const GRID_W = 4
const GRID_H = 16
/** Насыщенность пятен относительно краёв кадра — та, что владелец видел в макете. */
const EDGE_SATURATION = 1.5

const toCss = (c: Rgb, alpha: number) =>
  `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])} / ${alpha})`

const saturate = (c: Rgb, factor: number): Rgb => {
  const luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return c.map((v) => Math.max(0, Math.min(255, luma + factor * (v - luma)))) as Rgb
}

/**
 * Шесть цветов краёв: [верх-лево, верх-право, низ-лево, низ-право, середина-лево,
 * середина-право]. `null` — канва недоступна, кадр «грязный» по CORS или края
 * прозрачные (значок, логотип): тогда остаётся одноцветное стекло.
 */
export function sampleLetterboxEdges(img: HTMLImageElement): Rgb[] | null {
  let data: Uint8ClampedArray
  try {
    const canvas = document.createElement('canvas')
    canvas.width = GRID_W
    canvas.height = GRID_H
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, GRID_W, GRID_H)
    data = ctx.getImageData(0, 0, GRID_W, GRID_H).data
  } catch {
    return null
  }
  if (data.length < GRID_W * GRID_H * 4) return null
  const band = (column: number, from: number, to: number): Rgb | null => {
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let row = from; row < to; row += 1) {
      const i = (row * GRID_W + column) * 4
      if (data[i + 3] < 128) continue
      r += data[i]
      g += data[i + 1]
      b += data[i + 2]
      n += 1
    }
    return n ? [r / n, g / n, b / n] : null
  }
  const left = 0
  const right = GRID_W - 1
  const edges = [
    band(left, 0, 5),
    band(right, 0, 5),
    band(left, 11, GRID_H),
    band(right, 11, GRID_H),
    band(left, 5, 11),
    band(right, 5, 11),
  ]
  return edges.every(Boolean) ? (edges as Rgb[]) : null
}

const SHEEN =
  'linear-gradient(115deg,rgb(255 255 255/.16) 0%,rgb(255 255 255/0) 30%,rgb(255 255 255/0) 72%,rgb(255 255 255/.06) 100%)'

/** Зерно: fractal noise в 180×180, альфа низкая — читается фактурой, не шумом. */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .14 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")"

const BLOB_PLACES: [string, string, string][] = [
  ['8%', '12%', '45% 55%'],
  ['92%', '12%', '45% 55%'],
  ['8%', '88%', '45% 55%'],
  ['92%', '88%', '45% 55%'],
  ['18%', '50%', '35% 45%'],
  ['82%', '50%', '35% 45%'],
]

/**
 * Слои `background-image`: зерно, блик, шесть пятен (первый слой — верхний).
 * Строка годится и для `backgroundImage` слоя ImageCardMedia, и для `background`
 * рамки тела статьи через `--travel-rich-image-fill`.
 */
export function liquidGlassBackground(edges: Rgb[]): string {
  const blobs = edges.map((edge, i) => {
    const [x, y, size] = BLOB_PLACES[i]
    const c = saturate(edge, EDGE_SATURATION)
    return `radial-gradient(ellipse ${size} at ${x} ${y},${toCss(c, 0.95)},${toCss(c, 0.5)} 35%,transparent 70%)`
  })
  return [GRAIN, SHEEN, ...blobs].join(',')
}

/** Цвета краёв и сразу рецепт; `null` — остаётся одноцветное стекло. */
export function liquidGlassFromImage(img: HTMLImageElement): string | null {
  const edges = sampleLetterboxEdges(img)
  return edges ? liquidGlassBackground(edges) : null
}
