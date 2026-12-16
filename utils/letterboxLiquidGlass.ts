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

/**
 * Пятна крупные и сильно перекрываются: на проде 16.12 при радиусах 45%×55% в
 * светлой теме между ними просвечивал молочный провал, а тёмные углы (деревья,
 * тень) читались грязными кляксами. Теперь пятно гаснет к 85% своего эллипса.
 */
const BLOB_PLACES: [string, string, string][] = [
  ['0%', '0%', '75% 70%'],
  ['100%', '0%', '75% 70%'],
  ['0%', '100%', '75% 70%'],
  ['100%', '100%', '75% 70%'],
  ['0%', '50%', '60% 60%'],
  ['100%', '50%', '60% 60%'],
]

const mix = (a: Rgb, b: Rgb): Rgb => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]

/**
 * Слои `background-image`: зерно, блик, шесть пятен и подложка (первый слой —
 * верхний). Подложка — плавный переход от среднего цвета левого края к правому:
 * она закрывает поле целиком, поэтому под пятнами не остаётся пустот, и шов
 * между краями не виден ни в боковых, ни в верхних полях.
 * Строка годится и для `backgroundImage` слоя ImageCardMedia, и для `background`
 * рамки тела статьи через `--travel-rich-image-fill`.
 */
export function liquidGlassBackground(edges: Rgb[]): string {
  const blobs = edges.map((edge, i) => {
    const [x, y, size] = BLOB_PLACES[i]
    const c = saturate(edge, EDGE_SATURATION)
    return `radial-gradient(ellipse ${size} at ${x} ${y},${toCss(c, 0.9)},${toCss(c, 0.45)} 45%,transparent 85%)`
  })
  const [tl, tr, bl, br, ml, mr] = edges
  const left = saturate(mix(mix(tl, bl), ml), EDGE_SATURATION * 0.8)
  const right = saturate(mix(mix(tr, br), mr), EDGE_SATURATION * 0.8)
  const base = `linear-gradient(90deg,${toCss(left, 1)},${toCss(right, 1)})`
  return [GRAIN, SHEEN, ...blobs, base].join(',')
}

/** Цвета краёв и сразу рецепт; `null` — остаётся одноцветное стекло. */
export function liquidGlassFromImage(img: HTMLImageElement): string | null {
  const edges = sampleLetterboxEdges(img)
  return edges ? liquidGlassBackground(edges) : null
}
